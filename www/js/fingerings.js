// Posizioni alternative e ritocco delle pompe quando una è a fine corsa. Solo funzioni pure.
// Una posizione è { side, partial, press }: lato del corno doppio (altrimenti 0), armonico, pistoni premuti.
// Le altezze sono numeri MIDI di suoni reali.
import { PARTIAL_SEMITONES, naturalOffset, openNote } from './instruments.js';
import { openLength } from './acoustics.js';

export const OFF_PITCH = 10; // oltre questi cent la posizione normale va aiutata
const WORTH_IT = 8; // miglioramento minimo per consigliare un'alternativa
const MIN_MOVE = 3; // mm: sotto non vale la pena muovere una pompa (meno sugli strumenti corti)
const ALTERNATIVE_COST = 36; // cent²: a parità di risultato vince la posizione normale
const MOVE_COST = 60; // cent²: ogni pompa da muovere deve guadagnarsi il disturbo
const BROKEN_COST = 1e4; // una nota intonata non deve rovinarsi
const GIVE_UP = 4; // cent: quanto si può abbassare un pistone singolo per aiutare le combinazioni
const GIVE_UP_THIRD = 10; // con tre pistoni il 3° serve a 1+3 e 1+2+3, che si usano più di 2+3

const semitones = (drops, press) => press.reduce((sum, v) => sum + drops[v], 0);
export const pressKey = (press) => press.join('+') || '0';
export const positionKey = ({ side = 0, partial, press }) => `${side}:${partial}:${pressKey(press)}`;

const FOUR = [[], [2], [1], [1, 2], [2, 3], [4], [2, 4]];
const THREE = [[], [2], [1], [1, 2], [2, 3], [1, 3], [1, 2, 3]];

/** La posizione che si usa di solito. */
export function normalFingering(instrument, midi) {
  const side = instrument.sides.findIndex((s) => midi >= s.from);
  const { fundamental, regions } = instrument.sides[side];
  const pitch = midi - fundamental;
  const [partial] = regions.findLast(([, from]) => pitch >= from);
  const press = (instrument.valves >= 4 ? FOUR : THREE)[PARTIAL_SEMITONES[partial] - pitch];
  return { side, partial, press };
}

/** Tutte le altre posizioni che danno la stessa nota, anche sull'altro lato del corno doppio. */
export function alternatives(instrument, midi) {
  const normal = positionKey(normalFingering(instrument, midi));
  const list = [];
  instrument.sides.forEach(({ fundamental, valves }, side) => {
    for (const partial of instrument.partials) {
      const drop = fundamental + PARTIAL_SEMITONES[partial] - midi;
      if (drop < 0 || drop > 8) continue;
      for (let mask = 0; mask < 1 << valves.length; mask++) {
        const press = valves.filter((v) => mask & (1 << (v - 1)));
        if (semitones(instrument.drops, press) !== drop) continue;
        const position = { side, partial, press };
        if (positionKey(position) !== normal) list.push(position);
      }
    }
  });
  return list;
}

/**
 * Tubo percorso dall'aria. Con "master" premuto ripassa nei compensatori degli altri pistoni:
 * sono tubi fissi, che le pompe non allungano.
 */
function tubeLength({ open, loops, extras }, press, master) {
  let length = open;
  for (const v of press) length += loops[v];
  if (master && press.includes(master)) for (const v of press) length += extras[v];
  return length;
}

/** Quanto è lungo il tubo di un pistone, se con `press` la lunghezza totale è `total`. */
const solveLoop = (side, master, valve, press, total) => total
  - tubeLength({ ...side, loops: { ...side.loops, [valve]: 0 } }, press, master);

/** Gli armonici non misurati somigliano a quello con cui sono in ottava, altrimenti seguono la serie naturale. */
export function fullTendency(t = {}) {
  const like = (partial, twin) => t[partial] ?? t[twin] ?? naturalOffset(partial);
  return {
    2: like(2), 3: like(3, 6), 4: like(4), 5: like(5), 6: like(6, 3), 8: like(8, 4), 9: like(9), 10: like(10, 5), 12: like(12, 6),
  };
}

/**
 * Lo strumento in lunghezze di tubo, ricavato dalle misure.
 * openErrors: errore a vuoto di ogni lato. errors: errore di ogni pompa (per id), tolta la tendenza dell'armonico.
 */
export function buildModel(instrument, { a4, openErrors = [], errors = {}, tendency = [], response = {} }) {
  const { drops, master } = instrument;
  const sides = instrument.sides.map(({ fundamental, valves }, side) => {
    const length = openLength(fundamental, a4);
    const tube = (n, error) => length * 2 ** ((n * 100 - error) / 1200);
    const part = (v) => 2 ** (drops[v] / 12) - 1;
    // Il compensatore aggiunge al tubo del pistone la stessa proporzione che "master" aggiunge a tutto lo strumento.
    const extras = master ? Object.fromEntries(valves.map((v) => [v, v === master ? 0 : length * part(v) * part(master)])) : {};
    const result = { length, open: tube(0, openErrors[side] ?? 0), loops: {}, extras };
    for (const s of instrument.slides) {
      if (s.side !== side || s.valve === null) continue;
      result.loops[s.valve] = solveLoop(result, master, s.valve, s.press, tube(s.n, errors[s.id] ?? 0));
    }
    return result;
  });
  return {
    sides, drops, master,
    loopOf: Object.fromEntries(instrument.slides.filter((s) => s.valve !== null).map((s) => [s.id, [s.side, s.valve]])),
    tendency: instrument.sides.map((_, side) => fullTendency(tendency[side])),
    response: Object.fromEntries(instrument.slides.map((s) => [s.id, response[s.id] ?? response.main ?? 1])),
  };
}

