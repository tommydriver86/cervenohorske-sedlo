// Hlavní smyčka: menu, vstup, kamery, závod a HUD.
import * as THREE from 'three';
import { Trat } from './trat.js';
import { Svet } from './svet.js';
import { Vuz } from './fyzika.js';
import { Model, Kour, Stopy, Zvuk } from './efekty.js';
import { AUTA, POCASI, ASISTENTI } from './auta.js';
import { Obraz, KVALITY } from './obraz.js';
import { Dotyk, jeDotyk } from './dotyk.js';

const $ = id => document.getElementById(id), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const cas = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0').replace('.', ',')}`;
const cislo = n => Math.round(n).toLocaleString('cs-CZ');
const znovu = async (f, n = 4) => { for (let i = 0; ; i++) { try { return await f(); } catch (e) { if (i >= n) throw e; await new Promise(r => setTimeout(r, 700 * (i + 1))); } } };   // zkusí znovu při výpadku sítě

const KLIC = 'hillclimb-sedlo-v1';
let ulozeno = {};
try { ulozeno = JSON.parse(localStorage.getItem(KLIC)) || {}; } catch {}
const nast = { auto: 'm3', pocasi: 'leto', asistent: 'drift', razeni: 'auto', zvuk: true, kamera: 0, kvalita: jeDotyk ? 'mobil' : 'vysoka', rizeni: 'naklon', start: 'kouty', trat: 'mlyn', rekordy: {}, ...ulozeno };   // trat = id cíle
const MISTA = [{ id: 'kouty', jmeno: 'Kouty', popis: 'Kouty nad Desnou, 605 m n. m.' }, { id: 'sedlo', jmeno: 'Sedlo', popis: 'Červenohorské sedlo, 1013 m n. m.' }, { id: 'mlyn', jmeno: 'Chata Na Mlýně', popis: 'Parkoviště u Chaty Na Mlýně, údolí Bělé' }];
const uloz = () => { try { localStorage.setItem(KLIC, JSON.stringify(nast)); } catch {} };

const r = new THREE.WebGLRenderer({ canvas: $('platno'), antialias: true, powerPreference: 'high-performance' });
r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.08;
const kam = new THREE.PerspectiveCamera(60, 1, 0.25, 16000); kam.layers.enable(1);   // vrstva 1 = podrobné stromy (bez odlesků na autě)
let obraz, meritko = Math.min(devicePixelRatio, (KVALITY.find(k => k.id === nast.kvalita) || KVALITY.find(k => k.id === 'vysoka')).rozliseni);
const velikost = () => { r.setPixelRatio(meritko); r.setSize(innerWidth, innerHeight, false); kam.aspect = innerWidth / innerHeight; kam.updateProjectionMatrix(); obraz?.velikost(); };
addEventListener('resize', velikost); velikost();

let stav = 'nacitani', hlavni, trat, svet, vuz, model, kour, stopy;
const zvuk = new Zvuk(); zvuk.zap = nast.zvuk;
const modely = {};
const naStav = s => { stav = document.body.dataset.stav = s; };
const hlas = (t, p) => { $('nacText').textContent = t; $('nacPruh').style.width = p * 100 + '%'; };
const vyber = (pole, id) => pole.find(x => x.id === id) || pole[0];

// --- Vstup ---------------------------------------------------------------
const kl = {}, vst = { rizeni: 0, plyn: 0, brzda: 0, rucka: false, rucne: false, nahoru: false, dolu: false };
const MAPA = { ArrowUp: 'plyn', KeyW: 'plyn', ArrowDown: 'brzda', KeyS: 'brzda', ArrowLeft: 'vlevo', KeyA: 'vlevo', ArrowRight: 'vpravo', KeyD: 'vpravo', Space: 'rucka' };
addEventListener('keydown', e => {
  if (stav === 'jizda' && (MAPA[e.code] || e.code === 'Tab')) e.preventDefault();
  if (e.repeat) return;
  kl[MAPA[e.code]] = true;
  if (e.code === 'KeyM') { nast.zvuk = zvuk.zap = !zvuk.zap; uloz(); zprava(zvuk.zap ? 'Zvuk zapnutý' : 'Zvuk vypnutý', 1, true); }
  if (stav === 'jizda') {
    if (e.code === 'KeyC') { nast.kamera = (nast.kamera + 1) % 5; kamPoz = null; uloz(); }
    if (e.code === 'KeyR') zpet();
    if (e.code === 'KeyE' || e.code === 'ShiftLeft') vst.nahoru = true;
    if (e.code === 'KeyQ' || e.code === 'ControlLeft') vst.dolu = true;
    if (e.code === 'Escape' || e.code === 'KeyP') naStav('pauza');
  } else if (stav === 'pauza' && (e.code === 'Escape' || e.code === 'KeyP')) naStav('jizda');
  else if (stav === 'menu') {
    if (e.code === 'ArrowLeft') jineAuto(-1); else if (e.code === 'ArrowRight') jineAuto(1); else if (e.code === 'Enter' && e.target === document.body) jed();
  }
});
addEventListener('keyup', e => { kl[MAPA[e.code]] = false; });
addEventListener('blur', () => { for (const k in kl) kl[k] = false; if (stav === 'jizda' && zavod?.t > 0) naStav('pauza'); });

