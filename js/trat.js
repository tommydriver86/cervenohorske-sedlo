// Trať: I/44 z Koutů nad Desnou přes Červenohorské sedlo do Domašova a silnicí 450 až k Chatě Na Mlýně.
// Osa x míří na východ, z na jih, y je skutečná nadmořská výška.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const POLOVINA = 5;        // polovina šířky asfaltu na I/44
export const KRAJNICE = 1.5;      // od asfaltu ke svodidlům
export const TYPY = { hory: 0, obec: 1, most: 2, dvur: 3 };

export class Trat {
  constructor(d) {
    this.data = d;
    this.krok = d.krok;
    this.start = d.start;
    this.cile = d.cile || [{ id: 'sedlo', s: d.cil - d.start, jmeno: 'Červenohorské sedlo' }];
    this.nastavCil(this.cile[0].id);
    const n = this.n = d.osa.length;
    this.x = new Float64Array(n); this.y = new Float64Array(n); this.z = new Float64Array(n);
    d.osa.forEach((p, i) => { this.x[i] = p[0]; this.y[i] = p[1]; this.z[i] = p[2]; });
    this.tx = new Float64Array(n); this.tz = new Float64Array(n);
    this.k = new Float64Array(n); this.sklon = new Float64Array(n); this.pul = new Float64Array(n);
    this.kraj = new Float64Array(n); this.typ = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      const dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a], l = Math.hypot(dx, dz);
      this.tx[i] = dx / l; this.tz[i] = dz / l;
      this.sklon[i] = (this.y[b] - this.y[a]) / l;
    }
    for (let i = 2; i < n - 2; i++) {     // kladná křivost = zatáčka vlevo
      const c = this.tz[i - 2] * this.tx[i + 2] - this.tx[i - 2] * this.tz[i + 2];
      this.k[i] = Math.asin(clamp(c, -1, 1)) / (4 * this.krok);
    }
    // typ úseku: hory se svodidly, obec, most, nádvoří u chaty
    const useky = d.useky || [[-1e9, 'hory']];
    for (let i = 0, u = 0; i < n; i++) {
      const s = i * this.krok - this.start;
      while (u + 1 < useky.length && useky[u + 1][0] <= s) u++;
      this.typ[i] = TYPY[useky[u][1]] ?? 0;
    }
    // šířka: z bodů [s, polovina, krajnice], rozšíření v serpentinách, úzký mostek a nádvoří u chaty
    const sir = d.sirky || [[-1e9, POLOVINA, KRAJNICE]], most = d.body?.most;
    for (let i = 0, u = 0; i < n; i++) {
      const s = i * this.krok - this.start;
      while (u + 1 < sir.length && sir[u + 1][0] <= s) u++;
      const a = sir[u], b = sir[u + 1] || a, f = b === a ? 0 : smooth(a[0], b[0], s);
      let pul = a[1] + (b[1] - a[1]) * f, kraj = a[2] + (b[2] - a[2]) * f, w = 0;
      for (const [hs] of d.serpentiny) w = Math.max(w, 1 - smooth(22, 55, Math.abs(s - hs)));
      pul += 1.3 * w * (pul >= 4.5 ? 1 : 0.6);
      if (this.typ[i] === TYPY.obec) kraj = 2.6;
      else if (this.typ[i] === TYPY.most) kraj = 0.9;
      if (most) {
        const m = 1 - smooth(0, 2.5, Math.max(most[0] - s, s - most[1]));            // mostek k chatě (zúžení až na mostku)
        pul += (2.4 - pul) * m; kraj += (0.45 - kraj) * m;
        const dv = smooth(most[1] + 1, most[1] + 8, s);                               // štěrkové parkoviště: od zdi nad potokem k domu
        pul += (3.5 - pul) * dv; kraj += (0.7 - kraj) * dv;
      }
      this.pul[i] = pul; this.kraj[i] = kraj;
    }
    // Místa startu a cíle na hlavní ose. Cíl v Koutech je kus před startovní bránou, ať je kde dobrzdit.
    const sedlo = this.cile[0].s, mlyn = this.cile.find(c => c.id === 'mlyn');
    this.mista = { kouty: { start: 0, cil: 50, jmeno: 'Kouty' }, sedlo: { start: sedlo, cil: sedlo, jmeno: 'Sedlo' } };
    if (mlyn) this.mista.mlyn = { start: mlyn.s + 17.5, cil: mlyn.s, jmeno: 'Chata Na Mlýně' };   // start na konci parkoviště
  }

  // Závodní úsek mezi dvěma místy, v libovolném směru. Má stejné rozhraní jako trať,
  // jen s = 0 je na startu a pole jsou při jízdě obráceně otočená (tečny a křivost s opačným znaménkem).
  usek(od, kam) {
    const M = this.mista, a = M[od].start, b = M[kam].cil, rev = b < a, n = this.n;
    const u = Object.create(Trat.prototype);
    const R = A => rev ? A.slice().reverse() : A, N = A => { const c = R(A); if (rev) for (let i = 0; i < n; i++) c[i] = -c[i]; return c; };
    Object.assign(u, {
      data: this.data, krok: this.krok, n, cile: this.cile, mista: M, hlavni: this, obracene: rev, od, kam,
      x: R(this.x), y: R(this.y), z: R(this.z), pul: R(this.pul), kraj: R(this.kraj), typ: R(this.typ),
      tx: N(this.tx), tz: N(this.tz), k: N(this.k), sklon: N(this.sklon),
      start: rev ? (n - 1) * this.krok - this.start - a : this.start + a, delka: Math.abs(b - a),
    });
    u.cil = { id: kam, s: u.delka };
    u.naUsek = s => rev ? a - s : s - a;          // s hlavní osy → s úseku
    return u;
  }

  // Vybere cíl: krátká trať na sedlo, nebo celá až k chatě.
  nastavCil(id) {
    const c = this.cile.find(c => c.id === id) || this.cile[0];
    this.cil = c; this.delka = c.s;
  }

  // Nejbližší místo na ose. hint = poslední index, díky němu se nepřeskakuje mezi serpentinami.
  najdi(x, z, hint = -1) {
    let best = 0, bd = Infinity;
    const a = hint < 0 ? 0 : Math.max(0, hint - 30), b = hint < 0 ? this.n - 1 : Math.min(this.n - 1, hint + 30);
    for (let i = a; i <= b; i++) {
      const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    const t = (x - this.x[best]) * this.tx[best] + (z - this.z[best]) * this.tz[best];
    let i = best, f = t / this.krok;
    if (f < 0 && i > 0) { i--; f += 1; }
    i = Math.min(i, this.n - 2); f = clamp(f, 0, 1);
    const L = A => A[i] + (A[i + 1] - A[i]) * f;
    let tx = L(this.tx), tz = L(this.tz);
    const l = Math.hypot(tx, tz); tx /= l; tz /= l;
    const px = L(this.x), pz = L(this.z);
    return {
      i: best, s: (i + f) * this.krok - this.start, y: L(this.y), k: L(this.k), sklon: L(this.sklon), pul: L(this.pul), kraj: L(this.kraj), typ: this.typ[best],
      tx, tz, d: (x - px) * tz - (z - pz) * tx,      // d > 0 je vlevo od osy
    };
  }

  bod(s, d = 0) {
    const g = clamp((s + this.start) / this.krok, 0, this.n - 1.001), i = Math.floor(g), f = g - i;
    const L = A => A[i] + (A[i + 1] - A[i]) * f;
    const tx = L(this.tx), tz = L(this.tz);
    return { x: L(this.x) + tz * d, y: L(this.y), z: L(this.z) - tx * d, smer: Math.atan2(tx, tz), k: L(this.k), sklon: L(this.sklon), pul: L(this.pul), kraj: L(this.kraj), typ: this.typ[i], i };
  }
}
