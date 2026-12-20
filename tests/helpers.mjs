import { FAMILIES, defaultConfig, optionsFor, resolveInstrument } from '../www/js/instruments.js';

/** Generatore casuale ripetibile. */
export function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Suono simile a un ottone: armoniche a piacere più rumore. */
export function tone(hz, { rate = 48000, seconds = 0.17, amps = [1, 0.8, 0.6, 0.4, 0.3, 0.2], noise = 0, random = seeded(1) } = {}) {
  const out = new Float32Array(Math.round(rate * seconds));
  for (let i = 0; i < out.length; i++) {
    let v = 0;
    amps.forEach((a, k) => { v += a * Math.sin((2 * Math.PI * hz * (k + 1) * i) / rate + k * 1.3); });
    out[i] = 0.1 * v + noise * (2 * random() - 1);
  }
  return out;
}

/** Uno strumento del catalogo: variant('tuba', { key: 'fa', build: '6' }). */
export const configOf = (family, choice = {}) => optionsFor({ ...defaultConfig(family), ...choice }).config;
export const variant = (family, choice) => resolveInstrument(configOf(family, choice));

/** Tutte le varianti del catalogo. */
export function allConfigs() {
  const list = [];
  for (const family of Object.keys(FAMILIES)) {
    for (const { id: key } of optionsFor({ family }).keys) {
      for (const { id: build } of optionsFor({ family, key }).builds) {
        for (const { id: action } of optionsFor({ family, key, build }).actions) list.push(optionsFor({ family, key, build, action }).config);
      }
    }
  }
  return list;
}
