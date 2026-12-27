// Catalogo degli ottoni. Per aggiungerne uno basta una nuova voce in FAMILIES.
// resolveInstrument() trasforma una scelta { family, key, build, action, reading } nello strumento completo.

/** Semitoni sopra la fondamentale per ogni armonico che usiamo. */
export const PARTIAL_SEMITONES = { 2: 12, 3: 19, 4: 24, 5: 28, 6: 31, 8: 36, 9: 38, 10: 40, 12: 43 };

/** Quanto un armonico puro si scosta dal temperamento equabile, in cent: il 3° cresce di 2, il 5° cala di 14. */
export const naturalOffset = (partial) => 1200 * Math.log2(partial) - 100 * PARTIAL_SEMITONES[partial];

/** Di quanti semitoni abbassa ogni pistone. Il 5° e il 6° sono più lunghi: servono insieme al 4°. */
const VALVE_SEMITONES = { 1: 2, 2: 1, 3: 3, 4: 5, 5: 2, 6: 1 };

/** Come riconoscere la pompa di un pistone. */
const VALVE_HINTS = {
  1: 'È la curva che si sfila sul tubo del 1°.',
  2: 'È la più corta fra quelle dei WORDS.',
  3: 'È la più lunga fra quelle dei primi tre WORDS.',
  4: 'È la più lunga di tutte.',
};

/** Per ogni pistone, nell'ordine in cui si regolano: [pistone, semitoni abbassati, pistoni da premere]. */
const VALVE_SLIDES = [[2, 1, [2]], [1, 2, [1]], [3, 4, [2, 3]], [4, 5, [4]], [5, 7, [4, 5]], [6, 6, [4, 6]]];

/**
 * Posizioni normali. Per ogni tratto: [armonico, altezza più bassa in semitoni sopra la fondamentale].
 * Dentro il tratto si scende di semitono in semitono.
 */
const REGIONS = [[2, 6], [3, 13], [4, 20], [5, 25], [6, 29], [8, 32]];
const HORN_F_REGIONS = [...REGIONS, [9, 37], [10, 39], [12, 41]];
const HORN_BB_REGIONS = [[2, 6], [3, 13], [4, 20], [5, 25], [6, 27], [8, 32], [9, 37], [10, 39], [12, 40]];

/** Note da suonare per ogni pompa: [armonico, peso nella media]. */
const NOTES = { open: [[4, 0.5], [3, 0.2], [2, 0.3]], valve: [[3, 0.5], [4, 0.5]], low: [[2, 0.5], [3, 0.5]] };
const HORN_F_NOTES = { open: [[4, 0.3], [6, 0.4], [8, 0.3]], valve: [[4, 0.5], [6, 0.5]] };
const HORN_BB_NOTES = { open: [[3, 0.3], [4, 0.4], [6, 0.3]], valve: [[4, 0.5], [6, 0.5]] };

/**
 * Oltre questi millimetri l'app avvisa: l'estrazione è insolita e la pompa potrebbe sfilarsi.
 * Valgono per la fondamentale "at" e si adattano alla lunghezza dello strumento. Sono stime prudenti.
 */
const HIGH_PULL = { at: 46, main: 25, 2: 8, 1: 15, 3: 20, 4: 20 };
const LOW_PULL = { at: 34, main: 45, 2: 15, 1: 35, 3: 35, 4: 45 };
const TUBA_PULL = { at: 22, main: 80, 2: 25, 1: 60, 3: 60, 4: 80, 5: 60, 6: 40 };
const HORN_PULL = { at: 29, main: 40, 2: 16, 1: 30, 3: 40 };
const TROMBONE_PULL = { at: 34, main: 50, 1: 50, 2: 50 };
const LEADPIPE_PULL = 30;

