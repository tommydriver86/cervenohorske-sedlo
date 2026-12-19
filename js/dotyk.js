// Ovládání na telefonu: pedály a tlačítka na displeji, zatáčení náklonem telefonu (gyroskop).
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), RAD = Math.PI / 180;

export const jeDotyk = matchMedia('(pointer: coarse)').matches;

const PLNY = 26 * RAD, MRTVA = 1.2 * RAD;    // náklon na plný rejd a mrtvá zóna kolem středu

export class Dotyk {
  // kl: stav kláves, který čte hra (plyn, brzda, rucka, vlevo, vpravo); akce: pauza, kamera, zpet, nahoru, dolu
  constructor(kl, akce) {
    Object.assign(this, { kl, uhel: 0, stred: null, hodnota: 0, posledni: 0 });
    const tl = (id, klic, fn) => {
      const e = document.getElementById(id); if (!e) return;
      e.addEventListener('pointerdown', ev => {
        ev.preventDefault(); try { e.setPointerCapture(ev.pointerId); } catch {}
        e.classList.add('drzi'); if (klic) kl[klic] = true; fn?.();
      });
      const pust = () => { e.classList.remove('drzi'); if (klic) kl[klic] = false; };
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) e.addEventListener(t, pust);
      e.addEventListener('contextmenu', ev => ev.preventDefault());
    };
    tl('dPlyn', 'plyn'); tl('dBrzda', 'brzda'); tl('dRucka', 'rucka'); tl('dVlevo', 'vlevo'); tl('dVpravo', 'vpravo');
    tl('dPauza', null, akce.pauza); tl('dKamera', null, akce.kamera); tl('dZpet', null, akce.zpet);
    tl('dNahoru', null, akce.nahoru); tl('dDolu', null, akce.dolu); tl('dStred', null, () => this.vyrovnej());
    this.posluchac = e => this.cti(e);
  }

  // Volat přímo z klepnutí: iPhone se při prvním spuštění zeptá na povolení pohybových senzorů.
  zapniNaklon() {
    const D = window.DeviceOrientationEvent;
    if (!D) return Promise.resolve(false);
    const p = typeof D.requestPermission === 'function' ? D.requestPermission().catch(() => 'denied') : Promise.resolve('granted');
    return p.then(s => {
      if (s !== 'granted') return false;
      removeEventListener('deviceorientation', this.posluchac); addEventListener('deviceorientation', this.posluchac);
      return true;
    });
  }

  // Natočení telefonu jako volantu: směr „nahoru“ (proti gravitaci) promítnutý do roviny displeje.
  // Nezáleží tak na tom, jestli telefon držíš svisle, nebo skloněný k sobě.
  cti(e) {
    if (e.beta == null || e.gamma == null) return;
    const b = e.beta * RAD, g = e.gamma * RAD;
    const ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b);                  // „nahoru“ v souřadnicích telefonu
    const a = (screen.orientation?.angle ?? window.orientation ?? 0) * RAD;  // otočení obrazu (na šířku 90 nebo 270)
    const sx = ux * Math.cos(a) - uy * Math.sin(a), sy = ux * Math.sin(a) + uy * Math.cos(a);
    if (Math.hypot(sx, sy) < 0.3) return;                                    // telefon skoro naplocho: natočení se nedá poznat
    this.uhel = Math.atan2(sx, sy); this.posledni = performance.now();
    if (this.stred == null) this.vyrovnej();
    let d = Math.atan2(Math.sin(this.uhel - this.stred), Math.cos(this.uhel - this.stred));
    d = Math.sign(d) * Math.max(0, Math.abs(d) - MRTVA) / (PLNY - MRTVA);
    const v = clamp(Math.sign(d) * Math.abs(d) ** 1.25, -1, 1);              // jemnější kolem středu
    this.hodnota += (v - this.hodnota) * 0.55;
  }

  vyrovnej() { this.stred = this.posledni ? this.uhel : null; this.hodnota = 0; }
  get ziva() { return performance.now() - this.posledni < 1200; }
  get rizeni() { return this.hodnota; }       // kladné = doleva, stejně jako ve hře

  // Celá obrazovka a zámek na šířku (Android; iPhone celou obrazovku v prohlížeči neumí).
  naCelou() {
    const d = document.documentElement;
    if (document.fullscreenElement || !d.requestFullscreen) return;
    d.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
  }
}
