// Disegni SVG: il tubo, la pompa, il pentagramma, i pistoni, gli strumenti, la mappa delle note. Solo funzioni pure.
// L'argento è lo strumento, l'ottone è ciò che conta adesso: il tubo scoperto, la nota tenuta, la pompa da muovere.
import { noteInfo } from './instruments.js';

const SILVER = ['#7d8990', '#cfd7db', '#fbfdfd'];
const BRASS = ['#8f5f12', '#e3a833', '#fbe3a4'];
const SHADES = [1, 0.8, 0.24]; // larghezza dei tre tratti, dal bordo in ombra al riflesso
const EDGE = '#7d8990';
const DARK = '#3d0a20';

const round = (n) => Number(n.toFixed(2));
const names = (list) => list.join(', ').replace(/, (?=[^,]*$)/, ' e ');

/** Un tubo metallico: tre tratti sovrapposti. */
const tube = (d, width, colors = SILVER) => colors
  .map((c, i) => `<path d="${d}" stroke="${c}" stroke-width="${round(width * SHADES[i])}"/>`).join('');

/**
 * Il tubo che gira attorno alla nota e da argento diventa ottone mentre la si tiene (--breath da 0 a 1).
 * Non ha proporzioni proprie: riempie lo spazio che trova, in verticale come in orizzontale.
 */
export function ringDrawing() {
  const strokes = (shape, colors) => colors
    .map((c, i) => `<${shape} stroke="${c}" stroke-width="${round(26 * SHADES[i])}"/>`).join('');
  const loop = 'rect width="100%" height="100%" rx="58" pathLength="1"';
  return `<svg class="ring" aria-hidden="true"><g fill="none">${strokes(loop, SILVER)}
    ${strokes('line x1="-30%" x2="130%" y1="100%" y2="100%"', SILVER)}<g class="breath">${strokes(loop, BRASS)}</g></g></svg>`;
}

// --- La pompa ---

const JOINT = 130; // dove finisce il tubo esterno
const TOP = 46;
const BOTTOM = 114;
const MIDDLE = 80;

/**
 * from/to: millimetri all'inizio e alla fine dell'animazione
 * span: millimetri che devono entrare nel disegno
 * legs: 2 per una pompa, 1 per il cannello, che è un tubo solo
 * quota: scrive la misura sul disegno, da un anello all'altro
 */
export function slideDrawing({ from = 0, to = 0, span = 40, legs = 2, quota = false }) {
  const scale = 130 / Math.max(span, to, from, 1);
  const single = legs === 1;
  const { inner, outer, moving } = single ? LEADPIPE : SLIDE;
  const [top, bottom] = single ? [54, 106] : [24, 136];
  const roof = quota ? top - 82 : top;
  const label = to > 0 ? `${single ? 'Cannello scoperto' : 'Tubo scoperto'} per ${to} millimetri` : 'Tutta chiusa';
  return `<svg class="slide" viewBox="0 ${roof} 340 ${bottom - roof}" preserveAspectRatio="xMinYMid" role="img" aria-label="${label}"
      style="--from:${round(from * scale)}px;--to:${round(to * scale)}px">
    <g fill="none"><g class="slide-move">${inner}</g>${outer}<g class="slide-move">${moving}</g></g>
    ${quota ? quotaDrawing(to, to * scale, top) : ''}</svg>`;
}

/** La misura come in un disegno tecnico: due riferimenti, la linea con le frecce e il numero sopra. */
function quotaDrawing(mm, out, top) {
  if (mm === 0) return `<text class="mm" x="${JOINT}" y="${top - 16}" text-anchor="middle">chiusa</text>`;
  const [a, b, y] = [JOINT + 0.5, JOINT + 0.5 + out, top - 14];
  const wide = out > 36; // le frecce stanno dentro solo se c'è posto
  const arrow = (x, way) => `M${round(x)} ${y}l${9 * way} -4.5v9z`;
  return `<g class="quota"><path d="M${a} ${top + 2}V${y - 7}M${round(b)} ${top + 2}V${y - 7}M${wide ? a : a - 28} ${y}H${round(wide ? b : a)}${wide ? '' : `M${round(b)} ${y}h28`}"
      fill="none" stroke="currentColor" stroke-width="1.6"/>
    <path d="${arrow(a, wide ? 1 : -1)}${arrow(b, wide ? -1 : 1)}" fill="currentColor"/></g>
    <text class="mm" x="${round((a + b) / 2)}" y="${top - 26}" text-anchor="middle">${mm}<tspan dx="5">mm</tspan></text>`;
}

