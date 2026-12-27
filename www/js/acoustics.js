// Dai cent ai millimetri. Solo funzioni pure.

/** Velocità del suono nell'aria calda e umida dentro lo strumento, in mm/s (valore medio). */
export const SOUND_SPEED = 347000;

export const TOLERANCE = 5; // cent

/** Di quanto sale un ottone per ogni grado in più: misurati da 1,2 a 2,6 cent (Young 1946, citato in VERIFICA.md). */
export const CENTS_PER_DEGREE = 2;

export const midiToHz = (midi, a4) => a4 * 2 ** ((midi - 69) / 12);
export const centsBetween = (hz, reference) => 1200 * Math.log2(hz / reference);

/** Lunghezza acustica dello strumento a vuoto quando è perfettamente intonato, in mm. */
export function openLength(fundamentalMidi, a4) {
  return SOUND_SPEED / (2 * midiToHz(fundamentalMidi, a4));
}

/** Millimetri da estrarre per abbassare di `cents`. La pompa ha due bracci (legs), il cannello uno solo. */
export function pullForCents(length, n, cents, legs = 2) {
  return (length * 2 ** (n / 12) * (2 ** (cents / 1200) - 1)) / legs;
}

/** Lunghezza equivalente a partire dallo scarto rispetto al bersaglio. */
export function currentLength(targetLength, error) {
  return targetLength * 2 ** (-error / 1200);
}

/** Operazione inversa: di quanti cent scende la nota estraendo `mm`. */
export function centsForPull(length, n, mm, legs = 2) {
  return 1200 * Math.log2(1 + (legs * mm) / (length * 2 ** (n / 12)));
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
