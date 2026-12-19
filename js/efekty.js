// Model auta, kouř, stopy pneumatik a zvuk.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const znovu = async (f, n = 4) => { for (let i = 0; ; i++) { try { return await f(); } catch (e) { if (i >= n) throw e; await new Promise(r => setTimeout(r, 700 * (i + 1))); } } };   // zkusí znovu při výpadku sítě
const nahravac = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

export class Model {
  constructor(auto) { this.auto = auto; this.koren = new THREE.Group(); this.koren.rotation.order = 'YXZ'; this.klopeni = 0; this.kyv = 0; this.zdvih = 0; }

  async nacti(postup) {
    const g = await znovu(() => nahravac.loadAsync(`auta/${this.auto.id}.glb`, e => postup?.(e.loaded / (e.total || 5e6))));
    this.karos = new THREE.Group(); this.koren.add(this.karos);
    this.skla = []; this.sklaMat = new Set();
    g.scene.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = false;
      o.material.envMapIntensity = 1.25;
      // Ostré textury i při pohledu z ostrého úhlu (pneumatiky, nápisy, mřížky)
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'clearcoatNormalMap']) if (o.material[k]) o.material[k].anisotropy = 8;
      // Model M5 má plasty a kovové díly bez barvy (bílé), ve skutečnosti jsou černé a šedé.
      if (this.auto.id === 'm5' && /^Matte Plastic/.test(o.material.name)) { o.material.color.set('#15171a'); o.material.roughness = 0.6; }
      if (this.auto.id === 'm5' && /^Satin Metallic/.test(o.material.name)) { o.material.color.set('#4a4e52'); o.material.roughness = 0.45; }
      // Červené kryty zadních světel bývají v modelech skoro průhledné, pak je vidět jen bílý reflektor.
      const c = o.material.color;
      if (c && o.material.opacity < 0.99 && c.r > 0.25 && c.g < 0.06 && c.b < 0.06) {
        o.material.opacity = Math.max(o.material.opacity, 0.88); o.material.emissive?.setRGB(1, 0.03, 0.01); o.material.emissiveIntensity = 0.7;
      }
      // M3: světlovody zadních svítilen jsou v modelu šedé bez krytu, ve skutečnosti svítí červeně.
      if (this.auto.id === 'm3' && (o.name === 'body_49' || o.name === 'body_75')) {
        o.material = o.material.clone(); o.material.color.set('#7a0806'); o.material.emissive.set('#ff1a0a'); o.material.emissiveIntensity = 0.55; o.material.roughness = 0.25; o.material.metalness = 0;
      }
      if (this.auto.sklo?.includes(o.material.name)) this.sklaMat.add(o.material);   // sklo sloučené s lištami: v kokpitu průhledné
      if (o.material.transparent) { o.castShadow = false; o.material.depthWrite = false; if (!(c && c.r > 0.25 && c.g < 0.06)) this.skla.push(o); }   // skla (bez krytů světel) se v kokpitu skryjí
    });
    this.karos.add(g.scene.getObjectByName('body'));
    this.strecha = new THREE.Box3().setFromObject(this.karos).max.y - this.koren.position.y;   // výška střechy pro kameru v kokpitu
    this.kola = ['FL', 'FR', 'RL', 'RR'].map(k => {
      const w = g.scene.getObjectByName('wheel_' + k), otoc = new THREE.Group(), toc = new THREE.Group();
      otoc.position.copy(w.position); w.position.set(0, 0, 0); toc.add(w); otoc.add(toc); this.koren.add(otoc);
      const brzda = g.scene.getObjectByName('brake_' + k);      // třmen a kotouč zatáčejí s kolem, ale netočí se
      if (brzda) { brzda.position.sub(otoc.position); otoc.add(brzda); }
      return { otoc, toc, y: otoc.position.y };
    });
    // Prostřední náprava (Titus): točí se jako zadní kola, nezatáčí
    this.navic = ['ML', 'MR'].map((k, i) => {
      const w = g.scene.getObjectByName('wheel_' + k); if (!w) return null;
      const toc = new THREE.Group(); toc.position.copy(w.position); w.position.set(0, 0, 0); toc.add(w); this.koren.add(toc);
      return { toc, vzor: 2 + i };
    }).filter(Boolean);
    // Záře brzdových světel
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 2, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,90,60,1)'); gr.addColorStop(0.3, 'rgba(255,20,10,.55)'); gr.addColorStop(1, 'rgba(255,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    const m = this.brzdovky = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    for (const s of [-1, 1]) { const sp = new THREE.Sprite(m); sp.position.set(s * this.auto.sirka * 0.36, this.auto.svetla ?? 0.78, -this.auto.delka / 2 - 0.12); sp.scale.set(0.75, 0.4, 1); this.karos.add(sp); }
    return this;
  }

  // Přenese stav fyziky do obrazu.
  aktualizuj(v, dt) {
    const mi = v.misto, s = Math.sin(v.psi), c = Math.cos(v.psi);
    const podel = s * mi.tx + c * mi.tz, pricne = c * mi.tx - s * mi.tz;
    const q = Math.min(1, dt * 12), t = performance.now() / 1000, chveni = Math.min(1, v.rychlost / 60) * 0.004;
    this.koren.position.set(v.x, mi.y + 0.03, v.z);
    this.koren.rotation.set(-Math.atan(mi.sklon * podel), v.psi, Math.atan(mi.sklon * pricne));
    // náklon a houpání přímo z pérování ve fyzice (zmenšené na skutečné stupně)
    this.klopeni = clamp(v.klopeni * 0.4, -0.07, 0.07);
    this.kyv = clamp(-v.kyvani * 0.6, -0.05, 0.05);
    this.karos.rotation.set(this.kyv, 0, -this.klopeni);
    this.karos.position.y = Math.sin(t * 31) * chveni + Math.sin(t * 19) * chveni;
    this.kola.forEach((k, i) => { k.otoc.rotation.y = i < 2 ? v.rizeni : 0; k.toc.rotation.x = v.kola[i].uhel; });
    for (const k of this.navic) k.toc.rotation.x = v.kola[k.vzor].uhel;
    this.brzdovky.opacity += ((v.brzda > 0.05 && v.stupen > 0 ? 1 : 0) - this.brzdovky.opacity) * Math.min(1, dt * 20);
  }
}