let padPred = [];
// Telefon: pedály a tlačítka na displeji, zatáčení náklonem (body.dotyk zapíná ovládání ve stylech).
const dotyk = jeDotyk ? new Dotyk(kl, {
  pauza: () => { if (stav === 'jizda') naStav('pauza'); }, kamera: () => { nast.kamera = (nast.kamera + 1) % 5; kamPoz = null; uloz(); },
  zpet: () => zpet(), nahoru: () => { vst.nahoru = true; }, dolu: () => { vst.dolu = true; },
}) : null;
let naklonTed = false;     // náklon opravdu posílá data (jen přes https, na iPhonu po povolení)
const tridy = () => { const c = document.body.classList; c.toggle('dotyk', jeDotyk); c.toggle('ovl-naklon', naklonTed); c.toggle('ovl-tlacitka', !naklonTed); c.toggle('rucne', nast.razeni === 'rucne'); };
// Musí běžet přímo z klepnutí na „Na start“ (povolení senzorů, celá obrazovka).
const pripravDotyk = () => {
  if (!dotyk) return;
  dotyk.naCelou(); naklonTed = false; tridy();
  if (nast.rizeni !== 'naklon') return;
  dotyk.zapniNaklon().then(ok => {
    if (!ok) { zprava('Náklon není povolený, řídíš tlačítky', 2.5, true); return; }
    setTimeout(() => { naklonTed = dotyk.ziva; tridy(); if (!naklonTed) zprava('Náklon nefunguje (hra musí běžet přes https), řídíš tlačítky', 3.5, true); }, 900);
  });
};
const ctiVstup = dt => {
  const p = [...(navigator.getGamepads?.() || [])].find(g => g?.connected && g.mapping === 'standard');
  let cil = (kl.vlevo ? 1 : 0) - (kl.vpravo ? 1 : 0), plyn = kl.plyn ? 1 : 0, brzda = kl.brzda ? 1 : 0, rucka = !!kl.rucka, rychl = cil === 0 || cil * vst.rizeni < 0 ? 7 : 3.6;
  if (naklonTed && dotyk.ziva) { cil = dotyk.rizeni; rychl = 14; }
  if (p) {
    const x = p.axes[0], a = Math.abs(x);
    if (a > 0.08) { cil = -Math.sign(x) * ((a - 0.08) / 0.92) ** 1.5; rychl = 14; }
    plyn = Math.max(plyn, p.buttons[7].value); brzda = Math.max(brzda, p.buttons[6].value); rucka ||= p.buttons[0].pressed;
    const stisk = i => p.buttons[i]?.pressed && !padPred[i];
    if (stav === 'jizda') { if (stisk(5)) vst.nahoru = true; if (stisk(4)) vst.dolu = true; if (stisk(3)) { nast.kamera = (nast.kamera + 1) % 5; kamPoz = null; } if (stisk(1)) zpet(); if (stisk(9)) naStav('pauza'); }
    else if (stisk(9) || stisk(0)) { if (stav === 'pauza') naStav('jizda'); else if (stav === 'menu') jed(); else if (stav === 'cil') jed(); }
    padPred = p.buttons.map(b => b.pressed);
  }
  // ve vysoké rychlosti se volant natáčí pomaleji (stabilnější přímky), vracení zůstává rychlé
  const V = vuz?.rychlost ?? 0, tlum = cil === 0 || cil * vst.rizeni < 0 ? 1 / (1 + V / 70) : 1 / (1 + V / 45);
  vst.rizeni += clamp(cil - vst.rizeni, -rychl * tlum * dt, rychl * tlum * dt);
  Object.assign(vst, { plyn, brzda, rucka, rucne: nast.razeni === 'rucne' });
  vibrace(p, dt);
};

