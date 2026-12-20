// Il percorso di intonazione: quale nota suonare, che consiglio dare, quando passare oltre.
import { INSTRUMENTS, slidesFor, targetNotes } from './instruments.js';
import {
  TOLERANCE, centsForPull, combinationErrors, learnResponse, openLength, pullForCents, weightedMean,
} from './acoustics.js';
import {
  OFF_PITCH, applyMoves, buildModel, chooseFingerings, findRetouch, learnLoop, pressError, pressKey,
} from './fingerings.js';

const MAX_MOVES = 3;
const TAKE_DISAGREEMENT = 8; // cent
const MAX_ALTERNATIVES_TO_PLAY = 4;

const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;

/** Media delle prese; con tre, usa le due più vicine fra loro. */
function combineTakes(takes) {
  if (takes.length < 3) return mean(takes);
  const s = [...takes].sort((a, b) => a - b);
  return s[1] - s[0] <= s[2] - s[1] ? (s[0] + s[1]) / 2 : (s[1] + s[2]) / 2;
}

export class Session {
  constructor({ instrumentId, valves, a4, limits = {} }) {
    const instrument = INSTRUMENTS[instrumentId];
    Object.assign(this, {
      instrumentId, valves, a4,
      step: 0,
      moves: 0,
      phase: 'measure', // measure | advice | retouch | done
      noteIndex: 0,
      takes: [],
      readings: [],
      advice: null,
      tendency: {}, // scostamento proprio di ogni armonico
      openResidual: 0,
      response: {},
      positions: Object.fromEntries(slidesFor(valves).map((s) => [s.id, 0])),
      residuals: {},
      limits: { ...limits }, // fine corsa segnalati, in mm
      blocked: {}, // pompe che non possono correggere oltre: stuck | flat
      retouch: null, // ritocco finale, solo se una pompa è bloccata
      pending: null, // ultimo spostamento, da confrontare con la prossima misura
    });
    this.length = openLength(instrument.fundamentalMidi, a4);
  }

  static restore(data) {
    const s = new Session(data);
    return Object.assign(s, data);
  }

  get instrument() { return INSTRUMENTS[this.instrumentId]; }
  get slides() { return slidesFor(this.valves); }
  get slide() { return this.slides[this.step]; }
  get notes() { return this.retouch?.notes ?? targetNotes(this.instrument, this.slide); }
  get note() { return this.notes[this.noteIndex]; }
  get isCheck() { return this.moves > 0 || this.retouch !== null; }
  /** Nella prima misura ogni nota si suona due volte, nella verifica una sola. */
  get takesNeeded() {
    if (this.isCheck) return 1;
    const [a, b] = this.takes;
    return this.takes.length >= 2 && Math.abs(a - b) > TAKE_DISAGREEMENT ? 3 : 2;
  }

  addTake(cents) {
    if (this.phase !== 'measure') return;
    this.takes.push(cents);
    if (this.takes.length < this.takesNeeded) return;
    const { partial, weight, midi, press } = this.note;
    this.readings.push({ partial, weight, midi, press, cents: combineTakes(this.takes) });
    this.takes = [];
    if (++this.noteIndex < this.notes.length) return;
    if (this.retouch) {
      this.finishRetouchCheck();
      return;
    }
    this.advice = this.computeAdvice();
    this.phase = 'advice';
  }

  /**
   * Generale calante: i pistoni si accordano con lei, perché lo strumento scaldandosi salirà tutto insieme.
   * Generale crescente a fine corsa: i pistoni possono compensare, quindi seguono l'intonatore.
   */
  get reference() { return this.openResidual < -TOLERANCE ? this.openResidual : 0; }

  computeAdvice() {
    const advice = this.judge();
    if (advice.status === 'stuck' || advice.status === 'flat') this.blocked[advice.slideId] = advice.status;
    else delete this.blocked[advice.slideId];
    return advice;
  }