const rings = (d) => `<path d="${d}" stroke="${EDGE}" stroke-width="7"/>`;
const slideRing = (x) => rings(`M${x} ${TOP - 16}v32M${x} ${BOTTOM - 16}v32`);
const leadpipeRing = (x) => rings(`M${x} ${MIDDLE - 19}v38`);

const SLIDE = {
  inner: tube(`M-20 ${TOP}H${JOINT + 10}M-20 ${BOTTOM}H${JOINT + 10}`, 20, BRASS),
  outer: tube(`M-20 ${TOP}H${JOINT}M-20 ${BOTTOM}H${JOINT}`, 28) + slideRing(JOINT - 3),
  moving: tube(`M${JOINT} ${TOP}H${JOINT + 22}A34 34 0 0 1 ${JOINT + 22} ${BOTTOM}H${JOINT}`, 28) + slideRing(JOINT + 4),
};

/** Il cannello, con il bocchino in fondo. */
const LEADPIPE = {
  inner: tube(`M-20 ${MIDDLE}H${JOINT + 10}`, 22, BRASS),
  outer: tube(`M-20 ${MIDDLE}H${JOINT}`, 32) + leadpipeRing(JOINT - 3),
  moving: `<path d="M${JOINT + 40} ${MIDDLE - 7}L${JOINT + 66} ${MIDDLE - 18}h10v36h-10L${JOINT + 40} ${MIDDLE + 7}z" fill="#cfd7db" stroke="${EDGE}" stroke-width="2"/>
    ${tube(`M${JOINT} ${MIDDLE}h42`, 28)}${leadpipeRing(JOINT + 4)}`,
};

/** La stessa pompa a grandezza naturale, in piedi: scale dice quanti pixel fa un millimetro. */
export function rulerDrawing(mm, scale, legs) {
  const zero = 7 * scale;
  const end = zero + mm * scale;
  const height = Math.ceil(end + 7 * scale);
  const x = 64;
  const width = 9 * scale;
  let marks = '';
  let numbers = '';
  for (let i = 0; i <= mm; i++) {
    const y = round(zero + i * scale);
    marks += `M${x + width / 2 + 6} ${y}h${i % 10 === 0 ? 26 : i % 5 === 0 ? 18 : 10}`;
    if (i % 10 === 0 && i > 0 && i < mm - 2) numbers += `<text x="${round(x + width / 2 + 40)}" y="${y + 5}">${i}</text>`;
  }
  const mark = (y) => `<path d="M-400 ${round(y)}H1200" stroke="currentColor" stroke-width="2"/>`;
  return `<svg class="ruler" width="100%" height="${height}" role="img" aria-label="${mm} millimetri a grandezza naturale">
    <g fill="none">${tube(`M${x} 0V${height}`, round(width * 0.76), BRASS)}${tube(`M${x} -9V${round(zero)}`, round(width))}${tube(`M${x} ${round(end)}V${height + 9}`, round(width))}
    <path d="${marks}" stroke="currentColor" stroke-width="1.4"/>${mark(zero)}${mark(end)}</g>
    <g fill="currentColor" font-size="15">${numbers}</g>
    <text class="ruler-label" x="98%" y="${round(zero - 8)}" text-anchor="end">Qui finisce il tubo fisso</text>
    <text class="ruler-label" x="98%" y="${round(end + 20)}" text-anchor="end">Fin qui ${legs === 1 ? 'il cannello' : 'la pompa'}, ${mm} mm</text></svg>`;
}

// --- La nota ---

