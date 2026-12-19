// Jízdní model: čtyři kola se samostatným prokluzem, přenos hmotnosti, motor s převodovkou,
// svorný diferenciál, ruční brzda, aerodynamika, stoupání a svodidla.
import { KRAJNICE } from './trat.js';

const G = 9.81, DT = 1 / 240;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const PEAK_K = 0.1, PEAK_A = 0.15;       // prokluz a směrová úchylka, při kterých pneumatika drží nejvíc
const KOLO_I = 1.2, MOTOR_I = 0.11;

// Přilnavost podle celkového prokluzu: roste do vrcholu, pak klesá do smyku (pad = o kolik nejvýš ztratí).
const krivka = (p, pad = 0.21) => p < 1 ? 1.5 * p - 0.5 * p * p * p : 1 - pad + pad / (1 + 0.55 * (p - 1) ** 2);

export class Vuz {
  constructor(auto, trat, pocasi, asistent) {
    Object.assign(this, { auto, trat, pocasi, asistent });
    const m = auto.hmotnost, a = auto.rozvor * (1 - auto.predek), b = auto.rozvor - a;
    this.J = m * (a * b) * 1.08;
    this.kola = [0, 1, 2, 3].map(i => {
      const zad = i > 1 ? 1 : 0;
      return {
        zad, x: zad ? -b : a, y: (i % 2 ? -1 : 1) * auto.rozchod[zad] / 2,     // y > 0 je vlevo
        r: auto.kolo[zad], w: 0, uhel: 0, N: 0, prokluz: 0, smyk: 0, mimo: false,
        podil: zad ? (1 - auto.vpredu) / 2 : auto.vpredu / 2,
      };
    });
    this.hnana = this.kola.filter(k => k.podil > 0);
    this.wOmez = auto.omezovac * Math.PI / 30;
    this.prevody = auto.rychlosti.map(v => this.wOmez * auto.kolo[1] / (v / 3.6));
    this.naStart(0);
  }

  naStart(s, d = 0) {
    const p = this.trat.bod(s, d);
    Object.assign(this, {
      x: p.x, z: p.z, psi: p.smer, vx: 0, vz: 0, r: 0, ax: 0, ay: 0, u: 0, v: 0,
      klopeni: 0, klopeniV: 0, kyvani: 0, kyvaniV: 0, presunP: 0, presunB: [0, 0],
      rizeni: 0, plyn: 0, brzda: 0, stupen: 1, rpm: this.auto.volnobeh, razeni: 0, naraz: 0, acc: 0,
      misto: this.trat.najdi(p.x, p.z), omezeni: false,
    });
    // U čtyřkolek jde v režimu Drift většina síly dozadu.
    const vpredu = this.auto.vpredu < 1 ? this.auto.vpredu * (this.asistent.vpredu ?? 1) : 1;   // pohon vpředu nechá být
    for (const k of this.kola) { k.w = k.prokluz = k.smyk = k.an = 0; k.podil = (k.zad ? 1 - vpredu : vpredu) / 2; }
  }

  get rychlost() { return Math.hypot(this.vx, this.vz); }
  // Úhel smyku: o kolik míří vůz jinam, než kam jede.
  get beta() { return this.rychlost > 2 ? Math.atan2(this.v, Math.abs(this.u)) : 0; }

  tah(rpm) {
    const { moment, vykon, omezovac, turbo } = this.auto, q = rpm / omezovac;
    const tvar = turbo ? 0.45 + 0.55 * clamp((q - 0.12) / 0.2, 0, 1) : 0.62 + 0.38 * clamp((q - 0.1) / 0.6, 0, 1);
    return Math.min(moment * tvar, vykon * 1000 / Math.max(50, rpm * Math.PI / 30));
  }

  aktualizuj(cas, vstup) {
    this.acc += Math.min(cas, 0.1);
    while (this.acc >= DT) { this.acc -= DT; this.krok(vstup, DT); }
  }