const withLoop = (model, side, valve, length) => ({
  ...model,
  sides: model.sides.map((s, i) => (i === side ? { ...s, loops: { ...s.loops, [valve]: length } } : s)),
});

/** Il modello dopo aver spostato le pompe: moves = { v1: mm in più o in meno }. */
export function applyMoves(model, moves) {
  let next = model;
  for (const [id, [side, valve]] of Object.entries(model.loopOf)) {
    if (moves[id]) next = withLoop(next, side, valve, next.sides[side].loops[valve] + 2 * moves[id] * model.response[id]);
  }
  return next;
}

/** Errore in cent di una combinazione, senza la tendenza dell'armonico. */
export function pressError(model, press, side = 0) {
  const tubes = model.sides[side];
  return semitones(model.drops, press) * 100 - 1200 * Math.log2(tubeLength(tubes, press, model.master) / tubes.length);
}

/** Corregge il tubo di un pistone in base all'errore misurato con `press`. */
export function learnLoop(model, side, valve, press, error) {
  const s = model.sides[side];
  const total = s.length * 2 ** ((semitones(model.drops, press) * 100 - error) / 1200);
  return withLoop(model, side, valve, solveLoop(s, model.master, valve, press, total));
}

/**
 * Bersagli in cent per le pompe dei pistoni, rispetto allo strumento a vuoto.
 * Due tubi sommati restano un po' corti, perciò le combinazioni crescono: 1+2 di circa 11 cent. Tenendo i pistoni
 * singoli appena calanti, dentro la tolleranza, lo scarto si divide fra tutte le note che usano quelle pompe.
 * @returns {Object<string, number>} per id della pompa; chi manca punta a zero
 */
export function compromise(instrument) {
  const slides = instrument.coulisse ? [] : instrument.slides.filter((s) => s.valve !== null && s.valve <= 4);
  const uses = new Map(); // quante note del registro usano ogni combinazione
  const [low, high] = instrument.range;
  for (let midi = low; midi <= high; midi++) {
    const { side, press } = normalFingering(instrument, midi);
    // Con l'anello 1+3 e 1+2+3 si correggono mentre si suona: non devono pesare sulle altre note.
    if (!press.length || (instrument.live === 'anello' && press.includes(1) && press.includes(3))) continue;
    const key = `${side}:${pressKey(press)}`;
    uses.set(key, { side, press, count: (uses.get(key)?.count ?? 0) + 1 });
  }
  const perfect = buildModel(instrument, { a4: 440 });
  const limit = (s) => (s.valve === 3 && instrument.valves === 3 && !instrument.master && instrument.live === 'primo' ? GIVE_UP_THIRD : GIVE_UP);
  const cost = (moves) => {
    const model = applyMoves(perfect, moves);
    let total = 0;
    for (const { side, press, count } of uses.values()) total += count * pressError(model, press, side) ** 2;
    for (const s of slides) total += 1e3 * Math.max(0, Math.abs(pressError(model, s.press, s.side)) - limit(s)) ** 2;
    return total;
  };
  let moves = Object.fromEntries(slides.map((s) => [s.id, 0]));
  let best = cost(moves);
  for (let step = 16; step > 0.05; step /= 2) {
    for (let improved = true; improved;) {
      improved = false;
      for (const { id } of slides) {
        for (const d of [step, -step]) {
          const next = { ...moves, [id]: moves[id] + d };
          const c = cost(next);
          if (c < best - 1e-9) {
            moves = next;
            best = c;
            improved = true;
          }
        }
      }
    }
  }
  const model = applyMoves(perfect, moves);
  return Object.fromEntries(slides.map((s) => [s.id, Math.round(pressError(model, s.press, s.side))])
    .filter(([, cents]) => Math.abs(cents) >= 2)); // sotto i 2 cent non vale la pena spiegarlo
}

/** Le note a vuoto mai ascoltate, fino all'8° armonico, che servono a completare la mappa dell'intonazione. */
export function extraNotes(instrument) {
  const list = new Map();
  if (instrument.coulisse) return [];
  for (let midi = instrument.range[0]; midi <= instrument.range[1]; midi++) {
    const { side, partial } = normalFingering(instrument, midi);
    const heard = instrument.sides[side].notes.open.some(([p]) => p === partial);
    if (!heard && partial <= 8) list.set(`${side}:${partial}`, openNote(instrument, side, partial));
  }
  return [...list.values()];
}

