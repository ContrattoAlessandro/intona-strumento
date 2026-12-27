// Il percorso di intonazione: quale nota suonare, che consiglio dare, quando passare oltre.
import { controlNote, resolveInstrument, targetNotes } from './instruments.js';
import {
  TOLERANCE, centsForPull, currentLength, learnResponse, openLength, pullForCents, weightedMean,
} from './acoustics.js';
import {
  applyMoves, buildModel, chooseFingerings, compromise, extraNotes, findRetouch, learnLoop, positionKey, pressError,
} from './fingerings.js';

const MAX_MOVES = 3;
const FINAL_MOVES = 2;
const FINAL_TOLERANCE = 3; // cent: la generale sposta tutte le note, merita più precisione
const TAKE_DISAGREEMENT = 8; // cent
const MAX_ALTERNATIVES_TO_PLAY = 4;
const DRIFT_TRUST = 0.6; // quanto credere a una sola nota di controllo: il resto è variabilità di chi suona
const COLD_AFTER = 3 * 60 * 1000; // millisecondi di pausa dopo i quali lo strumento si è raffreddato
const DOUBT_FROM = 10; // cent attesi: sotto, la variabilità di chi suona può ingannare
const DOUBT_RATIO = [0.35, 2]; // fuori da qui la pompa non è dove si crede

const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;

/** Media delle prese; con tre, usa le due più vicine fra loro. */
function combineTakes(takes) {
  if (takes.length < 3) return mean(takes);
  const s = [...takes].sort((a, b) => a - b);
  return s[1] - s[0] <= s[2] - s[1] ? (s[0] + s[1]) / 2 : (s[1] + s[2]) / 2;
}

export class Session {
  /**
   * start: { positions, response, tendency, openResidual } dell'ultima intonazione, per non ripartire da pompe chiuse
   * only: 'final' per ritoccare solo la generale, 'extra' per misurare le note acute della mappa
   */
  constructor({ config, a4, limits = {}, start = {}, only = null }) {
    const instrument = resolveInstrument(config);
    const { sides, slides } = instrument;
    Object.assign(this, {
      config, a4, only,
      stage: only ?? 'slides', // slides | retouch | final | extra
      step: 0,
      moves: 0,
      phase: 'measure', // measure | retry | advice | retouch | done
      noteIndex: 0,
      control: only === 'extra', // prima di tutto si riascolta una nota a vuoto
      takes: [],
      readings: [],
      advice: null,
      targets: compromise(instrument),
      // Un valore per lato: due nel corno doppio, uno negli altri strumenti.
      tendency: start.tendency ?? sides.map(() => ({})), // scostamento proprio di ogni armonico
      openResidual: start.openResidual ?? sides.map(() => 0), // scarto a vuoto adesso: segue lo strumento che si scalda
      drift: 0, // di quanto è salito da quando si è regolata la generale
      response: { ...start.response },
      positions: Object.fromEntries(slides.map((s) => [s.id, start.positions?.[s.id] ?? 0])),
      residuals: {},
      measured: {}, // posizioni sentite davvero, per positionKey: scarto rispetto al riferimento
      limits: { ...limits }, // fine corsa segnalati, in mm
      blocked: {}, // pompe che non possono correggere oltre: stuck | flat
      retouch: null, // posizioni alternative e pompe da ritoccare, solo se una pompa è bloccata
      pending: null, // ultimo spostamento, da confrontare con la prossima misura
      report: [], // una riga per nota e pompa, da copiare nella scheda delle prove
      savedAt: null,
    });
  }

  static restore(data) {
    const s = new Session(data);
    return Object.assign(s, data);
  }

