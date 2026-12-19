// Krajina kolem trati: skutečný terén, lesy, paseky, sjezdovky, obce, potoky, mosty, svodidla, značení a Chata Na Mlýně.
import * as THREE from 'three';
import { KRAJNICE, TYPY, smooth } from './trat.js';

const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const sum = (x, y) => {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
};

// Barvy podle ročního období. Léto vychází z leteckých snímků, jen je živější.
const PALETY = {
  leto: {
    obloha: ['#2f7fd0', '#a9d3ee', '#d7e8ee'], mlha: '#bcd7e4', hustota: 0.00017, slunce: '#fff1d6', sila: 3.1, okoli: ['#bfdcff', '#4d6a35', 1.25], smer: [-0.55, 0.72, 0.42],
    les: '#274a22', louka: '#7fae3d', paseka: '#a98556', skala: '#7d776b', voda: '#3c7f95',
    smrk: ['#12281a', '#4f8040'], list: ['#36692a', '#7cab3d'], trava: ['#2c5119', '#6f9c35'], snih: 0, silnice: ['#6d6b66', 0.9], krajnice: '#9a9179',
  },
  podzim: {
    obloha: ['#71889c', '#b9c4c8', '#d9d4c6'], mlha: '#c4c8c4', hustota: 0.00034, slunce: '#ffdcae', sila: 2.4, okoli: ['#cfd8de', '#6a5a35', 2.0], smer: [-0.7, 0.45, 0.5],
    les: '#33452a', louka: '#a69a47', paseka: '#95633a', skala: '#716b61', voda: '#48646b',
    smrk: ['#1f4029', '#5e8f4e'], list: ['#c25a1c', '#efb02e'], trava: ['#5e5a28', '#c2ac55'], snih: 0, silnice: ['#3f4347', 0.28], krajnice: '#7c6f58',
  },
  zima: {
    obloha: ['#4f8fce', '#bcd9ee', '#eef3f6'], mlha: '#dbe7ef', hustota: 0.00026, slunce: '#fff0dc', sila: 2.7, okoli: ['#d4e6fb', '#b9c6d3', 1.35], smer: [-0.68, 0.48, 0.45],
    les: '#aebfc4', louka: '#f3f7fb', paseka: '#e3e6e6', skala: '#98a0a6', voda: '#a9c9d8',
    smrk: ['#16362a', '#e9f1f5'], list: ['#8b7a68', '#d9dde0'], snih: 1, silnice: ['#c9d2d9', 0.7], krajnice: '#eef3f7',
  },
};

const clamp01 = v => Math.min(1, Math.max(0, v));

const platno = (w, h, kresli) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  kresli(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
};

const znovu = async (f, n = 4) => { for (let i = 0; ; i++) { try { return await f(); } catch (e) { if (i >= n) throw e; await new Promise(r => setTimeout(r, 700 * (i + 1))); } } };   // zkusí znovu při výpadku sítě
export class Svet {
  constructor(trat, bin) {
    this.trat = trat;
    const { x0, z0, krok, nx, nz } = trat.data.teren;
    Object.assign(this, { x0, z0, krok, nx, nz });
    const [, , mW, mH] = trat.data.mapa || [x0, z0, 6144, 6144];
    this.mW = Math.floor(mW / 512) * 512; this.mH = Math.floor(mH / 512) * 512;       // velikost mapy (celé bloky 512 m)
    this.H = new Uint16Array(bin, 0, nx * nz);
    this.maska = new Uint8Array(bin, nx * nz * 2, nx * nz);
    this.scena = new THREE.Scene();
    this.bloky = [];
    this.mat = {};
    this.pod = new Map();
    for (let i = 0; i < trat.n; i += 2) {
      const k = Math.floor(trat.x[i] / 40) + ',' + Math.floor(trat.z[i] / 40);
      if (!this.pod.has(k)) this.pod.set(k, []);
      this.pod.get(k).push(i);
    }
  }

  mrizka(A, x, z) {
    const u = Math.min(this.nx - 1.001, Math.max(0, (x - this.x0) / this.krok)), v = Math.min(this.nz - 1.001, Math.max(0, (z - this.z0) / this.krok));
    const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, n = this.nx, k = j * n + i;
    return (A[k] * (1 - f) + A[k + 1] * f) * (1 - g) + (A[k + n] * (1 - f) + A[k + n + 1] * f) * g;
  }
  teren(x, z) { return this.mrizka(this.H, x, z) / 50 + 400; }
  les(x, z) { return this.mrizka(this.maska, x, z); }

