// Disegni SVG: la pompa, il pentagramma, i pistoni, gli strumenti.
import { noteInfo } from './instruments.js';

const SILVER = ['#7d8990', '#cfd7db', '#fbfdfd'];
const BRASS = ['#8f5f12', '#e3a833', '#fbe3a4'];
const EDGE = '#7d8990';
const DARK = '#3d0a20';

/** Un tubo metallico: tre tratti sovrapposti, dal bordo in ombra al riflesso. */
function tube(d, width, colors = SILVER) {
  return colors
    .map((c, i) => `<path d="${d}" stroke="${c}" stroke-width="${width * [1, 0.8, 0.24][i]}"/>`)
    .join('');
}

const JOINT = 130; // dove finisce il tubo esterno
const TOP = 46;
const BOTTOM = 114;
const MIDDLE = 80;

/**
 * La pompa, l'elemento centrale dell'app.
 * from/to: millimetri all'inizio e alla fine dell'animazione
 * span: millimetri che devono entrare nel disegno
 * legs: 2 per una pompa, 1 per il cannello, che è un tubo solo
 */
export function slideDrawing({ from = 0, to = 0, span = 40, ruler = false, label, legs = 2 }) {
  const scale = 130 / Math.max(span, to, from, 1);
  const single = legs === 1;
  let ticks = '';
  if (ruler && to > 0) {
    const y = single ? MIDDLE + 24 : TOP + 22;
    for (let mm = 0; mm <= to; mm++) {
      if (scale < 2.5 && mm % 5) continue;
      ticks += `M${JOINT + mm * scale} ${y}v${mm % 10 === 0 ? 16 : mm % 5 === 0 ? 11 : 6}`;
    }
  }
  const { inner, outer, moving, breath } = single ? leadpipeParts(to * scale) : slideParts(to * scale);
  return `<svg class="slide" viewBox="0 0 340 160" role="img" aria-label="${label ?? `${single ? 'Cannello estratto' : 'Pompa estratta'} di ${to} millimetri`}"
      style="--from:${from * scale}px;--to:${to * scale}px">
    <g fill="none">
      <g class="slide-move">${inner}</g>
      ${outer}
      <g class="slide-move">${moving}</g>
      ${ticks ? `<path class="ticks" d="${ticks}" stroke="#fff" stroke-width="1.6"/>` : ''}
      <path class="breath" pathLength="1" d="${breath}"/>
    </g>
  </svg>`;
}

const rings = (d) => `<path d="${d}" stroke="${EDGE}" stroke-width="7"/>`;

function slideParts(out) {
  const ring = (x) => rings(`M${x} ${TOP - 16}v32M${x} ${BOTTOM - 16}v32`);
  const end = JOINT + 22 + out;
  return {
    inner: tube(`M${JOINT - 125} ${TOP}H${JOINT + 10}M${JOINT - 125} ${BOTTOM}H${JOINT + 10}`, 20, BRASS),
    outer: tube(`M-20 ${TOP}H${JOINT}M-20 ${BOTTOM}H${JOINT}`, 28) + ring(JOINT - 3),
    moving: tube(`M${JOINT} ${TOP}H${JOINT + 22}A34 34 0 0 1 ${JOINT + 22} ${BOTTOM}H${JOINT}`, 28) + ring(JOINT + 4),
    breath: `M0 ${TOP}H${end}A34 34 0 0 1 ${end} ${BOTTOM}H0`,
  };
}

/** Il cannello, con il bocchino in fondo. */
function leadpipeParts(out) {
  const ring = (x) => rings(`M${x} ${MIDDLE - 19}v38`);
  return {
    inner: tube(`M${JOINT - 125} ${MIDDLE}H${JOINT + 10}`, 22, BRASS),
    outer: tube(`M-20 ${MIDDLE}H${JOINT}`, 32) + ring(JOINT - 3),
    moving: `<path d="M${JOINT + 40} ${MIDDLE - 7}L${JOINT + 66} ${MIDDLE - 18}h10v36h-10L${JOINT + 40} ${MIDDLE + 7}z" fill="#cfd7db" stroke="${EDGE}" stroke-width="2"/>
      ${tube(`M${JOINT} ${MIDDLE}h42`, 28)}${ring(JOINT + 4)}`,
    breath: `M0 ${MIDDLE}H${JOINT + 42 + out}`,
  };
}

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

