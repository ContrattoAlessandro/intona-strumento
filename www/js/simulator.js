// Strumento virtuale per provare l'app senza suonare (?sim=1).
// Ragiona in lunghezze di tubo, come uno strumento vero, e ignora le formule di session.js.
import { SOUND_SPEED, midiToHz } from './acoustics.js';

const PARTIALS = { 2: 0, 3: 4, 4: -1, 5: 2, 6: 6, 8: -3 }; // cent di scostamento proprio di ogni armonico

export class VirtualInstrument {
  /**
   * sharp: di quanti cent è crescente ogni tratto a pompe chiuse
   * response: quanto una pompa agisce rispetto alla teoria
   * jitter: variabilità del musicista, in cent
   * stops: fine corsa delle pompe, in mm
   */
  constructor(instrument, a4, { sharp = {}, response = 1, jitter = 1.5, stops = {}, random = Math.random } = {}) {
    this.response = response;
    this.jitter = jitter;
    this.stops = stops;
    this.compensating = instrument.compensating;
    this.random = random;
    this.positions = {};
    this.ideal = SOUND_SPEED / (2 * midiToHz(instrument.fundamentalMidi, a4));
    const s = { main: 24, v2: 12, v1: 15, v3: 14, v4: 18, ...sharp };
    this.open = this.ideal * 2 ** (-s.main / 1200);
    const loop = (n, err) => this.ideal * (2 ** ((n * 100 - err) / 1200) - 1);
    this.loops = { 1: loop(2, s.v1), 2: loop(1, s.v2), 3: loop(3, s.v3), 4: loop(5, s.v4) };
  }

  frequency(partial, press) {
    const pull = (id) => 2 * Math.min(this.positions[id] ?? 0, this.stops[id] ?? Infinity) * this.response;
    const open = this.open + pull('main');
    const loop = (v) => this.loops[v] + pull(`v${v}`);
    let length = open;
    for (const v of press) length += loop(v);
    if (this.compensating && press.includes(4)) {
      for (const v of press) if (v !== 4) length += (loop(v) * loop(4)) / open;
    }
    const wobble = (this.random() + this.random() - 1) * this.jitter;
    return ((partial * SOUND_SPEED) / (2 * length)) * 2 ** ((PARTIALS[partial] + wobble) / 1200);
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