  judge() {
    const { slide, readings } = this;
    const position = this.positions[slide.id];
    let error;
    if (slide.id === 'main') {
      error = weightedMean(readings.map((r) => ({ value: r.cents, weight: r.weight })));
      this.openResidual = error;
      this.tendency = Object.fromEntries(readings.map((r) => [r.partial, r.cents - error]));
    } else {
      error = weightedMean(readings.map((r) => ({
        value: r.cents - (this.tendency[r.partial] ?? 0) - this.reference, weight: r.weight,
      })));
    }

    if (this.pending) {
      const expected = centsForPull(this.length, slide.n, this.pending.mm);
      this.response[slide.id] = learnResponse(expected, this.pending.before - error);
      this.pending = null;
    }
    this.residuals[slide.id] = error;

    const base = { slideId: slide.id, error, readings: [...readings], from: position, to: position, long: false };
    if (Math.abs(error) <= TOLERANCE) return { ...base, status: 'ok' };
    if (error < 0 && position === 0) return { ...base, status: 'flat' };
    const limit = this.limits[slide.id] ?? Infinity;
    if (error > 0 && position >= limit) return { ...base, status: 'stuck' };
    if (this.moves >= MAX_MOVES) return { ...base, status: 'limit' };

    // Se questa pompa non è ancora stata mossa, vale quanto imparato dalla generale.
    const response = this.response[slide.id] ?? this.response.main ?? 1;
    const delta = pullForCents(this.length, slide.n, error) / response;
    const ideal = Math.max(0, Math.round(position + delta));
    const to = Math.min(ideal, limit);
    if (to === position) return { ...base, status: 'limit' };
    return {
      ...base, to, status: 'move', capped: to < ideal, long: to > this.instrument.longPull[slide.id],
    };
  }

  /** L'utente ha messo la pompa a `mm` dal tutto chiuso. */
  confirmMove(mm = this.advice?.to) {
    if (this.advice?.status !== 'move') return;
    const id = this.slide.id;
    this.pending = { mm: mm - this.positions[id], before: this.advice.error };
    if (this.pending.mm === 0) this.pending = null;
    this.positions[id] = mm;
    if (mm > this.limits[id]) delete this.limits[id]; // il fine corsa segnalato era sbagliato
    this.moves++;
    this.startMeasure();
  }

  /** La pompa non esce oltre `mm`: si verifica quanto resta da correggere lì. */
  reportLimit(mm) {
    if (this.advice?.status !== 'move') return;
    this.limits[this.slide.id] = mm;
    this.confirmMove(mm);
  }

  startMeasure() {
    Object.assign(this, { phase: 'measure', noteIndex: 0, takes: [], readings: [], advice: null });
  }

  /** Ripete da capo la misura della pompa attuale. */
  remeasure() {
    this.pending = null;
    this.startMeasure();
  }

  nextSlide() {
    this.moves = 0;
    this.pending = null;
    this.startMeasure();
    if (this.step + 1 < this.slides.length) this.step++;
    else if (this.needsRetouch) this.proposeRetouch();
    else this.phase = 'done';
  }

  // --- Ritocco finale ---

  /** Con la sola generale calante le alternative non servono: è tutto lo strumento a essere basso. */
  get needsRetouch() {
    return Object.entries(this.blocked).some(([id, why]) => !(id === 'main' && why === 'flat'));
  }

  proposeRetouch() {
    const { instrument, positions, limits } = this;
    const model = buildModel({
      length: this.length,
      valves: this.valves,
      compensating: instrument.compensating,
      openError: this.openResidual - this.reference,
      errors: this.residuals,
      tendency: this.tendency,
      response: this.response,
    });
    const { range, longPull } = instrument;
    const { moves } = findRetouch(model, { positions, limits, longPull, range });
    const before = chooseFingerings(model, range);
    const after = chooseFingerings(applyMoves(model, this.offsets(moves)), range);
    this.retouch = {
      stage: 'proposal', // proposal | fix
      model, moves, before, after,
      measured: {},
      notes: [],
    };
    this.phase = 'retouch';
    if (!Object.keys(moves).length && !after.some((n) => n.pick)) this.phase = 'done';
  }

  offsets(moves) {
    return Object.fromEntries(Object.entries(moves).map(([id, mm]) => [id, mm - this.positions[id]]));
  }