export class Kour {
  constructor(scena, n = 420) {
    this.n = n; this.i = 0; this.c = [];
    for (let i = 0; i < n; i++) this.c.push({ z: 0 });
    const g = this.g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('a', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    this.m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { barva: { value: new THREE.Color('#e9ecee') }, v: { value: 800 } },
      vertexShader: 'attribute vec2 a; varying float o; uniform float v; void main(){ o = a.y; vec4 p = modelViewMatrix * vec4(position, 1.); gl_PointSize = min(a.x * v / -p.z, 500.); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying float o; uniform vec3 barva; void main(){ float d = length(gl_PointCoord - .5) * 2.; float k = pow(max(0., 1. - d), 1.5); gl_FragColor = vec4(barva, k * o);\n#include <colorspace_fragment>\n}',
    });
    const p = this.body = new THREE.Points(g, this.m); p.frustumCulled = false; p.renderOrder = 5; scena.add(p);
  }
  pridej(x, y, z, vx, vz, sila) {
    const c = this.c[this.i++ % this.n];
    Object.assign(c, { x, y, z0: z, vx: vx * 0.25 + (Math.random() - 0.5) * 1.6, vy: 0.5 + Math.random() * 0.9, vz: vz * 0.25 + (Math.random() - 0.5) * 1.6, z: 1, r: 0.7 + Math.random() * 0.5, s: sila, d: 0.55 + Math.random() * 0.5 });
  }
  aktualizuj(dt) {
    const p = this.g.attributes.position, a = this.g.attributes.a;
    this.c.forEach((c, i) => {
      if (c.z > 0) { c.z -= dt * c.d; c.x += c.vx * dt; c.y += c.vy * dt; c.z0 += c.vz * dt; c.r += dt * 2.6; p.setXYZ(i, c.x, c.y, c.z0); }
      a.setXY(i, c.r || 0, c.z > 0 ? c.s * c.z * c.z * 0.42 : 0);
    });
    p.needsUpdate = a.needsUpdate = true;
  }
}

