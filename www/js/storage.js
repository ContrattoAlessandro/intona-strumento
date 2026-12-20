// I dati salvati sul dispositivo, anche quelli delle versioni precedenti. Solo funzioni pure.
import { configFromId, defaultConfig, optionsFor, variantId } from './instruments.js';

export const emptyData = () => ({ version: 2, a4: 442, setups: {}, last: {}, limits: {}, session: null });

/** La prima versione conosceva solo euphonium e tuba in Sib; l'euphonium a 4 pistoni era compensato. */
const oldConfig = (family, valves) => optionsFor({
  family, key: 'sib', build: family === 'euphonium' && valves === 4 ? '4c' : String(valves),
}).config;

function migrateSession(old) {
  if (!old || old.retouch) return null; // un ritocco a metà non si può convertire: si rifà
  const { instrumentId, valves, length, tendency, openResidual, ...rest } = old;
  return { ...rest, config: oldConfig(instrumentId, valves), tendency: [tendency], openResidual: [openResidual] };
}

function migrate(old) {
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
  data.session = migrateSession(old.session);
  return data;
}

/** @param {object|null} stored quello che c'era in memoria */
export function loadSaved(stored) {
  if (!stored) return emptyData();
  const data = stored.version === 2 ? { ...emptyData(), ...stored } : migrate(stored);
  // Uno strumento che il catalogo non conosce non deve bloccare l'app.
  for (const part of [data.last, data.limits]) {
    for (const id of Object.keys(part)) if (!configFromId(id)) delete part[id];
  }
  return data;
}

/** L'ultima scelta fatta per quello strumento, o quella predefinita. */
export const setupFor = (data, family) => (data.setups[family]
  ? optionsFor({ ...data.setups[family], family }).config : defaultConfig(family));