// Vibrace gamepadu: silný motor = náraz a krajnice, slabý = smyk pneumatik, omezovač a ABS.
let vibT = 0;
const vibrace = (p, dt) => {
  const a = p?.vibrationActuator; vibT -= dt;
  if (!a || stav !== 'jizda' || !vuz || vibT > 0) return;
  vibT = 0.08;
  const V = vuz.rychlost, smyk = Math.max(...vuz.kola.map(k => k.mimo ? 0 : k.smyk)), mimo = vuz.kola.filter(k => k.mimo).length / 4;
  const abs = vuz.brzda > 0.5 && vuz.asistent.abs && vuz.kola.some(k => k.prokluz < -0.1) && V > 3 ? 0.3 : 0;
  const silna = clamp(otres * 0.9 + mimo * 0.5 * Math.min(1, V / 12) + abs * 0.5, 0, 1);
  const slaba = clamp(smyk * 0.7 + (vuz.omezeni ? 0.25 : 0) + abs + (V > 45 ? 0.04 : 0), 0, 1);
  if (silna + slaba < 0.03) return;
  a.playEffect('dual-rumble', { duration: 110, strongMagnitude: silna, weakMagnitude: slaba }).catch(() => {});
};

// --- Kamera ----------------------------------------------------------------
let kamPoz = null, kamSmer = 0, otres = 0;
const cilK = new THREE.Vector3(), b = new THREE.Vector3();
const KAMERY = [[5.6, 1.75, 1.0, 60], [8.2, 2.7, 1.1, 58], [0, 0, 0, 72], [0, 0, 0, 66], [0, 0, 0, 68]];
const kamera = dt => {
  const [zad0, vys0, mir0, fov] = KAMERY[nast.kamera], V = vuz.rychlost, p = model.koren.position;
  const km = vuz.auto.kamera ?? 1, zad = zad0 * km, vys = vys0 * km, mir = mir0 * km;     // velká auta mají kameru dál
  otres = Math.max(0, otres - dt * 2.4);
  const blizko = nast.kamera === 4 ? 0.04 : 0.25;
  if (kam.near !== blizko) { kam.near = blizko; kam.updateProjectionMatrix(); }
  for (const s of model.skla) s.visible = nast.kamera !== 4;
  for (const m of model.sklaMat) { const k = nast.kamera === 4; if (m.transparent !== k) { m.transparent = k; m.opacity = k ? 0.12 : 1; m.depthWrite = !k; m.needsUpdate = true; } }
  if (nast.kamera === 4) {
    // Kokpit: oči řidiče vlevo pod střechou, pohled dopředu, hlava se lehce pohupuje se zrychlením.
    const a = vuz.auto, o = a.kokpit || [a.sirka * 0.2, (model.strecha ?? 1.35) - 0.32, -a.delka * 0.06];
    b.set(o[0] - clamp(vuz.ay * 0.004, -0.05, 0.05), o[1], o[2] - clamp(vuz.ax * 0.004, -0.05, 0.05)); model.koren.localToWorld(b); kam.position.copy(b);
    cilK.set(o[0] * 0.6, o[1] - 0.9, 30); model.koren.localToWorld(cilK); kam.lookAt(cilK);
  } else if (nast.kamera > 1) {
    const kapota = nast.kamera === 2, a = vuz.auto;
    b.set(0, kapota ? a.oci?.[0] ?? 1.18 : 0.62, kapota ? a.oci?.[1] ?? a.delka * 0.17 : a.delka / 2 + 0.1); model.koren.localToWorld(b); kam.position.copy(b);
    cilK.set(0, kapota ? (a.oci?.[0] ?? 1.18) - 0.18 : 0.6, 30); model.koren.localToWorld(cilK); kam.lookAt(cilK);
  } else {
    // Kamera se drží mezi směrem vozu a směrem jízdy, takže je drift vidět z boku.
    const jizda = V > 4 && vuz.u > 0 ? Math.atan2(vuz.vx, vuz.vz) : vuz.psi;
    const chce = vuz.psi + Math.atan2(Math.sin(jizda - vuz.psi), Math.cos(jizda - vuz.psi)) * 0.62;
    if (!kamPoz) { kamPoz = new THREE.Vector3(); kamSmer = chce; }
    kamSmer += Math.atan2(Math.sin(chce - kamSmer), Math.cos(chce - kamSmer)) * (1 - Math.exp(-dt * 6.5));
    const d = zad + Math.min(1.5, V * 0.022) - clamp(vuz.ax * 0.04, -0.4, 0.4);
    const kx = p.x - Math.sin(kamSmer) * d, kz = p.z - Math.cos(kamSmer) * d;
    const pod = trat.najdi(kx, kz, vuz.misto.i).y;
    kamPoz.set(kx, Math.max(p.y - vuz.misto.sklon * d * 0.6, pod) + vys, kz);
    kam.position.copy(kamPoz); kam.lookAt(p.x + Math.sin(kamSmer) * 4, p.y + mir + vuz.misto.sklon * 3, p.z + Math.cos(kamSmer) * 4);
  }
  if (nast.kamera < 2 && V > 33) { const q = (V - 33) * 0.0004, t = performance.now() / 1000; kam.position.y += Math.sin(t * 37) * q + Math.sin(t * 23) * q; }   // chvění ve vysoké rychlosti
  if (otres > 0) kam.position.add(b.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(otres * 0.18));
  const f = fov + Math.min(16, V * 0.2);
  if (Math.abs(kam.fov - f) > 0.1) { kam.fov += (f - kam.fov) * Math.min(1, dt * 4); kam.updateProjectionMatrix(); }
};

