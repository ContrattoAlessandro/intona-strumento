// Strumento virtuale per provare l'app senza suonare (?sim=1).
// Ragiona in lunghezze di tubo, come uno strumento vero, e ignora le formule di session.js.
import { SOUND_SPEED, midiToHz } from './acoustics.js';

const SHARP = { main: 24, fa: 36, v2: 12, v1: 15, v3: 14, v4: 18, v5: 12, v6: 12, f2: 12, f1: 15, f3: 14 };

const PARTIALS = { 2: 0, 3: 4, 4: -1, 5: 2, 6: 6, 8: -3, 9: 4, 10: -6, 12: 6 }; // cent di scostamento proprio di ogni armonico

export class VirtualInstrument {
  /**
   * sharp: di quanti cent è crescente ogni tratto a pompe chiuse
   * response: quanto una pompa agisce rispetto alla teoria
   * jitter: variabilità del musicista, in cent
   * stops: fine corsa delle pompe, in mm
   * drift: di quanti cent lo strumento sale scaldandosi; minutes: da quanto si sta suonando
   */
  constructor(instrument, a4, { sharp = {}, response = 1, jitter = 1.5, stops = {}, drift = 0, random = Math.random } = {}) {
    this.response = response;
    this.jitter = jitter;
    this.stops = stops;
    this.drift = drift;
    this.minutes = 0;
    this.random = random;
    this.positions = {};
    this.master = instrument.master;
    this.slides = instrument.slides;
    const s = { ...SHARP, ...sharp };
    // Ogni lato: tubo a vuoto e tubi dei pistoni, più corti del giusto di quanto dice "sharp".
    this.sides = instrument.sides.map(({ fundamental }, side) => {
      const ideal = SOUND_SPEED / (2 * midiToHz(fundamental, a4));
      const own = instrument.slides.filter((x) => x.side === side);
      const loops = {};
      for (const { id, valve, n, press } of own) {
        if (valve === null) continue;
        // Il 3° da solo fa 3 semitoni; gli altri completano la combinazione con cui si accordano.
        const rest = valve !== 3 && press.length > 1 ? 2 ** (instrument.drops[press[0]] / 12) - 1 : 0;
        const semitones = valve === 3 ? 3 : 12 * Math.log2(2 ** (n / 12) - rest);
        loops[valve] = ideal * (2 ** ((semitones * 100 - s[id]) / 1200) - 1);
      }
      // I compensatori escono di fabbrica della misura giusta e nessuna pompa li cambia.
      const part = (v) => 2 ** (instrument.drops[v] / 12) - 1;
      const extras = Object.fromEntries(Object.keys(loops).map((v) => [v, ideal * part(v) * part(this.master ?? v)]));
      return { open: ideal * 2 ** (-s[own[0].id] / 1200), loops, extras };
    });
  }

  frequency(partial, press, side = 0) {
    const pull = ({ id, legs }) => legs * Math.min(this.positions[id] ?? 0, this.stops[id] ?? Infinity) * this.response;
    let open = this.sides[side].open;
    const loops = { ...this.sides[side].loops };
    for (const slide of this.slides) {
      if (slide.valve === null && slide.side <= side) open += pull(slide); // la generale vale per tutti i lati
      if (slide.valve !== null && slide.side === side) loops[slide.valve] += pull(slide);
    }
    let length = open;
    for (const v of press) length += loops[v];
    if (this.master && press.includes(this.master)) {
      for (const v of press) if (v !== this.master) length += this.sides[side].extras[v];
    }
    const wobble = (this.random() + this.random() - 1) * this.jitter;
    const warmth = this.drift * (1 - Math.exp(-this.minutes / 7));
    return ((partial * SOUND_SPEED) / (2 * length)) * 2 ** ((PARTIALS[partial] + wobble + warmth) / 1200);
  }
}

/** Sorgente audio che prende il posto del microfono. */
export class VirtualPlayer {
  constructor(context) {
    this.context = context;
    this.output = context.createGain();
    // Fondamentale debole, come la sente un microfono piccolo.
    const amps = [0, 0.12, 0.5, 0.8, 0.7, 0.5, 0.35, 0.25, 0.15, 0.1];
    this.wave = context.createPeriodicWave(new Float32Array(amps.length), new Float32Array(amps));
  }

  play(hz, seconds = 3.2) {
    const { context } = this;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.setPeriodicWave(this.wave);
    const t = context.currentTime + 0.02;
    osc.frequency.setValueAtTime(hz * 0.985, t);
    osc.frequency.exponentialRampToValueAtTime(hz, t + 0.15);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.2, t + 0.08);
    gain.gain.setValueAtTime(0.2, t + seconds - 0.1);
    gain.gain.linearRampToValueAtTime(0, t + seconds);
    osc.connect(gain).connect(this.output);
    osc.start(t);
    osc.stop(t + seconds + 0.05);
  }
}