/** Numero di pistoni e sistema compensato: "master" è il pistone che rimanda l'aria nei compensatori. */
const BUILDS = {
  3: { label: '3', valves: 3 },
  4: { label: '4', valves: 4 },
  5: { label: '5', valves: 5 },
  6: { label: '6', valves: 6 },
  '3c': { label: '3 compensato', valves: 3, master: 3 },
  '4c': { label: '4 compensato', valves: 4, master: 4 },
  // Ritorte del trombone: [nome, semitoni, si usa solo insieme alla prima]
  solo: { label: 'Senza ritorta', detail: 'senza ritorta', loops: [] },
  fa: { label: 'Ritorta in Fa', detail: 'con ritorta in Fa', loops: [['Fa', 5]] },
  sib: { label: 'Ritorta in Sib', detail: 'con ritorta in Sib', loops: [['Sib', 5]] },
  solb: { label: 'Fa e Solb indipendenti', detail: 'con ritorte in Fa e Solb indipendenti', loops: [['Fa', 5], ['Solb', 4]] },
  re: { label: 'Fa e Re dipendenti', detail: 'con ritorte in Fa e Re dipendenti', loops: [['Fa', 5], ['Re', 3, true]] },
  mib: { label: 'Fa e Mib dipendenti', detail: 'con ritorte in Fa e Mib dipendenti', loops: [['Fa', 5], ['Mib', 2, true]] },
  pistoni: { label: 'A 3 pistoni', detail: 'a 3 pistoni', valves: 3 },
};

// keys: i tagli. shift = semitoni da aggiungere al suono reale per ottenere la nota scritta.
// range: note considerate per le posizioni alternative, in semitoni sopra la fondamentale.
// live: come si corregge una nota crescente mentre si suona.
export const FAMILIES = {
  tromba: {
    name: 'Tromba',
    keys: {
      sib: { label: 'Sib', fundamental: 46, shift: 2 },
      do: { label: 'Do', fundamental: 48, shift: 0 },
      re: { label: 'Re', fundamental: 50, shift: -2 },
      mib: { label: 'Mib', fundamental: 51, shift: -3 },
      psib: { label: 'Piccolo Sib', name: 'Tromba piccola', tone: 'Sib', fundamental: 58, shift: -10, builds: ['4'], actions: ['pistoni'], leadpipe: true, range: [6, 31] },
      pla: { label: 'Piccolo La', name: 'Tromba piccola', tone: 'La', fundamental: 57, shift: -9, builds: ['4'], actions: ['pistoni'], leadpipe: true, range: [6, 31] },
    },
    builds: ['3'],
    actions: ['pistoni', 'cilindri'],
    clef: 'violino',
    range: [6, 36],
    pull: HIGH_PULL,
    live: 'anello',
  },
  cornetta: {
    name: 'Cornetta',
    keys: {
      sib: { label: 'Sib', fundamental: 46, shift: 2 },
      mib: { label: 'Mib', fundamental: 51, shift: -3 },
    },
    builds: ['3'],
    clef: 'violino',
    range: [6, 36],
    pull: HIGH_PULL,
    live: 'anello',
  },
  flicorno: {
    name: 'Flicorno soprano',
    keys: { sib: { label: 'Sib', fundamental: 46, shift: 2 } },
    builds: ['3', '4'],
    actions: ['pistoni', 'cilindri'],
    rotaryBuilds: ['3'],
    clef: 'violino',
    leadpipe: true,
    range: [6, 36],
    pull: HIGH_PULL,
    live: 'anello',
  },
  contralto: {
    name: 'Flicorno contralto',
    keys: { mib: { label: 'Mib', fundamental: 39, shift: 9 } },
    builds: ['3'],
    clef: 'violino',
    range: [6, 31],
    pull: LOW_PULL,
  },
  corno: {
    name: 'Corno',
    keyLabel: 'Tipo',
    keys: {
      doppio: { label: 'Doppio Fa/Sib', name: 'Corno doppio', tone: 'Fa/Sib', fundamental: 34, shift: 7, double: true },
      fa: { label: 'Semplice in Fa', tone: 'Fa', fundamental: 29, shift: 7 },
      sib: { label: 'Semplice in Sib', tone: 'Sib', fundamental: 34, shift: 7 },
    },
    written: 'Fa', // le parti sono in Fa anche per il corno in Sib
    builds: ['3'],
    actions: ['cilindri'],
    clef: 'violino',
    horn: true,
    pull: HORN_PULL,
    live: 'mano',
  },
  trombone: {
    name: 'Trombone',
    keyLabel: 'Tipo',
    keys: {
      tenore: { label: 'Tenore', name: 'Trombone tenore', tone: 'Sib', fundamental: 34, builds: ['solo', 'fa', 'pistoni'] },
      basso: { label: 'Basso', name: 'Trombone basso', tone: 'Sib', fundamental: 34, builds: ['solb', 're', 'mib'] },
      contralto: { label: 'Contralto', name: 'Trombone contralto', tone: 'Mib', fundamental: 39, builds: ['solo', 'sib'], clefs: ['basso', 'contralto'] },
    },
    clef: 'basso',
    range: [6, 31],
    pull: LOW_PULL,
  },
  baritono: {
    name: 'Baritono',
    keys: { sib: { label: 'Sib', fundamental: 34, treble: 14 } },
    builds: ['3', '3c', '4'],
    clef: 'basso',
    range: [6, 31],
    pull: LOW_PULL,
  },
  euphonium: {
    name: 'Euphonium',
    keys: { sib: { label: 'Sib', fundamental: 34, treble: 14 } },
    builds: ['4c', '4', '3'],
    clef: 'basso',
    range: [6, 31], // Mi2 - Fa4
    pull: LOW_PULL,
  },
  tuba: {
    name: 'Tuba',
    keys: {
      sib: { label: 'Sib', fundamental: 22, treble: 26, builds: ['4', '3', '5', '3c', '4c'] },
      do: { label: 'Do', fundamental: 24, builds: ['4', '3', '5'] },
      mib: { label: 'Mib', fundamental: 27, treble: 21, builds: ['4', '3', '5', '3c', '4c'] },
      fa: { label: 'Fa', fundamental: 29, builds: ['4', '3', '5', '6'] },
    },
    actions: ['pistoni', 'cilindri'],
    rotaryBuilds: ['3', '4', '5', '6'],
    clef: 'basso',
    range: [6, 28], // Mi1 - Re3 in Sib
    pull: TUBA_PULL,
  },
  sousafono: {
    name: 'Sousafono',
    keys: {
      sib: { label: 'Sib', fundamental: 22, treble: 26 },
      mib: { label: 'Mib', fundamental: 27, treble: 21 },
    },
    builds: ['3', '4'],
    clef: 'basso',
    range: [6, 28],
    pull: TUBA_PULL,
  },
};

