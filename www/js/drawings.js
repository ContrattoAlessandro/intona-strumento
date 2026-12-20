// Disegni SVG: la pompa, il pentagramma, i pistoni, lo strumento.
import { noteInfo } from './instruments.js';

const SILVER = ['#7d8990', '#cfd7db', '#fbfdfd'];
const BRASS = ['#8f5f12', '#e3a833', '#fbe3a4'];

/** Un tubo metallico: tre tratti sovrapposti, dal bordo in ombra al riflesso. */
function tube(d, width, colors = SILVER) {
  return colors
    .map((c, i) => `<path d="${d}" stroke="${c}" stroke-width="${width * [1, 0.8, 0.24][i]}"/>`)
    .join('');
}

const JOINT = 130; // dove finisce il tubo esterno
const TOP = 46;
const BOTTOM = 114;

/**
 * La pompa, l'elemento centrale dell'app.
 * from/to: millimetri all'inizio e alla fine dell'animazione
 * span: millimetri che devono entrare nel disegno
 */
export function slideDrawing({ from = 0, to = 0, span = 40, ruler = false, label }) {
  const scale = 130 / Math.max(span, to, from, 1);
  const bowPath = (x) => `M${x} ${TOP}H${x + 22}A34 34 0 0 1 ${x + 22} ${BOTTOM}H${x}`;
  const legs = `M${JOINT - 125} ${TOP}H${JOINT + 10}M${JOINT - 125} ${BOTTOM}H${JOINT + 10}`;
  const outer = `M-20 ${TOP}H${JOINT}M-20 ${BOTTOM}H${JOINT}`;
  const ring = (x) => `M${x} ${TOP - 16}v32M${x} ${BOTTOM - 16}v32`;
  const end = JOINT + 22 + to * scale;
  let ticks = '';
  if (ruler && to > 0) {
    for (let mm = 0; mm <= to; mm++) {
      if (scale < 2.5 && mm % 5) continue;
      ticks += `M${JOINT + mm * scale} ${TOP + 22}v${mm % 10 === 0 ? 16 : mm % 5 === 0 ? 11 : 6}`;
    }
  }
  return `<svg class="slide" viewBox="0 0 340 160" role="img" aria-label="${label ?? `Pompa estratta di ${to} millimetri`}"
      style="--from:${from * scale}px;--to:${to * scale}px">
    <g fill="none">
      <g class="slide-move">${tube(legs, 20, BRASS)}</g>
      ${tube(outer, 28)}
      <path d="${ring(JOINT - 3)}" stroke="#7d8990" stroke-width="7"/>
      <g class="slide-move">${tube(bowPath(JOINT), 28)}<path d="${ring(JOINT + 4)}" stroke="#7d8990" stroke-width="7"/></g>
      ${ticks ? `<path class="ticks" d="${ticks}" stroke="#fff" stroke-width="1.6"/>` : ''}
      <path class="breath" pathLength="1" d="M0 ${TOP}H${end}A34 34 0 0 1 ${end} ${BOTTOM}H0"/>
    </g>
  </svg>`;
}

export function staffDrawing(midi) {
  const { diatonic, flat, name } = noteInfo(midi);
  const gap = 14;
  const bottom = 92; // prima linea, Sol in chiave di basso
  const y = (d) => bottom - ((d - 18) * gap) / 2;
  const x = 128;
  let lines = '';
  for (let i = 0; i < 5; i++) lines += `M6 ${bottom - i * gap}H194`;
  let ledgers = '';
  for (let d = 16; d >= diatonic; d -= 2) ledgers += `M${x - 20} ${y(d)}h40`;
  for (let d = 28; d <= diatonic; d += 2) ledgers += `M${x - 20} ${y(d)}h40`;
  const ny = y(diatonic);
  const flatSign = flat
    ? `<path d="M${x - 33} ${ny - 27}V${ny + 9}C${x - 24} ${ny + 4} ${x - 19} ${ny - 1} ${x - 19} ${ny - 5}C${x - 19} ${ny - 11} ${x - 28} ${ny - 11} ${x - 33} ${ny - 4}" fill="none" stroke="currentColor" stroke-width="2.8"/>`
    : '';
  // Le note molto acute o molto gravi escono dal rigo: il disegno si allunga quanto serve.
  const top = Math.min(0, ny - 30);
  const height = Math.max(148, ny + 12) - top;
  return `<svg class="staff" viewBox="0 ${top} 200 ${height}" role="img" aria-label="${name} in chiave di basso">
    <path d="${lines}${ledgers}" stroke="currentColor" stroke-width="1.6" fill="none"/>
    <g transform="translate(18 ${y(24)}) scale(${gap / 12})" fill="currentColor">
      <path d="M0 35C17 27 27 16 27 2C27 -8 21 -13 12.5 -13C4 -13 -2 -7 -2 1L1 1C1 -6 5 -11 11 -11C17 -11 20 -6 20 2C20 15 13 26 -1 33.5Z"/>
      <circle cx="3.2" cy="1" r="5"/><circle cx="33" cy="-6" r="2.4"/><circle cx="33" cy="6" r="2.4"/>
    </g>
    ${flatSign}
    <ellipse cx="${x}" cy="${ny}" rx="10.5" ry="7" transform="rotate(-14 ${x} ${ny})" fill="none" stroke="currentColor" stroke-width="3.8"/>
  </svg>`;
}