export class Stopy {
  constructor(scena, n = 3600) {
    this.n = n; this.i = 0; this.posl = [null, null, null, null];
    const g = this.g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 12), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 16), 4));
    const I = new Uint32Array(n * 6); for (let i = 0; i < n; i++) I.set([0, 1, 2, 1, 3, 2].map(k => k + i * 4), i * 6);
    g.setIndex(new THREE.BufferAttribute(I, 1));
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; scena.add(this.mesh);
  }
  bod(k, x, y, z, sila, sirka, smx, smz) {
    if (sila < 0.04) { this.posl[k] = null; return; }
    const l = Math.hypot(smx, smz) || 1, ox = -smz / l * sirka, oz = smx / l * sirka, a = this.posl[k];
    if (a && (a.x - x) ** 2 + (a.z - z) ** 2 < 0.06) return;
    const b = { x, y, z, ox, oz, o: Math.min(0.62, sila * 0.75) };
    this.posl[k] = b;
    if (!a || (a.x - x) ** 2 + (a.z - z) ** 2 > 16) return;
    const q = this.i++ % this.n, p = this.g.attributes.position, c = this.g.attributes.color;
    [[a, 1], [a, -1], [b, 1], [b, -1]].forEach(([v, s], j) => { p.setXYZ(q * 4 + j, v.x + v.ox * s, v.y, v.z + v.oz * s); c.setXYZW(q * 4 + j, 0.03, 0.03, 0.035, v.o); });
    p.needsUpdate = c.needsUpdate = true;
  }
  smaz() { this.g.attributes.color.array.fill(0); this.g.attributes.color.needsUpdate = true; this.posl.fill(null); }
}

