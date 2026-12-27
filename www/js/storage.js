// I dati salvati sul dispositivo, anche quelli delle versioni precedenti. Solo funzioni pure.
import { configFromId, defaultConfig, optionsFor, variantId } from './instruments.js';
import { validScale } from './ruler.js';

/** scale: pixel per millimetro del righello sullo schermo, null se non è stato calibrato. */
export const emptyData = () => ({ version: 3, a4: 442, setups: {}, last: {}, limits: {}, session: null, scale: null });

/** Limiti del La di riferimento, in hertz. */
export const TUNING = { min: 430, max: 450 };

/** La prima versione conosceva solo euphonium e tuba in Sib; l'euphonium a 4 pistoni era compensato. */
const oldConfig = (family, valves) => optionsFor({
  family, key: 'sib', build: family === 'euphonium' && valves === 4 ? '4c' : String(valves),
}).config;

function firstSession(old) {
  if (!old || old.retouch) return null; // un ritocco a metà non si può convertire: si rifà
  const { instrumentId, valves, length, tendency, openResidual, ...rest } = old;
  return { ...rest, config: oldConfig(instrumentId, valves), tendency: [tendency], openResidual: [openResidual] };
}

function migrateFirst(old) {
  const data = emptyData();
  const valves = { euphonium: 4, tuba: 4, ...old.valves };
  if (old.tubaValves) valves.tuba = old.tubaValves;
  if (old.a4) data.a4 = old.a4;
  for (const family of ['euphonium', 'tuba']) {
    data.setups[family] = oldConfig(family, valves[family]);
    const limits = old.limits?.[family];
    if (limits && Object.keys(limits).length) data.limits[variantId(data.setups[family])] = limits;
    if (!old.last?.[family]) continue;
    const { instrumentId, valves: count, ...result } = old.last[family];
    const config = oldConfig(family, count);
    data.last[variantId(config)] = { ...result, config };
  }
  data.session = firstSession(old.session);
  return data;
}

/** La seconda versione non conosceva il compromesso: una sessione a metà lo finisce com'era cominciata. */
function migrateSecond(old) {
  const session = old.session && !old.session.retouch ? { ...old.session, targets: {} } : null;
  const last = Object.fromEntries(Object.entries(old.last ?? {}).map(([id, { combinations, fingerings, ...result }]) => [id, result]));
  return { ...old, version: 3, last, session };
}

/** @param {object|null} stored quello che c'era in memoria */
export function loadSaved(stored) {
  if (!stored) return emptyData();
  const known = stored.version >= 2 ? stored : migrateFirst(stored);
  const data = { ...emptyData(), ...(known === stored && stored.version === 3 ? stored : migrateSecond(known)) };
  if (!(data.a4 >= TUNING.min && data.a4 <= TUNING.max)) data.a4 = emptyData().a4;
  if (!validScale(data.scale)) data.scale = null;
  // Uno strumento che il catalogo non conosce non deve bloccare l'app.
  for (const part of [data.last, data.limits]) {
    for (const id of Object.keys(part)) if (!configFromId(id)) delete part[id];
  }
  return data;
}

/** L'ultima scelta fatta per quello strumento, o quella predefinita. */
export const setupFor = (data, family) => (data.setups[family]
  ? optionsFor({ ...data.setups[family], family }).config : defaultConfig(family));

/** Una variante precisa, con la lettura scelta per lei. */
export function configFor(data, id) {
  if (data.last[id]) return data.last[id].config;
  const config = configFromId(id);
  const setup = setupFor(data, config.family);
  return variantId(setup) === id ? setup : config;
}
