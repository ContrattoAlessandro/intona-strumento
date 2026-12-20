// Dati degli strumenti. Per aggiungerne uno basta una nuova voce in INSTRUMENTS.

/** Semitoni sopra la fondamentale per ogni armonico che usiamo. */
export const PARTIAL_SEMITONES = { 2: 12, 3: 19, 4: 24, 5: 28, 6: 31, 8: 36 };

/** Di quanti semitoni abbassa ogni pistone. */
export const VALVE_SEMITONES = { 1: 2, 2: 1, 3: 3, 4: 5 };

/**
 * n       = semitoni abbassati dalla posizione
 * press   = pistoni da premere
 * notes   = armonici da suonare, con il peso nella media
 */
const SLIDES = {
  main: { id: 'main', name: 'Pompa generale', short: 'Generale', n: 0, press: [], notes: [[4, 0.5], [3, 0.2], [2, 0.3]] },
  v2: { id: 'v2', name: 'Pompa del 2° pistone', short: '2°', n: 1, press: [2], notes: [[3, 0.5], [4, 0.5]] },
  v1: { id: 'v1', name: 'Pompa del 1° pistone', short: '1°', n: 2, press: [1], notes: [[3, 0.5], [4, 0.5]] },
  v3: { id: 'v3', name: 'Pompa del 3° pistone', short: '3°', n: 4, press: [2, 3], notes: [[3, 0.5], [4, 0.5]] },
  v4: { id: 'v4', name: 'Pompa del 4° pistone', short: '4°', n: 5, press: [4], notes: [[3, 0.5], [4, 0.5]] },
};

// "range": note considerate per le posizioni alternative, in semitoni sopra la fondamentale.
// Oltre "longPull" millimetri l'app avvisa: l'estrazione è insolita e la pompa potrebbe sfilarsi.
export const INSTRUMENTS = {
  euphonium: {
    id: 'euphonium',
    name: 'Euphonium',
    key: 'in Sib',
    fundamentalMidi: 34, // Sib1
    valveLabel: 'Pistoni dell’euphonium',
    valveOptions: [3, 4],
    compensating: true, // agisce solo con il 4° premuto, quindi non conta con 3 pistoni
    range: [6, 31], // Mi2 - Fa4
    longPull: { main: 45, v2: 15, v1: 35, v3: 35, v4: 45 },
  },
  tuba: {
    id: 'tuba',
    name: 'Tuba',
    key: 'in Sib',
    fundamentalMidi: 22, // Sib0
    valveLabel: 'Pistoni o cilindri della tuba',
    valveOptions: [3, 4],
    compensating: false,
    range: [6, 28], // Mi1 - Re3
    longPull: { main: 80, v2: 25, v1: 60, v3: 60, v4: 80 },
  },
};

export function slidesFor(valves) {
  return ['main', 'v2', 'v1', 'v3', ...(valves >= 4 ? ['v4'] : [])].map((id) => SLIDES[id]);
}

export function targetNotes(instrument, slide) {
  return slide.notes.map(([partial, weight]) => ({
    partial,
    weight,
    press: slide.press,
    midi: instrument.fundamentalMidi + PARTIAL_SEMITONES[partial] - slide.n,
  }));
}

const NAMES = ['Do', 'Reb', 'Re', 'Mib', 'Mi', 'Fa', 'Solb', 'Sol', 'Lab', 'La', 'Sib', 'Si'];
const STEPS = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6];
const FLATS = new Set([1, 3, 6, 8, 10]);

export function noteInfo(midi) {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  return {
    name: NAMES[pc],
    octave,
    flat: FLATS.has(pc),
    diatonic: octave * 7 + STEPS[pc], // posizione sul pentagramma, Do0 = 0
  };
}