// --- Scelte possibili ---

const size = ({ valves = 0, master }) => valves + (master ? 0.5 : 0);
const has = (list, value) => list.map(String).includes(String(value));

/** Le opzioni valide per una scelta, con la scelta stessa corretta se contiene combinazioni che non esistono. */
export function optionsFor(config) {
  const family = FAMILIES[config.family];
  const keyId = family.keys[config.key] ? config.key : Object.keys(family.keys)[0];
  const key = family.keys[keyId];
  const builds = key.builds ?? family.builds;
  const build = has(builds, config.build) ? String(config.build) : builds[0];
  const rotary = family.rotaryBuilds ?? builds;
  const actions = (key.actions ?? family.actions ?? ['pistoni']).filter((a) => a !== 'cilindri' || has(rotary, build));
  const action = has(actions, config.action) ? config.action : actions[0];
  const readings = readingsFor(family, key);
  const reading = readings.some((r) => r.id === config.reading) ? config.reading : readings[0].id;
  return {
    config: { family: config.family, key: keyId, build, action, reading },
    keyLabel: family.keyLabel ?? 'Taglio',
    keys: Object.entries(family.keys).map(([id, k]) => ({ id, label: k.label })),
    // La prima è la predefinita, ma si mostrano in ordine di numero di pistoni, con i compensati dopo gli altri.
    builds: [...builds].sort((a, b) => size(BUILDS[a]) - size(BUILDS[b])).map((id) => ({ id, label: BUILDS[id].label })),
    actions: actions.map((id) => ({ id, label: id[0].toUpperCase() + id.slice(1) })),
    readings,
  };
}

