// Úprava obrazu: vyhlazení hran, záře světel, barevné ladění, viněta a rozmazání okrajů v rychlosti.
import * as THREE from 'three';
import { EffectComposer } from '../vendor/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/addons/postprocessing/RenderPass.js';
import { ShaderPass } from '../vendor/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from '../vendor/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/addons/postprocessing/OutputPass.js';

// msaa: vzorky vyhlazení, stin: velikost stínové mapy, rozliseni: nejvyšší poměr pixelů,
// blizko / dohled / trava: do kolika metrů se kreslí celé stromy, stromy vůbec a tráva
export const KVALITY = [
  { id: 'mobil', jmeno: 'Mobil', popis: 'Pro telefony: bližší dohled stromů, bez trávy a úprav obrazu', efekty: false, msaa: 0, stin: 1024, rozliseni: 1, zare: 0, blizko: 80, dohled: 800, trava: 0 },
  { id: 'nizka', jmeno: 'Nízká', popis: 'Bez úprav obrazu, pro slabší počítače', efekty: false, msaa: 0, stin: 1024, rozliseni: 1, zare: 0 },
  { id: 'stredni', jmeno: 'Střední', popis: 'Barevné ladění a vyhlazení', efekty: true, msaa: 2, stin: 2048, rozliseni: 1.25, zare: 0, odrazy: 0 },
  { id: 'vysoka', jmeno: 'Vysoká', popis: 'Záře světel, ostřejší stíny', efekty: true, msaa: 4, stin: 2048, rozliseni: 1.5, zare: 1, odrazy: 128 },
  { id: 'ultra', jmeno: 'Ultra', popis: 'Plné rozlišení a nejostřejší stíny', efekty: true, msaa: 4, stin: 4096, rozliseni: 2, zare: 1, odrazy: 256 },
];

const Dokonceni = {
  uniforms: { tDiffuse: { value: null }, rychlost: { value: 0 }, cas: { value: 0 }, pomer: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float rychlost, cas, pomer; varying vec2 vUv;
    float sum(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + cas) * 43758.5453); }
    void main(){
      vec2 d = vUv - .5; float r = length(d * vec2(pomer, 1.));
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // rozmazání okrajů v rychlosti (střed zůstává ostrý)
      float s = rychlost * smoothstep(.25, .75, r);
      if (s > .001) { vec3 a = c; for (int i = 1; i <= 6; i++) a += texture2D(tDiffuse, vUv - d * s * float(i) * .012).rgb; c = a / 7.; }
      // barevné ladění: víc kontrastu a sytosti, teplejší světla, chladnější stíny
      float l = dot(c, vec3(.2126, .7152, .0722));
      c = mix(vec3(l), c, 1.12);
      c = (c - .5) * 1.06 + .5;
      c += vec3(.012, .004, -.01) * smoothstep(.4, 1., l) + vec3(-.006, 0., .01) * (1. - smoothstep(0., .35, l));
      c *= 1. - .28 * smoothstep(.45, 1.1, r);                       // viněta
      c += (sum(vUv * 731.) - .5) / 255.;                              // zrno proti pruhům v obloze
      gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
    }`,
};

export class Obraz {
  constructor(r, scena, kam) {
    Object.assign(this, { r, scena, kam, rychlost: 0, sloz: null });
  }

  nastav(id, slunce) {
    const k = this.k = KVALITY.find(q => q.id === id) || KVALITY.find(k => k.id === 'vysoka');
    if (slunce && slunce.shadow.mapSize.x !== k.stin) { slunce.shadow.mapSize.set(k.stin, k.stin); slunce.shadow.map?.dispose(); slunce.shadow.map = null; }
    if (this.kostka) { this.scena.environment = this.puvodni; this.kostka.renderTarget.dispose(); this.kostka = null; }
    this.sloz?.renderTarget1.dispose(); this.sloz?.renderTarget2.dispose(); this.sloz = null;
    if (!k.efekty) return;
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: k.msaa });
    const s = this.sloz = new EffectComposer(this.r, rt);
    s.addPass(new RenderPass(this.scena, this.kam));
    if (k.zare) { this.zare = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.55, 0.92); s.addPass(this.zare); }
    s.addPass(new OutputPass());
    this.dok = new ShaderPass(Dokonceni); s.addPass(this.dok);
    this.velikost();
  }

  velikost() {
    if (!this.sloz) return;
    this.sloz.setPixelRatio(this.r.getPixelRatio()); this.sloz.setSize(innerWidth, innerHeight);
    this.dok.uniforms.pomer.value = innerWidth / innerHeight;
  }

  // Odlesky okolí na laku: kostková kamera u auta snímá les, silnici a oblohu.
  odrazy(pozice, skryj) {
    const k = this.k;
    if (!k.odrazy) { if (this.kostka) { this.scena.environment = this.puvodni; this.kostka = null; } return; }
    if (!this.kostka) {
      const rt = new THREE.WebGLCubeRenderTarget(k.odrazy, { type: THREE.HalfFloatType, generateMipmaps: false });
      this.kostka = new THREE.CubeCamera(0.5, 1200, rt); this.snimek = 0;
    }
    if (this.scena.environment !== this.kostka.renderTarget.texture) { this.puvodni = this.scena.environment; this.scena.environment = this.kostka.renderTarget.texture; }
    // Každý snímek jen jedna stěna kostky, aby se zátěž rozložila a hra necukala.
    const kk = this.kostka, r = this.r, i = this.snimek++ % 6, rt = kk.renderTarget;
    if (kk.coordinateSystem !== r.coordinateSystem) { kk.coordinateSystem = r.coordinateSystem; kk.updateCoordinateSystem(); }
    if (i === 0) { kk.position.set(pozice.x, pozice.y + 0.9, pozice.z); kk.updateMatrixWorld(true); }
    for (const o of skryj) o.visible = false;
    const pred = r.getRenderTarget();
    r.setRenderTarget(rt, i); r.render(this.scena, kk.children[i]); r.setRenderTarget(pred);
    for (const o of skryj) o.visible = true;
    if (i === 5) rt.texture.needsPMREMUpdate = true;
  }

  render(dt, rychlost = 0) {
    if (!this.sloz) { this.r.render(this.scena, this.kam); return; }
    const cil = Math.min(1, Math.max(0, (rychlost - 33) / 40));       // od 120 km/h
    this.rychlost += (cil - this.rychlost) * Math.min(1, dt * 3);
    const u = this.dok.uniforms; u.rychlost.value = this.rychlost; u.cas.value = (u.cas.value + 0.37) % 100;
    this.sloz.render(dt);
  }
}