// Zvuk se celý počítá v prohlížeči: motor podle otáček a počtu válců, pneumatiky, vítr, nárazy.
export class Zvuk {
  constructor() { this.zap = true; }
  start() {
    if (this.c) { this.c.resume(); return; }
    const c = this.c = new AudioContext(), out = this.out = c.createGain(); out.gain.value = 0;
    const komp = c.createDynamicsCompressor(); out.connect(komp); komp.connect(c.destination);
    const sum = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = sum.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.sum = sum;
    const gain = (v, kam) => { const g = c.createGain(); g.gain.value = v; g.connect(kam); return g; };
    const filtr = (typ, f, q, kam) => { const b = c.createBiquadFilter(); b.type = typ; b.frequency.value = f; b.Q.value = q; b.connect(kam); return b; };
    const hluk = kam => { const s = c.createBufferSource(); s.buffer = sum; s.loop = true; s.connect(kam); s.start(); return s; };
    const osc = (typ, kam) => { const o = c.createOscillator(); o.type = typ; o.connect(kam); o.start(); return o; };
    this.motor = gain(0, out); this.mf = filtr('lowpass', 900, 0.8, this.motor);
    const w = c.createWaveShaper(), k = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; k[i] = Math.tanh(x * 2.6 + 0.25 * x * x); } w.curve = k; w.connect(this.mf);
    this.o = [[1, 'sawtooth', 0.34], [0.5, 'square', 0.22], [0.25, 'sawtooth', 0.18], [1.5, 'sawtooth', 0.1], [2, 'triangle', 0.16]].map(([n, t, g]) => ({ n, o: osc(t, gain(g, w)) }));
    this.sani = gain(0, out); hluk(this.sf = filtr('bandpass', 1200, 0.7, this.sani));
    this.guma = gain(0, out); this.gf = filtr('bandpass', 1050, 7, this.guma); hluk(this.gf); this.gt = gain(0.16, this.guma); this.go = [osc('sawtooth', this.gt), osc('sawtooth', this.gt)];
    this.sterk = gain(0, out); hluk(filtr('lowpass', 420, 1, this.sterk));
    this.vitr = gain(0, out); hluk(this.vf = filtr('bandpass', 500, 0.5, this.vitr));
    // turbo: pískání kompresoru roste s plnicím tlakem, při ubrání plynu odfoukne ventil
    this.turbo = gain(0, out); this.to = osc('sine', this.turbo); this.to2 = osc('sine', gain(0.3, this.turbo)); this.tlak = 0;
  }
  aktualizuj(v, hraje) {
    if (!this.c) return;
    const t = this.c.currentTime, s = (p, h, k = 0.05) => p.setTargetAtTime(h, t, k), q = v.rpm / v.auto.omezovac;
    s(this.out.gain, this.zap && hraje ? 0.75 : 0, 0.12);
    const f = v.rpm / 60 * v.auto.valce / 2 * (v.auto.turbo ? 0.94 : 1), sek = v.omezeni && Math.sin(t * 95) > 0 ? 0.35 : 1;
    for (const o of this.o) s(o.o.frequency, f * o.n, 0.02);
    s(this.motor.gain, (0.12 + 0.2 * v.plyn + 0.1 * q) * sek, 0.02); s(this.mf.frequency, 350 + 2600 * q * (0.35 + 0.65 * v.plyn) + (v.auto.turbo ? 0 : 1400 * q * q), 0.04);
    s(this.sani.gain, 0.05 * v.plyn * q); s(this.sf.frequency, v.auto.turbo ? 2600 + 5200 * q : 700 + 1800 * q);
    const sm = Math.min(1, Math.max(...v.kola.map(k => k.mimo ? 0 : k.smyk)) * 1.3), mokro = v.pocasi.grip;
    s(this.guma.gain, sm * 0.5 * (mokro > 0.9 ? 1 : mokro > 0.6 ? 0.45 : 0.1)); s(this.gf.frequency, 880 + 280 * sm + v.rychlost * 4);
    this.go.forEach((o, i) => s(o.frequency, (430 + 120 * sm + v.rychlost * 2) * (1 + i * 0.028) * (1 + 0.012 * Math.sin(t * 23 + i)), 0.03));
    s(this.sterk.gain, (v.kola.some(k => k.mimo) ? 0.5 : mokro < 0.6 ? 0.14 : 0.03) * Math.min(1, v.rychlost / 15));
    s(this.vitr.gain, Math.min(0.28, (v.rychlost / 65) ** 2 * 0.28)); s(this.vf.frequency, 300 + v.rychlost * 14);
    if (v.auto.turbo) {
      const chce = v.plyn * Math.min(1, q * 1.6), pred = this.tlak;
      this.tlak += (chce - this.tlak) * (chce > this.tlak ? 0.035 : 0.18);
      s(this.turbo.gain, this.tlak * this.tlak * 0.05, 0.03); s(this.to.frequency, 2200 + 6800 * this.tlak, 0.05); s(this.to2.frequency, 4600 + 9000 * this.tlak, 0.05);
      if (pred > 0.55 && v.plyn < 0.15 && t - (this.odfuk || 0) > 0.8) { this.odfuk = t; this.psst(pred); }
    }
  }
  psst(sila) {
    const s = this.c.createBufferSource(), g = this.c.createGain(), f = this.c.createBiquadFilter(), t = this.c.currentTime;
    s.buffer = this.sum; f.type = 'bandpass'; f.Q.value = 0.9; f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(1100, t + 0.45);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16 * sila, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t, Math.random()); s.stop(t + 0.55);
  }
  naraz(sila) {
    if (!this.c || !this.zap) return;
    const s = this.c.createBufferSource(), g = this.c.createGain(), f = this.c.createBiquadFilter(), t = this.c.currentTime;
    s.buffer = this.sum; f.type = 'lowpass'; f.frequency.value = 500 + sila * 160; g.gain.setValueAtTime(Math.min(1, sila / 9), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t, Math.random()); s.stop(t + 0.4);
  }
  ton(f, d = 0.16) {
    if (!this.c || !this.zap) return;
    const o = this.c.createOscillator(), g = this.c.createGain(), t = this.c.currentTime; o.type = 'square'; o.frequency.value = f;
    g.gain.setValueAtTime(0.14, t); g.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(g); g.connect(this.c.destination); o.start(); o.stop(t + d);
  }
}