  krok(vst, dt) {
    const { auto, asistent: as } = this, m = auto.hmotnost;
    const s = Math.sin(this.psi), c = Math.cos(this.psi);
    const u = this.u = this.vx * s + this.vz * c, v = this.v = this.vx * c - this.vz * s;
    const V = Math.hypot(u, v), beta = this.beta;

    // --- Řízení: vstup určuje, jak moc přední kola "zakousnou". Kola se sama stáčejí do směru jízdy.
    const rychle = clamp((V - 4) / 10, 0, 1);
    const smerPred = V > 2 && u > 0 ? Math.atan2(v + this.r * this.kola[0].x, u) : 0;
    const max = 0.62 + (PEAK_A * 1.3 - 0.62) * rychle;
    const cil = clamp(vst.rizeni * max + as.kontra * rychle * smerPred, -0.7, 0.7);
    this.rizeni += clamp(cil - this.rizeni, -6 * dt, 6 * dt);

    // --- Pedály, zpátečka
    const couva = this.stupen === 0;
    if (!couva && u < 0.5 && V < 1.5 && vst.brzda > 0.3 && !vst.plyn) this.stupen = 0;
    if (couva && vst.plyn > 0.1 && u > -1.5) this.stupen = 1;
    let chcePlyn = this.stupen === 0 ? vst.brzda : vst.plyn;
    const chceBrzda = this.stupen === 0 ? vst.plyn : vst.brzda;
    const prokluz = Math.max(...this.hnana.map(k => k.prokluz));
    if (as.tc) chcePlyn *= 1 - 0.9 * clamp((prokluz - 0.09) / 0.12, 0, 1);
    if (as.esp) chcePlyn *= 1 - as.esp * clamp((Math.abs(beta) - as.uhel) / 0.35, 0, 1);
    this.plyn += clamp(chcePlyn - this.plyn, -9 * dt, 6 * dt);
    this.brzda += clamp(chceBrzda - this.brzda, -12 * dt, 8 * dt);

    // --- Motor a převodovka
    const wd = this.hnana.reduce((q, k) => q + k.w * k.podil, 0);
    this.razeni = Math.max(0, this.razeni - dt);
    const vOmez = g => auto.rychlosti[g - 1] / 3.6;
    if (this.stupen > 0 && !this.razeni) {
      const g = this.stupen, max = auto.rychlosti.length;
      let novy = g;
      if (vst.rucne) {
        if (vst.nahoru && g < max) novy = g + 1;
        if (vst.dolu && g > 1 && V < vOmez(g - 1)) novy = g - 1;
        vst.nahoru = vst.dolu = false;
      } else if (g < max && this.rpm > auto.omezovac * 0.965 && V > vOmez(g) * 0.8) novy = g + 1;
      else if (g > 1 && V < vOmez(g - 1) * (this.brzda > 0.3 ? 0.82 : 0.62)) novy = g - 1;
      if (novy !== g) { this.stupen = novy; this.razeni = auto.turbo ? 0.14 : 0.09; }
    }
    const prevod = this.stupen === 0 ? -this.prevody[0] : this.prevody[this.stupen - 1];
    const rpmKol = wd * prevod * 30 / Math.PI;
    const rozjezd = this.stupen < 2 ? auto.volnobeh + this.plyn * auto.omezovac * 0.45 : auto.volnobeh;
    const rpm = Math.max(rpmKol, rozjezd);
    this.rpm += (Math.min(rpm, auto.omezovac * 1.01) - this.rpm) * Math.min(1, dt * 30);
    this.omezeni = rpmKol > auto.omezovac;
    let M = 0;
    if (!this.razeni) {
      M = this.omezeni ? 0 : this.plyn * this.tah(rpm) * 0.88;
      if (rpmKol > auto.volnobeh * 1.3) M -= (1 - this.plyn) * auto.moment * 0.16 * (rpmKol / auto.omezovac);
    }
    const Mkol = M * prevod;

    // --- Pérování: náklon a houpání karoserie jako pružina s tlumičem (asi 1,5 Hz, mírný překmit).
    // Zatížení kol se přelévá přes pružiny a tlumiče, takže přichází se zpožděním jako u skutečného auta.
    const h = auto.teziste, sir = (auto.rozchod[0] + auto.rozchod[1]) / 2;
    const Ir = m * (sir * sir + h * h * 4) / 12, Ip = m * (auto.rozvor * auto.rozvor + h * h * 4) / 12;
    const wr = 2 * Math.PI * (auto.perovani ?? 1.5), wp = wr * 1.15, zr = 0.5, zp = 0.6;
    const Kr = Ir * wr * wr, Cr = 2 * zr * wr * Ir, Kp = Ip * wp * wp, Cp = 2 * zp * wp * Ip;
    const Mr = m * this.ay * h - Kr * this.klopeni - Cr * this.klopeniV, Mp = m * this.ax * h - Kp * this.kyvani - Cp * this.kyvaniV;
    this.klopeniV += Mr / Ir * dt; this.klopeni += this.klopeniV * dt;
    this.kyvaniV += Mp / Ip * dt; this.kyvani += this.kyvaniV * dt;
    const presR = Kr * this.klopeni + Cr * this.klopeniV, presP = Kp * this.kyvani + Cp * this.kyvaniV;

    // --- Zatížení kol
    const cosS = 1 / Math.hypot(1, this.misto.sklon);
    const tlak = 0.6 * auto.pritlak * V * V;
    const podel = presP / auto.rozvor;
    const W = m * G * cosS;
    const pricne = z => presR / auto.rozchod[z] * (z ? 0.47 : 0.53);

    let Fx = 0, Fy = 0, Mz = 0;
    const brzdMax = 1.15 * auto.grip * m * G * auto.kolo[0];
    const rozdil = [this.kola[0].w - this.kola[1].w, this.kola[2].w - this.kola[3].w];
    const gripZaklad = auto.grip * this.pocasi.grip * (as.grip ?? 1), pad = as.pad ?? 0.21;

    this.kola.forEach((k, i) => {
      const vlevo = k.y > 0;
      k.N = Math.max(0, (k.zad ? W * (1 - auto.predek) + podel + tlak * 0.62 : W * auto.predek - podel + tlak * 0.38) / 2
        + (vlevo ? -1 : 1) * pricne(k.zad));
      const d = k.zad ? 0 : this.rizeni, cd = Math.cos(d), sd = Math.sin(d);
      const kf = u - this.r * k.y, kl = v + this.r * k.x;
      const vp = kf * cd + kl * sd, vb = -kf * sd + kl * cd;
      const D = Math.max(Math.abs(vp), 3);

      // kde kolo je: asfalt, nebo krajnice
      const wx = this.x + s * k.x + c * k.y, wz = this.z + c * k.x - s * k.y;
      const mi = this.misto, lat = mi.d + (wx - this.x) * mi.tz - (wz - this.z) * mi.tx;
      k.mimo = Math.abs(lat) > mi.pul + 0.1;

      const skluz = k.w * k.r - vp;
      // boční síla se v pneumatice nabírá až po ujetí asi 0,35 m (relaxační délka)
      k.an += (-vb / D / PEAK_A - k.an) * Math.min(1, dt * Math.max(Math.abs(vp), 2) / 0.35);
      const kn = skluz / D / PEAK_K, an = k.an, p = Math.hypot(kn, an);
      const N0 = m * G / 4, mu = gripZaklad * (k.zad ? 1.02 : 1) * (1 - 0.07 * (k.N / N0 - 1)) * (k.mimo ? Math.min(0.62, 0.62 / gripZaklad + 0.1) : 1);
      const F = mu * k.N * krivka(p, pad) / Math.max(p, 1e-4);
      let fp = F * kn;
      const fb = F * an;
      if (k.mimo) fp -= 0.06 * k.N * Math.sign(vp) * Math.min(1, Math.abs(vp));
      k.prokluz = skluz / D;
      k.smyk = p > 1.25 ? Math.min(1, (p - 1.25) / 2.5) * Math.min(1, Math.hypot(skluz, vb) / 4) * (k.N / N0) : 0;

      // otáčení kola (poloimplicitně kvůli stabilitě)
      const hn = k.podil > 0;
      const I = KOLO_I + (hn && !this.razeni ? MOTOR_I * prevod * prevod / this.hnana.length : 0);
      let T = hn ? Mkol * k.podil - clamp(rozdil[k.zad] * 60, -auto.zamek, auto.zamek) * (vlevo ? 1 : -1) : 0;
      const tuhost = Math.abs(skluz) > 1e-3 ? Math.max(0, F * kn / skluz) : 0;
      k.w += dt * (T - F * kn * k.r) / (I + dt * k.r * k.r * tuhost);
      let B = this.brzda * brzdMax * (k.zad ? 0.36 : 0.64) / 2 * 1.5;
      if (as.abs && V > 2) B *= clamp(1 - (-k.prokluz - 0.07) / 0.05, 0.15, 1);     // ABS drží prokluz těsně pod vrcholem přilnavosti
      if (k.zad && vst.rucka) B += 0.75 * brzdMax;
      if (B) { const q = B * dt / I; k.w -= clamp(k.w, -q, q); }
      k.uhel += k.w * dt;

      const X = fp * cd - fb * sd, Y = fp * sd + fb * cd;
      Fx += X; Fy += Y;
      Mz += k.x * Y - k.y * X;
    });

    // --- Odpor vzduchu, valení, stoupání
    const odpor = 0.6 * auto.odpor * 2 * V + 0.012 * m * G / Math.max(V, 1);
    const g = -m * G * this.misto.sklon * cosS;
    let wxF = (Fx * s + Fy * c) - odpor * this.vx + g * this.misto.tx;
    let wzF = (Fx * c - Fy * s) - odpor * this.vz + g * this.misto.tz;
    if (as.esp && V > 5) {                // jemné tlumení, aby se drift nezměnil v hodiny
      const pres = Math.abs(beta) - as.uhel;
      if (pres > 0 && this.r * beta < 0) Mz -= this.r * this.J * as.tlum * clamp(pres * 4, 0, 1);
    }

    const fil = Math.min(1, dt * 25);
    this.ax += (Fx / m - this.ax) * fil;
    this.ay += (Fy / m - this.ay) * fil;
    this.vx += wxF / m * dt; this.vz += wzF / m * dt;
    this.r += Mz / this.J * dt;
    this.x += this.vx * dt; this.z += this.vz * dt; this.psi += this.r * dt;
    this.misto = this.trat.najdi(this.x, this.z, this.misto.i);
    this.svodidla();
  }