  get instrument() { return resolveInstrument(this.config); }
  get slides() { return this.instrument.slides; }
  get slide() { return this.slides[this.stage === 'slides' ? this.step : 0]; }
  /** Le note da suonare adesso, senza quella di controllo. */
  get ownNotes() {
    if (this.stage === 'retouch') return this.retouch.notes;
    if (this.stage === 'extra') return extraNotes(this.instrument);
    return targetNotes(this.instrument, this.slide);
  }
  get notes() {
    if (!this.control) return this.ownNotes;
    const { side, valve } = this.stage === 'slides' ? this.slide : { side: 0, valve: null };
    return [controlNote(this.instrument, valve === null ? 0 : side), ...this.ownNotes];
  }
  get note() { return this.notes[this.noteIndex]; }
  /** Lunghezza giusta, a vuoto, del lato a cui appartiene la pompa. */
  lengthFor(slide) { return openLength(this.instrument.sides[slide.side].fundamental, this.a4); }
  get isCheck() { return this.moves > 0 || this.stage !== 'slides'; }
  /** Quanto dovrebbe risultare la nota di controllo se lo strumento non fosse cambiato. */
  get expectedControl() { return this.openResidual[this.note.side] + (this.tendency[this.note.side][this.note.partial] ?? 0); }
  /** Nella prima misura ogni nota si suona due volte, nella verifica e nei controlli una sola. */
  get takesNeeded() {
    const [a, b] = this.takes;
    if (this.control) return this.stage !== 'extra' && Math.abs(a - this.expectedControl) > TAKE_DISAGREEMENT ? 2 : 1;
    if (this.isCheck) return 1;
    return this.takes.length >= 2 && Math.abs(a - b) > TAKE_DISAGREEMENT ? 3 : 2;
  }

  addTake(cents) {
    if (this.phase !== 'measure' || !Number.isFinite(cents)) return;
    this.takes.push(cents);
    if (this.takes.length < this.takesNeeded) return;
    if (this.control) {
      this.followDrift();
      return;
    }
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
    this.nextNote();
  }

  nextNote() {
    if (++this.noteIndex < this.notes.length) return;
    if (this.stage === 'retouch') this.finishRetouchCheck();
    else if (this.stage === 'extra') this.finishExtra();
    else this.advise();
  }

  /** Solo per le note acute della mappa: chi non ci arriva le salta. */
  skipNote() {
    this.takes = [];
    if (this.stage === 'extra' && !this.control) this.nextNote();
  }

  /** La nota di controllo dice di quanto è salito o sceso tutto lo strumento, da un lato e dall'altro. */
  followDrift() {
    const { side } = this.note;
    const expected = this.expectedControl;
    const [a, b = a] = this.takes;
    // Due prese lontane fra loro: vale quella più vicina a quanto ci si aspettava.
    const heard = Math.abs(a - b) <= TAKE_DISAGREEMENT ? (a + b) / 2 : [a, b].sort((x, y) => Math.abs(x - expected) - Math.abs(y - expected))[0];
    const change = this.stage === 'extra' ? heard - expected : DRIFT_TRUST * (heard - expected);
    this.shiftOpen(this.openResidual[side] + change, side);
    this.takes = [];
    this.control = false; // la nota di controllo esce dall'elenco: noteIndex resta a zero
  }

  /** Il calore e la generale spostano insieme tutti i lati. */
  shiftOpen(open, side = 0) {
    const change = open - this.openResidual[side];
    this.openResidual = this.openResidual.map((o) => o + change);
    this.drift += change;
  }

  /**
   * I pistoni si accordano con lo strumento a vuoto com'è adesso: la generale, che si ritocca a ogni prova, sposta tutto insieme.
   * Solo se la generale resta crescente a fine corsa i pistoni possono compensare, quindi seguono il La.
   */
  get reference() { return this.blocked.main === 'stuck' ? 0 : this.openResidual[0]; }

  /** Nel corno doppio i pistoni del lato Fa seguono il loro lato, con la stessa eccezione. */
  referenceFor(side) { return side > 0 && this.blocked.fa !== 'stuck' ? this.openResidual[side] : this.reference; }

  /** Con la generale bloccata non si concede nulla: il compromesso lo cerca il ritocco. */
  targetFor(slide) { return this.blocked.main === 'stuck' ? 0 : this.targets[slide.id] ?? 0; }

  advise() {
    const first = this.moves === 0;
    this.advice = this.judge();
    this.phase = 'advice';
    const { status, slideId } = this.advice;
    if (status === 'doubt') return;
    if (status === 'stuck' || status === 'flat') this.blocked[slideId] = status;
    else delete this.blocked[slideId];
    this.record(first);
  }

