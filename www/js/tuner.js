// Accordatore libero: da una raffica di letture a una nota e a uno scarto che si riescano a leggere mentre si suona.
import { median } from './tracker.js';

const WINDOW = 0.35; // secondi di suono da mediare: meno balla, di più arriva in ritardo
const SWITCH = 0.65; // semitoni: oltre, la nota è cambiata. Sotto si resta, anche se è molto stonata
const LINGER = 1.5; // secondi per cui resta visibile l'ultima lettura

export class Tuner {
  constructor(a4) {
    this.a4 = a4;
    this.frames = [];
    this.last = null;
  }

  /** @returns {{midi:number, cents:number, live:boolean}|null} live: la nota sta ancora suonando */
  push({ hz, clarity, rms, time }) {
    if (hz > 0 && clarity > 0.9 && rms > 0.0015) this.frames.push({ time, pitch: 69 + 12 * Math.log2(hz / this.a4) });
    this.frames = this.frames.filter((f) => time - f.time <= WINDOW);
    if (this.frames.length >= 3) {
      const pitch = median(this.frames.map((f) => f.pitch));
      const midi = this.last && Math.abs(pitch - this.last.midi) <= SWITCH ? this.last.midi : Math.round(pitch);
      this.last = { midi, cents: (pitch - midi) * 100, time };
    }
    if (this.last && time - this.last.time > LINGER) this.last = null;
    return this.last && { midi: this.last.midi, cents: this.last.cents, live: this.last.time === time };
  }
}
