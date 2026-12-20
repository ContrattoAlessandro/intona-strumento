// Posizioni alternative e ritocco delle pompe quando una è a fine corsa. Solo funzioni pure.
// Le altezze sono in semitoni sopra la fondamentale: 12 = Sib grave a vuoto, 24 = Sib acuto.
import { PARTIAL_SEMITONES, VALVE_SEMITONES } from './instruments.js';

export const OFF_PITCH = 10; // oltre questi cent la posizione normale va aiutata
export const WORTH_IT = 8; // miglioramento minimo per consigliare un'alternativa
const MIN_MOVE = 3; // mm: sotto non vale la pena muovere una pompa
const ALTERNATIVE_COST = 36; // cent²: a parità di risultato vince la posizione normale
const MOVE_COST = 60; // cent²: ogni pompa da muovere deve guadagnarsi il disturbo
const BROKEN_COST = 1e4; // una nota intonata non deve rovinarsi

const semitones = (press) => press.reduce((sum, v) => sum + VALVE_SEMITONES[v], 0);
export const pressKey = (press) => press.join('+') || '0';

/** Per ogni tratto: [armonico, altezza più bassa]. Dentro il tratto si scende di semitono in semitono. */
const REGIONS = [[2, 6], [3, 13], [4, 20], [5, 25], [6, 29]];
const FOUR = [[], [2], [1], [1, 2], [2, 3], [4], [2, 4]];
const THREE = [[], [2], [1], [1, 2], [2, 3], [1, 3], [1, 2, 3]];

/** La posizione che si usa di solito. */
export function normalFingering(pitch, valves) {
  const [partial] = REGIONS.findLast(([, from]) => pitch >= from);
  const press = (valves >= 4 ? FOUR : THREE)[PARTIAL_SEMITONES[partial] - pitch];
  return { partial, press };
}

/** Tutte le altre posizioni che danno la stessa nota. */
export function alternatives(pitch, valves) {
  const normal = normalFingering(pitch, valves);
  const list = [];
  for (const partial of [2, 3, 4, 5, 6, 8]) {
    const drop = PARTIAL_SEMITONES[partial] - pitch;
    if (drop < 0 || drop > 8) continue;
    for (let mask = 0; mask < 1 << valves; mask++) {
      const press = [1, 2, 3, 4].filter((v) => mask & (1 << (v - 1)));
      if (semitones(press) !== drop) continue;
      if (partial === normal.partial && pressKey(press) === pressKey(normal.press)) continue;
      list.push({ partial, press });
    }
  }
  return list;
}

/**
 * Lo strumento in lunghezze di tubo, ricavato dalle misure.
 * openError: errore a vuoto. errors: errore di 2, 1, 2+3 e 4 (per id di pompa), tolta la tendenza dell'armonico.
 */
export function buildModel({ length, valves, compensating, openError, errors, tendency, response }) {
  const tube = (n, error) => length * 2 ** ((n * 100 - error) / 1200);
  const open = tube(0, openError);
  const loops = { 1: tube(2, errors.v1) - open, 2: tube(1, errors.v2) - open };
  loops[3] = tube(4, errors.v3) - open - loops[2];
  if (valves >= 4) loops[4] = tube(5, errors.v4) - open;
  const t = (p) => tendency[p] ?? 0;
  return {
    length, valves, compensating, open, loops,
    // Il 6° e l'8° armonico somigliano al 3° e al 4°; per il 5° vale la teoria.
    tendency: { 2: t(2), 3: t(3), 4: t(4), 5: -14, 6: t(3), 8: t(4) },
    response: Object.fromEntries([1, 2, 3, 4].map((v) => [v, response[`v${v}`] ?? response.main ?? 1])),
  };
}

/** Il modello dopo aver spostato le pompe: moves = { v1: mm in più o in meno }. */
export function applyMoves(model, moves) {
  const loops = { ...model.loops };
  for (const v of Object.keys(loops)) loops[v] += 2 * (moves[`v${v}`] ?? 0) * model.response[v];
  return { ...model, loops };
}