/** La lettura: sharp vale quando si legge in Do, dove il tasto nero fra Fa e Sol è Fa#. */
function readingsFor(family, key) {
  const tone = family.written ?? key.tone ?? key.label;
  const real = { id: 'reali', label: 'Suoni reali', clef: family.clef, shift: 0, sharp: key.fundamental % 12 === 0 };
  if (key.clefs) {
    return key.clefs.map((clef) => ({ ...real, id: clef === family.clef ? 'reali' : clef, label: `Chiave di ${clef}`, clef }));
  }
  if (key.shift) return [{ id: 'scritte', label: `Note scritte in ${tone}`, clef: 'violino', shift: key.shift, sharp: true }, real];
  if (key.treble) {
    return [{ ...real, label: 'Suoni reali, chiave di basso' },
      { id: 'scritte', label: `In ${tone}, chiave di violino`, clef: 'violino', shift: key.treble, sharp: true }];
  }
  return [real];
}

export const defaultConfig = (family) => optionsFor({ family }).config;

/** Identifica la variante: due tube diverse hanno fine corsa e intonazioni diverse. La lettura non conta. */
export const variantId = ({ family, key, build, action }) => [family, key, build, action].join('-');
export function configFromId(id) {
  const [family, key, build, action] = id.split('-');
  return FAMILIES[family] ? optionsFor({ family, key, build, action }).config : null;
}

// --- Lo strumento completo ---

const cache = new Map();

export function resolveInstrument(config) {
  const id = `${variantId(config)}-${config.reading}`;
  if (!cache.has(id)) cache.set(id, assemble(config));
  return cache.get(id);
}

function assemble(request) {
  const { config, readings } = optionsFor(request);
  const family = FAMILIES[config.family];
  const key = family.keys[config.key];
  const model = BUILDS[config.build];
  const coulisse = model.loops !== undefined;
  const rotary = config.action === 'cilindri';
  const word = rotary ? 'cilindro' : 'pistone';
  const words = rotary ? 'cilindri' : 'pistoni';
  const leadpipe = key.leadpipe ?? family.leadpipe ?? false;
  const tone = key.tone ?? key.label;
  const count = coulisse ? model.loops.length : model.valves;
  const valves = Array.from({ length: count }, (_, i) => i + 1);

  const sides = [{ name: key.double ? 'lato Sib' : '', fundamental: key.fundamental, valves }];
  if (family.horn) {
    const bb = key.fundamental === 34;
    Object.assign(sides[0], { regions: bb ? HORN_BB_REGIONS : HORN_F_REGIONS, notes: bb ? HORN_BB_NOTES : HORN_F_NOTES });
  }
  if (key.double) {
    sides[0].from = 61; // dal Sol# scritto in su si usa il lato Sib
    sides.push({ name: 'lato Fa', fundamental: 29, valves, regions: HORN_F_REGIONS, notes: HORN_F_NOTES });
  }
  for (const side of sides) {
    side.from ??= 0;
    side.regions ??= REGIONS;
    side.notes ??= NOTES;
  }

  // "valve" è il pistone a cui appartiene la pompa, null per quelle che accordano lo strumento a vuoto.
  const pulls = coulisse ? TROMBONE_PULL : family.pull;
  const slide = (data, side, pull) => ({
    side, valve: null, n: 0, press: [], legs: 2, notes: sides[side].notes.open, ...data,
    longPull: Math.round(pull * 2 ** ((pulls.at - sides[side].fundamental) / 12)),
  });
  const slides = [leadpipe
    ? slide({ id: 'main', name: 'Pompa del cannello', short: 'Cannello', legs: 1, hint: 'È il tubo in cui si infila il bocchino.' }, 0, LEADPIPE_PULL)
    : slide({
      id: 'main',
      name: 'Pompa generale',
      short: 'Generale',
      hint: key.double ? 'È la pompa comune ai due lati del corno.'
        : coulisse ? 'È la pompa sulla curva dietro la campana, non la coulisse.'
          : `È la pompa che non appartiene a nessun ${word}.`,
    }, 0, pulls.main)];
  if (key.double) {
    slides.push(slide({ id: 'fa', name: 'Pompa del Fa', short: 'Fa', hint: 'È la pompa che accorda solo il lato Fa.' }, 1, pulls.main));
  }
  if (coulisse) {
    model.loops.forEach(([loopTone, semitones, dependent], i) => {
      const valve = i + 1;
      slides.push(slide({
        id: `v${valve}`, valve, name: `Pompa della ritorta in ${loopTone}`, short: loopTone,
        n: semitones + (dependent ? model.loops[0][1] : 0), press: dependent ? [1, valve] : [valve], notes: NOTES.valve,
      }, 0, pulls[valve]));
    });
  } else {
    sides.forEach((side, s) => {
      for (const [valve, n, press] of VALVE_SLIDES) {
        if (valve > count) continue;
        const where = key.double ? ` sul ${side.name}` : '';
        slides.push(slide({
          id: `${s ? 'f' : 'v'}${valve}`,
          valve,
          name: `Pompa del ${valve}° ${word}${where}`,
          short: key.double ? `${s ? 'Fa' : 'Sib'} ${valve}°` : `${valve}°`,
          n, press, notes: (valve > 4 ? side.notes.low : side.notes.valve),
          hint: VALVE_HINTS[valve]?.replace('WORDS', words),
        }, s, pulls[valve]));
      }
    });
  }

  const name = key.name ?? family.name;
  const several = (key.builds ?? family.builds).length > 1 || (key.actions ?? family.actions ?? []).length > 1;
  const detail = model.detail ?? `${model.valves} ${words}${model.master ? ' compensato' : ''}`;
  const [low, high] = family.horn ? [48, key.fundamental === 29 ? 72 : 77] : (key.range ?? family.range).map((p) => p + key.fundamental);
  return {
    id: variantId(config),
    config,
    family: config.family,
    name,
    title: `${name} ${tone.includes('/') ? tone : `in ${tone}`}${several ? `, ${detail}` : ''}`,
    fundamentalMidi: key.fundamental,
    sides,
    slides,
    valves: count,
    drops: coulisse ? Object.fromEntries(model.loops.map(([, n], i) => [i + 1, n])) : VALVE_SEMITONES,
    master: model.master ?? null,
    coulisse,
    loops: coulisse ? model.loops.map(([loopTone]) => loopTone) : [],
    leadpipe,
    word,
    words,
    live: family.live ?? 'primo',
    range: [low, high],
    partials: family.horn ? [2, 3, 4, 5, 6, 8, 9, 10, 12] : [2, 3, 4, 5, 6, 8],
    reading: readings.find((r) => r.id === config.reading),
  };
}

