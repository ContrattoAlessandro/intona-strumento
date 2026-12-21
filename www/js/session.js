// Il percorso di intonazione: quale nota suonare, che consiglio dare, quando passare oltre.
import { resolveInstrument, targetNotes } from './instruments.js';
import {
  TOLERANCE, centsForPull, currentLength, learnResponse, openLength, pullForCents, weightedMean,
} from './acoustics.js';
import {
  OFF_PITCH, applyMoves, buildModel, chooseFingerings, combinationErrors, findRetouch, learnLoop, positionKey, pressError,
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
  constructor({ config, a4, limits = {} }) {
    const { sides, slides } = resolveInstrument(config);
    Object.assign(this, {
      config, a4,
      step: 0,
      moves: 0,
      phase: 'measure', // measure | retry | advice | retouch | done
      noteIndex: 0,
      paused: false,
      takes: [],
      readings: [],
      advice: null,
      // Un valore per lato: due nel corno doppio, uno negli altri strumenti.
      tendency: sides.map(() => ({})), // scostamento proprio di ogni armonico
      openResidual: sides.map(() => 0),
      response: {},
      positions: Object.fromEntries(slides.map((s) => [s.id, 0])),
      residuals: {},
      limits: { ...limits }, // fine corsa segnalati, in mm
      blocked: {}, // pompe che non possono correggere oltre: stuck | flat
      retouch: null, // ritocco finale, solo se una pompa è bloccata
      pending: null, // ultimo spostamento, da confrontare con la prossima misura
    });
  }

  static restore(data) {
    const s = new Session(data);
    return Object.assign(s, data);
  }

  get instrument() { return resolveInstrument(this.config); }
  get slides() { return this.instrument.slides; }
  get slide() { return this.slides[this.step]; }
  get notes() { return this.retouch?.notes ?? targetNotes(this.instrument, this.slide); }
  get note() { return this.notes[this.noteIndex]; }
  /** Lunghezza giusta, a vuoto, del lato a cui appartiene la pompa. */
  lengthFor(slide) { return openLength(this.instrument.sides[slide.side].fundamental, this.a4); }
  get isCheck() { return this.moves > 0 || this.retouch !== null; }
  /** Nella prima misura ogni nota si suona due volte, nella verifica una sola. */
  get takesNeeded() {
    if (this.isCheck) return 1;
    const [a, b] = this.takes;
    return this.takes.length >= 2 && Math.abs(a - b) > TAKE_DISAGREEMENT ? 3 : 2;
  }

  addTake(cents) {
    if (this.phase !== 'measure' || !Number.isFinite(cents)) return;
    this.takes.push(cents);
    if (this.takes.length < this.takesNeeded) return;
    if (this.takes.length === 3) {
      const [a, b, c] = [...this.takes].sort((x, y) => x - y);
      // Due coppie plausibili ma discordi fra gli estremi sono ambigue.
      const matchingPairs = Number(b - a <= TAKE_DISAGREEMENT) + Number(c - b <= TAKE_DISAGREEMENT);
      if (matchingPairs !== 1) {
        this.takes = [];
        this.phase = 'retry';
        return;
      }
    }
    const { side, partial, weight, midi, press } = this.note;
    this.readings.push({ side, partial, weight, midi, press, cents: combineTakes(this.takes) });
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
  get reference() { return this.openResidual[0] < -TOLERANCE ? this.openResidual[0] : 0; }

  /** Lo stesso vale per il lato Fa del corno doppio, se resta calante rispetto al lato Sib. */
  referenceFor(side) {
    const open = this.openResidual[side];
    return side > 0 && open < this.reference - TOLERANCE ? open : this.reference;
  }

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
    if (slide.valve === null) {
      const open = weightedMean(readings.map((r) => ({ value: r.cents, weight: r.weight })));
      this.openResidual[slide.side] = open;
      this.tendency[slide.side] = Object.fromEntries(readings.map((r) => [r.partial, r.cents - open]));
      error = slide.id === 'main' ? open : open - this.reference;
    } else {
      error = weightedMean(readings.map((r) => ({
        value: r.cents - (this.tendency[slide.side][r.partial] ?? 0) - this.referenceFor(slide.side), weight: r.weight,
      })));
    }

    if (this.pending) {
      const expected = centsForPull(currentLength(this.lengthFor(slide), this.pending.before), slide.n, this.pending.mm, slide.legs);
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
    // La formula parte dalla lunghezza attuale, non da quella di arrivo.
    const delta = pullForCents(currentLength(this.lengthFor(slide), error), slide.n, error, slide.legs) / response;
    const ideal = Math.max(0, Math.round(position + delta));
    const to = Math.min(ideal, limit);
    if (to === position) return { ...base, status: 'limit' };
    return {
      ...base, to, status: 'move', capped: to < ideal, long: to > slide.longPull,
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

  retryNote() {
    if (this.phase === 'retry') this.phase = 'measure';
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
    if (this.instrument.coulisse) return false; // col trombone si compensa con la coulisse
    return Object.entries(this.blocked).some(([id, why]) => !(id === 'main' && why === 'flat'));
  }

  /** Tutti gli errori del modello sono rispetto al riferimento del lato principale. */
  measuredModel() {
    const { instrument, a4, reference, tendency, response } = this;
    return buildModel(instrument, {
      a4,
      openErrors: this.openResidual.map((open) => open - reference),
      errors: Object.fromEntries(this.slides.filter((s) => s.id in this.residuals)
        .map((s) => [s.id, this.residuals[s.id] + this.referenceFor(s.side) - reference])),
      tendency,
      response,
    });
  }

  proposeRetouch() {
    const { instrument, positions, limits } = this;
    const model = this.measuredModel();
    const { moves } = findRetouch(instrument, model, { positions, limits });
    const before = chooseFingerings(instrument, model);
    const after = chooseFingerings(instrument, applyMoves(model, this.offsets(moves)));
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
    const touched = ({ side, press }) => moved.some((s) => s.side === side && press.includes(s.valve));
    for (const [key, reading] of Object.entries(retouch.measured)) if (touched(reading)) delete retouch.measured[key];

    const probes = moved.map((s) => ({ ...targetNotes(instrument, s).at(-1), slideId: s.id }));
    const played = new Set(probes.map(positionKey));
    const choices = chooseFingerings(instrument, retouch.model)
      .filter((n) => n.pick && !played.has(positionKey(n.pick)))
      .filter((n) => retouch.stage === 'proposal' || touched(n.pick))
      .sort((a, b) => Math.abs(b.normalError) - Math.abs(b.pickError) - Math.abs(a.normalError) + Math.abs(a.pickError))
      .slice(0, MAX_ALTERNATIVES_TO_PLAY)
      .map((n) => ({ ...n.pick, weight: 1, midi: n.midi, slideId: null }));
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
      retouch.measured[positionKey(r)] = { side: r.side, press: r.press, cents: heard };
      const slide = this.slides.find((s) => s.id === retouch.notes[i].slideId);
      if (slide) model = learnLoop(model, slide.side, slide.valve, r.press, heard - target.tendency[r.side][r.partial]);
    });
    const fixes = {};
    for (const slide of this.slides) {
      const { side, valve } = slide;
      if (!retouch.notes.some((n) => n.slideId === slide.id)) continue;
      const off = target.sides[side].loops[valve] - model.sides[side].loops[valve]; // mm di tubo che mancano
      const mm = Math.round(this.positions[slide.id] + off / 2 / model.response[slide.id]);
      const here = this.positions[slide.id];
      const top = this.limits[slide.id] ?? Math.max(slide.longPull, here);
      const to = Math.max(0, Math.min(mm, top)); // mai un'estrazione che rischi di sfilare la pompa
      const cents = pressError(model, [valve], side) - pressError(target, [valve], side);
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
    const { retouch, instrument, reference } = this;
    const model = retouch?.model ?? this.measuredModel();
    const residuals = { ...this.residuals };
    let fingerings = null;
    if (retouch) {
      for (const s of this.slides) {
        if (s.valve !== null) residuals[s.id] = pressError(model, s.press, s.side) - this.referenceFor(s.side) + reference;
      }
      fingerings = chooseFingerings(instrument, model, retouch.measured)
        .filter((n) => Math.abs(n.normalError) > OFF_PITCH);
    }
    return {
      config: this.config,
      a4: this.a4,
      positions: { ...this.positions },
      residuals,
      combinations: combinationErrors(instrument, model),
      fingerings,
    };
  }
}