/** Errore in cent di una posizione, senza la tendenza dell'armonico. */
export function pressError(model, press) {
  let length = model.open;
  for (const v of press) length += model.loops[v];
  // Con il 4° premuto l'aria ripassa nei tubi compensatori degli altri pistoni.
  if (model.compensating && press.includes(4)) {
    for (const v of press) if (v !== 4) length += (model.loops[v] * model.loops[4]) / model.open;
  }
  return semitones(press) * 100 - 1200 * Math.log2(length / model.length);
}

export const noteError = (model, { partial, press }) => pressError(model, press) + model.tendency[partial];

/** Corregge il tubo di un pistone in base all'errore misurato con `press`. */
export function learnLoop(model, valve, press, error) {
  const measured = model.length * 2 ** ((semitones(press) * 100 - error) / 1200);
  const others = press.filter((v) => v !== valve).reduce((sum, v) => sum + model.loops[v], model.open);
  return { ...model, loops: { ...model.loops, [valve]: measured - others } };
}

/** Le alternative scomode (armonici alti, molti pistoni) devono essere un po' più intonate. */
const awkward = (alt, normal) => (alt.partial === normal.partial ? 0 : 5)
  + (alt.partial === 8 ? 3 : 0) + Math.max(0, alt.press.length - 2) * 2;

function prepare(valves, [low, high]) {
  const notes = [];
  for (let pitch = low; pitch <= high; pitch++) {
    const normal = normalFingering(pitch, valves);
    const others = alternatives(pitch, valves).map((a) => ({ ...a, awkward: awkward(a, normal) }));
    notes.push({ pitch, normal, others });
  }
  return notes;
}

function choose(note, errorOf) {
  const normalError = errorOf(note.normal);
  const result = { pitch: note.pitch, normal: note.normal, normalError, pick: null, pickError: normalError };
  if (Math.abs(normalError) <= OFF_PITCH) return result;
  let best = Infinity;
  for (const alt of note.others) {
    const error = errorOf(alt);
    if (Math.abs(normalError) - Math.abs(error) < WORTH_IT) continue;
    const score = Math.abs(error) + alt.awkward;
    if (score >= best) continue;
    best = score;
    result.pick = { partial: alt.partial, press: alt.press };
    result.pickError = error;
  }
  return result;
}

function chooseAll(model, notes, measured = {}) {
  const cache = new Map();
  const errorOf = ({ partial, press }) => {
    const key = pressKey(press);
    const heard = measured[`${partial}:${key}`];
    if (heard) return heard.cents;
    if (!cache.has(key)) cache.set(key, pressError(model, press));
    return cache.get(key) + model.tendency[partial];
  };
  return notes.map((n) => {
    const result = choose(n, errorOf);
    if (result.pick) result.measured = `${result.pick.partial}:${pressKey(result.pick.press)}` in measured;
    return result;
  });
}

/**
 * Per ogni nota: posizione normale, eventuale alternativa e relativi errori.
 * measured: errori sentiti davvero, per chiave "armonico:pistoni"; valgono più delle stime.
 */
export const chooseFingerings = (model, range, measured) => chooseAll(model, prepare(model.valves, range), measured);

/**
 * Cerca di quanto muovere le pompe dei pistoni, tenendo conto delle alternative.
 * La generale resta ferma: è il riferimento di tutto.
 * @returns {{moves: Object<string, number>}} nuove posizioni in mm, solo per le pompe da muovere
 */
export function findRetouch(model, { positions, limits = {}, longPull, range }) {
  const notes = prepare(model.valves, range);
  const ids = Object.keys(model.loops).map((v) => `v${v}`);
  const inTune = chooseAll(model, notes).map((n) => Math.abs(n.normalError) <= OFF_PITCH);

  const options = {};
  for (const id of ids) {
    const top = limits[id] ?? Math.max(longPull[id], positions[id]);
    options[id] = [0];
    for (let mm = 0; mm <= top; mm++) {
      if (Math.abs(mm - positions[id]) >= MIN_MOVE) options[id].push(mm - positions[id]);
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