// base: posizione della prima linea. line: linea su cui poggia la chiave. I disegni hanno lì lo zero.
const CLEFS = {
  basso: {
    base: 18,
    line: 24,
    shape: `<path d="M0 35C17 27 27 16 27 2C27 -8 21 -13 12.5 -13C4 -13 -2 -7 -2 1L1 1C1 -6 5 -11 11 -11C17 -11 20 -6 20 2C20 15 13 26 -1 33.5Z"/>
      <circle cx="3.2" cy="1" r="5"/><circle cx="33" cy="-6" r="2.4"/><circle cx="33" cy="6" r="2.4"/>`,
  },
  contralto: {
    base: 24,
    line: 28,
    shape: `<path d="M-4 -24h6v48h-6zM5 -24h2v48h-2z"/>
      <path d="M8 0C13 -3 14 -7 15 -10C18 -4 26 -4 26 -14C26 -22 19 -24 13 -20M8 0C13 3 14 7 15 10C18 4 26 4 26 14C26 22 19 24 13 20" fill="none" stroke="currentColor" stroke-width="3"/>
      <circle cx="13.5" cy="-18" r="3"/><circle cx="13.5" cy="18" r="3"/>`,
  },
  violino: {
    base: 30,
    line: 32,
    shape: `<path d="M12 7C5 6 4 -6 12 -8C23 -10 28 7 15 12C1 16 -8 2 -2 -12C3 -23 19 -28 19 -43C19 -53 13 -56 10 -50C6 -42 8 -32 10 -20L17 22C18 33 6 35 4 27" fill="none" stroke="currentColor" stroke-width="3"/>
      <circle cx="6.5" cy="26" r="3.6"/>`,
  },
};

/** heard: la nota che si sente al posto di quella giusta, in trasparenza accanto all'altra. */
export function staffDrawing(midi, reading, heard = null) {
  const { diatonic, sign, name } = noteInfo(midi, reading);
  const { base, line, shape } = CLEFS[reading.clef];
  const gap = 14;
  const bottom = 92; // prima linea
  const y = (d) => bottom - ((d - base) * gap) / 2;
  const x = 108;
  let lines = '';
  for (let i = 0; i < 5; i++) lines += `M6 ${bottom - i * gap}H194`;
  const head = (d, at, mark) => {
    const ny = y(d);
    let ledgers = '';
    for (let l = base - 2; l >= d; l -= 2) ledgers += `M${at - 20} ${y(l)}h40`;
    for (let l = base + 10; l <= d; l += 2) ledgers += `M${at - 20} ${y(l)}h40`;
    return `${ledgers ? `<path d="${ledgers}" stroke="currentColor" stroke-width="1.6" fill="none"/>` : ''}${accidental(mark, at, ny)}
      <ellipse cx="${at}" cy="${ny}" rx="10.5" ry="7" transform="rotate(-14 ${at} ${ny})" fill="none" stroke="currentColor" stroke-width="3.8"/>`;
  };
  // Le note molto acute o molto gravi escono dal rigo: il disegno si allunga quanto serve.
  const top = Math.min(0, y(diatonic) - 30);
  const height = Math.max(138, y(diatonic) + 12) - top;
  const other = heard === null ? null : noteInfo(heard, reading);
  const visible = other && y(other.diatonic) > top + 8 && y(other.diatonic) < top + height - 8;
  return `<svg class="staff" viewBox="0 ${top} 200 ${height}" role="img" aria-label="${name} in chiave di ${reading.clef}">
    <path d="${lines}" stroke="currentColor" stroke-width="1.6" fill="none"/>
    <g transform="translate(18 ${y(line)}) scale(${round(gap / 12)})" fill="currentColor">${shape}</g>
    ${head(diatonic, x, sign)}${visible ? `<g opacity="0.5">${head(other.diatonic, x + 60, other.sign)}</g>` : ''}</svg>`;
}

function accidental(sign, x, y) {
  if (sign === 'flat') {
    return `<path d="M${x - 33} ${y - 27}V${y + 9}C${x - 24} ${y + 4} ${x - 19} ${y - 1} ${x - 19} ${y - 5}C${x - 19} ${y - 11} ${x - 28} ${y - 11} ${x - 33} ${y - 4}" fill="none" stroke="currentColor" stroke-width="2.8"/>`;
  }
  if (sign === 'sharp') {
    return `<path d="M${x - 32} ${y - 16}v34M${x - 24} ${y - 18}v34" stroke="currentColor" stroke-width="2.2"/>
      <path d="M${x - 37} ${y - 4}l18 -5M${x - 37} ${y + 9}l18 -5" stroke="currentColor" stroke-width="4.5"/>`;
  }
  return '';
}