export function staffDrawing(midi, reading) {
  const { diatonic, sign, name } = noteInfo(midi, reading);
  const { base, line, shape } = CLEFS[reading.clef];
  const gap = 14;
  const bottom = 92; // prima linea
  const y = (d) => bottom - ((d - base) * gap) / 2;
  const x = 128;
  let lines = '';
  for (let i = 0; i < 5; i++) lines += `M6 ${bottom - i * gap}H194`;
  let ledgers = '';
  for (let d = base - 2; d >= diatonic; d -= 2) ledgers += `M${x - 20} ${y(d)}h40`;
  for (let d = base + 10; d <= diatonic; d += 2) ledgers += `M${x - 20} ${y(d)}h40`;
  const ny = y(diatonic);
  let accidental = '';
  if (sign === 'flat') {
    accidental = `<path d="M${x - 33} ${ny - 27}V${ny + 9}C${x - 24} ${ny + 4} ${x - 19} ${ny - 1} ${x - 19} ${ny - 5}C${x - 19} ${ny - 11} ${x - 28} ${ny - 11} ${x - 33} ${ny - 4}" fill="none" stroke="currentColor" stroke-width="2.8"/>`;
  } else if (sign === 'sharp') {
    accidental = `<path d="M${x - 32} ${ny - 16}v34M${x - 24} ${ny - 18}v34" stroke="currentColor" stroke-width="2.2"/>
      <path d="M${x - 37} ${ny - 4}l18 -5M${x - 37} ${ny + 9}l18 -5" stroke="currentColor" stroke-width="4.5"/>`;
  }
  // Le note molto acute o molto gravi escono dal rigo: il disegno si allunga quanto serve.
  const top = Math.min(0, ny - 30);
  const height = Math.max(148, ny + 12) - top;
  return `<svg class="staff" viewBox="0 ${top} 200 ${height}" role="img" aria-label="${name} in chiave di ${reading.clef}">
    <path d="${lines}${ledgers}" stroke="currentColor" stroke-width="1.6" fill="none"/>
    <g transform="translate(18 ${y(line)}) scale(${gap / 12})" fill="currentColor">${shape}</g>
    ${accidental}
    <ellipse cx="${x}" cy="${ny}" rx="10.5" ry="7" transform="rotate(-14 ${x} ${ny})" fill="none" stroke="currentColor" stroke-width="3.8"/>
  </svg>`;
}

/** I pistoni da premere, oppure le leve delle ritorte del trombone. */
export function valvesDrawing(press, instrument) {
  const { valves, coulisse, loops, word, family, master } = instrument;
  if (!valves) return '';
  const label = (x, text, on) => `<text x="${x}" y="24" text-anchor="middle" font-size="17" font-weight="600" fill="${on ? 'var(--silver)' : 'currentColor'}">${text}</text>`;
  const style = (on) => `fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.5"`;
  const aside = family === 'euphonium' || master === 4 ? 16 : 0; // il 4° sta di lato
  let out = '';
  let width = 0;
  for (let v = 1; v <= valves; v++) {
    const on = press.includes(v);
    if (coulisse) {
      const x = 2 + (v - 1) * 72;
      out += `<rect x="${x}" y="4" width="62" height="28" rx="14" ${style(on)}/>${label(x + 31, loops[v - 1], on)}`;
      width = x + 64;
    } else {
      const x = 18 + (v - 1) * 38 + (v === 4 ? aside : 0);
      out += `<circle cx="${x}" cy="18" r="14" ${style(on)}/>${label(x, v, on)}`;
      width = x + 18;
    }
  }
  const names = press.map((v) => (coulisse ? `ritorta in ${loops[v - 1]}` : v)).join(' e ');
  return `<svg class="valves" viewBox="0 0 ${width} 36" role="img" aria-label="${names ? `Premi ${names}` : coulisse ? 'Nessuna ritorta' : `Nessun ${word} premuto`}">${out}</svg>`;
}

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

const pipe = (d, width = 8) => `<g fill="none">${tube(d, width)}</g>`;

const valve = (x, y, height, width = 13) => `${pipe(`M${x} ${y}v${height}`, width)}
  <path d="M${x} ${y}v-9" stroke="${EDGE}" stroke-width="3"/><ellipse cx="${x}" cy="${y - 10}" rx="6" ry="3" fill="#fbfdfd"/>`;

const mouthpiece = (x, y) => `<path d="M${x} ${y - 7}l13 4v6l-13 4z" fill="#cfd7db"/>`;