// --- Závod -------------------------------------------------------------------
let zavod = null, mezicasy = [];
// Mezičasy zvolené trasy: za každou serpentinou, na sedle a na odbočce v Domašově (v obou směrech).
const mezi = () => {
  const z = trat.obracene ? -1 : 1, d = hlavni.data;
  const m = d.serpentiny.map(([s], n) => ({ s: s + 35 * z, jmeno: `${n + 1}. serpentina` }));
  m.push({ s: hlavni.mista.sedlo.cil, jmeno: 'Červenohorské sedlo' });
  if (d.body?.domasov) m.push({ s: d.body.domasov + 30 * z, jmeno: 'Domašov' });
  return m.map(x => ({ ...x, s: trat.naUsek(x.s) })).filter(x => x.s > 20 && x.s < trat.delka - 20).sort((a, b) => a.s - b.s);
};
// Rekordy: trasy z Koutů mají původní klíče, ostatní start i cíl.
const klicRek = () => `${nast.auto}-${nast.pocasi}` + (nast.start !== 'kouty' ? `-${nast.start}-${nast.trat}` : nast.trat === 'sedlo' ? '' : '-' + nast.trat);
const cile = () => MISTA.filter(m => m.id !== nast.start && hlavni.mista[m.id]);
// Postaví závodní úsek podle zvoleného startu a cíle a přesune na něj auto.
const nastavTrasu = () => {
  if (!hlavni.mista[nast.start]) nast.start = 'kouty';
  if (!cile().some(m => m.id === nast.trat)) nast.trat = cile()[0].id;
  trat = hlavni.usek(nast.start, nast.trat); svet?.nastavTrasu(nast.start, nast.trat); mezicasy = mezi();
  if (svet) teckaNa = mapa();
  if (vuz) { vuz.trat = trat; vuz.naStart(-9); }
};
const novyZavod = () => ({ t: -3.4, body: 0, retez: 0, uhel: 0, klid: 0, nej: 0, max: 0, mezi: [], narazy: 0, dalsi: 0, poc: 4, driftMax: 0 });

function jed() {
  zvuk.start(); document.activeElement?.blur();
  vuz.pocasi = vyber(POCASI, nast.pocasi); vuz.asistent = vyber(ASISTENTI, nast.asistent); vuz.naStart(0.6 - vuz.auto.delka / 2);
  zavod = novyZavod(); stopy.smaz(); kamPoz = null; $('hMezi').textContent = ''; $('drift').className = ''; naStav('jizda');
}
function zpet() {
  if (!zavod || zavod.t < 0 || zavod.hotovo != null) return;
  const s = Math.max(0, vuz.misto.s); vuz.naStart(s); kamPoz = null; ztrata(); stopy.posl.fill(null);
}
let zprT = 0;
const zprava = (t, d = 1, mala = false) => { const z = $('zprava'); z.textContent = t; z.className = 'je' + (mala ? ' mala' : ''); clearTimeout(zprT); zprT = setTimeout(() => z.classList.remove('je'), d * 1000); };
const ztrata = () => { if (zavod.retez > 100) { $('drift').className = 'je ztrata'; setTimeout(() => $('drift').classList.remove('je'), 700); } zavod.retez = 0; };

