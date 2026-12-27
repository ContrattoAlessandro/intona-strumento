// Un ottone calcolato con l'acustica dei tubi, per controllare l'app con qualcosa che non condivide le sue formule.
// Il canneggio è diviso in tratti: di ognuno si calcola l'impedenza con le perdite, dalla campana al bocchino,
// e la nota è il picco dell'impedenza d'ingresso. Dall'app arrivano solo i dati del catalogo.

const SOUND = 347; // m/s
const DENSITY = 1.17; // kg/m³
const EUPHONIUM = 58.27; // Hz, la fondamentale a cui sono disegnati i canneggi

/**
 * Tre euphonium ottenuti cercando forme con gli armonici allineati a vuoto e con i pistoni premuti.
 * In metri; r: logaritmo del raggio nei punti STATIONS, dall'inizio del cono alla campana.
 */
const SHAPES = [
  { cup: 0.01102, lead: 0.3837, bend: 0.829, straight: 0.3206, bell: 2.0205, r: [-4.8409, -4.764, -4.603, -4.3687, -4.0966, -3.7592, -3.4958, -3.0945, -2.6441, -1.8971] },
  { cup: 0.01636, lead: 0.3457, bend: 1.349, straight: 0.3101, bell: 2.0526, r: [-4.8409, -4.7655, -4.5977, -4.3715, -4.0856, -3.7681, -3.5281, -3.0995, -2.3466, -1.8971] },
  { cup: 0.01738, lead: 0.396, bend: 1.189, straight: 0.3272, bell: 1.9912, r: [-4.8409, -4.7701, -4.6046, -4.385, -4.0937, -3.806, -3.5266, -3.0669, -2.2164, -1.8971] },
];
export const HORNS = SHAPES.length;

const STATIONS = [0, 0.15, 0.3, 0.45, 0.6, 0.72, 0.82, 0.9, 0.96, 1];
const MOUTH = 0.15; // raggio della campana

/** I tratti [raggio, lunghezza, tipo], dal bocchino alla campana. */
function sections({ cup, lead, bend, straight, bell, r }) {
  const list = [[0.0125, cup], [0.0033, 0.004]];
  for (let i = 0; i < 4; i++) list.push([0.0033 + (0.0023 * (i + 0.5)) / 4, 0.015]);
  for (let i = 0; i < 8; i++) list.push([0.0056 + 0.0017 * ((i + 0.5) / 8) ** bend, lead / 8]);
  list.push([0.0073, 0, 'valves'], [0.0075, straight, 'main']);
  for (let i = 0; i < 45; i++) {
    const x = (i + 0.5) / 45;
    const j = STATIONS.findLastIndex((s) => s <= x);
    const t = (x - STATIONS[j]) / (STATIONS[j + 1] - STATIONS[j]);
    list.push([Math.exp(r[j] + t * (r[j + 1] - r[j])), bell / 45]);
  }
  return list;
}

/** Modulo dell'impedenza al bocchino. main e loop: metri di tubo in più nella generale e nei pistoni. */
function impedance(bore, mouth, f, main, loop) {
  const w = 2 * Math.PI * f;
  const z = Math.min(1.5, (w / SOUND) * mouth);
  const end = (DENSITY * SOUND) / (Math.PI * mouth * mouth);
  const ln = Math.log(z);
  // Irradiazione di un tubo senza flangia (Caussé, Kergomard e Lurton 1984).
  let re = (0.25 * z ** 2 + 0.0127 * z ** 4 + 0.082 * z ** 4 * ln - 0.023 * z ** 6) * end;
  let im = (0.6133 * z - 0.036 * z ** 3 + 0.034 * z ** 3 * ln - 0.0187 * z ** 5) * end;
  for (let i = bore.length - 1; i >= 0; i--) {
    const [a, fixed, kind] = bore[i];
    const l = fixed + (kind === 'main' ? main : kind === 'valves' ? loop : 0);
    if (l <= 0) continue;
    const zc = (DENSITY * SOUND) / (Math.PI * a * a);
    const loss = ((3e-5 * Math.sqrt(f)) / a) * l; // attrito e calore alle pareti (Fletcher e Rossing)
    const phase = (w / (SOUND * (1 - 1.65e-3 / (a * Math.sqrt(f))))) * l;
    const cr = Math.cosh(loss) * Math.cos(phase);
    const ci = Math.sinh(loss) * Math.sin(phase);
    const sr = Math.sinh(loss) * Math.cos(phase);
    const si = Math.cosh(loss) * Math.sin(phase);
    const nr = re * cr - im * ci + zc * sr;
    const ni = re * ci + im * cr + zc * si;
    const dr = (re * sr - im * si) / zc + cr;
    const di = (re * si + im * sr) / zc + ci;
    const d = dr * dr + di * di;
    re = (nr * dr + ni * di) / d;
    im = (ni * dr - nr * di) / d;
  }
  return Math.hypot(re, im);
}

export class Horn {
  /**
   * shape: quale canneggio, da 0 a HORNS - 1. Si scala alla taglia dello strumento.
   * closed: di quanti mm ogni pompa andrà estratta perché il suo tubo sia lungo giusto, per id
   */
  constructor(instrument, { shape = 0, closed = {}, a4 = 440 } = {}) {
    this.instrument = instrument;
    this.a4 = a4;
    this.closed = closed;
    this.positions = {};
    const fundamental = this.pitch(instrument.fundamentalMidi);
    const scale = EUPHONIUM / fundamental;
    this.bore = sections(SHAPES[shape]).map(([a, l, kind]) => [a * scale, l * scale, kind]);
    this.mouth = MOUTH * scale;
    this.length = SOUND / (2 * fundamental);
    this.cache = new Map();
  }

  pitch(midi) { return this.a4 * 2 ** ((midi - 69) / 12); }

  /** Metri di tubo che mancano o avanzano a una pompa a due bracci. */
  extra(id) { return (2 * ((this.positions[id] ?? 0) - (this.closed[id] ?? 0))) / 1000; }

  /** La nota che lo strumento dà con quei pistoni, vicino all'altezza cercata. */
  frequency(midi, press) {
    const { drops, master } = this.instrument;
    const part = (v) => 2 ** (drops[v] / 12) - 1;
    let loop = 0;
    for (const v of press) loop += this.length * part(v) + this.extra(`v${v}`);
    // I compensatori sono tubi fissi: le pompe non li cambiano.
    if (master && press.includes(master)) for (const v of press) if (v !== master) loop += this.length * part(v) * part(master);
    const main = this.extra('main');

    const key = `${midi}|${main.toFixed(4)}|${loop.toFixed(4)}`;
    if (!this.cache.has(key)) {
      // Il picco più vicino alla nota cercata, non il più alto: nell'acuto quello accanto può superarlo.
      const near = this.pitch(midi);
      const step = 1.007;
      const at = (k) => impedance(this.bore, this.mouth, near * step ** k, main, loop);
      const z = new Map();
      const read = (k) => z.get(k) ?? z.set(k, at(k)).get(k);
      const isPeak = (k) => read(k) >= read(k - 1) && read(k) > read(k + 1);
      let peak = 0;
      for (let far = 0; !isPeak(peak); peak = peak > 0 ? -peak : ++far) if (far > 14) throw new Error(`nessuna risonanza vicino a ${near.toFixed(1)} Hz`);
      const [a, b, c] = [read(peak - 1), read(peak), read(peak + 1)];
      this.cache.set(key, near * step ** (peak + (0.5 * (a - c)) / (a - 2 * b + c)));
    }
    return this.cache.get(key);
  }
}
