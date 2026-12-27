// Decide quando una nota è abbastanza ferma da fidarsi della misura.
import { centsBetween, midiToHz } from './acoustics.js';

const ATTACK = 0.45; // secondi iniziali scartati
const HOLD = 2.0; // secondi stabili richiesti
const GAP = 0.2; // interruzione tollerata
const LOW = -65; // oltre questi cent è un'altra nota
const HIGH = 80;
const FADE = 0.25; // la nota è finita quando scende a un quarto (12 dB), anche se la sala continua a risuonare
const NOISE = 4; // volte la soglia: c'è suono, ma non una nota

const quantile = (sorted, q) => sorted[Math.round((sorted.length - 1) * q)];
export function median(values) {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export class NoteTracker {
  /** needRelease: dopo una presa aspetta che la nota finisca. level: quanto era forte quella nota. */
  constructor({ midi, a4, needRelease = false, level = 0 }) {
    this.reference = midiToHz(midi, a4);
    this.a4 = a4;
    this.needRelease = needRelease;
    this.floor = 0.0015;
    this.faded = Math.max(this.floor, level * FADE);
    this.reset();
  }

  reset() {
    this.frames = [];
    this.start = null;
    this.lastGood = null;
    this.wrong = [];
  }

  /** @returns {{state:'silence'|'release'|'attack'|'hold'|'unstable'|'wrong'|'done', noisy?:boolean}} */
  push({ hz, clarity, rms, time }) {
    const sounding = Number.isFinite(hz) && hz > 0 && clarity > 0.85 && rms > this.floor;

    if (this.needRelease) {
      if (sounding && rms > this.faded) this.quietSince = null;
      else this.quietSince ??= time;
      if (this.quietSince != null && time - this.quietSince >= 0.25) this.needRelease = false;
      return { state: 'release' };
    }

    if (!sounding) {
      if (this.lastGood !== null && time - this.lastGood < GAP) return this.status(this.lastGood, false);
      this.reset();
      return { state: 'silence', noisy: rms > this.floor * NOISE };
    }

    const cents = centsBetween(hz, this.reference);
    if (cents < LOW || cents > HIGH) {
      if (this.wrong.length >= 12) this.wrong.splice(1, 1);
      this.wrong.push({ time, midi: 69 + 12 * Math.log2(hz / this.a4) });
      if (time - this.wrong[0].time < 0.4) return this.status(time, false);
      const midi = Math.round(median(this.wrong.slice(-8).map((w) => w.midi)));
      const keep = this.wrong;
      this.reset();
      this.wrong = keep;
      this.lastGood = time;
      return { state: 'wrong', midi };
    }

    if (this.lastGood !== null && time - this.lastGood >= GAP) this.reset();
    this.wrong = [];
    this.start ??= time;
    this.lastGood = time;
    if (time - this.start >= ATTACK) this.frames.push({ time, cents, rms });
    this.frames = this.frames.filter((f) => time - f.time <= HOLD + 0.05);
    return this.status(time);
  }

  status(time, valid = true) {
    if (this.start === null) return { state: 'silence' };
    if (!this.frames.length) return { state: 'attack', progress: 0 };
    const held = time - this.frames[0].time;
    if (!valid) return { state: 'hold', progress: Math.min(held / HOLD, 0.99) };
    if (held < HOLD) return { state: 'hold', progress: held / HOLD };
    const values = this.frames.map((f) => f.cents);
    const sorted = [...values].sort((a, b) => a - b);
    const half = values.length >> 1;
    const drift = Math.abs(median(values.slice(0, half)) - median(values.slice(half)));
    // Il vibrato normale passa, una nota che scivola no.
    if (values.length < 12 || quantile(sorted, 0.9) - quantile(sorted, 0.1) > 30 || drift > 7) {
      return { state: 'unstable', progress: 0.9 };
    }
    return { state: 'done', cents: median(values), level: median(this.frames.map((f) => f.rms)), progress: 1 };
  }
}