  // Terén s vyříznutou silnicí: náspy a zářezy se plynule napojí na okolní svah.
  povrch(x, z) {
    const T = this.trat, ci = Math.floor(x / 40), cj = Math.floor(z / 40);
    let w = 0, h = 0, dm = 1e9, pul = 5, kraj = KRAJNICE, typ = 0, ib = 0;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) {
      const p = this.pod.get((ci + a) + ',' + (cj + b));
      if (p) for (const i of p) {
        const d2 = (T.x[i] - x) ** 2 + (T.z[i] - z) ** 2, q = 1 / ((d2 + 2) * (d2 + 2));
        w += q; h += q * T.y[i];
        if (d2 < dm) { dm = d2; pul = T.pul[i]; kraj = T.kraj[i]; typ = T.typ[i]; ib = i; }
      }
    }
    const zem = this.teren(x, z) + (sum(x / 9, z / 9) - 0.5) * 0.9;
    if (!w) return zem;
    const d = Math.sqrt(dm), rovina = pul + kraj + 3;
    const t = 1 - smooth(rovina, 38, d), z0 = zem + (h / w - 0.3 - zem) * t;
    if (typ === TYPY.most) {                                              // pod mostem zůstane koryto, kousek vedle už ne
      const k = 1 - smooth(pul + kraj + 1.5, pul + kraj + 4.5, d);
      return z0 + (Math.min(zem, h / w - 2.2) - z0) * k;
    }
    if (typ === TYPY.dvur) {                                              // za zdí parkoviště (vpravo) je koryto potoka až k opěrné zdi silnice
      const sd = (x - T.x[ib]) * T.tz[ib] - (z - T.z[ib]) * T.tx[ib], q = -sd - pul - kraj, qz = this.korytoSirka(ib);
      const k = smooth(-1.0, -0.7, q) * (1 - smooth(qz - 0.5, qz - 0.2, q));      // opěrná zeď silnice stojí v qz - 2
      if (k > 0) return z0 + (Math.min(z0, h / w - 2.95) - z0) * k;
    }
    return z0;
  }

  // Šířka koryta u chaty: od hrany parkoviště k opěrné zdi silnice za potokem (po pravé normále trati).
  korytoSirka(i) {
    this.qKoryto ??= new Map();
    if (this.qKoryto.has(i)) return this.qKoryto.get(i);
    const T = this.trat, d = T.data, e = T.pul[i] + T.kraj[i], ox = T.x[i], oz = T.z[i], rx = -T.tz[i], rz = T.tx[i];
    let best = 9.5;
    for (const c of d.cesty || []) {
      if (!c.p.some(([x, z]) => Math.hypot(x - ox, z - oz) < 60)) continue;
      for (let n = 0; n < c.p.length - 1; n++) {
        const [ax, az] = c.p[n], [bx, bz] = c.p[n + 1], sx = bx - ax, sz = bz - az, den = rx * sz - rz * sx;
        if (Math.abs(den) < 1e-6) continue;
        const t = ((ax - ox) * sz - (az - oz) * sx) / den, u = ((ax - ox) * rz - (az - oz) * rx) / den;
        if (t > e && t < e + 25 && u >= 0 && u <= 1) best = Math.min(best, t - c.w / 2 - 0.35 - e);
      }
    }
    best = Math.max(4, best); this.qKoryto.set(i, best);
    return best;
  }

  async postav(hlas) {
    const dal = async (t, p) => { hlas(t, p); await new Promise(r => setTimeout(r)); };
    await dal('Načítám letecké snímky', 0.4); await this.nactiOrto();
    await dal('Tvaruji Jeseníky', 0.45); this.postavTeren();
    await dal('Pokládám asfalt', 0.6); this.postavZakazy(); this.postavSilnici(); this.postavCesty(); this.postavReky(); this.postavMosty();
    await dal('Stavím svodidla a značky', 0.68); this.postavSvodidla(); this.postavZnaceni();
    await dal('Sázím smrky', 0.75); this.postavLes();
    await dal('Seju trávu', 0.85); this.postavTravu();
    await dal('Stavím obce a Chatu Na Mlýně', 0.9); this.postavBudovy(); this.postavChatu(); this.postavVleky(); this.postavOblohu();
  }

  // --- Terén -------------------------------------------------------------
  // Letecké snímky ČÚZK: přehled celé mapy + ostřejší bloky 512 m kolem silnice.
  async nactiOrto() {
    const info = await znovu(() => fetch('data/orto/bloky.json').then(r => { if (!r.ok) throw new Error('bloky.json ' + r.status); return r.json(); }));
    const L = new THREE.TextureLoader();
    const nac = f => znovu(() => L.loadAsync('data/orto/' + f)).then(t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = false; t.needsUpdate = true; return t; });
    this.orto = { prehled: { tex: await nac('prehled.jpg'), okno: info.prehled }, bloky: new Map() };
    // dlaždice, která se ani napodruhé nestáhne, se nahradí přehledovým snímkem (jen méně ostrý)
    await Promise.all(info.bloky.map(async b => { try { this.orto.bloky.set(b.bx + ',' + b.bz, { tex: await nac(`b_${b.bx}_${b.bz}.jpg`), okno: b.okno }); } catch (e) { console.warn('Letecký snímek se nenačetl:', b.bx, b.bz); } }));
  }

  postavTeren() {
    const u = this.uBarvy = {};
    for (const k of ['Les', 'Louka', 'Paseka', 'Skala', 'Voda']) u['u' + k] = { value: new THREE.Color() };
    u.uSezona = { value: new THREE.Vector3(1, 0, 0) };    // léto, podzim, zima
    const det = platno(256, 256, (c, w) => {
      const d = c.createImageData(w, w);
      for (let i = 0; i < w * w; i++) { const v = 150 + 105 * Math.random(); d.data.set([v, v, v, 255], i * 4); }
      c.putImageData(d, 0, 0);
    });
    det.wrapS = det.wrapT = THREE.RepeatWrapping; det.colorSpace = THREE.NoColorSpace;
    u.uDetail = { value: det };
    const terenMat = ({ tex, okno }) => {
      const mat = new THREE.MeshLambertMaterial();
      const vlastni = { uOrto: { value: tex }, uOkno: { value: new THREE.Vector4(okno[0], okno[1], 1 / okno[2], 1 / okno[3]) } };
      mat.customProgramCacheKey = () => 'teren-orto';
      mat.onBeforeCompile = s => {
        Object.assign(s.uniforms, u, vlastni);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aDruh; varying vec3 vDruh; varying vec3 vSvet;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDruh = aDruh; vSvet = position;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          varying vec3 vDruh; varying vec3 vSvet;
          uniform vec3 uLes, uLouka, uSkala, uSezona; uniform sampler2D uDetail, uOrto; uniform vec4 uOkno;`)
          .replace('#include <color_fragment>', `
          vec3 o = texture2D(uOrto, (vSvet.xz - uOkno.xy) * uOkno.zw).rgb;
          const vec3 LW = vec3(.2126, .7152, .0722);
          float l = dot(o, LW), mx = max(o.r, max(o.g, o.b)), sat = (mx - min(o.r, min(o.g, o.b))) / max(mx, 1e-3);
          // Jas a kresba ze snímku, odstín z palety ročního období (šedé cesty, skály a střechy zůstanou).
          vec3 cil = mix(uLes / dot(uLes, LW), uLouka / dot(uLouka, LW), smoothstep(.02, .09, l)) * l;
          o = mix(o, cil, .7 * smoothstep(.06, .22, sat)) * .9;
          float det = texture2D(uDetail, vSvet.xz * .21).g * .55 + texture2D(uDetail, vSvet.xz * .047).g * .45;
          o *= .8 + .3 * det;
          float les = smoothstep(.62, .9, vDruh.x), svah = smoothstep(.55, .95, vDruh.z);
          vec3 zima = mix(vec3(.9, .93, .97) * (.9 + .1 * det), uLes * (.4 + .3 * det) * (.4 + 6. * l), les * .8);
          zima = mix(zima, uSkala, svah * .5);
          diffuseColor.rgb = o * (uSezona.x + uSezona.y) + zima * uSezona.z;`);
      };
      return mat;
    };
    const osa = []; for (let i = 0; i < this.trat.n; i += 8) osa.push([this.trat.x[i], this.trat.z[i]]);
    this.vzdal = (x, z) => { let m = 1e12; for (const p of osa) { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < m) m = d; } return Math.sqrt(m); };
    const prehled = this.mat.teren = terenMat(this.orto.prehled);
    const V = 512, C = this.trat.data.chata ? this.chataRam().w(-4, 10) : null;
    for (let x = this.x0; x < this.x0 + this.mW; x += V) for (let z = this.z0; z < this.z0 + this.mH; z += V) {
      const b = this.orto.bloky.get(Math.round((x - this.x0) / V) + ',' + Math.round((z - this.z0) / V)), mat = b ? terenMat(b) : prehled;
      if (this.vzdal(x + V / 2, z + V / 2) > V * 0.71 + 110) { this.dlazdice(x, z, V, 16, false, mat); continue; }
      for (let a = 0; a < V; a += 128) for (let b = 0; b < V; b += 128) {
        const d = this.vzdal(x + a + 64, z + b + 64);
        // u chaty metrová mřížka: svislé zdi koryta potoka a parkoviště bez zubatých svahů
        const uChaty = C && Math.hypot(Math.max(x + a - C[0], 0, C[0] - x - a - 128), Math.max(z + b - C[1], 0, C[1] - z - b - 128)) < 45;
        this.dlazdice(x + a, z + b, 128, uChaty ? 1 : d < 150 ? 4 : 8, d < 150, mat);
      }
    }
  }

  dlazdice(x, z, vel, krok, blizko, mat = this.mat.teren) {
    const n = vel / krok + 1, m = n + 2, h = new Float32Array(m * m), f = blizko ? 'povrch' : 'teren';
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) h[j * m + i] = this[f](x + (i - 1) * krok, z + (j - 1) * krok);
    const P = [], N = [], D = [], I = [];
    const bod = (i, j, dolu) => {
      const k = (j + 1) * m + i + 1, px = x + i * krok, pz = z + j * krok;
      const nx = h[k - 1] - h[k + 1], nz = h[k - m] - h[k + m], l = Math.hypot(nx, 2 * krok, nz);
      P.push(px, h[k] - dolu, pz); N.push(nx / l, 2 * krok / l, nz / l);
      D.push(this.les(px, pz) / 255, sum(px / 37, pz / 37) * 0.6 + sum(px / 8, pz / 8) * 0.4, 1 - 2 * krok / l + 0.0);
    };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) bod(i, j, 0);
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; I.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    const lem = (seznam) => {          // svislý lem zakryje spáry mezi různě jemnými dlaždicemi
      const s = P.length / 3; seznam.forEach(([i, j]) => bod(i, j, krok * 1.2));
      for (let q = 0; q < seznam.length - 1; q++) { const a = seznam[q][1] * n + seznam[q][0], b = seznam[q + 1][1] * n + seznam[q + 1][0]; I.push(a, b, s + q, b, s + q + 1, s + q, a, s + q, b, b, s + q, s + q + 1); }
    };
    const r = [...Array(n).keys()];
    lem(r.map(i => [i, 0])); lem(r.map(i => [i, n - 1])); lem(r.map(j => [0, j])); lem(r.map(j => [n - 1, j]));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('aDruh', new THREE.Float32BufferAttribute(D, 3)); g.setIndex(I);
    const me = new THREE.Mesh(g, mat); me.receiveShadow = blizko; me.matrixAutoUpdate = false;
    this.scena.add(me);
  }

  // Pás podél silnice; profil = funkce(index) -> [[odsazení, výška, u], ...]
  pas(profil, mat, opak = 12, od = 0, po = this.trat.n) {
    const T = this.trat, P = [], U = [], I = []; let q = 0;
    for (let i = od; i < po; i++) {
      const r = profil(i); q = r.length;
      for (const [d, v, u] of r) { P.push(T.x[i] + T.tz[i] * d, T.y[i] + v, T.z[i] - T.tx[i] * d); U.push(u, i * T.krok / opak); }
      if (i > od) for (let k = 0; k < q - 1; k++) { const a = (i - od) * q + k, b = a - q; I.push(b, b + 1, a, b + 1, a + 1, a); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    g.setIndex(I); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; this.scena.add(m);
    return m;
  }

  postavSilnici() {
    const T = this.trat;
    const asfalt = platno(512, 1024, (c, w, h) => {
      c.fillStyle = '#c4c4c4'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 9; i++) { const v = 150 + Math.random() * 40, x = Math.random() * w, y = Math.random() * h; c.fillStyle = `rgba(${v},${v},${v},.55)`; c.fillRect(x, y, 40 + Math.random() * 180, 30 + Math.random() * 160); }   // záplaty
      for (let i = 0; i < 60000; i++) { const v = 90 + Math.random() * 165; c.fillStyle = `rgba(${v},${v},${v},.5)`; c.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
      for (let i = 0; i < 26000; i++) { const v = 140 + Math.random() * 115; c.fillStyle = `rgba(${v},${v},${v},.35)`; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
      for (const x of [0.17, 0.35, 0.65, 0.83]) {       // vyjeté koleje
        const g = c.createLinearGradient((x - 0.07) * w, 0, (x + 0.07) * w, 0);
        g.addColorStop(0, 'rgba(40,40,44,0)'); g.addColorStop(0.5, 'rgba(40,40,44,.22)'); g.addColorStop(1, 'rgba(40,40,44,0)');
        c.fillStyle = g; c.fillRect((x - 0.07) * w, 0, 0.14 * w, h);
      }
      c.strokeStyle = 'rgba(40,40,40,.35)'; c.lineWidth = 2;
      for (let i = 0; i < 5; i++) { c.beginPath(); let x = Math.random() * w, y = Math.random() * h; c.moveTo(x, y); for (let k = 0; k < 9; k++) c.lineTo(x += (Math.random() - 0.5) * 46, y += 14 + Math.random() * 20); c.stroke(); }
    });
    const cary = platno(512, 512, (c, w, h) => {
      c.fillStyle = '#fff'; c.fillRect(w * 0.035, 0, w * 0.02, h); c.fillRect(w * 0.945, 0, w * 0.02, h);
      c.fillRect(w * 0.492, 0, w * 0.016, h * 0.5);
    });
    for (const t of [asfalt, cary]) t.wrapT = THREE.RepeatWrapping;
    this.mat.silnice = new THREE.MeshStandardMaterial({ map: asfalt, bumpMap: asfalt, bumpScale: 0.5, side: THREE.DoubleSide });
    this.mat.cary = new THREE.MeshStandardMaterial({ map: cary, transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false, side: THREE.DoubleSide });
    // asfalt končí mostkem k chatě, dál je štěrkové parkoviště
    const most = T.data.body?.most, iDv = most ? Math.round((most[1] + T.start) / T.krok) : -1, kon = iDv > 0 ? iDv + 1 : T.n;
    this.pas(i => [[-T.pul[i], 0, 0], [0, 0.04, 0.5], [T.pul[i], 0, 1]], this.mat.silnice, 14, 0, kon);
    // čáry jen na I/44, silnice 450 je bez vodorovného značení
    const iDom = T.data.body ? Math.round((T.data.body.domasov + T.start) / T.krok) + 8 : T.n;
    this.pas(i => [[-T.pul[i], 0.012, 0], [0, 0.052, 0.5], [T.pul[i], 0.012, 1]], this.mat.cary, 12, 0, iDom);
    const sterk = platno(128, 128, (c, w) => {
      c.fillStyle = '#bbb'; c.fillRect(0, 0, w, w);
      for (let i = 0; i < 2600; i++) { const v = 120 + Math.random() * 135; c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(Math.random() * w, Math.random() * w, 3, 2); }
    });
    sterk.wrapS = sterk.wrapT = THREE.RepeatWrapping;
    this.mat.krajnice = new THREE.MeshLambertMaterial({ map: sterk, side: THREE.DoubleSide });
    for (const s of [1, -1]) this.pas(i => {
      const p = T.pul[i], k = T.kraj[i], most = T.typ[i] === TYPY.most, r = most ? [[p * s, -0.005, 0], [(p + k + 0.3) * s, -0.01, 0.6], [(p + k + 0.32) * s, -0.9, 0.8]] : [[p * s, -0.005, 0], [(p + k + 0.6) * s, -0.06, 0.7], [(p + k + 2.4) * s, -0.7, 1.5]];
      return s > 0 ? r : r.reverse();
    }, this.mat.krajnice, 3, 0, kon);
    // štěrk parkoviště: od zdi nad potokem (vpravo) až pod dům (vlevo)
    const strk = platno(256, 256, (c, w) => {
      c.fillStyle = '#a19d95'; c.fillRect(0, 0, w, w);
      for (let i = 0; i < 9000; i++) { const v = 105 + Math.random() * 120, t = Math.random() * 16 - 8, r = 1 + Math.random() * 2.6; c.fillStyle = `rgb(${v + t},${v},${v - t * 0.6})`; c.beginPath(); c.ellipse(Math.random() * w, Math.random() * w, r, r * (0.6 + Math.random() * 0.4), Math.random() * 3, 0, 7); c.fill(); }
      for (let i = 0; i < 2500; i++) { c.fillStyle = 'rgba(40,38,35,.35)'; c.fillRect(Math.random() * w, Math.random() * w, 1.5, 1.5); }
    });
    strk.wrapS = strk.wrapT = THREE.RepeatWrapping;
    this.mat.parkoviste = new THREE.MeshLambertMaterial({ map: strk, bumpMap: strk, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    if (iDv > 0) this.pas(i => { const e = T.pul[i] + T.kraj[i]; return [[-e, 0, 0], [0, 0.03, e / 2.5], [e + 0.6, 0, (2 * e + 0.6) / 2.5], [e + 3, -0.25, (2 * e + 3) / 2.5]]; }, this.mat.parkoviste, 2.5, iDv, T.n);
  }

  // Úseky trati daných typů jako dvojice indexů [od, po).
  useky(typy) {
    const T = this.trat, o = []; let a = -1;
    for (let i = 0; i <= T.n; i++) { const je = i < T.n && typy.includes(T.typ[i]); if (je && a < 0) a = i; if (!je && a >= 0) { o.push([a, i]); a = -1; } }
    return o;
  }

  postavSvodidla() {
    const T = this.trat;
    const kov = this.mat.kov = new THREE.MeshStandardMaterial({ color: '#b9c0c4', metalness: 0.75, roughness: 0.42, side: THREE.DoubleSide });
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), J = new THREE.Vector3(1, 1, 1), V = new THREE.Vector3();
    const sl = [], sb = [];
    // Svodidla jen v horských úsecích
    for (const [od, po] of this.useky([TYPY.hory])) {
      if (po - od < 3) continue;
      for (const s of [1, -1]) {
        const m = this.pas(i => { const d = T.pul[i] + T.kraj[i] + 0.1; return [[d, 0.42], [d - 0.06, 0.5], [d, 0.58], [d - 0.06, 0.68], [d, 0.76]].map(([a, v]) => [a * s, v, 0]); }, kov, 12, od, po);
        m.castShadow = true;
      }
      for (let i = od; i < po; i += 2) for (const s of [1, -1]) {
        const d = (T.pul[i] + T.kraj[i] + 0.2) * s;
        M.compose(V.set(T.x[i] + T.tz[i] * d, T.y[i] + 0.24, T.z[i] - T.tx[i] * d), Q.setFromAxisAngle(Y, Math.atan2(T.tx[i], T.tz[i])), J); sl.push(M.clone());
      }
    }
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 1, 0.14), kov, Math.max(1, sl.length)); sl.forEach((m, k) => im.setMatrixAt(k, m)); im.count = sl.length; im.frustumCulled = false; this.scena.add(im);
    // V obcích jen směrové sloupky: bílé, nahoře černý pruh s odrazkou
    for (const [od, po] of this.useky([TYPY.obec])) for (let i = od + 4; i < po - 4; i += 25) for (const s of [1, -1]) {
      const d = (T.pul[i] + 1.1) * s, x = T.x[i] + T.tz[i] * d, z = T.z[i] - T.tx[i] * d;
      if (!this.volno(x, z)) continue;
      M.compose(V.set(x, this.povrch(x, z) + 0.5, z), Q.setFromAxisAngle(Y, Math.atan2(T.tx[i], T.tz[i]) + (s > 0 ? Math.PI : 0)), J); sb.push(M.clone());
    }
    const tex = platno(32, 128, c => { c.fillStyle = '#f4f4f0'; c.fillRect(0, 0, 32, 128); c.fillStyle = '#1b1b1b'; c.fillRect(0, 0, 32, 30); c.fillStyle = '#ff7a12'; c.fillRect(9, 7, 14, 16); });
    const sm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 1.0, 0.12), new THREE.MeshLambertMaterial({ map: tex }), Math.max(1, sb.length));
    sb.forEach((m, k) => sm.setMatrixAt(k, m)); sm.count = sb.length; sm.frustumCulled = false; this.scena.add(sm);
  }

  // --- Místa bez stromů a trávy: budovy, cesty, potoky, parkoviště, okolí chaty ---------
  postavZakazy() {
    const Z = this.zakaz = new Set(), d = this.trat.data;
    const blizko = (x, z) => { const ci = Math.floor(x / 40), cj = Math.floor(z / 40); for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) if (this.pod.has((ci + a) + ',' + (cj + b))) return true; return false; };
    const bod = (x, z) => Z.add(Math.floor(x / 3) * 100003 + Math.floor(z / 3));
    const pas = (p, w) => {
      for (let n = 0; n < p.length - 1; n++) {
        const [ax, az] = p[n], [bx, bz] = p[n + 1]; if (!blizko(ax, az) && !blizko(bx, bz)) continue;
        const L = Math.hypot(bx - ax, bz - az) || 1;
        for (let s = 0; s <= L; s += 1.5) { const x = ax + (bx - ax) * s / L, z = az + (bz - az) * s / L; for (let a = -w; a <= w; a += 1.5) for (let b = -w; b <= w; b += 1.5) bod(x + a, z + b); }
      }
    };
    const plocha = (q, o) => {
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of q) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      if (!blizko((x0 + x1) / 2, (z0 + z1) / 2)) return;
      for (let x = x0 - o; x <= x1 + o; x += 1.5) for (let z = z0 - o; z <= z1 + o; z += 1.5) bod(x, z);
    };
    for (const b of d.budovy || []) plocha(b.p, 2.5);
    for (const c of d.cesty || []) pas(c.p, c.w / 2 + 1.2);
    for (const r of d.reky || []) pas(r.p, r.w / 2 + 0.8);
    for (const p of d.parkoviste || []) plocha(p, 1);
    if (d.chata) plocha(this.chataPlocha(), 2);
  }
  volno(x, z) { return !this.zakaz?.has(Math.floor(x / 3) * 100003 + Math.floor(z / 3)); }

  // Pás po terénu podél lomené čáry (vedlejší cesty, potoky).
  pruh(p0, w, mat, vyska, opak = 6) {
    const p = [p0[0]];
    for (let n = 1; n < p0.length; n++) { const a = p0[n - 1], b = p0[n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(L / 3)); for (let q = 1; q <= k; q++) p.push([a[0] + (b[0] - a[0]) * q / k, a[1] + (b[1] - a[1]) * q / k]); }
    const P = [], U = [], I = []; let s = 0;
    for (let n = 0; n < p.length; n++) {
      const a = p[Math.max(0, n - 1)], b = p[Math.min(p.length - 1, n + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, ox = -dz / l * w / 2, oz = dx / l * w / 2;
      if (n) s += Math.hypot(p[n][0] - p[n - 1][0], p[n][1] - p[n - 1][1]);
      for (const [k, u] of [[-1, 0], [0, 0.5], [1, 1]]) { const x = p[n][0] + ox * k, z = p[n][1] + oz * k; P.push(x, this.povrch(x, z) + vyska, z); U.push(u, s / opak); }
      if (n) { const q = n * 3; I.push(q - 3, q - 2, q, q - 2, q + 1, q, q - 2, q - 1, q + 1, q - 1, q + 2, q + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; this.scena.add(m);
    return m;
  }

  // Plocha po terénu (parkoviště, nádvoří): trojúhelníky se dělí, dokud mají hranu přes 3 m.
  plocha(q, mat, vyska) {
    const v = q.map(([x, z]) => new THREE.Vector2(x, z)), tri = THREE.ShapeUtils.triangulateShape(v, []), P = [], U = [];
    const del = (a, b, c, n) => {
      const L = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
      if (L > 3 && n < 8) { const ab = a.clone().lerp(b, 0.5), bc = b.clone().lerp(c, 0.5), ca = c.clone().lerp(a, 0.5); del(a, ab, ca, n + 1); del(ab, b, bc, n + 1); del(ca, bc, c, n + 1); del(ab, bc, ca, n + 1); return; }
      for (const t of [a, b, c]) { P.push(t.x, this.povrch(t.x, t.y) + vyska, t.y); U.push(t.x / 6, t.y / 6); }
    };
    for (const [a, b, c] of tri) del(v[a], v[b], v[c], 0);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; this.scena.add(m);
    return m;
  }

  // Vedlejší silnice, polní cesty a parkoviště kolem trati.
  postavCesty() {
    const d = this.trat.data, m = this.mat;
    m.cesta = new THREE.MeshStandardMaterial({ map: m.silnice.map, roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    m.polni = new THREE.MeshLambertMaterial({ map: m.krajnice.map, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    for (const c of d.cesty || []) this.pruh(c.p, c.w, c.t ? m.polni : m.cesta, 0.1, c.t ? 3 : 7);
    for (const p of d.parkoviste || []) this.plocha(p, m.cesta, 0.12);
  }

  // Potoky a řeka Bělá: tekoucí hladina. Rybníky a nádrže jako rovné plochy.
  postavReky() {
    const d = this.trat.data;
    const vlny = platno(128, 128, (c, w) => { const im = c.createImageData(w, w); for (let i = 0; i < w * w; i++) { const x = i % w, y = i / w | 0, v = 128 + 60 * Math.sin(x * 0.29 + Math.sin(y * 0.11) * 2) * Math.sin(y * 0.19) + 30 * Math.random(); im.data.set([v, v, v, 255], i * 4); } c.putImageData(im, 0, 0); });
    vlny.wrapS = vlny.wrapT = THREE.RepeatWrapping; vlny.colorSpace = THREE.NoColorSpace;
    const mat = this.mat.voda = new THREE.MeshStandardMaterial({ color: '#3c7f95', roughness: 0.12, metalness: 0.1, bumpMap: vlny, bumpScale: 0.6, transparent: true, opacity: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    // u parkoviště chaty teče potok vlastním korytem pod zdí (postavChatu), OSM linii tam vynech
    const R = d.chata ? this.chataRam() : null;
    const venku = ([x, z]) => { if (!R) return true; const a = (x - R.A[0]) * R.u[0] + (z - R.A[1]) * R.u[1], b = (x - R.A[0]) * R.v[0] + (z - R.A[1]) * R.v[1]; return !(a > -26 && a < 6 && b > -2 && b < 35); };
    for (const r of d.reky || []) {
      if (!r.p.some(([x, z]) => this.vzdal(x, z) < 600)) continue;
      const kresli = p => this.pruh(p, r.w, mat, r.w > 3 ? 0.12 : 0.08, r.w * 1.5);
      if (!R || !r.p.some(([x, z]) => Math.hypot(x - R.A[0], z - R.A[1]) < 150)) { kresli(r.p); continue; }
      const husto = [r.p[0]]; for (let n = 1; n < r.p.length; n++) { const [ax, az] = r.p[n - 1], [bx, bz] = r.p[n], k = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5)); for (let q = 1; q <= k; q++) husto.push([ax + (bx - ax) * q / k, az + (bz - az) * q / k]); }
      let beh = []; for (const p of husto) { if (venku(p)) beh.push(p); else { if (beh.length > 1) kresli(beh); beh = []; } }
      if (beh.length > 1) kresli(beh);
    }
    for (const q of d.voda || []) {
      if (!q.some(([x, z]) => this.vzdal(x, z) < 2500)) continue;
      const y = Math.min(...q.map(([x, z]) => this.teren(x, z))) + 0.25, tvar = new THREE.Shape(q.map(([x, z]) => new THREE.Vector2(x, -z)));
      const g = new THREE.ShapeGeometry(tvar); g.rotateX(-Math.PI / 2); g.translate(0, y, 0);
      this.scena.add(new THREE.Mesh(g, mat));
    }
  }

  // Zábradlí mostů: ocelové na silnici, dřevěné na mostku k chatě. Pod mostovkou nosník.
  zabradli(drevo) {
    return platno(128, 256, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      c.fillStyle = drevo ? '#b48a58' : '#9aa3a8';                                                                                // mostek k chatě: nové světlé dřevo
      for (const u of drevo ? [0.02, 0.45, 0.93] : [0.03, 0.5, 0.94]) c.fillRect(u * w, 0, w * (drevo ? 0.07 : 0.05), h);       // podélná madla
      for (let v = 0; v < h; v += drevo ? 64 : 32) c.fillRect(0, v, w, drevo ? 12 : 5);                                          // sloupky
    });
  }
  postavMosty() {
    const T = this.trat, d = T.data, chataS = d.body?.most?.[0] ?? 1e9;
    const beton = new THREE.MeshLambertMaterial({ color: '#9c9c96', side: THREE.DoubleSide });
    const drevo = new THREE.MeshLambertMaterial({ color: '#8f6a44', side: THREE.DoubleSide });
    const zab = [false, true].map(dr => { const t = this.zabradli(dr); t.wrapT = THREE.RepeatWrapping; return new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide }); });
    const fosny = platno(64, 256, c => { c.fillStyle = '#4a4036'; c.fillRect(0, 0, 64, 256); for (let y = 0; y < 256; y += 16) { const v = 150 + Math.random() * 35; c.fillStyle = `rgb(${v},${v * 0.8},${v * 0.58})`; c.fillRect(0, y + 1, 64, 14); } });      // fošny napříč mostkem
    fosny.wrapT = THREE.RepeatWrapping;
    const podlaha = new THREE.MeshLambertMaterial({ map: fosny, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide });
    for (const [s0, s1] of d.mosty || []) {
      const k = s0 >= chataS - 3, od = Math.max(0, Math.round((s0 + T.start) / T.krok) - 2), po = Math.min(T.n, Math.round((s1 + T.start) / T.krok) + 3);
      for (const s of [1, -1]) {
        this.pas(i => { const e = T.pul[i] + T.kraj[i] + 0.25; return s > 0 ? [[e, 0.02, 0], [e, k ? 1.05 : 1.1, 1]] : [[-e, k ? 1.05 : 1.1, 1], [-e, 0.02, 0]]; }, zab[k ? 1 : 0], k ? 1.5 : 1.2, od, po);
        if (!k) this.pas(i => { const e = T.pul[i] + T.kraj[i] + 0.32; return [[(e - 0.45) * s, 0, 0], [(e - 0.45) * s, 0.22, 0.5], [e * s, 0.22, 1]]; }, beton, 4, od, po);   // obrubník
      }
      this.pas(i => { const e = T.pul[i] + T.kraj[i] + 0.32; return [[-e, k ? -0.45 : -0.9, 0], [e, k ? -0.45 : -0.9, 1]]; }, k ? drevo : beton, 4, od, po);
      if (k) this.pas(i => [[-T.pul[i] - T.kraj[i], 0.03, 0], [T.pul[i] + T.kraj[i], 0.03, 1]], podlaha, 4, od + 1, po - 1);
    }
  }

  // Deska se zadaným obrázkem vedle silnice, čelem k přijíždějícímu autu.
  tabule(s, d, w, h, vyska, tex, uhel = 0) {
    const p = this.trat.bod(s, d), g = new THREE.Group();
    const deska = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex }));
    const zada = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ color: '#8c9297' }));
    deska.position.y = zada.position.y = vyska + h / 2; zada.rotation.y = Math.PI; zada.position.z = -0.02;
    g.add(deska, zada);
    for (const x of w > 1.6 ? [-w * 0.35, w * 0.35] : [0]) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, vyska + h + 0.8, 6), zada.material); t.position.set(x, (vyska + h) / 2 - 0.4, -0.06); g.add(t);
    }
    g.position.set(p.x, p.y, p.z); g.rotation.y = p.smer + Math.PI + uhel;
    this.scena.add(g);
  }

  postavZnaceni() {
    const T = this.trat, F = '"Saira Condensed","Arial Narrow",Arial,sans-serif';
    const text = (w, h, poz, barva, radky, ram) => platno(w, h, c => {
      c.fillStyle = poz; c.fillRect(0, 0, w, h);
      if (ram) { c.strokeStyle = ram; c.lineWidth = h * 0.05; c.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h * 0.9); }
      c.fillStyle = barva; c.textAlign = 'center'; c.textBaseline = 'middle';
      radky.forEach(([t, v, y]) => { c.font = `700 ${v}px ${F}`; c.fillText(t, w / 2, y, w * 0.92); });
    });
    this.text = text;
    const strana = s => -(T.bod(s).pul + T.bod(s).kraj + 0.8);
    // Vodicí tabule v serpentinách
    const sip = smer => platno(128, 128, c => {
      c.fillStyle = '#fff'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#d3202a';
      c.beginPath();
      for (const [x, y] of smer > 0 ? [[96, 0], [32, 64], [96, 128], [128, 128], [64, 64], [128, 0]] : [[32, 0], [96, 64], [32, 128], [0, 128], [64, 64], [0, 0]]) c.lineTo(x, y);
      c.fill();
    });
    const vlevo = sip(1), vpravo = sip(-1), konec = T.cile.at(-1).s;
    // Šipky na vnější straně zatáčky pro oba směry (obrácená jízda od Mlýna nebo ze sedla dolů)
    const tabuleOdbocky = (s, n, nZpet = n) => {
      const leva = T.bod(s).k > 0, st = leva ? -1 : 1;
      for (let a = -24; a <= 24; a += 8) {
        const e = T.bod(s + a).pul + T.bod(s + a).kraj + 0.8;
        this.tabule(s + a, st * e, 1.1, 1.1, 0.95, leva ? vlevo : vpravo, st * 0.35);
        this.tabule(s + a, st * (e + 0.12), 1.1, 1.1, 0.95, leva ? vpravo : vlevo, Math.PI - st * 0.35);
      }
      const zluta = t => text(512, 256, '#f2c230', '#171717', [[t, 92, 132]], '#171717');
      if (n) this.tabule(s - 75, strana(s - 75), 1.7, 0.85, 1.5, zluta(n));
      if (nZpet) this.tabule(s + 75, -strana(s + 75), 1.7, 0.85, 1.5, zluta(nZpet), Math.PI);
    };
    T.data.serpentiny.forEach(([s], n) => tabuleOdbocky(s, `${n + 1}. serpentina`));
    if (T.data.body?.domasov) tabuleOdbocky(T.data.body.domasov, 'Odbočka Domašov', 'Červenohorské sedlo');
    for (let k = 1; k * 1000 < konec - 150; k++) this.tabule(k * 1000, strana(k * 1000), 0.9, 1.1, 1.1,
      text(256, 312, '#0f6b3a', '#fff', [[`${k} km`, 110, 108], [`${Math.round(T.bod(k * 1000).y)} m`, 78, 222]], '#fff'));
    // Tabule obcí (začátek a konec); úseky kousek od sebe se slučují
    const runy = []; let a = null;
    for (let i = 0; i <= T.n; i++) { const o = i < T.n && (T.typ[i] === TYPY.obec || (T.typ[i] === TYPY.most && a !== null)); if (o && a === null) a = i; if (!o && a !== null) { runy.push([a, i]); a = null; } }
    const obce = []; for (const o of runy) { if (obce.length && (o[0] - obce.at(-1)[1]) * T.krok < 400) obce.at(-1)[1] = o[1]; else obce.push([...o]); }
    for (const [od, po] of obce) {
      const s0 = od * T.krok - T.start + 3, s1 = po * T.krok - T.start - 3; if (s1 - s0 < 150) continue;
      const cast = s0 < (T.data.body?.domasov ?? 0) - 1500 ? 'Filipovice' : 'Domašov', radky = [['Bělá pod Pradědem', 76, 120], [cast, 64, 222]];
      this.tabule(s0, strana(s0), 1.5, 0.95, 1.2, text(512, 324, '#fff', '#111', radky, '#111'));
      const kon = text(512, 324, '#fff', '#111', radky, '#111'), c = kon.image.getContext('2d');
      c.strokeStyle = '#c8102e'; c.lineWidth = 26; c.beginPath(); c.moveTo(30, 300); c.lineTo(482, 24); c.stroke(); kon.needsUpdate = true;
      this.tabule(s1, strana(s1), 1.5, 0.95, 1.2, kon);
    }
    // Startovní a cílové brány
    const brana = (s, barva, t, pod, o = {}) => {
      const p = T.bod(s), g = new THREE.Group(), w = o.w ?? p.pul * 2 + 5, k = o.vys ?? 1, tl = o.tl ?? 0.7;
      const mat = new THREE.MeshStandardMaterial({ color: barva, roughness: 0.6 });
      for (const x of [-w / 2, w / 2]) { const n = new THREE.Mesh(new THREE.BoxGeometry(tl, 7.2 * k, tl), mat); n.position.set(x, 3.1 * k, 0); n.castShadow = true; g.add(n); }
      const tex = text(2048, 256, barva, '#fff', [[t, 150, 104], [pod, 58, 212]]);
      const n = new THREE.Mesh(new THREE.BoxGeometry(w + tl, 2 * k, 0.6 * k), [mat, mat, mat, mat, new THREE.MeshLambertMaterial({ map: tex }), new THREE.MeshLambertMaterial({ map: tex })]);
      n.position.y = 6.2 * k; n.castShadow = true; g.add(n);
      const sach = platno(512, 64, c => { for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? '#111' : '#fff'; c.fillRect(i * 32, j * 32, 32, 32); } });
      const cara = new THREE.Mesh(new THREE.PlaneGeometry(o.cara ?? p.pul * 2, 1.2), new THREE.MeshLambertMaterial({ map: sach, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
      cara.rotation.x = -Math.PI / 2; cara.position.y = 0.06; g.add(cara);
      g.position.set(p.x, p.y, p.z); g.rotation.y = p.smer; this.scena.add(g);
      return g;
    };
    // Brány pro všechna místa startu a cíle; viditelné jsou jen ty zvolené trasy (nastavTrasu).
    const M = T.mista, sedlo = M.sedlo.cil, ZEL = '#0f6b3a', CER = '#c81e2b';
    const vyska = s => `${Math.round(T.bod(s).y)} m n. m.`;
    const uzka = s => { const p = T.bod(s), e = p.pul + p.kraj; return { w: 2 * e - 0.15, vys: 0.72, tl: 0.32, cara: 2 * e }; };   // parkoviště mezi zdí a domem
    this.brany = {
      'start-kouty': brana(4, ZEL, 'START', 'Kouty nad Desnou  605 m n. m.'),
      'cil-kouty': brana(M.kouty.cil, CER, 'CÍL', 'Kouty nad Desnou  ' + vyska(M.kouty.cil)),
      'start-sedlo': brana(sedlo, ZEL, 'START', 'Červenohorské sedlo  1013 m n. m.'),
      'cil-sedlo': brana(sedlo, CER, 'CÍL', 'Červenohorské sedlo  1013 m n. m.'),
    };
    if (M.mlyn) {
      Object.assign(this.brany, {
        'mezi-sedlo': brana(sedlo, '#1d4f91', 'ČERVENOHORSKÉ SEDLO', '1013 m n. m.  ·  mezičas'),
        'start-mlyn': brana(M.mlyn.start, ZEL, 'START', 'Chata Na Mlýně  ' + vyska(M.mlyn.start), uzka(M.mlyn.start)),
        'cil-mlyn': brana(M.mlyn.cil, CER, 'CÍL', 'Chata Na Mlýně  ' + vyska(M.mlyn.cil), uzka(M.mlyn.cil)),
      });
      this.tabule(M.mlyn.cil - 150, strana(M.mlyn.cil - 150), 2.4, 1.2, 1.2, text(768, 384, '#5b3a22', '#f3e6cf', [['Chata Na Mlýně', 104, 150], ['150 m  ⟶  přes mostek vlevo', 52, 278]], '#f3e6cf'));
    }
    this.tabule(sedlo + 26, -(T.bod(sedlo + 26).pul + KRAJNICE + 2.5), 5.2, 1.7, 1.4, text(1024, 336, '#fff', '#14532d', [['Červenohorské sedlo', 124, 118], ['1013 m n. m.', 112, 244]], '#14532d'));
    this.nastavTrasu('kouty', T.cil.id);
  }

  // Ukáže startovní a cílovou bránu zvolené trasy, na sedle mezičas, když se přes něj jen projíždí.
  nastavTrasu(od, kam) {
    const vid = new Set([`start-${od}`, `cil-${kam}`]);
    if (od !== 'sedlo' && kam !== 'sedlo' && od !== kam) vid.add('mezi-sedlo');
    for (const [k, g] of Object.entries(this.brany || {})) g.visible = vid.has(k);
  }

  // --- Chata Na Mlýně ---------------------------------------------------------------
  // Lokální osy z půdorysu OSM: počátek v rohu A, u podél dlouhé hrany AB (k východu), v kolmo (k jihu).
  chataRam() {
    const q = this.trat.data.chata.p, A = q[0], B = q[1], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], v = [-u[1], u[0]];
    return { A, u, v, w: (a, b) => [A[0] + u[0] * a + v[0] * b, A[1] + u[1] * a + v[1] * b], uhel: Math.atan2(-u[1], u[0]) };
  }
  chataPlocha() { const R = this.chataRam(); return [[-3, -26], [22, -26], [22, 38], [-3, 38]].map(([a, b]) => R.w(a, b)); }

  // Chalupa podle fotek z parkoviště: bílý dům se štítem k potoku (lámaná střecha, hnědý
  // prkenný štít s valbičkou, cedule CHATA NA MLÝNĚ, číslo 58), vpravo roubené křídlo s valbou,
  // vlevo přístřešek a tmavá dřevěná stodola s fotovoltaikou. Před domem prázdné štěrkové
  // parkoviště nad kamennou zdí u potoka, vpravo plot, skleník, kontejner a dětský domek.
  // Lokální souřadnice: a = osa u (od potoka k lesu), b = osa v (podél parkoviště), y nahoru.
  postavChatu() {
    const d = this.trat.data; if (!d.chata) return;
    const T = this.trat, R = this.chataRam(), g = new THREE.Group(), most = d.body.most;
    const zaklad = T.bod(most[1] + 12).y + 0.03;
    g.position.set(R.A[0], zaklad, R.A[1]); g.rotation.y = R.uhel;
    const PX = 80, F = '"Saira Condensed","Arial Narrow",Arial,sans-serif', nah = Math.random;

    // --- kreslení textur ---
    const sum2 = (c, w, h, zaklad, n, a, b) => { c.fillStyle = zaklad; c.fillRect(0, 0, w, h); for (let i = 0; i < n; i++) { const v = a + nah() * (b - a); c.fillStyle = `rgba(${v},${v},${v - 5},.3)`; c.fillRect(nah() * w, nah() * h, 2, 2); } };
    const omitka = (c, w, h) => sum2(c, w, h, '#f4f2ec', w * h / 50, 200, 250);
    const sokl = (c, w, y0, h) => {          // kamenná podezdívka
      c.fillStyle = '#3f3e3b'; c.fillRect(0, y0, w, h);
      for (let y = y0; y < y0 + h; y += 10) for (let x = -nah() * 20; x < w; x += 16 + nah() * 16) { const v = 70 + nah() * 55; c.fillStyle = `rgb(${v},${v - 1},${v - 5})`; c.fillRect(x + 1, y + 1, 13 + nah() * 12, 8); }
    };
    const okno = (c, x, y, w, h, o = {}) => {     // x, y = levý horní roh skla v px
      const r = o.ram ?? '#5b3519';
      c.fillStyle = o.osteni ?? r; c.fillRect(x - 7, y - 7, w + 14, h + 14);
      c.fillStyle = '#28323b'; c.fillRect(x, y, w, h);
      const gr = c.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, 'rgba(255,255,255,.2)'); gr.addColorStop(0.55, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(x, y, w, h);
      if (o.zaclony !== false) { c.fillStyle = 'rgba(238,237,232,.9)'; c.fillRect(x + 2, y + h * 0.42, w - 4, h * 0.58 - 2); c.fillStyle = 'rgba(190,190,186,.6)'; for (let i = 3; i < w - 3; i += 5) c.fillRect(x + i, y + h * 0.42, 1.5, h * 0.58 - 2); }
      c.fillStyle = r; c.fillRect(x + w / 2 - 3, y, 6, h); c.fillRect(x, y + h * 0.38, w, 5);
      if (o.truhlik) {
        c.fillStyle = '#3d2716'; c.fillRect(x - 5, y + h - 2, w + 10, 13);
        for (let i = 0; i < 70; i++) { c.fillStyle = nah() < 0.42 ? (nah() < 0.5 ? '#2f6a2b' : '#3f8236') : (nah() < 0.5 ? '#d7192c' : '#ef3a4c'); c.beginPath(); c.arc(x - 2 + nah() * (w + 4), y + h - 4 - nah() * 9, 2.5 + nah() * 3, 0, 7); c.fill(); }
      }
    };
    const lampa = (c, x, y) => {
      c.fillStyle = '#161616'; c.fillRect(x - 1.5, y - 16, 3, 9); c.fillRect(x - 6, y - 9, 12, 3);
      c.beginPath(); c.moveTo(x - 7, y - 6); c.lineTo(x + 7, y - 6); c.lineTo(x + 5, y + 10); c.lineTo(x - 5, y + 10); c.fill();
      c.fillStyle = '#d8cf9e'; c.fillRect(x - 3.5, y - 3, 7, 10); c.fillStyle = '#161616'; c.fillRect(x - 0.6, y - 3, 1.2, 10);
    };
    const prkna = (c, x0, y0, w, h, [r, gg, b], s = 13) => {     // svislá prkna
      for (let x = x0; x < x0 + w; x += s) { const k = 0.85 + nah() * 0.3; c.fillStyle = `rgb(${r * k | 0},${gg * k | 0},${b * k | 0})`; c.fillRect(x, y0, s - 1, h); c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(x + s - 1, y0, 1, h); }
    };
    const klady = (c, w, y0, y1) => {             // roubení: medové trámy, bílé spáry
      for (let y = y1; y > y0; y -= 24) {
        const gr = c.createLinearGradient(0, y - 24, 0, y); gr.addColorStop(0, '#8f5524'); gr.addColorStop(0.3, '#c98a45'); gr.addColorStop(0.7, '#bf7f3b'); gr.addColorStop(1, '#7d4a1f');
        c.fillStyle = gr; c.fillRect(0, y - 24, w, 20);
        c.fillStyle = 'rgba(90,50,20,.25)'; for (let i = 0; i < w / 12; i++) c.fillRect(nah() * w, y - 22 + nah() * 16, 10 + nah() * 50, 1);
        c.fillStyle = '#ece6d8'; c.fillRect(0, y - 4, w, 4);
      }
    };
    const okraj = t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };

    // průčelí hlavního domu (9,6 × 8,5 m); vzadu stejný štít bez cedule
    const stitTex = predni => platno(768, 680, (c, w, h) => {
      const py = Y => (8.5 - Y) * PX, px = b => b * PX;
      omitka(c, w, h);
      prkna(c, 0, 0, w, py(6.0), [96, 56, 33]);
      c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(0, py(6.0) - 3, w, 3);
      for (const b of [4.05, 5.55]) okno(c, px(b) - 22, py(7.55), 44, 62, { ram: '#3a2213', zaclony: predni });
      for (const b of [1.9, 4.8, 7.7]) okno(c, px(b) - 38, py(2.2), 76, 92, { truhlik: predni });
      for (const b of [2.35, 7.25]) okno(c, px(b) - 32, py(5.0), 64, 82, { truhlik: false });
      sokl(c, w, py(0.45), h - py(0.45));
      if (!predni) return;
      for (const b of [0.85, 2.85, 4.8, 6.75, 8.75]) lampa(c, px(b), py(2.72));
      c.fillStyle = '#1c1c1c'; c.font = `700 24px ${F}`; c.textAlign = 'center'; c.fillText('58', px(0.42), py(2.45));
      // vyřezávaná cedule CHATA NA MLÝNĚ s erbem a růžicí
      const cx = px(4.8), cy = py(4.55), sw = 2.35 * PX, sh = 0.8 * PX;
      c.fillStyle = '#4a2a14'; c.beginPath(); c.ellipse(cx, cy, sw / 2 + 5, sh / 2 + 5, 0, 0, 7); c.fill();
      const gr = c.createLinearGradient(0, cy - sh / 2, 0, cy + sh / 2); gr.addColorStop(0, '#a8713c'); gr.addColorStop(1, '#7c4d24');
      c.fillStyle = gr; c.beginPath(); c.ellipse(cx, cy, sw / 2, sh / 2, 0, 0, 7); c.fill();
      c.fillStyle = '#3b2210'; c.font = `700 25px ${F}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('CHATA', cx - 6, cy - 11); c.fillText('NA MLÝNĚ', cx - 6, cy + 14);
      c.strokeStyle = '#3b2210'; c.lineWidth = 2.5; c.beginPath(); c.arc(cx + sw / 2 - 26, cy, 17, 0, 7); c.stroke();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; c.beginPath(); c.moveTo(cx + sw / 2 - 26, cy); c.lineTo(cx + sw / 2 - 26 + Math.cos(a) * 15, cy + Math.sin(a) * 15); c.stroke(); }
      c.beginPath(); c.moveTo(cx - sw / 2 + 14, cy - 14); c.lineTo(cx - sw / 2 + 34, cy - 14); c.lineTo(cx - sw / 2 + 34, cy + 2); c.quadraticCurveTo(cx - sw / 2 + 24, cy + 16, cx - sw / 2 + 14, cy + 2); c.closePath(); c.stroke();
    });
    const bokTex = okraj(platno(240, 276, (c, w, h) => { omitka(c, w, h); okno(c, 82, 101, 76, 92, { truhlik: true }); sokl(c, w, h - 36, 36); }));
    const kridloTex = platno(800, 236, (c, w, h) => {
      klady(c, w, 0, h - 32); sokl(c, w, h - 32, 32);
      for (const b of [2.3, 5.1, 7.9]) okno(c, b * PX - 40, 68, 80, 92, { ram: '#4f2e15', truhlik: true });
      for (const b of [0.9, 3.7, 6.5, 9.2]) lampa(c, b * PX, 30);
      c.fillStyle = '#2b2b2b'; c.fillRect(w - 10, 0, 6, h - 32);       // svod okapu
    });
    const kladyTex = okraj(platno(256, 236, (c, w, h) => { klady(c, w, 0, h - 32); sokl(c, w, h - 32, 32); }));
    const tmaveTex = okraj(platno(240, 368, (c, w, h) => {
      prkna(c, 0, 0, w, h, [58, 44, 36], 15); c.fillStyle = 'rgba(0,0,0,.4)'; c.fillRect(0, h - 26, w, 26);
      okno(c, 96, 52, 48, 56, { ram: '#d8d2c4', osteni: '#d8d2c4', zaclony: false }); okno(c, 92, 214, 56, 64, { ram: '#d8d2c4', osteni: '#d8d2c4', zaclony: false });
    }));
    const tmavyStit = okraj(platno(256, 256, (c, w, h) => prkna(c, 0, 0, w, h, [58, 44, 36], 15)));
    const tasky = okraj(platno(256, 256, (c, w, h) => {     // eternitové šablony kladené na kosočtverec (1,2 × 1,2 m)
      c.fillStyle = '#2c3035'; c.fillRect(0, 0, w, h);
      for (let j = -1; j <= 8; j++) for (let i = -1; i <= 4; i++) {
        const x = i * 64 + (j % 2 ? 32 : 0), y = j * 32, v = 70 + nah() * 18;
        c.fillStyle = `rgb(${v},${v + 3},${v + 9})`; c.beginPath(); c.moveTo(x, y - 30); c.lineTo(x + 30, y); c.lineTo(x, y + 30); c.lineTo(x - 30, y); c.closePath(); c.fill();
        c.fillStyle = 'rgba(255,255,255,.06)'; c.beginPath(); c.moveTo(x, y - 30); c.lineTo(x + 30, y); c.lineTo(x + 26, y + 2); c.lineTo(x, y - 25); c.closePath(); c.fill();
      }
    }));
    const solar = okraj(platno(128, 128, (c, w, h) => { c.fillStyle = '#16203a'; c.fillRect(0, 0, w, h); c.strokeStyle = '#8a96a8'; c.lineWidth = 3; c.strokeRect(1, 1, w - 2, h - 2); c.strokeStyle = 'rgba(140,160,190,.35)'; c.lineWidth = 1; for (let i = 16; i < w; i += 16) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, h); c.moveTo(0, i); c.lineTo(w, i); c.stroke(); } }));
    const cihly = okraj(platno(64, 64, (c, w, h) => { c.fillStyle = '#d6cfc2'; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 8) for (let x = (y / 8) % 2 * 8 - 8; x < w; x += 16) { const v = nah() * 30; c.fillStyle = `rgb(${150 + v},${78 + v * 0.5},${52 + v * 0.3})`; c.fillRect(x + 1, y + 1, 14, 6); } }));
    const plotTex = okraj(platno(128, 128, (c, w, h) => { c.clearRect(0, 0, w, h); for (let x = 0; x < w; x += 16) { const k = 0.85 + nah() * 0.3; c.fillStyle = `rgb(${120 * k | 0},${82 * k | 0},${48 * k | 0})`; c.fillRect(x + 1, 0, 13, h); } c.fillStyle = '#5a3a20'; c.fillRect(0, 18, w, 8); c.fillRect(0, 100, w, 8); }));

    const L = (o) => new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, ...o });
    const stitP = stitTex(true), stitZ = stitTex(false);
    for (const t of [stitP, stitZ]) t.repeat.set(1 / 9.6, 1 / 8.5);
    const M = {
      stitP: L({ map: stitP }), stitZ: L({ map: stitZ }), bok: L({ map: bokTex }), kridlo: L({ map: kridloTex }), klady: L({ map: kladyTex }),
      tmave: L({ map: tmaveTex }), tmavyStit: L({ map: tmavyStit }), strecha: L({ map: tasky }), solar: new THREE.MeshStandardMaterial({ map: solar, metalness: 0.3, roughness: 0.25, side: THREE.DoubleSide }),
      cihla: L({ map: cihly }), plech: L({ color: '#3a3d40' }), nerez: new THREE.MeshStandardMaterial({ color: '#c9ccce', metalness: 0.85, roughness: 0.3 }),
      kamen: L({ color: '#4a4945' }), tram: L({ color: '#8a5a32' }), drevo: L({ color: '#b98c5c' }), plot: L({ map: plotTex, alphaTest: 0.5 }),
      cerna: L({ color: '#1d1f22' }), sklo: new THREE.MeshStandardMaterial({ color: '#2a3946', metalness: 0.6, roughness: 0.15 }),
    };
    this.mat.chataStrecha = M.strecha;

    // --- geometrie ---
    const sestav = (P, U, I, mat) => { const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); ge.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); ge.setIndex(I); ge.computeVertexNormals(); const m = new THREE.Mesh(ge, mat); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
    // mnohoúhelník (vějíř) z bodů [a, y, b]; uv počítá funkce
    const plochy = (seznam, uv, mat) => { const P = [], U = [], I = []; for (const pts of seznam) { const n = P.length / 3; for (const p of pts) { P.push(...p); U.push(...uv(p)); } for (let k = 1; k < pts.length - 1; k++) I.push(n, n + k, n + k + 1); } return sestav(P, U, I, mat); };
    // svislá stěna z (a0,b0) do (a1,b1); textura po sx m vodorovně a sy m svisle
    const stena = (a0, b0, a1, b1, y0, y1, mat, sx, sy) => { const Ld = Math.hypot(a1 - a0, b1 - b0); return sestav([a0, y0, b0, a1, y0, b1, a1, y1, b1, a0, y1, b0], [0, y0 / sy, Ld / sx, y0 / sy, Ld / sx, y1 / sy, 0, y1 / sy], [0, 1, 2, 0, 2, 3], mat); };
    const krabice = (a, y, b, sa, sy, sb, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sa, sy, sb), mat); m.position.set(a, y + sy / 2, b); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
    const sklon = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

    // Hlavní dům 18 × 9,6 m, štít k parkovišti. Profil střechy (polovina šířky, výška):
    // okap s podlomenicí, strmá dolní část, zlom pod prkenným štítem, horní část a valbička.
    const bc = 4.8, prof = [[5.3, 3.0], [4.75, 3.5], [3.55, 6.0], [0.98, 8.5], [0, 9.45]];
    const obrys = [[0, 0], [9.6, 0], [9.6, 3.455], ...prof.slice(1, 4).map(([h, y]) => [bc + h, y]), ...prof.slice(1, 4).reverse().map(([h, y]) => [bc - h, y]), [0, 3.455]];
    for (const [a, zpet] of [[0, false], [18, true]]) {
      const m = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(obrys.map(([x, y]) => new THREE.Vector2(x, y)))), zpet ? M.stitZ : M.stitP);
      m.rotation.y = zpet ? Math.PI / 2 : -Math.PI / 2; m.position.set(a, 0, zpet ? 9.6 : 0); m.castShadow = m.receiveShadow = true; g.add(m);
    }
    stena(0, 0, 18, 0, 0, 3.455, M.bok, 3, 3.455); stena(18, 9.6, 0, 9.6, 0, 3.455, M.bok, 3, 3.455);
    krabice(9, -2, 4.8, 18.02, 2, 9.62, M.kamen);
    {
      const sez = [], dl = [0]; for (let k = 1; k < prof.length; k++) dl.push(dl[k - 1] + sklon(prof[k - 1], prof[k]));
      for (const s of [-1, 1]) for (let k = 0; k < 4; k++) {
        const [hA, yA] = prof[k], [hB, yB] = prof[k + 1], v0 = k === 3 ? 0.5 : -0.5, v1 = k === 3 ? 17.5 : 18.5;
        sez.push([[-0.5, yA, bc + s * hA, dl[k]], [18.5, yA, bc + s * hA, dl[k]], [v1, yB, bc + s * hB, dl[k + 1]], [v0, yB, bc + s * hB, dl[k + 1]]]);
      }
      plochy(sez.map(q => q.map(p => p.slice(0, 3))), p => [p[0] / 1.2, (sez.flat().find(r => r[0] === p[0] && r[1] === p[1] && r[2] === p[2])?.[3] ?? 0) / 1.2], M.strecha);
      plochy([[[-0.5, 8.5, bc - 0.98], [-0.5, 8.5, bc + 0.98], [0.5, 9.45, bc]], [[18.5, 8.5, bc + 0.98], [18.5, 8.5, bc - 0.98], [17.5, 9.45, bc]]], p => [p[2] / 1.2, (p[1] - 8.5) * 1.45 / 1.2], M.strecha);
      // římsy na štítech: nad přízemím a pod prkenným štítem
      for (const [a, s] of [[0, -1], [18, 1]]) plochy([
        [[a, 3.455, -0.5], [a, 3.455, 10.1], [a + s * 0.6, 3.0, 10.1], [a + s * 0.6, 3.0, -0.5]],
        [[a, 6.12, 1.2], [a, 6.12, 8.4], [a + s * 0.38, 5.92, 8.4], [a + s * 0.38, 5.92, 1.2]],
      ], p => [p[2] / 1.2, p[0] / 1.2], M.strecha);
    }
    krabice(7.4, 8.75, 5.3, 0.6, 1.25, 0.62, M.nerez);                             // nerezový komín u hřebene
    { const y = h => 9.45 - h * 0.972 + 0.07; plochy([[[9, y(3.2), bc + 3.26], [16, y(3.2), bc + 3.26], [16, y(1.4), bc + 1.46], [9, y(1.4), bc + 1.46]]], p => [(p[0] - 9) / 1.17, (p[2] - bc - 1.46) / 0.6], M.solar); }

    // Roubené křídlo vpravo (10 × 6,6 m), valba na konci, okap nad trámy
    const kr = 1.197, ok = 2.95, ko = ok - 0.45 * kr, hrk = ok + 3.3 * kr;
    stena(0, 9.6, 0, 19.6, 0, ok, M.kridlo, 10, ok); stena(0, 19.6, 6.6, 19.6, 0, ok, M.klady, 3.2, ok); stena(6.6, 19.6, 6.6, 9.6, 0, ok, M.klady, 3.2, ok);
    krabice(3.3, -2, 14.6, 6.62, 2, 10.02, M.kamen);
    plochy([
      [[-0.45, ko, 9.65], [-0.45, ko, 20.05], [3.3, hrk, 16.3], [3.3, hrk, 6.6]],
      [[7.05, ko, 20.05], [7.05, ko, 9.65], [3.3, hrk, 6.6], [3.3, hrk, 16.3]],
    ], p => [p[2] / 1.2, Math.abs(p[0] - 3.3) * 1.56 / 1.2], M.strecha);
    plochy([[[-0.45, ko, 20.05], [7.05, ko, 20.05], [3.3, hrk, 16.3]]], p => [p[0] / 1.2, (20.05 - p[2]) * 1.56 / 1.2], M.strecha);
    krabice(2.4, 5.6, 12.6, 0.62, 2.1, 0.62, M.cihla); krabice(2.4, 7.7, 12.6, 0.78, 0.12, 0.78, M.plech);   // cihlový komín se stříškou
    { const sat = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.1, 0.12, 18), L({ color: '#e4e6e8' })); sat.position.set(2.1, 7.15, 13.25); sat.rotation.set(0.2, 0, 1.25); g.add(sat); }
    { const y = a => ok + a * kr; plochy([[[0.62, y(0.7) + 0.03, 15.1], [0.62, y(0.7) + 0.03, 16.0], [1.52, y(1.7) + 0.03, 16.0], [1.52, y(1.7) + 0.03, 15.1]]], p => [p[2], p[0]], M.plech);
      plochy([[[0.68, y(0.75) + 0.06, 15.18], [0.68, y(0.75) + 0.06, 15.92], [1.46, y(1.65) + 0.06, 15.92], [1.46, y(1.65) + 0.06, 15.18]]], p => [p[2], p[0]], M.sklo); }   // střešní okno

    // Tmavá stodola vlevo za přístřeškem (8 × 8 m), fotovoltaika na přední straně střechy
    {
      const a0 = 3, a1 = 11, b0 = -12.2, b1 = -4.2, vy = 4.6, sk = 0.68, am = (a0 + a1) / 2, hr = vy + 4 * sk, pr = 0.4;
      stena(a0, b1, a0, b0, 0, vy, M.tmave, 3, vy); stena(a0, b0, a1, b0, 0, vy, M.tmave, 3, vy); stena(a1, b0, a1, b1, 0, vy, M.tmave, 3, vy); stena(a1, b1, a0, b1, 0, vy, M.tmave, 3, vy);
      krabice(am, -2, (b0 + b1) / 2, 8.02, 2, 8.02, M.kamen);
      plochy([[[a0 - pr, vy - pr * sk, b0 - pr], [a0 - pr, vy - pr * sk, b1 + pr], [am, hr, b1 + pr], [am, hr, b0 - pr]], [[a1 + pr, vy - pr * sk, b1 + pr], [a1 + pr, vy - pr * sk, b0 - pr], [am, hr, b0 - pr], [am, hr, b1 + pr]]],
        p => [p[2] / 1.2, Math.abs(p[0] - am) * 1.21 / 1.2], M.strecha);
      plochy([[[a0, vy, b0], [a1, vy, b0], [am, hr, b0]], [[a1, vy, b1], [a0, vy, b1], [am, hr, b1]]], p => [p[0] / 2, p[1] / 2], M.tmavyStit);
      const y = a => vy + (a - a0) * sk + 0.07;
      plochy([[[a0 + 0.4, y(a0 + 0.4), b0 + 0.5], [a0 + 0.4, y(a0 + 0.4), b1 - 0.5], [am - 0.3, y(am - 0.3), b1 - 0.5], [am - 0.3, y(am - 0.3), b0 + 0.5]]], p => [(p[2] - b0) / 1.15, (p[0] - a0) / 1.75], M.solar);
    }
    // Přístřešek (garážové stání) mezi domem a stodolou: trámy a pultová stříška
    {
      for (const b of [-12.0, -8.1, -4.2]) krabice(-0.25, 0, b, 0.16, 2.95, 0.16, M.tram);
      krabice(-0.25, 2.8, -6.1, 0.14, 0.24, 12.2, M.tram);
      plochy([[[-0.5, 2.95, -12.4], [-0.5, 2.95, 0], [3, 3.3, 0], [3, 3.3, -12.4]], [[3, 3.3, -4.2], [3, 3.3, 0], [11, 3.3, 0], [11, 3.3, -4.2]]], p => [p[2] / 1.2, p[0] / 1.2], M.strecha);
    }
    // Květináče s olivovníky před domem
    for (const b of [0.8, 3.3, 6.3, 8.8, 11.0, 14.6, 18.2]) {
      const k = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.42, 12), L({ color: '#363636' })); k.position.set(-0.22, 0.21, b); g.add(k);
      const ko = new THREE.Mesh(new THREE.IcosahedronGeometry(0.27, 1), L({ color: '#4d7a36' })); ko.position.set(-0.22, 0.95, b); ko.scale.y = 0.9; g.add(ko);
      const km = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.5, 5), M.tram); km.position.set(-0.22, 0.62, b); g.add(km);
    }
    // Plot z prken, za ním skleník, černý kontejner a dětský domek se skluzavkou
    stena(1.2, 19.8, 1.2, 35.5, -0.3, 1.45, M.plot, 2, 1.75); stena(1.2, 35.5, 15, 35.5, -0.3, 1.45, M.plot, 2, 1.75);
    {
      const sk = new THREE.MeshStandardMaterial({ color: '#eef3f3', transparent: true, opacity: 0.55, roughness: 0.2, side: THREE.DoubleSide, depthWrite: false });
      const t = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 6, 20, 1, true), sk); t.rotation.z = Math.PI / 2; t.position.set(6.5, 0.45, 23.6); g.add(t);
      for (const a of [3.5, 9.5]) { const c = new THREE.Mesh(new THREE.CircleGeometry(1.75, 20, 0, Math.PI), sk); c.rotation.y = Math.PI / 2; c.position.set(a, 0.45, 23.6); g.add(c); }
      for (let a = 3.5; a <= 9.6; a += 1.5) { const o = new THREE.Mesh(new THREE.TorusGeometry(1.76, 0.025, 4, 20, Math.PI), M.nerez); o.rotation.y = Math.PI / 2; o.position.set(a, 0.45, 23.6); g.add(o); }
      krabice(11.6, 0, 25.6, 2.5, 2.6, 6.0, M.cerna);
      krabice(5, 0, 30.6, 1.4, 1.25, 1.4, M.drevo);
      const st = new THREE.Mesh(new THREE.ConeGeometry(1.15, 0.8, 4), M.tram); st.rotation.y = Math.PI / 4; st.position.set(5, 1.65, 30.6); g.add(st);
      const sl = krabice(5, 0, 32.3, 0.55, 0.05, 2.3, L({ color: '#e0559f' })); sl.rotation.x = -0.45; sl.position.y = 0.55;
    }
    // Sloupy elektrického vedení (vlevo za mostkem, vpravo dřevěné „áčko“) a dráty nad parkovištěm
    {
      const sloup = (a, b, v, nakl = 0) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, v, 8), M.tram); m.position.set(a, v / 2 - 0.4, b); if (nakl) { m.rotation.x = nakl; m.position.z += Math.sin(nakl) * v / 2; } m.castShadow = true; g.add(m); };
      sloup(-1.6, -15, 9);
      sloup(0.5, 35.6, 9.4, 0.1); sloup(0.5, 37.4, 9.4, -0.1);
      krabice(-1.6, 8.1, -15, 1.6, 0.12, 0.12, M.tram); krabice(0.5, 8.4, 36.5, 1.6, 0.12, 0.12, M.tram);
      const drat = new THREE.LineBasicMaterial({ color: '#202020' });
      for (const o of [-0.65, 0, 0.65]) {
        const body = []; for (let k = 0; k <= 30; k++) { const t = k / 30; body.push(new THREE.Vector3(-1.6 + 2.1 * t + o, 8.25 + 0.15 * t - 1.1 * 4 * t * (1 - t), -15 + 51.5 * t)); }
        g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(body), drat));
      }
    }
    this.scena.add(g);

    // Štěrkové plochy před stodolou a pod přístřeškem (parkoviště samo je štěrková trať)
    const strk = this.mat.parkoviste;
    for (const q of [[[-1.2, -13.5], [3, -13.5], [3, -0.2], [-1.2, -0.2]], [[3, -4.2], [11, -4.2], [11, 0], [3, 0]]]) {       // rovně ve výšce parkoviště
      const ge = new THREE.ShapeGeometry(new THREE.Shape(q.map(([a, b]) => new THREE.Vector2(a, b)))); ge.rotateX(Math.PI / 2);
      const uv = ge.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) / 2.5, uv.getY(k) / 2.5);
      const m = new THREE.Mesh(ge, strk); m.position.y = -0.01; m.receiveShadow = true; g.add(m);
    }

    // Kamenná zeď nad potokem s betonovou korunou podél celého parkoviště (vpravo od jízdy)
    const iDv = T.typ.indexOf(TYPY.dvur), od = Math.max(0, iDv - 3);
    const koruna = okraj(platno(64, 256, (c, w, h) => { sum2(c, w, h, '#cdc6b6', 900, 150, 230); c.fillStyle = 'rgba(60,55,50,.55)'; c.fillRect(0, 0, w, 3); }));
    const zdivo = okraj(platno(256, 256, (c, w, h) => {      // x = výška zdi, y = podél zdi (3 × 3 m)
      c.fillStyle = '#5c5b57'; c.fillRect(0, 0, w, h);
      for (let x = 0; x < w;) { const r = 22 + nah() * 20; for (let y = -nah() * 40; y < h;) { const s = 30 + nah() * 42, v = 118 + nah() * 70, t = nah() * 14 - 7; c.fillStyle = `rgb(${v + t},${v},${v - t})`; c.beginPath(); c.roundRect(x + 2, y + 2, r - 4, s - 4, 6); c.fill(); c.fillStyle = 'rgba(255,255,255,.08)'; c.fillRect(x + 3, y + 3, 5, s - 8); y += s; } x += r; }
    }));
    const e = i => T.pul[i] + T.kraj[i];
    this.pas(i => [[-e(i), 0, 0], [-e(i), 0.24, 0.15], [-e(i) - 0.45, 0.24, 0.7], [-e(i) - 0.45, 0.06, 0.85]], new THREE.MeshLambertMaterial({ map: koruna, side: THREE.DoubleSide }), 2, od, T.n).castShadow = true;
    this.pas(i => [[-e(i) - 0.45, 0.07, 0], [-e(i) - 0.62, -2.6, 0.87], [-e(i) - 0.66, -3.0, 1]], new THREE.MeshLambertMaterial({ map: zdivo, side: THREE.DoubleSide }), 3, od, T.n);
    this.pas(i => [[-e(i) - 0.62, -2.45, 0], [-e(i) - 1.25, -2.55, 0.5], [-e(i) - 1.25, -3.2, 1]], new THREE.MeshLambertMaterial({ color: '#a39d92', side: THREE.DoubleSide }), 3, od, T.n);
    // Kamenité dno potoka a hladina mezi zdí parkoviště a opěrnou zdí silnice
    const kameni = okraj(platno(256, 256, (c, w, h) => {
      c.fillStyle = '#6d6a62'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 420; i++) { const v = 95 + nah() * 110, t = nah() * 20 - 8, r = 4 + nah() * 15; c.fillStyle = `rgb(${v + t},${v},${v - t})`; c.beginPath(); c.ellipse(nah() * w, nah() * h, r, r * (0.5 + nah() * 0.4), nah() * 3, 0, 7); c.fill(); }
    }));
    this.pas(i => { const a = e(i), q = this.korytoSirka(i); const w = q - 2; return [[-a - 1.25, -2.62, 0], [-a - 2.0, -2.82, 0.3], [-a - w * 0.6, -2.88, w * 0.25], [-a - w + 0.6, -2.75, w * 0.45], [-a - w - 0.1, -2.6, w * 0.5]]; },
      new THREE.MeshLambertMaterial({ map: kameni, side: THREE.DoubleSide }), 4, od, T.n);
    this.pas(i => { const a = e(i), q = this.korytoSirka(i); return [[-a - 1.4, -2.52, 0], [-a - q + 2.2, -2.52, 1]]; }, this.mat.voda, 5, od, T.n);

    // Dřevěná brána z trámů na konci mostku
    {
      const p = T.bod(most[1] - 1), b = new THREE.Group(), w = p.pul + p.kraj + 0.45;
      for (const x of [-w, w]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.4, 0.22), M.drevo); m.position.set(x, 1.7, 0); m.castShadow = true; b.add(m); }
      const tr = new THREE.Mesh(new THREE.BoxGeometry(2 * w + 0.9, 0.24, 0.26), M.drevo); tr.position.y = 3.35; b.add(tr);
      for (const s of [-1, 1]) { const k = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.14, 0.14), M.drevo); k.position.set(s * (w - 0.38), 2.95, 0); k.rotation.z = s * 0.75; b.add(k); }
      b.position.set(p.x, p.y, p.z); b.rotation.y = p.smer; this.scena.add(b);
    }

    // Silnice za potokem: betonová opěrná zeď a zábradlí s bílými sloupky (výhled z parkoviště)
    const cesta = d.cesty?.find(c => c.p.some(([x, z]) => Math.hypot(x - R.A[0], z - R.A[1]) < 30));
    if (cesta) {
      const beton = new THREE.MeshLambertMaterial({ color: '#a8a49b', side: THREE.DoubleSide }), bila = new THREE.MeshLambertMaterial({ color: '#eceeee' });
      const sv = new THREE.MeshStandardMaterial({ color: '#c3c9cc', metalness: 0.7, roughness: 0.4, side: THREE.DoubleSide });
      const P = [], U = [], I = [], H = [], Pz = [], Uz = [], Iz = []; let s = 0, prvni = true;
      const uv = (x, z) => [(x - R.A[0]) * R.u[0] + (z - R.A[1]) * R.u[1], (x - R.A[0]) * R.v[0] + (z - R.A[1]) * R.v[1]];
      const body = []; for (let n = 0; n < cesta.p.length - 1; n++) { const [ax, az] = cesta.p[n], [bx, bz] = cesta.p[n + 1], Lc = Math.hypot(bx - ax, bz - az); for (let t = 0; t < Lc; t += 2) body.push([ax + (bx - ax) * t / Lc, az + (bz - az) * t / Lc]); }
      for (let n = 1; n < body.length - 1; n++) {
        const [x, z] = body[n], [u0, v0] = uv(x, z); if (v0 < -6 || v0 > 45 || Math.abs(u0) > 40) { prvni = true; continue; }
        const dx = body[n + 1][0] - body[n - 1][0], dz = body[n + 1][1] - body[n - 1][1], l = Math.hypot(dx, dz); let nx = -dz / l, nz = dx / l;
        if (uv(x + nx, z + nz)[0] < u0) { nx = -nx; nz = -nz; }        // na stranu k potoku
        const o = cesta.w / 2 + 0.35, px = x + nx * o, pz = z + nz * o, y = this.povrch(x, z) + 0.1;
        H.push([px, y, pz]);
        const k = P.length / 3; P.push(px, y + 0.45, pz, px, y + 0.77, pz); U.push(0, s, 1, s);
        // betonový pruh od kraje silnice ke zdi (2,35 m) a svislá opěrná zeď do koryta
        const ex = x + nx * cesta.w / 2, ez = z + nz * cesta.w / 2, wx = ex + nx * 2.35, wz = ez + nz * 2.35;
        const kz = Pz.length / 3; Pz.push(ex, y + 0.03, ez, wx, y + 0.03, wz, wx + nx * 0.08, y - 3.3, wz + nz * 0.08); Uz.push(0, s, 0.4, s, 1, s);
        if (!prvni) { I.push(k - 2, k - 1, k, k - 1, k + 1, k); for (const q of [0, 1]) Iz.push(kz - 3 + q, kz - 2 + q, kz + q, kz - 2 + q, kz + 1 + q, kz + q); }
        prvni = false; s += 0.5;
      }
      const sv1 = new THREE.BufferGeometry(); sv1.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); sv1.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); sv1.setIndex(I); sv1.computeVertexNormals(); this.scena.add(new THREE.Mesh(sv1, sv));
      const zd = new THREE.BufferGeometry(); zd.setAttribute('position', new THREE.Float32BufferAttribute(Pz, 3)); zd.setAttribute('uv', new THREE.Float32BufferAttribute(Uz, 2)); zd.setIndex(Iz); zd.computeVertexNormals(); this.scena.add(new THREE.Mesh(zd, beton));
      const sl = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 1.12, 0.09), bila, H.length), M4 = new THREE.Matrix4();
      H.forEach(([x, y, z], k) => sl.setMatrixAt(k, M4.makeTranslation(x, y + 0.56, z))); this.scena.add(sl);
      const ma = []; for (let k = 1; k < H.length; k++) if (Math.hypot(H[k][0] - H[k - 1][0], H[k][2] - H[k - 1][2]) < 3) ma.push(new THREE.Vector3(...H[k - 1]).setY(H[k - 1][1] + 1.1), new THREE.Vector3(...H[k]).setY(H[k][1] + 1.1));
      this.scena.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ma), new THREE.LineBasicMaterial({ color: '#f4f4f4' })));
    }
  }

  // --- Stromy ------------------------------------------------------------
  // Smrk: patra převislých větví. Každá větev = vodorovná a svislá plocha s texturou jehličí.
  smrkGeo(vrstvy = 17, svisle = true) {
    const P = [], N = [], U = [], K = [], I = [];
    const deska = (B, T, S, sb, n, kb, kt) => {
      const s = P.length / 3;
      P.push(B[0] - S[0] * sb, B[1] - S[1] * sb, B[2] - S[2] * sb, B[0] + S[0] * sb, B[1] + S[1] * sb, B[2] + S[2] * sb, T[0] + S[0], T[1] + S[1], T[2] + S[2], T[0] - S[0], T[1] - S[1], T[2] - S[2]);
      for (let i = 0; i < 4; i++) N.push(...n);
      U.push(0, 0, 0, 1, 1, 1, 1, 0); K.push(kb, kb, kt, kt);
      I.push(s, s + 1, s + 2, s, s + 2, s + 3);
    };
    for (let v = 0; v < vrstvy; v++) {
      const q = v / (vrstvy - 1), y = 0.09 + q * 0.8, r = 0.25 * (1 - q) ** 0.9 + 0.03, nb = Math.max(4, Math.round(8 - 3.5 * q));
      for (let b = 0; b < nb; b++) {
        const a = (b + 0.5 * hash(v, b)) / nb * 6.2832 + v * 2.4, c = Math.cos(a), z = Math.sin(a), rr = r * (0.85 + 0.3 * hash(b, v));
        const pokles = rr * (0.4 + 0.2 * hash(v + 7, b)), w = rr * 0.52 + 0.025, yy = y + 0.015 * (hash(b + 3, v) - 0.5);
        const B = [c * 0.01, yy + 0.02, z * 0.01], T = [c * rr, yy - pokles, z * rr];
        const kb = 0.04 + 0.25 * q, kt = 0.5 + 0.45 * q * 0.7 + 0.15 * hash(v, b + 9);
        deska(B, T, [-z * w, 0, c * w], 0.3, [c * 0.45, 0.89, z * 0.45], kb, kt);                     // vodorovná
        if (svisle) deska(B, T, [0, w * 0.75, 0], 0.35, [c * 0.85, 0.5, z * 0.85], kb * 0.9, kt * 0.95);           // svislá
      }
    }
    deska([0, 0.86, 0], [0, 1.0, 0], [0.025, 0, 0], 1, [0, 1, 0], 0.5, 0.9);                         // vrcholek
    deska([0, 0.86, 0], [0, 1.0, 0], [0, 0, 0.025], 1, [0, 1, 0], 0.5, 0.9);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(P.length), 3)); g.setIndex(I); g.userData.K = K;
    return g;
  }
  // Větev smrku: osa zleva doprava, jehličí do stran, ke špičce světlejší.
  vetve() {
    return platno(256, 256, (c, w, h) => {
      const obal = u => 118 * Math.sin(Math.PI * Math.min(1, u * 1.1 + 0.05)) ** 0.75;
      const jehla = (x, y, dx, dy, j, lw) => { c.strokeStyle = `rgb(${j},${j},${j})`; c.lineWidth = lw; c.beginPath(); c.moveTo(x, y); c.lineTo(x + dx, y + dy); c.stroke(); };
      // postranní větvičky
      for (let i = 0; i < 20; i++) {
        const u = 0.06 + i / 20 * 0.84, x = u * w, s = i % 2 ? 1 : -1, L = obal(u) * (0.75 + 0.25 * Math.random());
        const ex = x + L * 0.75, ey = h / 2 + s * L;
        jehla(x, h / 2, ex - x, ey - h / 2, 70, 2.2);
        for (let k = 0; k < 16; k++) { const t = k / 16, px = x + (ex - x) * t, py = h / 2 + (ey - h / 2) * t, d = 12 * (1 - t * 0.55), j = 80 + 130 * u * (0.6 + 0.4 * Math.random()) + 40 * t; for (const z of [-1, 1]) jehla(px, py, d * 0.8, z * d, j, 2.3); }
      }
      // osa a jehličí kolem ní
      jehla(0, h / 2, w * 0.97, 0, 60, 3);
      for (let k = 0; k < 120; k++) { const u = k / 120, x = u * w * 0.97, d = 10 * (1 - u * 0.5), j = 90 + 140 * u * (0.6 + 0.4 * Math.random()); for (const z of [-1, 1]) jehla(x, h / 2, d * 0.9, z * d, j, 2); }
    });
  }  // Listnáč: shluk ploch s listím rozmístěných v koruně.
  listGeo() {
    const P = [], N = [], U = [], K = [], q = new THREE.Quaternion(), v = new THREE.Vector3(), n = new THREE.Vector3(), o = new THREE.Vector3(), X = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i < 46; i++) {
      const y = 1 - 2 * (i + 0.5) / 46, r = Math.sqrt(1 - y * y), f = i * 2.39996, d = 0.72 + 0.28 * hash(i, 3);
      n.set(Math.cos(f) * r, y, Math.sin(f) * r); o.set(n.x * 0.25 * d, 0.62 + n.y * 0.33 * d, n.z * 0.25 * d);
      q.setFromUnitVectors(X, v.copy(n).add(new THREE.Vector3(hash(i, 1) - 0.5, hash(i, 2) - 0.2, hash(i, 4) - 0.5).multiplyScalar(1.1)).normalize());
      const w = 0.15 + 0.07 * hash(i, 5);
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
        v.set(a * w, b * w, 0).applyQuaternion(q).add(o); P.push(v.x, v.y, v.z); N.push(n.x * 0.7, n.y * 0.7 + 0.45, n.z * 0.7); U.push((a + 1) / 2, (b + 1) / 2); K.push(clamp01(0.42 + (v.y - 0.6) * 1.5));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(P.length), 3)); g.userData.K = K;
    return g;
  }
  listi() {
    return platno(256, 256, c => {
      for (let i = 0; i < 620; i++) {
        const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 112, j = 130 + Math.random() * 125;
        c.fillStyle = `rgb(${j},${j},${j})`; c.beginPath(); c.ellipse(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 5 + Math.random() * 5, 3 + Math.random() * 2, Math.random() * 3, 0, 6.3); c.fill();
      }
    });
  }

  postavLes() {
    const T = this.trat;
    const G = this.geo = { smrk: this.smrkGeo(), list: this.listGeo(), stin: this.smrkGeo(9, false) };
    G.karta = new THREE.BufferGeometry();
    const P = [], U = [], N = [];
    for (const a of [0, Math.PI / 2]) {
      const x = Math.cos(a) * 0.5, z = Math.sin(a) * 0.5;
      for (const [s, y] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { P.push(x * s, y, z * s); U.push((s + 1) / 2, y); N.push(0, 1, 0); }
    }
    G.karta.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.karta.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); G.karta.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    const m = this.mat;
    m.strom = new THREE.MeshLambertMaterial({ vertexColors: true, map: this.listi(), alphaTest: 0.4, side: THREE.DoubleSide });
    m.smrk = new THREE.MeshLambertMaterial({ vertexColors: true, map: this.vetve(), alphaTest: 0.35, side: THREE.DoubleSide });
    m.karta = new THREE.MeshLambertMaterial({ alphaTest: 0.45, side: THREE.DoubleSide });
    m.shluk = new THREE.MeshLambertMaterial({ alphaTest: 0.45, side: THREE.DoubleSide });
    // Listy svítí stejně z obou stran (jinak by odvrácené plochy zčernaly).
    // Listy svítí stejně z obou stran a koruny se ve větru lehce pohupují.
    const vitr = this.uVitr = { value: 0 };
    for (const [x, sila] of [[m.karta, 0.006], [m.shluk, 0.004], [m.smrk, 0.014], [m.strom, 0.02]]) x.onBeforeCompile = s => {
      s.uniforms.uVitr = vitr;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uVitr;').replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 fz = instanceMatrix[3].xz;
        #else
          vec2 fz = vec2(0.);
        #endif
        float vy = max(position.y, 0.);
        transformed.xz += vec2(sin(uVitr * 1.1 + fz.x * .07 + fz.y * .05) + .4 * sin(uVitr * 2.7 + fz.y * .3), cos(uVitr * .9 + fz.y * .07)) * ${sila} * vy * vy;`);
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    };
    m.kmen = new THREE.MeshLambertMaterial({ color: '#5b4632' });
    const kmen = new THREE.CylinderGeometry(0.012, 0.022, 0.3, 5); kmen.translate(0, 0.1, 0);

    const O = new THREE.Object3D(), C = new THREE.Color();
    const instance = (geo, mat, body, stin) => {
      const im = new THREE.InstancedMesh(geo, mat, body.length);
      body.forEach((b, i) => {
        O.position.set(b.x, b.y, b.z); O.rotation.y = b.r; O.scale.set(b.s, b.h, b.s); O.updateMatrix();
        im.setMatrixAt(i, O.matrix); im.setColorAt(i, C.setRGB(b.c[0], b.c[1], b.c[2]));
      });
      im.castShadow = stin; this.scena.add(im);
      return im;
    };
    const odstin = (x, z) => { const a = 0.72 + 0.42 * hash(x, z), b = sum(x / 60, z / 60); return [a * (0.86 + 0.34 * b), a, a * (0.8 + 0.2 * hash(z, x))]; };

    // Les podél silnice – každý strom zvlášť
    let celkem = 0;
    const V = 128, K = 5;
    for (let x = this.x0; x < this.x0 + this.mW; x += V) for (let z = this.z0; z < this.z0 + this.mH; z += V) {
      if (this.vzdal(x + V / 2, z + V / 2) > V * 0.71 + 88) continue;
      const smrky = [], listy = [];
      for (let a = 0; a < V; a += K) for (let b = 0; b < V; b += K) {
        const px = x + a + hash(x + a, z + b) * K, pz = z + b + hash(z + b, x + a + 7) * K, d = this.vzdal(px, pz);
        if (d < 12.5 || d > 88 || !this.volno(px, pz)) continue;
        const l = this.les(px, pz), q = hash(px, pz);
        const kraj = d < 19;
        if (l < 200 ? q > (l > 90 ? 0.05 : 0.02) : q > 0.93) continue;
        const listnaty = l < 200 ? q > 0.015 : kraj && hash(pz, px) > 0.82;
        const h = (listnaty ? 8 + 7 * hash(px, a) : 13 + 14 * hash(px + 3, pz)) * (kraj ? 0.72 : 1) * (l < 200 ? 0.7 : 1);
        (listnaty ? listy : smrky).push({ x: px, y: this.povrch(px, pz) - 0.3, z: pz, r: q * 60, s: h * (listnaty ? 1 : 0.95 + 0.3 * hash(pz, a)), h, c: odstin(px, pz) });
      }
      if (!smrky.length && !listy.length) continue;
      celkem += smrky.length + listy.length;
      const blok = { x: x + V / 2, z: z + V / 2, blizko: [], daleko: [] };
      if (smrky.length) {
        // Podrobný smrk se kreslí (vrstva 1), stín vrhá zjednodušený (vrstva 2, vidí ho jen slunce).
        const pod = instance(G.smrk, m.smrk, smrky, false), st = instance(G.stin, m.smrk, smrky, true);
        pod.layers.set(1); st.layers.set(2);
        blok.blizko.push(pod, st, instance(kmen, m.kmen, smrky, false));
        blok.daleko.push(instance(G.karta, m.karta, smrky.map(s => ({ ...s, s: s.s * 0.5 })), false));
      }
      if (listy.length) { const i = instance(G.list, m.strom, listy, true); i.userData.vzdy = true; this.scena.add(instance(kmen, m.kmen, listy.map(l => ({ ...l, h: l.h * 1.5, s: l.s * 1.4 })), false)); }
      this.bloky.push(blok);
    }
    // Vzdálené lesy – shluky
    const W = 512, KK = 13;
    for (let x = this.x0; x < this.x0 + this.mW; x += W) for (let z = this.z0; z < this.z0 + this.mH; z += W) {
      if (this.vzdal(x + W / 2, z + W / 2) > 1900) continue;
      const s = [];
      for (let a = 0; a < W; a += KK) for (let b = 0; b < W; b += KK) {
        const px = x + a + hash(x + a, z + b) * KK, pz = z + b + hash(z + b, x + a + 7) * KK;
        if (this.les(px, pz) < 200 || this.vzdal(px, pz) < 86) continue;
        s.push({ x: px, y: this.teren(px, pz) - 2, z: pz, r: hash(px, pz) * 3.1, s: 17 + 5 * hash(pz, px), h: 18 + 9 * hash(px, b), c: odstin(px, pz) });
      }
      if (s.length) { celkem += s.length * 4; instance(G.karta, m.shluk, s, false); }
    }
    this.pocetStromu = celkem;
  }

  // Tráva podél silnice: trsy ze zkřížených ploch s texturou stébel, kreslí se jen blízko kamery.
  postavTravu() {
    const T = this.trat, P = [], U = [], N = [], K = [];
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * Math.PI, x = Math.cos(a) * 0.5, z = Math.sin(a) * 0.5;
      for (const [s, y] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { P.push(x * s, y, z * s); U.push((s + 1) / 2, y); N.push(0, 1, 0); K.push(y); }
    }
    const g = this.geo.trava = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(P.length), 3)); g.userData.K = K;
    const tex = platno(256, 128, (c, w, h) => {
      for (let i = 0; i < 170; i++) {
        const x = Math.random() * w, L = h * (0.45 + 0.55 * Math.random()), kl = (Math.random() - 0.5) * 40, j = 150 + Math.random() * 105, s = 2 + Math.random() * 2.5;
        c.fillStyle = `rgb(${j},${j},${j})`; c.beginPath(); c.moveTo(x - s, h); c.quadraticCurveTo(x + kl * 0.3, h - L * 0.6, x + kl, h - L); c.quadraticCurveTo(x + kl * 0.3 + 1, h - L * 0.6, x + s, h); c.fill();
      }
    });
    const m = this.mat.trava = new THREE.MeshLambertMaterial({ vertexColors: true, map: tex, alphaTest: 0.45, side: THREE.DoubleSide });
    const vitr = this.uVitr;
    m.onBeforeCompile = s => {
      s.uniforms.uVitr = vitr;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uVitr;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vec2 fz = instanceMatrix[3].xz; float vy = position.y * position.y;
        transformed.xz += vec2(sin(uVitr * 2.1 + fz.x * .35 + fz.y * .2), cos(uVitr * 1.7 + fz.y * .3)) * .09 * vy;`);
    };
    const O = new THREE.Object3D(), C = new THREE.Color();
    this.travy = []; this.travaVidet = true;
    const KUS = 100;
    for (let od = 0; od < T.n; od += KUS) {
      const body = [];
      for (let i = od; i < Math.min(T.n, od + KUS); i++) for (const sd of [1, -1]) for (let k = 0; k < 12; k++) {
        if (T.typ[i] === TYPY.most || T.typ[i] === TYPY.dvur) continue;
        const hs = hash(i * 7 + k, sd + 3), d = (T.pul[i] + T.kraj[i] + 1.1 + hs * hs * 11) * sd, po = (hash(k, i * 3 + sd) - 0.5) * T.krok;
        const x = T.x[i] + T.tz[i] * d + T.tx[i] * po, z = T.z[i] - T.tx[i] * d + T.tz[i] * po;
        if ((this.les(x, z) > 235 && hash(x, z) > 0.35) || !this.volno(x, z)) continue;          // v hustém lese jen řídce, ne na cestách
        body.push([x, this.povrch(x, z) - 0.04, z, hash(z, x)]);
      }
      if (!body.length) continue;
      const im = new THREE.InstancedMesh(g, m, body.length);
      let sx = 0, sz = 0;
      body.forEach(([x, y, z, q], n) => {
        const w = 0.8 + 0.9 * q, h = 0.32 + 0.6 * hash(x * 3, z) * (0.6 + 0.4 * q);
        O.position.set(x, y, z); O.rotation.y = q * 6.28; O.scale.set(w, h, w); O.updateMatrix(); im.setMatrixAt(n, O.matrix);
        const j = 0.75 + 0.45 * hash(z * 2, x); im.setColorAt(n, C.setRGB(j, j * (0.95 + 0.1 * q), j * 0.9)); sx += x; sz += z;
      });
      im.userData = { x: sx / body.length, z: sz / body.length }; im.frustumCulled = false; im.visible = false;
      this.scena.add(im); this.travy.push(im);
    }
  }
  // Blízko kreslí celé stromy, dál jen ploché obrázky.
  nastavDohled(k) { this.dohled = { blizko: k.blizko ?? 210, vid: k.dohled ?? 1500, trava: k.trava ?? 190 }; }
  aktualizuj(kam) {
    const D = this.dohled || { blizko: 210, vid: 1500, trava: 190 };
    for (const b of this.bloky) {
      const d = Math.hypot(b.x - kam.x, b.z - kam.z), bl = d < D.blizko, vid = d < D.vid;
      for (const m of b.blizko) m.visible = bl;
      for (const m of b.daleko) m.visible = !bl && vid;
    }
    this.kopule.position.copy(kam); this.uVitr.value = performance.now() / 1000;
    if (this.mat.voda) this.mat.voda.bumpMap.offset.y = -this.uVitr.value * 0.35;
    for (const c of this.travy || []) c.visible = this.travaVidet && Math.hypot(c.userData.x - kam.x, c.userData.z - kam.z) < D.trava;
    const s = this.slunce; s.target.position.copy(kam); s.position.copy(kam).addScaledVector(this.smerSlunce, 160);
  }

  // --- Budovy, vleky -------------------------------------------------------
  postavBudovy() {
    const okna = platno(256, 256, c => {
      c.fillStyle = '#fff'; c.fillRect(0, 0, 256, 256);
      c.fillStyle = '#6b5038'; c.fillRect(70, 62, 116, 128); c.fillStyle = '#31424e'; c.fillRect(80, 72, 96, 108);
      c.fillStyle = '#e9e4d8'; c.fillRect(124, 72, 8, 108); c.fillRect(80, 118, 96, 7);
    });
    okna.wrapS = okna.wrapT = THREE.RepeatWrapping;
    const S = { p: [], u: [], c: [] }, R = { p: [], c: [] }, C = new THREE.Color();
    const tri = (o, a, b, c, barva, uv) => { o.p.push(...a, ...b, ...c); C.set(barva); for (let i = 0; i < 3; i++) o.c.push(C.r, C.g, C.b); if (uv) o.u.push(...uv); };
    const steny = ['#efe6d2', '#d9c7a3', '#b98d5f', '#f4f1ea', '#c9a27a'], zelene = ['#2f8f6b', '#3c9c84', '#2b7a55'], cihla = ['#9d4a34', '#7a3f31', '#5f5a57', '#b0573c'];
    this.trat.data.budovy.forEach((b, n) => {
      let q = b.p.slice();
      let pl = 0; q.forEach((a, i) => { const c = q[(i + 1) % q.length]; pl += a[0] * c[1] - c[0] * a[1]; });
      if (pl < 0) q.reverse();
      const A = Math.abs(pl) / 2; if (A < 12) return;
      const cx = q.reduce((s, p) => s + p[0], 0) / q.length, cz = q.reduce((s, p) => s + p[1], 0) / q.length;
      if (q.some(([x, z]) => this.vzdal(x, z) < 6.5) || this.vzdal(cx, cz) > 3500) return;      // nesmí zasahovat do silnice
      const ys = q.map(p => this.povrch(p[0], p[1])), dol = Math.min(...ys) - 0.5, zem = Math.max(...ys);
      const nizka = /garage|shed|hut|carport|roof|barn|farm_auxiliary/.test(b.t || ''), pater = nizka ? 1 : b.l || (A > 350 ? 3 : A > 90 ? 2 : 1), hor = zem + (nizka ? 2.6 : pater * 3 + 0.3);
      const st = steny[Math.floor(hash(n, 1) * steny.length)], sada = b.s ? zelene : cihla;
      // střecha v barvě z leteckého snímku (trochu rozjasněná), jinak z palety
      const stre = b.c ? new THREE.Color(b.c).multiplyScalar(1.2) : sada[Math.floor(hash(n, 2) * sada.length)];
      q.forEach((a, i) => {
        const c = q[(i + 1) % q.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]), u = Math.max(1, Math.round(L / 3.2)), v0 = -(zem - dol) / 3;
        const p = [a[0], dol, a[1]], r = [c[0], dol, c[1]], s = [c[0], hor, c[1]], t = [a[0], hor, a[1]];
        tri(S, p, s, r, st, [0, v0, u, pater, u, v0]); tri(S, p, t, s, st, [0, v0, 0, pater, u, pater]);
      });
      const ven = ([x, z]) => { const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz); return [x + dx / l * 0.7, hor - 0.15, z + dz / l * 0.7]; };
      const e = q.map(ven), vys = Math.min(5.5, Math.sqrt(A) * 0.36) * (nizka ? 0.45 : 1);
      if (q.length === 4) {
        const d = (a, c) => Math.hypot(a[0] - c[0], a[2] - c[2]);
        const f = d(e[0], e[1]) > d(e[1], e[2]) ? e : [e[1], e[2], e[3], e[0]];     // hrana f0-f1 je delší
        const stred = (a, c) => [(a[0] + c[0]) / 2, hor + vys, (a[2] + c[2]) / 2], h1 = stred(f[1], f[2]), h2 = stred(f[3], f[0]);
        tri(R, f[0], h1, f[1], stre); tri(R, f[0], h2, h1, stre); tri(R, f[2], h2, f[3], stre); tri(R, f[2], h1, h2, stre);
        tri(R, f[1], h1, f[2], st); tri(R, f[3], h2, f[0], st);
        if (!nizka && A > 60) {             // komín na hřebeni
          const k = [h1[0] + (h2[0] - h1[0]) * 0.3, h1[1] - 0.6, h1[2] + (h2[2] - h1[2]) * 0.3], s = 0.32, v = 1.7, kb = '#8b5a47';
          const r8 = [[-s, 0, -s], [s, 0, -s], [s, 0, s], [-s, 0, s]].map(([a, y, c]) => [k[0] + a, k[1], k[2] + c]), t8 = r8.map(p => [p[0], p[1] + v, p[2]]);
          for (let j = 0; j < 4; j++) { const a = r8[j], c = r8[(j + 1) % 4], ta = t8[j], tc = t8[(j + 1) % 4]; tri(R, a, c, tc, kb); tri(R, a, tc, ta, kb); }
          tri(R, t8[0], t8[1], t8[2], kb); tri(R, t8[0], t8[2], t8[3], kb);
        }
      } else {
        const vr = [cx, hor + vys, cz];
        e.forEach((a, i) => tri(R, a, vr, e[(i + 1) % e.length], stre));
      }
    });
    const hotovo = (o, mat) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(o.c, 3));
      if (o.u) g.setAttribute('uv', new THREE.Float32BufferAttribute(o.u, 2));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; this.scena.add(m);
    };
    hotovo(S, new THREE.MeshLambertMaterial({ map: okna, vertexColors: true, side: THREE.DoubleSide }));
    this.mat.strecha = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    hotovo(R, this.mat.strecha);
  }

  postavVleky() {
    const kov = new THREE.MeshStandardMaterial({ color: '#5f7d72', metalness: 0.5, roughness: 0.5 }), body = [];
    for (const v of this.trat.data.vleky) for (let i = 0; i < v.p.length - 1; i++) {
      const [a, b] = [v.p[i], v.p[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 70)), h = v.k === 'chair_lift' ? 11 : 7;
      let min;
      for (let k = 0; k <= n; k++) {
        const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n; if (this.vzdal(x, z) < 12) { min = null; continue; }
        const y = this.povrch(x, z), s = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, h, 6), kov); s.position.set(x, y + h / 2, z);
        const r = new THREE.Mesh(new THREE.BoxGeometry(3, 0.2, 0.25), kov); r.position.set(x, y + h, z); r.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]);
        this.scena.add(s, r);
        if (min) body.push(...min, x, y + h, z); min = [x, y + h, z];
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(body, 3));
    this.scena.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#2b3438' })));
  }

  postavOblohu() {
    const sc = this.scena;
    const u = this.uObloha = { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, c: { value: new THREE.Color() }, s: { value: new THREE.Vector3() }, sl: { value: new THREE.Color() }, mraky: { value: 0.5 } };
    this.kopule = new THREE.Mesh(new THREE.SphereGeometry(Math.hypot(this.mW, this.mH) / 2 + 5200, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: u,
      vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 v; uniform vec3 a, b, c, s, sl; uniform float mraky;
        float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        void main(){ vec3 d = normalize(v); float y = max(d.y, 0.);
          vec3 k = mix(c, b, smoothstep(0., .16, y)); k = mix(k, a, smoothstep(.1, .75, y));
          vec2 p = d.xz / (y + .12) * 1.5; float f = n(p)*.5 + n(p*2.1)*.27 + n(p*4.3)*.14 + n(p*9.)*.09;
          float m = smoothstep(1. - mraky, 1.25 - mraky, f) * smoothstep(.02, .2, y);
          k = mix(k, mix(vec3(1.), b, .18 + .3 * smoothstep(.5, .9, f)), m * .85);
          float q = max(dot(d, s), 0.); k += sl * (pow(q, 900.) * 3. + pow(q, 12.) * .16) * (1. - m * .6);
          gl_FragColor = vec4(k, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.kopule.renderOrder = -1; this.kopule.frustumCulled = false; sc.add(this.kopule);

    // Hřebeny za okrajem mapy a Praděd s vysílačem
    const P = [], I = [], n = 220, cx = this.x0 + this.mW / 2, cz = this.z0 + this.mH / 2, R0 = Math.hypot(this.mW, this.mH) / 2 + 700;
    for (let r = 0; r < 3; r++) for (let i = 0; i <= n; i++) {
      const a = i / n * 6.2832, q = i % n, R = [R0, R0 + 1400, R0 + 3200][r];
      const v = 700 + r * 130 + 420 * sum(q / 14 + r * 9, r) + 120 * sum(q / 4, r + 5);
      P.push(cx + Math.sin(a) * R, v, cz + Math.cos(a) * R, cx + Math.sin(a) * R, 200, cz + Math.cos(a) * R);
      if (i < n) { const k = (r * (n + 1) + i) * 2; I.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    this.mat.hreben = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const hr = new THREE.Mesh(g, this.mat.hreben); hr.frustumCulled = false; sc.add(hr);
    // Praděd na skutečném místě (kousek za jižním okrajem mapy) s vysílačem
    const praded = new THREE.Mesh(new THREE.ConeGeometry(1900, 700, 24), this.mat.hreben); praded.position.set(6110, 1141, 3393);
    const vez = new THREE.Mesh(new THREE.CylinderGeometry(4, 13, 146, 10), new THREE.MeshBasicMaterial({ color: '#dfe5e8' })); vez.position.set(6110, 1561, 3393);
    sc.add(praded, vez);

    this.slunce = new THREE.DirectionalLight(); const s = this.slunce; s.castShadow = true; s.shadow.mapSize.set(2048, 2048);
    Object.assign(s.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 10, far: 420 }); s.shadow.bias = -0.0004; s.shadow.normalBias = 0.05;
    s.shadow.camera.layers.enable(2);
    this.okoli = new THREE.HemisphereLight(); sc.add(s, s.target, this.okoli);
    this.smerSlunce = new THREE.Vector3(); sc.fog = new THREE.FogExp2('#fff', 0.0002);
  }

  // --- Roční období --------------------------------------------------------
  obdobi(id, renderer) {
    const p = PALETY[id], m = this.mat, C = new THREE.Color(), D = new THREE.Color(), E = new THREE.Color();
    for (const k of ['les', 'louka', 'paseka', 'skala', 'voda']) this.uBarvy['u' + k[0].toUpperCase() + k.slice(1)].value.set(p[k]);
    this.uBarvy.uSezona.value.set(+(id === 'leto'), +(id === 'podzim'), +(id === 'zima'));
    const obarvi = (g, [a, b]) => { C.set(a); D.set(b); const c = g.attributes.color; g.userData.K.forEach((k, i) => { E.copy(C).lerp(D, k); c.setXYZ(i, E.r, E.g, E.b); }); c.needsUpdate = true; };
    obarvi(this.geo.smrk, p.smrk); obarvi(this.geo.list, p.list);
    if (p.trava) obarvi(this.geo.trava, p.trava); this.travaVidet = !!p.trava;
    const strom = (c, x, y, w, h) => {
      for (let v = 0; v < 9; v++) {
        const q = v / 9, yy = y - h * (0.06 + q * 0.86), r = w * 0.5 * (1 - q) ** 0.9 + 1;
        const g = c.createLinearGradient(x - r, 0, x + r, 0); g.addColorStop(0, p.smrk[1]); g.addColorStop(0.45, p.smrk[0]); g.addColorStop(1, C.set(p.smrk[0]).lerp(D.set(p.smrk[1]), 0.35).getStyle());
        c.fillStyle = g; c.beginPath(); c.moveTo(x, yy - h * 0.2);
        for (let i = 0; i <= 12; i++) { const t = i / 12 * 2 - 1; c.lineTo(x - t * -r, yy + (i % 2 ? -h * 0.03 : h * 0.02) * (1 - Math.abs(t) * 0.5) + Math.abs(t) * h * 0.012); }
        c.fill();
      }
    };
    m.karta.map?.dispose(); m.shluk.map?.dispose();
    m.karta.map = platno(128, 256, c => strom(c, 64, 254, 118, 250));
    m.shluk.map = platno(256, 256, c => { for (const [x, h, w] of [[70, 190, 84], [188, 205, 88], [128, 240, 100], [34, 150, 66], [224, 160, 64]]) strom(c, x, 255, w, h); });
    m.karta.needsUpdate = m.shluk.needsUpdate = true;
    m.silnice.color.set(p.silnice[0]); m.silnice.roughness = p.silnice[1]; m.silnice.envMapIntensity = id === 'podzim' ? 1.3 : 0.5;
    m.cary.opacity = id === 'zima' ? 0.25 : 1; m.krajnice.color.set(p.krajnice);
    if (m.cesta) { m.cesta.color.copy(m.silnice.color); m.cesta.roughness = m.silnice.roughness; m.polni.color.set(p.krajnice); }
    if (m.voda) { m.voda.color.set(p.voda); m.voda.roughness = id === 'zima' ? 0.5 : 0.12; }
    if (m.chataStrecha) m.chataStrecha.emissive.set(p.snih ? '#9aa3ab' : '#000');
    m.strecha.color.set(p.snih ? '#ffffff' : '#ffffff'); m.strecha.emissive.set(p.snih ? '#8d979f' : '#000');
    m.hreben.color.set(p.les).lerp(C.set(p.mlha), 0.35);
    const u = this.uObloha; u.a.value.set(p.obloha[0]); u.b.value.set(p.obloha[1]); u.c.value.set(p.obloha[2]); u.sl.value.set(p.slunce); u.mraky.value = id === 'podzim' ? 0.68 : 0.5;
    this.smerSlunce.set(...p.smer).normalize(); u.s.value.copy(this.smerSlunce);
    this.slunce.color.set(p.slunce); this.slunce.intensity = p.sila;
    this.okoli.color.set(p.okoli[0]); this.okoli.groundColor.set(p.okoli[1]); this.okoli.intensity = p.okoli[2];
    this.scena.fog.color.set(p.mlha); this.scena.fog.density = p.hustota;
    // Odrazy na laku: obloha nahoře, les dole
    const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(), k = this.kopule.clone(); k.position.set(0, 0, 0); k.scale.setScalar(0.01);
    const zem = new THREE.Mesh(new THREE.CylinderGeometry(60, 60, 14, 32, 1, true), new THREE.MeshBasicMaterial({ color: p.les, side: THREE.BackSide }));
    const dno = new THREE.Mesh(new THREE.CircleGeometry(60, 32), new THREE.MeshBasicMaterial({ color: p.silnice[0] })); dno.rotation.x = -Math.PI / 2; dno.position.y = -2;
    es.add(k, zem, dno);
    this.envStatic?.dispose(); this.scena.environment = this.envStatic = pm.fromScene(es, 0.01, 0.1, 200).texture; this.scena.environmentIntensity = 0.75; pm.dispose();
    this.snih = p.snih;
  }
}
