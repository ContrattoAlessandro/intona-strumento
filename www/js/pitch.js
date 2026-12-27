// Altezza del suono con l'autocorrelazione normalizzata (metodo McLeod).
// Cerca il periodo dell'onda intera, quindi funziona sulle note gravi
// anche quando il microfono quasi non sente la fondamentale.

const MIN_HZ = 25;
const MAX_HZ = 1600;
const TARGET_RATE = 12000;
const HIGH_RATE = 24000; // le note acute hanno periodi di pochi campioni: ne servono di più

const filters = new Map();

function lowpass(factor) {
  if (!filters.has(factor)) {
    const half = 8 * factor;
    const cutoff = 0.42 / factor;
    const taps = new Float32Array(2 * half + 1);
    let sum = 0;
    for (let i = -half; i <= half; i++) {
      const sinc = i === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * i) / (Math.PI * i);
      const hann = 0.5 + 0.5 * Math.cos((Math.PI * i) / (half + 1));
      sum += taps[i + half] = sinc * hann;
    }
    for (let i = 0; i < taps.length; i++) taps[i] /= sum;
    filters.set(factor, taps);
  }
  return filters.get(factor);
}

function decimate(input, factor) {
  if (factor === 1) return Float32Array.from(input);
  const taps = lowpass(factor);
  const out = new Float32Array(Math.floor((input.length - taps.length) / factor) + 1);
  for (let i = 0; i < out.length; i++) {
    let acc = 0;
    for (let k = 0, at = i * factor; k < taps.length; k++, at++) acc += input[at] * taps[k];
    out[i] = acc;
  }
  return out;
}

/** Vertice della parabola che passa per tre punti attorno a `i`. */
function vertex(y, i) {
  const a = y[i - 1], b = y[i], c = y[i + 1];
  const d = a - 2 * b + c;
  const shift = d === 0 ? 0 : (0.5 * (a - c)) / d;
  return { x: i + shift, y: b - 0.25 * (a - c) * shift };
}

/**
 * Se in sala suona anche qualcun altro, o se il microfono taglia i bassi, il primo picco può essere un'ottava o una quinta più in là.
 * Il picco vicino alla nota attesa vince solo se è più credibile: una nota sbagliata davvero non ne ha uno lì, o non migliore.
 */
function preferExpected(first, peaks, top, lag) {
  const near = peaks.find((p) => Math.abs(1200 * Math.log2(p.x / lag)) < 90);
  if (!near) return first;
  return (near.x < first.x ? near.y >= 0.75 * top : near.y >= first.y + 0.04) ? near : first;
}

/**
 * @param {Float32Array} input circa 170 ms di suono
 * @param {boolean} high si aspetta una nota acuta
 * @param {number|null} expected altezza della nota da suonare, in hertz
 * @returns {{hz:number|null, clarity:number, rms:number}}
 */
export function detectPitch(input, sampleRate, high = false, expected = null) {
  let power = 0;
  for (let i = 0; i < input.length; i++) power += input[i] * input[i];
  const rms = Math.sqrt(power / input.length);
  const none = { hz: null, clarity: 0, rms };
  if (rms < 1e-5) return none;

  const factor = Math.max(1, Math.round(sampleRate / (high ? HIGH_RATE : TARGET_RATE)));
  const rate = sampleRate / factor;
  const x = decimate(input, factor);
  let mean = 0;
  for (const v of x) mean += v / x.length;
  for (let i = 0; i < x.length; i++) x[i] -= mean;

  const maxLag = Math.min(Math.ceil(rate / MIN_HZ) + 2, x.length >> 1);
  const nsdf = new Float32Array(maxLag + 1);
  let energy = 0;
  for (const v of x) energy += 2 * v * v;
  for (let lag = 0; lag <= maxLag; lag++) {
    if (lag > 0) energy -= x[lag - 1] ** 2 + x[x.length - lag] ** 2;
    let acf = 0;
    for (let i = 0, end = x.length - lag; i < end; i++) acf += x[i] * x[i + lag];
    nsdf[lag] = energy > 0 ? (2 * acf) / energy : 0;
  }

  // Un massimo per ogni tratto positivo, escluso quello attorno allo zero.
  const peaks = [];
  let lag = 1;
  while (lag < maxLag && nsdf[lag] > 0) lag++;
  let best = -1;
  for (; lag < maxLag; lag++) {
    if (nsdf[lag] <= 0) {
      if (best > 0) peaks.push(vertex(nsdf, best));
      best = -1;
    } else if (nsdf[lag] > nsdf[lag - 1] && nsdf[lag] >= nsdf[lag + 1] && (best < 0 || nsdf[lag] > nsdf[best])) {
      best = lag;
    }
  }
  if (best > 0) peaks.push(vertex(nsdf, best));
  if (!peaks.length) return none;

  const top = Math.max(...peaks.map((p) => p.y));
  let first = peaks.find((p) => p.y >= 0.9 * top);
  if (expected) first = preferExpected(first, peaks, top, rate / expected);
  if (rate / first.x > MAX_HZ * 1.1) return none;

  // Rilegge il periodo su più cicli: l'errore si divide per il numero di cicli.
  let period = first.x;
  for (let m = 2; m * period < maxLag - 2; m++) {
    let i = Math.round(m * period);
    while (i > 1 && nsdf[i - 1] > nsdf[i]) i--;
    while (i < maxLag - 1 && nsdf[i + 1] > nsdf[i]) i++;
    const p = vertex(nsdf, i);
    if (p.y < 0.8 * first.y || Math.abs(p.x / m - period) > 0.02 * period) break;
    period = p.x / m;
  }
  return { hz: rate / period, clarity: Math.min(1, first.y), rms };
}