/** Le alternative scomode (armonici alti, molti pistoni) devono essere un po' più intonate. */
const awkward = (alt, normal) => (alt.partial === normal.partial && alt.side === normal.side ? 0 : 5)
  + (alt.partial >= 8 && normal.partial < 8 ? 3 : 0) + Math.max(0, alt.press.length - 2) * 2;

/** Le chiavi si calcolano una volta sola: la ricerca del ritocco le usa migliaia di volte. */
function prepare(instrument) {
  const [low, high] = instrument.range;
  const keyed = (position) => ({ ...position, key: positionKey(position), tube: `${position.side}:${pressKey(position.press)}` });
  const notes = [];
  for (let midi = low; midi <= high; midi++) {
    const normal = normalFingering(instrument, midi);
    const others = alternatives(instrument, midi).map((a) => ({ ...keyed(a), awkward: awkward(a, normal) }));
    notes.push({ midi, normal: keyed(normal), others });
  }
  return notes;
}

const plain = ({ side, partial, press }) => ({ side, partial, press });

function choose(note, errorOf) {
  const normalError = errorOf(note.normal);
  const result = { midi: note.midi, normal: plain(note.normal), normalError, pick: null, pickError: normalError };
  if (Math.abs(normalError) <= OFF_PITCH) return result;
  let best = Infinity;
  for (const alt of note.others) {
    const error = errorOf(alt);
    if (Math.abs(normalError) - Math.abs(error) < WORTH_IT) continue;
    const score = Math.abs(error) + alt.awkward;
    if (score >= best) continue;
    best = score;
    result.pick = plain(alt);
    result.pickError = error;
  }
  return result;
}

function chooseAll(model, notes, measured = {}) {
  const cache = new Map();
  const errorOf = ({ side, partial, press, key, tube }) => {
    const heard = measured[key];
    if (heard) return heard.cents;
    if (!cache.has(tube)) cache.set(tube, pressError(model, press, side));
    return cache.get(tube) + model.tendency[side][partial];
  };
  return notes.map((n) => {
    const result = choose(n, errorOf);
    if (result.pick) result.measured = positionKey(result.pick) in measured;
    return result;
  });
}

/**
 * Per ogni nota: posizione normale, eventuale alternativa e relativi errori.
 * measured: errori sentiti davvero, per positionKey; valgono più delle stime.
 */
export const chooseFingerings = (instrument, model, measured) => chooseAll(model, prepare(instrument), measured);

/**
 * Cerca di quanto muovere le pompe dei pistoni, tenendo conto delle alternative.
 * Le pompe che accordano a vuoto restano ferme: sono il riferimento di tutto.
 * @returns {{moves: Object<string, number>}} nuove posizioni in mm, solo per le pompe da muovere
 */
export function findRetouch(instrument, model, { positions, limits = {} }) {
  const notes = prepare(instrument);
  const slides = instrument.slides.filter((s) => s.valve !== null).sort((a, b) => a.side - b.side || a.valve - b.valve);
  const ids = slides.map((s) => s.id);
  const inTune = chooseAll(model, notes).map((n) => Math.abs(n.normalError) <= OFF_PITCH);

  const options = {};
  for (const { id, side, longPull } of slides) {
    const minMove = Math.max(1, Math.min(MIN_MOVE, Math.round(model.sides[side].length / 800)));
    const top = limits[id] ?? Math.max(longPull, positions[id]);
    options[id] = [0];
    for (let mm = 0; mm <= top; mm++) {
      if (Math.abs(mm - positions[id]) >= minMove) options[id].push(mm - positions[id]);
    }
  }

  const cost = (moves) => {
    let total = 0;
    for (const id of ids) if (moves[id]) total += MOVE_COST;
    chooseAll(applyMoves(model, moves), notes).forEach((n, i) => {
      total += n.pickError ** 2 + (n.pick ? ALTERNATIVE_COST : 0);
      if (inTune[i] && Math.abs(n.pickError) > OFF_PITCH) total += BROKEN_COST;
    });
    return total;
  };

  let best = Object.fromEntries(ids.map((id) => [id, 0]));
  let bestCost = cost(best);
  const attempt = (moves) => {
    const c = cost(moves);
    if (c >= bestCost - 1e-6) return false;
    best = moves;
    bestCost = c;
    return true;
  };
  const singles = () => {
    let improved = false;
    for (const id of ids) for (const d of options[id]) improved = attempt({ ...best, [id]: d }) || improved;
    return improved;
  };
  // Due pompe insieme trovano soluzioni che una alla volta non si vedono (per esempio 2° e 3°).
  const pairs = () => {
    let improved = false;
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const thin = (list) => list.filter((d, k) => k % 3 === 0 || d === best[ids[i]] || d === best[ids[j]]);
        for (const a of thin(options[ids[i]])) {
          for (const b of thin(options[ids[j]])) improved = attempt({ ...best, [ids[i]]: a, [ids[j]]: b }) || improved;
        }
      }
    }
    return improved;
  };
  for (let round = 0; round < 6; round++) {
    while (singles());
    if (!pairs()) break;
  }

  const moves = {};
  for (const id of ids) if (best[id]) moves[id] = positions[id] + best[id];
  return { moves };
}