export function valvesDrawing(press, valves, separateFourth) {
  let out = '';
  for (let v = 1; v <= valves; v++) {
    const x = 18 + (v - 1) * 38 + (v === 4 && separateFourth ? 16 : 0);
    const on = press.includes(v);
    out += `<circle cx="${x}" cy="18" r="14" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.5"/>
      <text x="${x}" y="24" text-anchor="middle" font-size="17" font-weight="600" fill="${on ? 'var(--silver)' : 'currentColor'}">${v}</text>`;
  }
  const width = 36 + (valves - 1) * 38 + (valves === 4 && separateFourth ? 16 : 0);
  const label = press.length ? `Premi ${press.join(' e ')}` : 'Nessun pistone premuto';
  return `<svg class="valves" viewBox="0 0 ${width} 36" role="img" aria-label="${label}">${out}</svg>`;
}

/** Tubo conico: contorno calcolato attorno a una linea centrale di punti [x, y, larghezza]. */
function conical(points, scale, color) {
  const left = [];
  const right = [];
  points.forEach(([x, y, w], i) => {
    const [ax, ay] = points[Math.max(0, i - 1)];
    const [bx, by] = points[Math.min(points.length - 1, i + 1)];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const nx = (-(by - ay) / len) * (w / 2) * scale;
    const ny = ((bx - ax) / len) * (w / 2) * scale;
    left.push(`${(x + nx).toFixed(1)} ${(y + ny).toFixed(1)}`);
    right.unshift(`${(x - nx).toFixed(1)} ${(y - ny).toFixed(1)}`);
  });
  return `<path d="M${left.join('L')}L${right.join('L')}Z" fill="${color}"/>`;
}

/** Schema semplificato dello strumento, per la schermata iniziale. */
export function instrumentDrawing(id, count = 4) {
  const tuba = id === 'tuba';
  const bell = tuba ? 150 : 112;
  const thick = tuba ? 52 : 38;
  const R = tuba ? 168 : 158; // asse della campana
  const L = tuba ? 62 : 70; // asse del ramo sinistro
  const line = [];
  const arc = (cx, cy, rx, ry, a0, a1, step) => {
    for (let a = a0; step > 0 ? a <= a1 : a >= a1; a += step) {
      const t = (a * Math.PI) / 180;
      line.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]);
    }
  };
  const bellPoints = 57;
  for (let i = 0; i < bellPoints; i++) line.push([R, 14 + i * 4]);
  const r = (R - L) / 2;
  arc(L + r, 242, r, r * 0.8, 0, 180, 6);
  for (let y = 238; y >= 92; y -= 4) line.push([L, y]);
  arc(L + 20, 90, 20, 20, 180, 360, 10);
  for (let y = 94; y <= 130; y += 4) line.push([L + 40, y]);
  const body = line.map(([x, y], i) => {
    const cone = thick + (12 - thick) * (i / line.length) ** 0.8;
    const flare = i < bellPoints ? (bell - thick) * Math.exp(-(y - 14) / 17) : 0;
    return [x, y, cone + flare];
  });

  const first = L + (tuba ? 36 : 34);
  const step = tuba ? 15 : 17;
  let valves = '';
  for (let v = 0; v < count; v++) {
    const side = !tuba && v === 3; // il 4° dell'euphonium sta di lato
    const x = side ? R + 36 : first + v * step;
    const y = side ? 170 : 138;
    valves += `<g fill="none">${tube(`M${x} ${y}v62`, side ? 14 : 13)}<path d="M${x} ${y}v-9" stroke="#7d8990" stroke-width="3"/></g>
      <ellipse cx="${x}" cy="${y - 10}" rx="6" ry="3" fill="#fbfdfd"/>`;
  }
  const pipe = (d) => `<g fill="none">${tube(d, 8)}</g>`;
  const second = first + step;
  return `<svg class="instrument" viewBox="0 0 260 312" aria-hidden="true">
    ${pipe(`M${L + 40} 120H${L - 34}a8 8 0 0 0 0 16H${first}`)}
    ${pipe(`M${first} 160H${L - 24}a8 8 0 0 0 0 16H${first}`)}
    ${tuba || count < 4 ? '' : pipe(`M${R} 186H${R + 36}M${R} 214H${R + 36}`)}
    ${[1, 0.8, 0.22].map((s, i) => conical(body, s, SILVER[i])).join('')}
    <ellipse cx="${R}" cy="14" rx="${bell / 2 + 2}" ry="9" fill="#7d8990"/>
    <ellipse cx="${R}" cy="13" rx="${bell / 2 - 4}" ry="6" fill="#3d0a20"/>
    ${pipe(`M${second + step - 4} 196v38a8 8 0 0 0 16 0v-38`)}
    ${pipe(`M${second - 5} 196v14a5 5 0 0 0 10 0v-14`)}
    ${valves}
  </svg>`;
}