  judge() {
    const { slide, readings } = this;
    const final = this.stage === 'final';
    const position = this.positions[slide.id];
    const target = slide.valve === null ? 0 : this.targetFor(slide);
    let error;
    if (slide.valve === null) {
      const open = weightedMean(readings.map((r) => ({ value: r.cents, weight: r.weight })));
      if (final) this.shiftOpen(open);
      else {
        this.openResidual[slide.side] = open;
        this.tendency[slide.side] = Object.fromEntries(readings.map((r) => [r.partial, r.cents - open]));
      }
      error = slide.id === 'main' ? open : open - this.reference;
    } else {
      error = weightedMean(readings.map((r) => ({
        value: r.cents - (this.tendency[slide.side][r.partial] ?? 0) - this.referenceFor(slide.side) - target, weight: r.weight,
      })));
    }

    const base = {
      slideId: slide.id, error, target, readings: [...readings], from: position, to: position, long: false, drift: this.drift,
    };
    if (this.pending) {
      const { before, mm, trusted } = this.pending;
      const expected = centsForPull(currentLength(this.lengthFor(slide), before), slide.n, mm, slide.legs);
      const observed = before - error;
      const ratio = observed / expected;
      // Lo strumento è cambiato molto meno, o molto più, del previsto: di solito la pompa non è dove si crede.
      if (!trusted && Math.abs(expected) >= DOUBT_FROM && (ratio < DOUBT_RATIO[0] || ratio > DOUBT_RATIO[1])) {
        return { ...base, status: 'doubt', expected, observed };
      }
      this.response[slide.id] = learnResponse(expected, observed);
      this.pending = null;
    }
    this.residuals[slide.id] = error;

    if (Math.abs(error) <= (final ? FINAL_TOLERANCE : TOLERANCE)) return { ...base, status: 'ok' };
    if (error < 0 && position === 0) return { ...base, status: 'flat' };
    const limit = this.limits[slide.id] ?? Infinity;
    if (error > 0 && position >= limit) return { ...base, status: 'stuck' };
    if (this.moves >= (final ? FINAL_MOVES : MAX_MOVES)) return { ...base, status: 'limit' };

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

  /** Tiene da parte le note sentite e aggiorna la scheda della prova. */
  record(first) {
    const { stage, slide, advice } = this;
    for (const r of advice.readings) {
      if (stage === 'slides') this.measured[positionKey(r)] = { side: r.side, press: r.press, cents: r.cents - this.reference };
    }
    const mine = (row) => row.stage === stage && row.slide === slide.id;
    if (first) {
      const advised = advice.status === 'move' ? advice.to : null;
      this.report = [...this.report.filter((row) => !mine(row)), ...advice.readings.map(({ midi, press, cents }) => ({
        stage, slide: slide.id, midi, press, start: advice.from, advised, end: advice.from, before: cents, after: null,
      }))];
      return;
    }
    for (const row of this.report.filter(mine)) {
      row.after = advice.readings.find((r) => r.midi === row.midi)?.cents ?? null;
      row.end = this.positions[slide.id];
    }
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

  /** Dopo un dubbio, l'utente ha rimisurato la pompa: le note già suonate restano valide. */
  settleDoubt(mm = this.positions[this.slide.id]) {
    if (this.advice?.status !== 'doubt') return;
    const id = this.slide.id;
    const start = this.positions[id] - this.pending.mm;
    this.positions[id] = mm;
    this.pending = mm === start ? null : { ...this.pending, mm: mm - start, trusted: true };
    if (mm > this.limits[id]) delete this.limits[id];
    this.advise();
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

  /** Dopo una pausa lunga lo strumento è più freddo: le note già suonate non si possono mescolare con le nuove. */
  resume(away = 0) {
    this.retryNote();
    this.takes = [];
    if (this.phase !== 'measure' || away < COLD_AFTER) return;
    const main = this.stage === 'final' || (this.stage === 'slides' && this.step === 0);
    if (main) this.pending = null;
    this.startMeasure();
    this.control = !main;
  }

  nextSlide() {
    this.moves = 0;
    this.pending = null;
    this.startMeasure();
    if (this.stage === 'final') this.phase = 'done';
    else if (this.step + 1 < this.slides.length) {
      if (this.step === 0) this.drift = 0;
      this.step++;
      this.control = true;
    } else if (this.needsRetouch) this.proposeRetouch();
    else this.finish();
  }

  /** Finite le pompe, lo strumento è caldo: si ripassa dalla generale, se si può ancora muovere. */
  finish() {
    if (this.slides.length === 1 || this.blocked.main === 'stuck') {
      this.phase = 'done';
      return;
    }
    this.stage = 'final';
    this.moves = 0;
    this.startMeasure();
  }

  finishExtra() {
    for (const { side, partial, cents } of this.readings) this.tendency[side][partial] = cents - this.openResidual[side];
    this.phase = 'done';
  }

  // --- Ritocco, se una pompa è bloccata ---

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
        .map((s) => [s.id, this.residuals[s.id] + this.targetFor(s) + this.referenceFor(s.side) - reference])),
      tendency,
      response,
    });
  }

  /** Le posizioni consigliate, solo per gli armonici ascoltati: degli altri si sa la teoria, che non basta per dare consigli. */
  fingerings(model) {
    return chooseFingerings(this.instrument, model).filter(({ normal: { side, partial } }) => this.tendency[side][partial] !== undefined);
  }

  proposeRetouch() {
    const { instrument, positions, limits } = this;
    const model = this.measuredModel();
    const { moves } = findRetouch(instrument, model, { positions, limits });
    const before = this.fingerings(model);
    const after = this.fingerings(applyMoves(model, this.offsets(moves)));
    if (!Object.keys(moves).length && !after.some((n) => n.pick)) {
      this.finish();
      return;
    }
    this.stage = 'retouch';
    this.phase = 'retouch';
    this.retouch = {
      round: 'proposal', // proposal | fix
      model, moves, before, after,
      notes: [],
    };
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
    for (const [key, reading] of Object.entries(this.measured)) if (touched(reading)) delete this.measured[key];

    const probes = moved.map((s) => ({ ...targetNotes(instrument, s).at(-1), slideId: s.id }));
    const played = new Set(probes.map(positionKey));
    const choices = this.fingerings(retouch.model)
      .filter((n) => n.pick && !played.has(positionKey(n.pick)))
      .filter((n) => retouch.round === 'proposal' || touched(n.pick))
      .sort((a, b) => Math.abs(b.normalError) - Math.abs(b.pickError) - Math.abs(a.normalError) + Math.abs(a.pickError))
      .slice(0, MAX_ALTERNATIVES_TO_PLAY)
      .map((n) => ({ ...n.pick, weight: 1, midi: n.midi, slideId: null }));
    retouch.notes = [...probes, ...choices];
    if (!retouch.notes.length) {
      this.finish();
      return;
    }
    this.startMeasure();
    this.control = true;
  }

  /** L'utente preferisce lasciare le pompe dove sono. */
  declineRetouch() {
    this.finish();
  }

  finishRetouchCheck() {
    const { retouch } = this;
    const target = retouch.model;
    let model = target;
    this.readings.forEach((r, i) => {
      const heard = r.cents - this.reference;
      this.measured[positionKey(r)] = { side: r.side, press: r.press, cents: heard };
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
    if (retouch.round === 'proposal' && Object.keys(fixes).length) {
      retouch.round = 'fix'; // una sola correzione
      retouch.moves = fixes;
      retouch.notes = [];
      this.phase = 'retouch';
    } else this.finish();
  }

  /** Quello che si conserva. Un ritocco della generale o le note della mappa aggiornano solo la loro parte. */
  summary() {
    const { a4, positions, response, tendency, openResidual, report } = this;
    if (this.only === 'final') return { a4, positions, response, openResidual, report, residuals: { main: this.residuals.main } };
    if (this.only === 'extra') return { tendency };
    const model = this.retouch?.model ?? this.measuredModel();
    const residuals = { ...this.residuals };
    if (this.retouch) {
      for (const s of this.slides) {
        if (s.valve !== null) residuals[s.id] = pressError(model, s.press, s.side) - this.targetFor(s) - this.referenceFor(s.side) + this.reference;
      }
    }
    return {
      config: this.config, a4, positions, residuals, tendency, openResidual, response, model, measured: this.measured, report,
    };
  }
}