function pravidla(dt) {
  const z = zavod, s = vuz.misto.s;
  if (z.hotovo != null) return;
  const pred = z.t; z.t += dt;
  if (pred < 0) {
    const n = Math.ceil(-z.t);
    if (n !== z.poc && n <= 3) { z.poc = n; if (n > 0) { zprava(n, 0.7); zvuk.ton(440); } }
    if (z.t >= 0) { zprava('Jeď!', 0.9); zvuk.ton(880, 0.5); z.t = 0; dotyk?.vyrovnej(); }
    return;
  }
  z.max = Math.max(z.max, vuz.rychlost * 3.6);
  // Mezičasy za serpentinami, na sedle a na odbočce v Domašově
  const H = mezicasy, rek = nast.rekordy[klicRek()];
  if (z.dalsi < H.length && s > H[z.dalsi].s) {
    z.mezi.push(z.t); const m = $('hMezi'), roz = rek?.mezi?.[z.dalsi] != null ? z.t - rek.mezi[z.dalsi] : null;
    m.textContent = `${H[z.dalsi].jmeno} ${roz == null ? cas(z.t) : (roz > 0 ? '+' : '−') + Math.abs(roz).toFixed(2).replace('.', ',')}`;
    m.className = roz == null ? '' : roz > 0 ? 'horsi' : 'lepsi'; z.dalsi++;
  }
  // Drift: body za úhel × rychlost, řetěz se připíše po srovnání auta
  const uh = Math.abs(vuz.beta) * 57.3, d = $('drift');
  if (uh > 11 && uh < 120 && vuz.rychlost > 7 && vuz.u > -2) {
    z.retez += uh * vuz.rychlost * dt * 0.55 * (1 + Math.min(2, z.retez / 4000)); z.klid = 0; z.driftMax = Math.max(z.driftMax, uh);
    if (z.retez > 100) { d.className = 'je'; $('hDrift').textContent = cislo(z.retez); $('hDriftInfo').textContent = `drift ${uh.toFixed(0)}°`; }
  } else if (z.retez && (z.klid += dt) > 0.9) {
    if (z.retez > 100) { z.body += z.retez; z.nej = Math.max(z.nej, z.retez); $('hDriftInfo').textContent = 'připsáno'; setTimeout(() => { if (!zavod?.retez) d.classList.remove('je'); }, 600); }
    z.retez = 0;
  }
  if (vuz.naraz > 1.2) { z.narazy++; otres = Math.min(1, vuz.naraz / 8); zvuk.naraz(vuz.naraz); if (vuz.naraz > 2.5) ztrata(); }
  vuz.naraz = 0;
  if (s < trat.delka) return;
  // Cíl
  z.body += z.retez; z.nej = Math.max(z.nej, z.retez); z.retez = 0; z.hotovo = z.t;
  const novy = !rek || z.t < rek.cas, drB = Math.max(rek?.drift || 0, Math.round(z.body));
  nast.rekordy[klicRek()] = { ...(novy ? { cas: z.t, mezi: z.mezi } : rek), drift: drB }; uloz();
  const NADPIS = { sedlo: ['Sedlo dobyto', 'Jsi na sedle'], mlyn: ['Dojel jsi k Mlýnu', 'Jsi u Mlýna'], kouty: ['Sjel jsi do Koutů', 'Jsi dole v Koutech'] }[nast.trat];
  $('cNadpis').textContent = novy ? (rek ? 'Nový rekord!' : NADPIS[0]) : NADPIS[1]; $('cCas').textContent = cas(z.t);
  $('cData').innerHTML = [['Nejlepší čas', cas(Math.min(z.t, rek?.cas ?? 1e9))], ['Průměr', cislo(trat.delka / z.t * 3.6) + ' km/h'], ['Maximum', cislo(z.max) + ' km/h'], ['Drift celkem', cislo(z.body)], ['Nejdelší drift', cislo(z.nej)], ['Největší úhel', cislo(z.driftMax) + '°'], ['Nárazy', z.narazy]]
    .map(([a, v]) => `<div><dt>${a}</dt><dd>${v}</dd></div>`).join('');
  zprava('Cíl!', 1.6); d.classList.remove('je');
  setTimeout(() => { if (zavod === z && stav === 'jizda') { naStav('cil'); $('znovu2').focus(); } }, 1900);
}