/** I pistoni da premere, oppure le leve delle ritorte del trombone. */
export function valvesDrawing(press, instrument) {
  const { valves, coulisse, loops, word, family, master } = instrument;
  if (!valves) return '';
  const aside = family === 'euphonium' || master === 4 ? 16 : 0; // il 4° sta di lato
  let out = '';
  let width = 0;
  for (let v = 1; v <= valves; v++) {
    const text = (x) => `<text x="${x}" y="24" text-anchor="middle">${coulisse ? loops[v - 1] : v}</text>`;
    const shape = coulisse ? `<rect x="${2 + (v - 1) * 72}" y="4" width="62" height="28" rx="14"/>${text(33 + (v - 1) * 72)}`
      : `<circle cx="${18 + (v - 1) * 38 + (v === 4 ? aside : 0)}" cy="18" r="14.5"/>${text(18 + (v - 1) * 38 + (v === 4 ? aside : 0))}`;
    out += `<g${press.includes(v) ? ' class="on"' : ''}>${shape}</g>`;
    width = coulisse ? v * 72 - 6 : 36 + (v - 1) * 38 + (v >= 4 ? aside : 0);
  }
  const pressed = names(press.map((v) => (coulisse ? `ritorta in ${loops[v - 1]}` : `${v}°`)));
  return `<svg class="valves" viewBox="0 0 ${width} 36" role="img" aria-label="${pressed ? `Premi ${pressed}` : coulisse ? 'Nessuna ritorta' : `Nessun ${word} premuto`}">${out}</svg>`;
}

/** La scala dell'accordatore: un tubo d'argento con un anello d'ottone che scorre, un cent per unità (--cents). */
export function gaugeDrawing() {
  const ticks = [-50, -25, 0, 25, 50];
  return `<svg class="gauge" viewBox="-62 0 124 44" aria-hidden="true">
    <g fill="none">${tube('M-400 27H400', 10)}<path d="${ticks.map((t) => `M${t} ${t ? 13 : 9}V17`).join('')}" stroke="currentColor" stroke-width="1"/>
      <path d="M-5 19V15H5V19" stroke="currentColor" stroke-width="1"/>
      <g class="gauge-ring">${tube('M-3 27H3', 17, BRASS)}</g></g>
    <g fill="currentColor" font-size="6.5" text-anchor="middle">${ticks.filter(Boolean).map((t) => `<text x="${t}" y="10">${t > 0 ? '+' : '−'}${Math.abs(t)}</text>`).join('')}</g></svg>`;
}

// --- La mappa delle note ---

export const MAP = { width: 340, left: 32, right: 6, top: 8, plot: 150, foot: 22 };

/**
 * Una colonna per nota, dalla più grave alla più acuta: l'altezza è lo scarto in cent.
 * Punto pieno: sentita. Punto vuoto: stimata dalle misure. Trattino: solo teoria.
 */
export function mapDrawing(rows, tolerance) {
  const { width, left, right, top, plot, foot } = MAP;
  const step = (width - left - right) / rows.length;
  const reach = Math.min(50, Math.max(20, Math.ceil(Math.max(...rows.flatMap((r) => [Math.abs(r.error), Math.abs(r.normalError)])) / 10) * 10));
  const x = (i) => round(left + (i + 0.5) * step);
  const y = (cents) => round(top + plot / 2 - (Math.max(-reach, Math.min(reach, cents)) / reach) * (plot / 2 - 6));
  const line = (cents) => `<path class="map-line" d="M${left} ${y(cents)}H${width - right}"/><text x="${left - 5}" y="${y(cents) + 4}" text-anchor="end">${cents > 0 ? '+' : cents < 0 ? '−' : ''}${Math.abs(cents)}</text>`;
  const marks = rows.map((r, i) => {
    // Con un'alternativa la linea parte dallo scarto della posizione normale: è il guadagno.
    const gain = r.pick ? `<path class="map-gain" d="M${x(i)} ${y(r.normalError)}V${y(r.error)}M${x(i) - 3} ${y(r.normalError)}h6"/>` : '';
    if (r.guess) return `<path class="map-theory" d="M${x(i) - 3} ${y(r.error)}h6"/>`;
    return `<g class="${r.off ? 'off' : 'fine'}${r.heard ? ' heard' : ''}">${gain}<path class="map-stem" d="M${x(i)} ${y(0)}V${y(r.error)}"/>
      <circle cx="${x(i)}" cy="${y(r.error)}" r="${round(Math.min(4, step / 2 - 0.8))}"/></g>`;
  }).join('');
  const labels = rows.map((r, i) => (r.open ? `<text x="${x(i)}" y="${top + plot + 16}" text-anchor="middle">${r.name}</text>` : '')).join('');
  return `<svg class="map" viewBox="0 0 ${width} ${top + plot + foot}" aria-hidden="true">
    <rect class="map-band" x="${left}" y="${y(tolerance)}" width="${width - left - right}" height="${round(y(-tolerance) - y(tolerance))}"/>
    <path class="map-cursor" d="M0 ${top}V${top + plot}"/>${[reach, tolerance, 0, -tolerance, -reach].map(line).join('')}${marks}${labels}</svg>`;
}