/** La bocca della campana. */
const mouth = (x, y, rx, ry) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${EDGE}"/>
  <ellipse cx="${x}" cy="${y}" rx="${rx * 0.8}" ry="${ry * 0.9}" fill="${DARK}"/>`;

/** Tromba, cornetta e flicorno soprano: campana a destra, bocchino a sinistra. */
const trumpet = ({ left, right, ...shape }) => ({ valves, leadpipe }) => {
  const line = [...straight(right, 52, left, 52), ...arc(left, 80, 28, 28, 270, 90), ...straight(left, 108, 112, 108)];
  const last = 112 + (valves - 1) * 17;
  const bow = last + 42;
  let front = '';
  for (let v = 0; v < valves; v++) front += valve(112 + v * 17, 46, 76);
  return ['0 0 260 150', `${bore(line, shape)}${mouth(right, 52, 5, shape.bell / 2 + 1)}
    ${pipe(leadpipe ? 'M14 76H112' : `M14 76H${bow}a15 15 0 0 1 0 30H${last}`, 7)}${mouthpiece(4, 76)}
    ${pipe(`M${last} 92h20a6 6 0 0 1 0 12h-20`, 5)}${pipe('M112 90h-20a6 6 0 0 0 0 12h20', 5)}${front}`];
};

/** Genis, baritono, euphonium e tuba: campana in alto. */
const upright = ({ R, L, ...shape }) => ({ valves, family }) => {
  const r = (R - L) / 2;
  const line = [
    ...straight(R, 14, R, 238), ...arc(L + r, 242, r, r * 0.8, 0, 180), ...straight(L, 238, L, 92),
    ...arc(L + 20, 90, 20, 20, 180, 360), ...straight(L + 40, 94, L + 40, 130),
  ];
  const aside = family === 'euphonium' && valves > 3; // il 4° dell'euphonium sta di lato
  const first = L + (family === 'tuba' ? 36 : 34);
  const step = valves > 4 ? 12 : family === 'tuba' ? 15 : 17;
  const second = first + step;
  let front = '';
  for (let v = 0; v < valves; v++) {
    front += aside && v === 3 ? valve(R + 36, 170, 62, 14) : valve(first + v * step, 138, 62, valves > 4 ? 11 : 13);
  }
  return ['0 0 260 312', `
    ${pipe(`M${L + 40} 120H${L - 34}a8 8 0 0 0 0 16H${first}`)}${pipe(`M${first} 160H${L - 24}a8 8 0 0 0 0 16H${first}`)}
    ${aside ? pipe(`M${R} 186H${R + 36}M${R} 214H${R + 36}`) : ''}
    ${bore(line, { thin: 12, ...shape })}${mouth(R, 14, shape.bell / 2 + 2, 9)}
    ${pipe(`M${second + step - 4} 196v38a8 8 0 0 0 16 0v-38`)}${pipe(`M${second - 5} 196v14a5 5 0 0 0 10 0v-14`)}${front}`];
};

/** Corno: il tubo gira in tondo e i cilindri stanno al centro. */
function horn({ sides }) {
  const line = [...straight(26, 196, 132, 196), ...arc(132, 118, 78, 78, 90, -240)];
  let front = '';
  for (let v = 0; v < 3; v++) {
    const x = 100 + v * 28;
    const loop = (side, length) => pipe(`M${x} 116v${side * length}a6 6 0 0 ${side > 0 ? 0 : 1} 12 0v${-side * length}`, 5);
    front += `${loop(1, 38 - v * 4)}${sides.length > 1 ? loop(-1, 36 - v * 4) : ''}
      <circle cx="${x + 6}" cy="116" r="12" fill="${EDGE}"/><circle cx="${x + 6}" cy="116" r="9.5" fill="#cfd7db"/><circle cx="${x + 6}" cy="116" r="3" fill="${EDGE}"/>`;
  }
  return ['0 0 260 262', `${pipe('M66 116H196', 7)}${pipe('M128 40C170 18 206 26 240 48', 7)}
    <path d="M236 40l16 4l-7 14l-13 -8z" fill="#cfd7db"/>
    ${bore(line, { bell: 124, thick: 34, thin: 8, flare: 24 })}${mouth(26, 196, 9, 63)}${front}`];
}

function trombone({ coulisse, loops, valves }) {
  const line = [...straight(150, 46, 44, 46), ...arc(44, 72, 26, 26, 270, 90), ...straight(44, 98, 100, 98)];
  const bell = `${bore(line, { bell: 76, thick: 13, thin: 8, flare: 20 })}${mouth(150, 46, 6, 39)}`;
  const wraps = loops.map((_, i) => pipe(`M${50 + i * 34} 72a12 12 0 1 1 24 0a12 12 0 1 1 -24 0`, 6)).join('');
  let front = '';
  if (!coulisse) for (let v = 0; v < valves; v++) front += valve(172 + v * 17, 78, 62);
  return ['0 0 260 150', `${wraps}${pipe('M92 98H238a12 12 0 0 1 0 24H82', 7)}
    ${coulisse ? `<path d="M96 98v24M130 98v24" stroke="${EDGE}" stroke-width="4"/>` : ''}${mouthpiece(72, 122)}${bell}${front}`];
}

function sousaphone({ valves }) {
  const line = [...straight(172, 36, 172, 206), ...arc(92, 212, 80, 80, 0, 285)];
  let front = '';
  for (let v = 0; v < valves; v++) front += valve(70 + v * 17, 184, 56);
  return ['0 0 260 312', `${pipe('M106 140C60 150 52 170 70 196', 8)}${pipe('M70 218H58a7 7 0 0 0 0 14h46', 7)}
    ${bore(line, { bell: 150, thick: 48, thin: 14, flare: 22 })}${mouth(172, 34, 78, 26)}${front}`];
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

export function instrumentDrawing(instrument) {
  const [viewBox, body] = SHAPES[instrument.family](instrument);
  return `<svg class="instrument" viewBox="${viewBox}" aria-hidden="true">${body}</svg>`;
}