const mapa = () => {
  const a = Math.round(trat.start / trat.krok), e = Math.round((trat.start + trat.delka) / trat.krok);
  const X = [...trat.x.slice(a, e + 1)], Z = [...trat.z.slice(a, e + 1)], x0 = Math.min(...X), z0 = Math.min(...Z), m = Math.min(94 / (Math.max(...X) - x0), 184 / (Math.max(...Z) - z0));
  const p = (x, z) => [(x - x0) * m + 3, (z - z0) * m + 3];
  const l = []; for (let i = a; i <= e; i += 4) l.push(p(trat.x[i], trat.z[i]).map(v => v.toFixed(1)).join());
  $('mapa').innerHTML = `<polyline points="${l.join(' ')}" fill="none" stroke="#0d2a1c" stroke-width="6" stroke-linejoin="round"/><polyline points="${l.join(' ')}" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><circle r="4" fill="#d3202a" stroke="#fff" stroke-width="1.5" id="tecka"/>`;
  return () => { const [x, y] = p(vuz.x, vuz.z); $('tecka').setAttribute('transform', `translate(${x},${y})`); };
};
let teckaNa;
const hud = () => {
  const z = zavod; $('hCas').textContent = cas(z.hotovo ?? Math.max(0, z.t));
  $('hRych').textContent = Math.round(vuz.rychlost * 3.6); $('hStupen').textContent = vuz.stupen || 'R';
  const q = vuz.rpm / vuz.auto.omezovac; $('hRpm').style.clipPath = `inset(0 ${100 - clamp(q, 0, 1) * 100}% 0 0)`; $('otacky').className = q > 0.95 ? 'max' : '';
  $('hPlyn').style.transform = `scaleX(${vuz.plyn})`; $('hBrzda').style.transform = `scaleX(${vuz.brzda})`;
  $('hVyska').textContent = `${Math.round(vuz.misto.y)} m n. m.`; $('hKm').textContent = `${(clamp(vuz.misto.s, 0, trat.delka) / 1000).toFixed(2).replace('.', ',')} z ${(trat.delka / 1000).toFixed(1).replace('.', ',')} km`;
  teckaNa();
};