  /** Le pompe sono state messe a `moves` (mm): si verificano suonando. */
  acceptRetouch(moves = this.retouch.moves) {
    const { retouch, instrument, slides } = this;
    const moved = slides.filter((s) => s.id in moves && moves[s.id] !== this.positions[s.id]);
    retouch.model = applyMoves(retouch.model, this.offsets(moves));
    for (const s of moved) {
      this.positions[s.id] = moves[s.id];
      if (moves[s.id] > this.limits[s.id]) delete this.limits[s.id];
    }
    const touched = (press) => press.some((v) => moved.some((s) => s.id === `v${v}`));
    for (const [key, reading] of Object.entries(retouch.measured)) if (touched(reading.press)) delete retouch.measured[key];

    const f = instrument.fundamentalMidi;
    const probes = moved.map((s) => ({ ...targetNotes(instrument, s).at(-1), slideId: s.id }));
    const played = new Set(probes.map((n) => `${n.partial}:${pressKey(n.press)}`));
    const choices = chooseFingerings(retouch.model, instrument.range)
      .filter((n) => n.pick && !played.has(`${n.pick.partial}:${pressKey(n.pick.press)}`))
      .filter((n) => retouch.stage === 'proposal' || touched(n.pick.press))
      .sort((a, b) => Math.abs(b.normalError) - Math.abs(b.pickError) - Math.abs(a.normalError) + Math.abs(a.pickError))
      .slice(0, MAX_ALTERNATIVES_TO_PLAY)
      .map((n) => ({ ...n.pick, weight: 1, midi: f + n.pitch, slideId: null }));
    retouch.notes = [...probes, ...choices];
    if (retouch.notes.length) this.startMeasure();
    else this.phase = 'done';
  }

  /** L'utente preferisce lasciare le pompe dove sono. */
  declineRetouch() {
    this.phase = 'done';
  }

  finishRetouchCheck() {
    const { retouch } = this;
    const target = retouch.model;
    let model = target;
    this.readings.forEach((r, i) => {
      const heard = r.cents - this.reference;
      retouch.measured[`${r.partial}:${pressKey(r.press)}`] = { press: r.press, cents: heard };
      const { slideId } = retouch.notes[i];
      if (slideId) model = learnLoop(model, Number(slideId[1]), r.press, heard - target.tendency[r.partial]);
    });
    const fixes = {};
    for (const slide of this.slides) {
      const valve = Number(slide.id[1]);
      if (!retouch.notes.some((n) => n.slideId === slide.id)) continue;
      const off = target.loops[valve] - model.loops[valve]; // mm di tubo che mancano
      const mm = Math.round(this.positions[slide.id] + off / 2 / model.response[valve]);
      const here = this.positions[slide.id];
      const top = this.limits[slide.id] ?? Math.max(this.instrument.longPull[slide.id], here);
      const to = Math.max(0, Math.min(mm, top)); // mai un'estrazione che rischi di sfilare la pompa
      const cents = pressError(model, [valve]) - pressError(target, [valve]);
      if (Math.abs(cents) > TOLERANCE && to !== here) fixes[slide.id] = to;
    }
    retouch.model = model;
    this.phase = 'done';
    if (retouch.stage === 'proposal' && Object.keys(fixes).length) {
      retouch.stage = 'fix'; // una sola correzione
      retouch.moves = fixes;
      retouch.notes = [];
      this.phase = 'retouch';
    }
  }

  summary() {
    const { retouch } = this;
    const r = { ...this.residuals };
    let fingerings = null;
    if (retouch) {
      const { model, measured } = retouch;
      r.v1 = pressError(model, [1]);
      r.v2 = pressError(model, [2]);
      r.v3 = pressError(model, [2, 3]);
      if (this.valves >= 4) r.v4 = pressError(model, [4]);
      fingerings = chooseFingerings(model, this.instrument.range, measured)
        .filter((n) => Math.abs(n.normalError) > OFF_PITCH)
        .map(({ pitch, ...n }) => ({ ...n, midi: this.instrument.fundamentalMidi + pitch }));
    }
    return {
      instrumentId: this.instrumentId,
      valves: this.valves,
      a4: this.a4,
      positions: { ...this.positions },
      residuals: r,
      combinations: combinationErrors(r, { valves: this.valves, compensating: this.instrument.compensating }),
      fingerings,
    };
  }
}