export function targetNotes(instrument, slide) {
  return slide.notes.map(([partial, weight]) => ({
    side: slide.side,
    partial,
    weight,
    press: slide.press,
    midi: instrument.sides[slide.side].fundamental + PARTIAL_SEMITONES[partial] - slide.n,
  }));
}

/** Una nota a vuoto: nessun pistone, solo l'armonico. */
export const openNote = (instrument, side, partial) => ({
  side, partial, weight: 1, press: [], midi: instrument.sides[side].fundamental + PARTIAL_SEMITONES[partial],
});

/** La nota a vuoto più importante di un lato: riascoltandola si capisce se intanto lo strumento si è scaldato. */
export function controlNote(instrument, side = 0) {
  const [partial] = instrument.sides[side].notes.open.reduce((a, b) => (b[1] > a[1] ? b : a));
  return openNote(instrument, side, partial);
}

// --- Nomi delle note ---

const NAMES = ['Do', 'Reb', 'Re', 'Mib', 'Mi', 'Fa', 'Solb', 'Sol', 'Lab', 'La', 'Sib', 'Si'];
const STEPS = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6];
const FLATS = new Set([1, 3, 6, 8, 10]);

/** Nome e posto sul pentagramma di un suono reale, come lo legge chi suona. */
export function noteInfo(midi, { shift = 0, sharp = false } = {}) {
  const written = midi + shift;
  const pc = ((written % 12) + 12) % 12;
  const octave = Math.floor(written / 12) - 1;
  const fis = sharp && pc === 6;
  return {
    name: fis ? 'Fa#' : NAMES[pc],
    octave,
    sign: fis ? 'sharp' : FLATS.has(pc) ? 'flat' : null,
    diatonic: octave * 7 + (fis ? 3 : STEPS[pc]), // posizione sul pentagramma, Do0 = 0
  };
}