/** La nota sotto il dito: fraction è la posizione orizzontale sulla mappa, da 0 a 1. */
export function mapIndex(fraction, count) {
  const { width, left, right } = MAP;
  const at = Math.floor(((fraction * width - left) / (width - left - right)) * count);
  return Math.max(0, Math.min(count - 1, at));
}
export const mapX = (index, count) => round(MAP.left + (index + 0.5) * ((MAP.width - MAP.left - MAP.right) / count));

// --- Gli strumenti, in schema semplificato ---

/** Punti fitti lungo un tratto dritto. */
function straight(x0, y0, x1, y1) {
  const steps = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 4));
  return Array.from({ length: steps + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps]);
}

/** Punti fitti lungo un arco. Angoli in gradi: 0 a destra, 90 in basso. */
function arc(cx, cy, rx, ry, from, to) {
  const steps = Math.max(1, Math.round(Math.abs(to - from) / 6));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
    return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)];
  });
}

/** Contorno di un tubo di larghezza variabile attorno ai punti [x, y, larghezza]. */
function outline(points, scale, color) {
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

/** Tubo conico, dalla bocca della campana (primo punto) alla parte stretta. */
function bore(line, { bell, thick, thin = 10, flare = 17 }) {
  // I punti doppi fra un tratto e l'altro non hanno direzione: si tolgono.
  const points = line.filter(([x, y], i) => !i || Math.hypot(x - line[i - 1][0], y - line[i - 1][1]) > 0.5);
  let distance = 0;
  const body = points.map(([x, y], i) => {
    if (i) distance += Math.hypot(x - points[i - 1][0], y - points[i - 1][1]);
    const cone = thick + (thin - thick) * (i / points.length) ** 0.8;
    return [x, y, cone + (bell - thick) * Math.exp(-distance / flare)];
  });
  return [1, 0.8, 0.22].map((s, i) => outline(body, s, SILVER[i])).join('');
}

const pipe = (d, width = 8, colors = SILVER) => `<g fill="none">${tube(d, width, colors)}</g>`;

const valve = (x, y, height, width = 13) => `${pipe(`M${x} ${y}v${height}`, width)}
  <path d="M${x} ${y}v-9" stroke="${EDGE}" stroke-width="3"/><ellipse cx="${x}" cy="${y - 10}" rx="6" ry="3" fill="#fbfdfd"/>`;

const mouthpiece = (x, y) => `<path d="M${x} ${y - 7}l13 4v6l-13 4z" fill="#cfd7db"/>`;

/** La bocca della campana. */
const mouth = (x, y, rx, ry) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${EDGE}"/>
  <ellipse cx="${x}" cy="${y}" rx="${round(rx * 0.8)}" ry="${round(ry * 0.9)}" fill="${DARK}"/>`;

/** Una pompa che scende sotto il suo pistone, e una che esce di lato (out negativo: a sinistra). */
const down = (x, y, length, half = 5) => `M${x - half} ${y}v${length}a${half} ${half} 0 0 0 ${2 * half} 0v${-length}`;
const aside = (x, y, out, half = 6) => `M${x} ${y}h${out}a${half} ${half} 0 0 ${out > 0 ? 1 : 0} 0 ${2 * half}h${-out}`;

// Ogni forma restituisce la cornice, il corpo che sta dietro alle pompe, le pompe per id e quello che le copre.

/** Tromba, cornetta e flicorno soprano: campana a destra, bocchino a sinistra. */
const trumpet = ({ left, right, ...shape }) => ({ valves, leadpipe }) => {
  const line = [...straight(right, 52, left, 52), ...arc(left, 80, 28, 28, 270, 90), ...straight(left, 108, 112, 108)];
  const x = (v) => 95 + v * 17;
  const last = x(valves);
  const bow = last + 42;
  return {
    box: '0 0 260 150',
    back: `${bore(line, shape)}${mouth(right, 52, 5, shape.bell / 2 + 1)}
      ${pipe(leadpipe ? 'M50 76H112' : `M14 76H${bow - 12}M${bow - 12} 106H${last}`, 7)}${mouthpiece(4, 76)}`,
    width: 7,
    slides: {
      main: leadpipe ? 'M14 76H52' : `M${bow - 14} 76H${bow}a15 15 0 0 1 0 30H${bow - 14}`,
      v1: aside(x(1), 90, -22),
      v2: down(x(2), 118, 12),
      v3: valves > 3 ? down(x(3), 118, 22) : aside(x(3), 85, 24),
      v4: aside(x(4), 85, 28),
    },
    front: Array.from({ length: valves }, (_, i) => valve(x(i + 1), 46, 76)).join(''),
  };
};

/** Genis, baritono, euphonium e tuba: campana in alto. */
const upright = ({ R, L, ...shape }) => ({ valves, family }) => {
  const r = (R - L) / 2;
  const line = [
    ...straight(R, 14, R, 238), ...arc(L + r, 242, r, r * 0.8, 0, 180), ...straight(L, 238, L, 92),
    ...arc(L + 20, 90, 20, 20, 180, 360), ...straight(L + 40, 94, L + 40, 130),
  ];
  const lateral = family === 'euphonium' && valves > 3; // il 4° dell'euphonium sta di lato
  const step = valves > 4 ? 12 : family === 'tuba' ? 15 : 17;
  const x = (v) => (lateral && v === 4 ? R + 36 : L + (family === 'tuba' ? 36 : 34) + (v - 1) * step);
  const lengths = { 2: 12, 3: 30, 4: 44, 5: 34, 6: 22 };
  return {
    box: '0 0 260 312',
    back: `${lateral ? pipe(`M${R} 186H${R + 36}M${R} 214H${R + 36}`) : ''}${bore(line, { thin: 12, ...shape })}${mouth(R, 14, shape.bell / 2 + 2, 9)}
      ${pipe(`M${L + 40} 112H${L - 16}M${L - 16} 130H${x(1)}`, 7)}`,
    width: 7,
    slides: {
      main: `M${L - 14} 112H${L - 34}a9 9 0 0 0 0 18H${L - 14}`,
      v1: aside(x(1), 160, L - 22 - x(1), 8),
      ...Object.fromEntries([2, 3, 4, 5, 6].map((v) => [`v${v}`, lateral && v === 4 ? down(x(4), 226, 34, 7) : down(x(v), 194, lengths[v], valves > 4 ? 3.5 : 4.5)])),
    },
    slim: valves > 4 ? 4.5 : 6, // i tubi che scendono devono stare uno accanto all'altro
    front: Array.from({ length: valves }, (_, i) => (lateral && i === 3 ? valve(x(4), 170, 62, 14) : valve(x(i + 1), 138, 62, valves > 4 ? 11 : 13))).join(''),
  };
};

/** Corno: il tubo gira in tondo e i cilindri stanno al centro. Il lato Sib in basso, il lato Fa in alto. */
function horn({ sides }) {
  const line = [...straight(26, 196, 132, 196), ...arc(132, 118, 78, 78, 90, -240)];
  const x = (v) => 72 + v * 28;
  const loop = (v, side, length) => `M${x(v) + (side > 0 ? 0 : 1)} 116v${side * length}a6 6 0 0 ${side > 0 ? 0 : 1} 12 0v${-side * length}`;
  const down3 = Object.fromEntries([[1, 34], [2, 22], [3, 42]].map(([v, length]) => [`v${v}`, loop(v, 1, length)]));
  const up3 = Object.fromEntries([[1, 30], [2, 20], [3, 38]].map(([v, length]) => [`f${v}`, loop(v, -1, length)]));
  const knob = (v) => `<circle cx="${x(v) + 6}" cy="116" r="12" fill="${EDGE}"/><circle cx="${x(v) + 6}" cy="116" r="9.5" fill="#cfd7db"/><circle cx="${x(v) + 6}" cy="116" r="3" fill="${EDGE}"/>`;
  return {
    box: '0 0 260 262',
    back: `${pipe('M80 116H196', 7)}${pipe('M128 40C170 18 206 26 240 48', 7)}<path d="M236 40l16 4l-7 14l-13 -8z" fill="#cfd7db"/>
      ${bore(line, { bell: 124, thick: 34, thin: 8, flare: 24 })}${mouth(26, 196, 9, 63)}`,
    width: 6,
    slides: { main: 'M176 109h20a7 7 0 0 1 0 14h-20', ...(sides.length > 1 ? { fa: 'M92 109h-16a7 7 0 0 0 0 14h16', ...up3 } : {}), ...down3 },
    front: [1, 2, 3].map(knob).join(''),
  };
}

function trombone({ coulisse, loops, valves }) {
  const line = [...straight(150, 46, 44, 46), ...arc(44, 72, 26, 26, 270, 90), ...straight(44, 98, 100, 98)];
  const x = (v) => 155 + v * 17;
  const wraps = loops.map((_, i) => [`v${i + 1}`, `M${50 + i * 34} 72a12 12 0 1 1 24 0a12 12 0 1 1 -24 0`]);
  return {
    box: '0 0 260 150',
    back: `${pipe('M92 98H238a12 12 0 0 1 0 24H82', 7)}
      ${coulisse ? `<path d="M96 98v24M130 98v24" stroke="${EDGE}" stroke-width="4"/>` : ''}${mouthpiece(72, 122)}
      ${bore(line, { bell: 76, thick: 13, thin: 8, flare: 20 })}${mouth(150, 46, 6, 39)}`,
    width: 6,
    slides: {
      main: 'M58 46H44a26 26 0 0 0 0 52h14',
      ...(coulisse ? Object.fromEntries(wraps) : { v1: aside(x(1), 84, -20, 5), v2: down(x(2), 134, 6), v3: aside(x(3), 84, 20, 5) }),
    },
    mainWidth: 12,
    front: coulisse ? '' : Array.from({ length: valves }, (_, i) => valve(x(i + 1), 78, 62)).join(''),
  };
}

function sousaphone({ valves }) {
  const line = [...straight(172, 36, 172, 206), ...arc(92, 212, 80, 80, 0, 285)];
  const x = (v) => 53 + v * 17;
  return {
    box: '0 0 260 312',
    back: `${pipe('M106 140C66 146 52 160 52 176', 8)}${bore(line, { bell: 150, thick: 48, thin: 14, flare: 22 })}${mouth(172, 34, 78, 26)}`,
    width: 6,
    slides: { main: 'M52 170v14a9 9 0 0 0 18 0', v1: aside(x(1), 212, -12), v2: down(x(2), 236, 8), v3: down(x(3), 236, 22), v4: down(x(4), 236, 14) },
    front: Array.from({ length: valves }, (_, i) => valve(x(i + 1), 184, 56)).join(''),
  };
}

const SHAPES = {
  tromba: trumpet({ left: 44, right: 246, bell: 68, thick: 14, flare: 18 }),
  cornetta: trumpet({ left: 62, right: 222, bell: 66, thick: 19, flare: 17 }),
  flicorno: trumpet({ left: 52, right: 238, bell: 88, thick: 28, flare: 20 }),
  contralto: upright({ bell: 92, thick: 26, R: 158, L: 76 }),
  baritono: upright({ bell: 98, thick: 30, R: 160, L: 72 }),
  euphonium: upright({ bell: 112, thick: 38, R: 158, L: 70 }),
  tuba: upright({ bell: 150, thick: 52, R: 168, L: 62 }),
  corno: horn,
  trombone,
  sousafono: sousaphone,
};

/** lit: id della pompa da accendere d'ottone, per far capire quale muovere. */
export function instrumentDrawing(instrument, lit = null) {
  const { box, back, slides, front, width, slim = width, mainWidth = width } = SHAPES[instrument.family](instrument);
  const own = instrument.slides.map((s) => s.id);
  const thick = (id) => (id === 'main' ? mainWidth : /^v[2-6]$/.test(id) ? slim : width);
  const others = own.filter((id) => id !== lit).map((id) => pipe(slides[id], thick(id))).join('');
  // La pompa accesa sta davanti a tutto, anche ai pistoni.
  const bright = lit ? `<g class="lit"><path class="halo" d="${slides[lit]}" fill="none" stroke-width="${thick(lit) + 12}"/>${pipe(slides[lit], thick(lit) + 1, BRASS)}</g>` : '';
  return `<svg class="instrument" viewBox="${box}" ${lit ? 'role="img" aria-label="Schema dello strumento con la pompa evidenziata"' : 'aria-hidden="true"'}>${back}${others}${front}${bright}</svg>`;
}
