// Dai cent ai millimetri. Solo funzioni pure.

/** Velocità del suono nell'aria calda e umida dentro lo strumento, in mm/s (valore medio). */
export const SOUND_SPEED = 347000;

export const TOLERANCE = 5; // cent

export const midiToHz = (midi, a4) => a4 * 2 ** ((midi - 69) / 12);
export const centsBetween = (hz, reference) => 1200 * Math.log2(hz / reference);

/** Lunghezza acustica dello strumento a vuoto quando è perfettamente intonato, in mm. */
export function openLength(fundamentalMidi, a4) {
  return SOUND_SPEED / (2 * midiToHz(fundamentalMidi, a4));
}

/** Millimetri da estrarre per abbassare di `cents`. Diviso 2: la pompa ha due bracci. */
export function pullForCents(length, n, cents) {
  return (length * 2 ** (n / 12) * (2 ** (cents / 1200) - 1)) / 2;
}

/** Operazione inversa: di quanti cent scende la nota estraendo `mm`. */
export function centsForPull(length, n, mm) {
  return 1200 * Math.log2(1 + (2 * mm) / (length * 2 ** (n / 12)));
}

export function weightedMean(items) {
  const total = items.reduce((s, i) => s + i.weight, 0);
  return items.reduce((s, i) => s + i.value * i.weight, 0) / total;
}

/**
 * Quanto risponde davvero la pompa rispetto alla formula (1 = come previsto).
 * Gli spostamenti piccoli contano poco, perché l'errore di misura peserebbe troppo.
 */
export function learnResponse(expectedCents, observedCents) {
  if (Math.abs(expectedCents) < 4) return 1;
  const ratio = Math.min(1.6, Math.max(0.6, observedCents / expectedCents));
  const trust = Math.abs(expectedCents) / (Math.abs(expectedCents) + 5);
  return 1 + trust * (ratio - 1);
}

/**
 * Errore previsto delle combinazioni, dati gli errori residui (cent) di 2, 1, 2+3 e 4.
 * I tubi dei pistoni si sommano, ma servirebbero più lunghi: perciò le combinazioni crescono.
 */
export function combinationErrors({ v1 = 0, v2 = 0, v3 = 0, v4 = 0 } = {}, { valves, compensating }) {
  const loop = (n, err) => 2 ** ((n * 100 - err) / 1200) - 1;
  const x1 = loop(2, v1);
  const x2 = loop(1, v2);
  const x3 = loop(4, v3) - x2;
  const error = (n, x) => n * 100 - 1200 * Math.log2(1 + x);
  const list = [
    { press: [1, 2], cents: error(3, x1 + x2), instead: null },
    { press: [1, 3], cents: error(5, x1 + x3), instead: valves >= 4 ? [4] : null },
    { press: [1, 2, 3], cents: error(6, x1 + x2 + x3), instead: valves >= 4 ? [2, 4] : null },
  ];
  for (const item of list) {
    if (!item.instead) continue;
    if (item.instead.length === 1) item.insteadCents = v4;
    else item.insteadCents = compensating ? null : error(6, x2 + loop(5, v4));
  }
  return list;
}
