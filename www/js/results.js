// Dal risultato di una sessione a ciò che serve sapere dopo: la mappa delle note, che cosa fare se cambia il tempo,
// la scheda delle prove. Solo funzioni pure.
import { FAMILIES, noteInfo } from './instruments.js';
import { CENTS_PER_DEGREE, centsBetween, openLength, pullForCents } from './acoustics.js';
import { OFF_PITCH, chooseFingerings, extraNotes, fullTendency, positionKey, pressKey } from './fingerings.js';

/**
 * Una riga per nota del registro, con la posizione da usare e il suo scarto rispetto allo strumento a vuoto.
 * heard: sentita davvero. guess: il suo armonico non è mai stato ascoltato, quindi lo scarto è solo quello della teoria.
 */
export function noteMap(instrument, { model, measured = {}, tendency = [] }) {
  if (!model || instrument.coulisse) return [];
  const played = ({ side, partial }) => tendency[side]?.[partial] !== undefined;
  const heard = (position) => positionKey(position) in measured || (!position.press.length && played(position));
  return chooseFingerings(instrument, model, measured).map((n) => {
    const guess = !heard(n.normal) && !played(n.normal);
    const pick = guess ? null : n.pick; // un'alternativa a un errore solo teorico confonde
    const position = pick ?? n.normal;
    const error = pick ? n.pickError : n.normalError;
    return {
      midi: n.midi, name: noteInfo(n.midi, instrument.reading).name, normal: n.normal, normalError: n.normalError, pick, position, error,
      open: !n.normal.press.length, heard: heard(position), guess, off: !guess && Math.abs(error) > OFF_PITCH,
    };
  });
}

/** Le note a vuoto che mancano per finire la mappa. */
export const missingNotes = (instrument, { tendency = [] }) => extraNotes(instrument).filter((n) => tendency[n.side]?.[n.partial] === undefined);

/** Unisce alle ultime misure quello che ha cambiato un ritocco della generale o la prova delle note acute. */
export function mergeResult(last, only, result) {
  if (!only) return result;
  if (only === 'extra') return { ...last, ...result, model: last.model && { ...last.model, tendency: result.tendency.map(fullTendency) } };
  return { ...last, ...result, residuals: { ...last.residuals, ...result.residuals } };
}

/** Di quanto spostare la pompa generale se cambia la temperatura o il La. */
export function conditions(instrument, { a4, positions, response = {} }) {
  const [main] = instrument.slides;
  const length = openLength(instrument.fundamentalMidi, a4);
  const move = (cents) => Math.round(pullForCents(length, 0, cents, main.legs) / (response.main ?? 1));
  return {
    degrees: 5,
    mm: move(5 * CENTS_PER_DEGREE),
    // Un La più basso chiede più tubo. Sotto zero la pompa è finita.
    tunings: [440, 441, 442, 443].filter((hz) => hz !== a4).map((hz) => ({ a4: hz, mm: positions.main + move(centsBetween(a4, hz)) })),
  };
}

// Le colonne di prove-ottoni.csv.
export const SHEET = 'Data;Musicista;Strumento;Modello;Taglio;Valvole;Compensato;Dispositivo;Accordatore;La_Hz;Temperatura_C;Riscaldamento_min;Pompa;Nota_reale_ottava;Diteggiatura;Ripetizione;Inizio_mm;Consiglio_finale_mm;Fine_effettiva_mm;App_prima_cent;Accordatore_prima_cent;App_dopo_cent;Accordatore_dopo_cent;Note';

/** Le misure fatte, una riga per nota e pompa. Quello che l'app non sa resta vuoto. */
export function testSheet(instrument, { report = [], a4, date }) {
  const { family, key } = instrument.config;
  const cents = (value) => (value === null ? '' : value.toFixed(1).replace('.', ','));
  const rows = report.map((r) => {
    const { name, octave } = noteInfo(r.midi);
    const { short } = instrument.slides.find((s) => s.id === r.slide);
    const known = {
      Data: new Date(date).toLocaleDateString('sv'), // anno-mese-giorno, nell'ora di chi suona
      Strumento: instrument.name,
      Taglio: FAMILIES[family].keys[key].label,
      Valvole: instrument.valves ? `${instrument.valves} ${instrument.coulisse ? 'ritorte' : instrument.words}` : '',
      Compensato: instrument.master ? 'sì' : 'no',
      La_Hz: a4,
      Pompa: r.stage === 'final' ? `${short} (ultimo tocco)` : short,
      Nota_reale_ottava: `${name}${octave}`,
      Diteggiatura: pressKey(r.press),
      Ripetizione: 1,
      Inizio_mm: r.start,
      Consiglio_finale_mm: r.advised ?? r.start,
      Fine_effettiva_mm: r.end,
      App_prima_cent: cents(r.before),
      App_dopo_cent: cents(r.after),
    };
    return SHEET.split(';').map((column) => known[column] ?? '').join(';');
  });
  return [SHEET, ...rows].join('\n');
}