// --- Menu --------------------------------------------------------------------
let prepinani = 0;
async function dejAuto(id) {
  const n = ++prepinani; nast.auto = id; uloz(); popisAuta();
  const a = vyber(AUTA, id);
  if (!modely[id]) { const m = new Model(a); try { await m.nacti(); } catch (e) { return chyba(`Model ${a.jmeno} se nepodařilo načíst.`, e); } modely[id] = m; }
  if (n !== prepinani) return;
  if (model) svet.scena.remove(model.koren);
  model = modely[id]; svet.scena.add(model.koren);
  vuz = new Vuz(a, trat, vyber(POCASI, nast.pocasi), vyber(ASISTENTI, nast.asistent)); vuz.naStart(-9);
}
const jineAuto = d => { if (stav === 'menu') dejAuto(AUTA[(AUTA.findIndex(a => a.id === nast.auto) + d + AUTA.length) % AUTA.length].id); };
const popisAuta = () => {
  const a = vyber(AUTA, nast.auto), rk = nast.rekordy[klicRek()];
  $('vuzJmeno').textContent = `${a.znacka} ${a.jmeno}`; $('vuzPopis').textContent = a.popis;
  $('vuzData').innerHTML = [['Výkon', cislo(a.vykon * 1.36) + ' k'], ['Moment', a.moment + ' Nm'], ['Hmotnost', cislo(a.hmotnost) + ' kg'], ['Pohon', a.pohon]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  $('rekord').innerHTML = rk ? `Tvůj rekord ${cas(rk.cas)}<br>Drift ${cislo(rk.drift)} bodů` : 'Zatím bez rekordu';
};
const prepinac = (id, pole, klic, pak) => {
  const kresli = () => { $(id).innerHTML = (typeof pole === 'function' ? pole() : pole).map(p => `<button type="button" data-id="${p.id}" title="${p.popis || ''}" aria-pressed="${p.id === nast[klic]}">${p.jmeno}</button>`).join(''); };
  kresli(); $(id).onclick = e => { const x = e.target.dataset.id; if (!x) return; nast[klic] = x; uloz(); kresli(); $(id).querySelector(`[data-id=${x}]`).focus(); pak?.(); };
  return kresli;
};
const obdobi = () => { svet.obdobi(nast.pocasi, r); kour.m.uniforms.barva.value.set(nast.pocasi === 'leto' ? '#e6e8ea' : nast.pocasi === 'podzim' ? '#c9d3d8' : '#ffffff'); popisAuta(); };
const doMenu = () => { naStav('menu'); zavod = null; kamPoz = null; vuz.naStart(-9); popisAuta(); };

function chyba(t, e) { console.error(e); const d = document.createElement('p'); d.id = 'chyba'; d.textContent = t; document.body.append(d); }

// --- Smyčka --------------------------------------------------------------------
let posl = 0, snimky = 0, sCas = 0;
function efekty(dt) {
  const leto = vuz.pocasi.grip > 0.9, s = Math.sin(vuz.psi), c = Math.cos(vuz.psi);
  vuz.kola.forEach((k, i) => {
    const x = vuz.x + s * k.x + c * k.y, z = vuz.z + c * k.x - s * k.y, y = vuz.misto.y + 0.06;
    stopy.bod(i, x, y, z, k.mimo ? 0 : k.smyk * (leto ? 1 : 0.3) + (vuz.pocasi.id === 'zima' && vuz.rychlost > 1 ? 0.12 : 0), 0.13, vuz.vx, vuz.vz);
    const prach = k.mimo && vuz.rychlost > 5 ? 0.6 : !leto && vuz.rychlost > 12 ? 0.35 : 0, sila = Math.max(k.smyk * (leto ? 1.1 : 0.6), prach);
    if (sila > 0.12 && Math.random() < dt * 70 * sila) kour.pridej(x, y + 0.15, z, vuz.vx, vuz.vz, Math.min(1, sila));
  });
}
function smycka(t) {
  requestAnimationFrame(smycka);
  const d = (t - posl) / 1000 || 0.016; posl = t;
  snimek(Math.min(0.1, d), t);
  // Když počítač nestíhá, sníží se rozlišení.
  if (d < 0.1 && stav === 'jizda') { snimky++; sCas += d; if (sCas > 3) { const fps = snimky / sCas, cil = Math.min(devicePixelRatio, obraz.k.rozliseni); if (fps < 42 && meritko > 0.7) { meritko *= 0.82; velikost(); } else if (fps > 57 && meritko < cil) { meritko = Math.min(cil, meritko / 0.9); velikost(); } snimky = sCas = 0; } }
}
function snimek(dt, t) {
  if (!vuz || !model) return;
  ctiVstup(dt);
  if (stav === 'jizda' || stav === 'cil') {
    if (stav === 'jizda') pravidla(dt);
    const konec = zavod.hotovo != null, stoji = zavod.t < 0;
    vuz.aktualizuj(dt, konec ? { rizeni: clamp(Math.sin(trat.bod(vuz.misto.s + 12).smer - vuz.psi) * 3 - vuz.misto.d * 0.04, -1, 1), plyn: 0, brzda: vuz.rychlost > 1 ? 0.85 : 0, rucka: vuz.rychlost <= 1 } : stoji ? { rizeni: vst.rizeni, plyn: 0, brzda: 0, rucka: true } : vst);
    if (stoji) { vuz.vx = vuz.vz = vuz.r = 0; vuz.rpm += ((vst.plyn ? vuz.auto.omezovac * 0.6 : vuz.auto.volnobeh) - vuz.rpm) * dt * 5; }
    model.aktualizuj(vuz, dt); efekty(dt); kour.aktualizuj(dt); kamera(dt); hud();
  } else if (stav === 'menu') {
    model.aktualizuj(vuz, dt); kour.aktualizuj(dt);
    const a = vuz.psi + 0.65 + Math.sin(t / 5200) * 0.55, p = model.koren.position, uzky = innerWidth < innerHeight;
    const km = vuz.auto.kamera ?? 1, R = (uzky ? 10 : 6.6) * km; kam.position.set(p.x + Math.sin(a) * R, p.y + 1.35 * km, p.z + Math.cos(a) * R); kam.lookAt(p.x, p.y + (uzky ? 0.1 : 0.32) * km, p.z);
    if (kam.fov !== 48) { kam.fov = 48; kam.updateProjectionMatrix(); }
  }
  kour.m.uniforms.v.value = innerHeight * meritko / (2 * Math.tan(kam.fov * Math.PI / 360));
  zvuk.aktualizuj(vuz, stav === 'jizda' || stav === 'cil');
  svet.aktualizuj(stav === 'menu' ? model.koren.position : b.copy(kam.position).lerp(model.koren.position, 0.6));
  svet.kopule.position.copy(kam.position);
  obraz.odrazy(model.koren.position, [model.koren, kour.body]);
  obraz.render(dt, stav === 'menu' ? 0 : vuz.rychlost);
}

// --- Start -----------------------------------------------------------------------
(async () => {
  try {
    if (location.protocol === 'file:') throw new Error('file');
    hlas('Načítám trasu', 0.08);
    const stahni = (u, typ) => znovu(() => fetch(u).then(x => { if (!x.ok) throw new Error(u + ' ' + x.status); return x[typ](); }));
    const [d, bin] = await Promise.all([stahni('data/trasa.json', 'json'), stahni('data/teren.bin', 'arrayBuffer'), document.fonts.load('700 40px "Saira Condensed"').catch(() => {})]);
    hlavni = new Trat(d); nastavTrasu(); svet = new Svet(hlavni, bin); await svet.postav(hlas); svet.nastavTrasu(nast.start, nast.trat);
    kour = new Kour(svet.scena); stopy = new Stopy(svet.scena); teckaNa = mapa();
    svet.obdobi(nast.pocasi, r);
    obraz = new Obraz(r, svet.scena, kam); obraz.nastav(nast.kvalita, svet.slunce); svet.nastavDohled(obraz.k); velikost();
    prepinac('kvalita', KVALITY, 'kvalita', () => { obraz.nastav(nast.kvalita, svet.slunce); svet.nastavDohled(obraz.k); meritko = Math.min(devicePixelRatio, obraz.k.rozliseni); velikost(); });
    const km = m => ((Math.abs(hlavni.mista[m.id].cil - hlavni.mista[nast.start].start)) / 1000).toFixed(1).replace('.', ',') + ' km';
    const kresliCil = prepinac('trat', () => cile().map(m => ({ ...m, jmeno: `${m.jmeno} · ${km(m)}` })), 'trat', () => { nastavTrasu(); popisAuta(); });
    prepinac('start', MISTA.filter(m => hlavni.mista[m.id]), 'start', () => { nastavTrasu(); kresliCil(); popisAuta(); });
    prepinac('pocasi', POCASI, 'pocasi', () => { obdobi(); vuz.pocasi = vyber(POCASI, nast.pocasi); }); prepinac('asistenti', ASISTENTI, 'asistent'); prepinac('razeni', [{ id: 'auto', jmeno: 'Automat' }, { id: 'rucne', jmeno: 'Ruční', popis: 'Q dolů, E nahoru' }], 'razeni', tridy);
    prepinac('rizeni', [{ id: 'naklon', jmeno: 'Náklon', popis: 'Zatáčíš nakláněním telefonu jako volantem' }, { id: 'tlacitka', jmeno: 'Tlačítka', popis: 'Šipky vlevo a vpravo na displeji' }], 'rizeni');
    tridy(); obdobi();
    hlas('Přivážím auto', 0.95); await dejAuto(vyber(AUTA, nast.auto).id); if (!model) return;
    $('predchozi').onclick = () => jineAuto(-1); $('dalsi').onclick = () => jineAuto(1);
    $('jet').onclick = $('znovu1').onclick = $('znovu2').onclick = () => { pripravDotyk(); jed(); }; $('doMenu1').onclick = $('doMenu2').onclick = doMenu; $('pokracovat').onclick = () => naStav('jizda');
    hlas('Hotovo', 1); naStav('menu'); requestAnimationFrame(smycka);
    globalThis.hra = { get vuz() { return vuz; }, get model() { return model; }, get zavod() { return zavod; }, get obraz() { return obraz; }, get trat() { return trat; }, hlavni, svet, r, kam, vst, nast, nastavTrasu, dejAuto, jed, snimek, obdobi, get stav() { return stav; } };   // pro ladění v konzoli
  } catch (e) {
    chyba(e.message === 'file' ? 'Hru spusť souborem „Spustit hru.bat“. Otevřít index.html přímo nestačí.' : 'Hru se nepodařilo načíst' + (e?.message ? ': ' + e.message : '. Některý soubor se nestáhl, zkontroluj připojení a obnov stránku.'), e);
  }
})();