  svodidla() {
    const { auto, misto: mi } = this;
    const max = mi.pul + (mi.kraj ?? KRAJNICE);
    if (Math.abs(mi.d) < max - 2.8) return;
    const s = Math.sin(this.psi), c = Math.cos(this.psi), m = auto.hmotnost;
    for (const a of [auto.delka / 2, -auto.delka / 2]) for (const b of [auto.sirka / 2, -auto.sirka / 2]) {
      const rx = s * a + c * b, rz = c * a - s * b;
      const lat = mi.d + rx * mi.tz - rz * mi.tx, strana = Math.sign(lat);
      const pres = Math.abs(lat) - max;
      if (pres <= 0) continue;
      const nx = -mi.tz * strana, nz = mi.tx * strana;       // normála zpět na silnici
      this.x += nx * pres; this.z += nz * pres; mi.d -= strana * pres;
      // rychlost rohu; otáčení r stáčí předek doleva: v = r × (z, -x)
      const px = this.vx + this.r * rz, pz = this.vz - this.r * rx;
      const vn = px * nx + pz * nz;
      if (vn >= 0) continue;
      const rn = rz * nx - rx * nz;
      const j = -1.25 * vn / (1 / m + rn * rn / this.J);
      const vt = px * mi.tx + pz * mi.tz, rt = rz * mi.tx - rx * mi.tz;
      const jt = clamp(-vt / (1 / m + rt * rt / this.J), -0.22 * j, 0.22 * j);
      const ix = nx * j + mi.tx * jt, iz = nz * j + mi.tz * jt;
      this.vx += ix / m; this.vz += iz / m;
      this.r += (rz * ix - rx * iz) / this.J;
      this.naraz = Math.max(this.naraz, -vn);
    }
  }
}
