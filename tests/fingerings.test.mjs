import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alternatives, applyMoves, buildModel, chooseFingerings, compromise, extraNotes, findRetouch, fullTendency, normalFingering,
  pressError, pressKey,
} from '../www/js/fingerings.js';
import { noteInfo, resolveInstrument } from '../www/js/instruments.js';
import { Session } from '../www/js/session.js';
import { VirtualInstrument } from '../www/js/simulator.js';
import { centsBetween, midiToHz } from '../www/js/acoustics.js';
import { configOf, seeded, variant } from './helpers.mjs';

const label = (pitch) => { const n = noteInfo(34 + pitch); return n.name + n.octave; };
const euphonium = (valves) => variant('euphonium', { build: valves === 4 ? '4c' : '3' });
const normal = (pitch, valves) => normalFingering(euphonium(valves), 34 + pitch);
const all = (pitch, valves) => alternatives(euphonium(valves), 34 + pitch).map((a) => `${pressKey(a.press)}/${a.partial}`);

test('posizioni normali dell’euphonium a 4 pistoni, dal Mi2 al Fa4', () => {
  const chart = {};
  for (let p = 6; p <= 31; p++) chart[label(p)] = pressKey(normal(p, 4).press);
  assert.deepEqual(chart, {
    Mi2: '2+4', Fa2: '4', Solb2: '2+3', Sol2: '1+2', Lab2: '1', La2: '2', Sib2: '0',
    Si2: '2+4', Do3: '4', Reb3: '2+3', Re3: '1+2', Mib3: '1', Mi3: '2', Fa3: '0',
    Solb3: '2+3', Sol3: '1+2', Lab3: '1', La3: '2', Sib3: '0',
    Si3: '1+2', Do4: '1', Reb4: '2', Re4: '0', Mib4: '1', Mi4: '2', Fa4: '0',
  });
});

test('con 3 pistoni: 1+3 e 1+2+3 al posto del quarto', () => {
  assert.equal(pressKey(normal(7, 3).press), '1+3');
  assert.equal(pressKey(normal(13, 3).press), '1+2+3');
  for (let p = 6; p <= 31; p++) assert.ok(alternatives(euphonium(3), 34 + p).every((a) => !a.press.includes(4)));
});

test('alternative conosciute', () => {
  assert.ok(all(21, 4).includes('3/4'), 'Sol: 3 al posto di 1+2');
  assert.ok(all(14, 4).includes('1+3/3'), 'Do: 1+3 al posto di 4');
  assert.ok(all(13, 4).includes('1+2+3/3'), 'Si: 1+2+3 al posto di 2+4');
  assert.ok(all(24, 4).includes('2+3/5'), 'Sib acuto: 2+3');
  assert.ok(all(19, 4).includes('4/4'), 'Fa: 4 al posto di vuoto');
});

const base = (instrument, errors = {}) => buildModel(instrument, { a4: 442, errors });
const tuba = variant('tuba', { build: '4' });

test('il sistema compensato corregge 2+4', () => {
  assert.ok(Math.abs(pressError(base(euphonium(4)), [2, 4])) < 1e-6);
  assert.ok(pressError(base(tuba), [2, 4]) > 20);
});

test('tre pistoni compensati: 1+3 e 1+2+3 quasi perfetti', () => {
  const errors = (build) => [[1, 3], [1, 2, 3]].map((press) => pressError(base(variant('baritono', { build })), press));
  assert.ok(errors('3')[1] > 35);
  assert.ok(errors('3c').every((c) => Math.abs(c) < 12), errors('3c').join());
});

test('combinazioni con pistoni singoli perfetti', () => {
  const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} invece di ${b}`);
  const cents = (press) => pressError(base(tuba), press);
  near(cents([1, 2]), 10.5, 1); near(cents([1, 3]), 15.4, 1.5); near(cents([1, 2, 3]), 39, 2);
  near(cents([4]), 0, 1e-6);
  near(cents([2, 4]), 24, 2);
});

test('le pompe non allungano i compensatori, che sono tubi fissi', () => {
  const instrument = euphonium(4);
  const pulled = applyMoves(base(instrument), { v1: 10 }).sides[0];
  assert.deepEqual(pulled.extras, base(instrument).sides[0].extras);
  // 20 mm di tubo in più, non 20 più la parte del compensatore: 1+4 scende come 1, un po' meno in cent.
  const drop = (press) => pressError(base(instrument), press) - pressError(applyMoves(base(instrument), { v1: 10 }), press);
  const expected = 1200 * Math.log2(1 + 20 / (pulled.length * 2 ** (7 / 12)));
  assert.ok(Math.abs(drop([1, 4]) - expected) < 1e-6);
  assert.ok(drop([1, 4]) < drop([1]));
});

test('armonici non misurati: serie naturale, o quello in ottava se è stato sentito', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.1, `${a} invece di ${b}`);
  const none = fullTendency();
  near(none[2], 0); near(none[3], 2); near(none[5], -13.7); near(none[6], 2); near(none[9], 3.9); near(none[10], -13.7);
  const some = fullTendency({ 3: 7, 5: -20 });
  assert.deepEqual([some[6], some[12], some[10]], [7, none[12], -20]);
});

test('compromesso: aiuta le combinazioni senza sacrificare le note buone', () => {
  assert.deepEqual(compromise(euphonium(4)), { v2: -3, v1: -4 });
  assert.equal(compromise(euphonium(3)).v3, -10, 'con tre pistoni il 3° va lungo, per 1+3 e 1+2+3');
  assert.equal(compromise(variant('tromba')).v3, undefined, 'con l’anello 1+3 si corregge suonando');
  assert.deepEqual(compromise(variant('trombone', { build: 'fa' })), {});
  for (const instrument of [euphonium(4), euphonium(3), tuba, variant('corno', { key: 'doppio' })]) {
    for (const cents of Object.values(compromise(instrument))) assert.ok(cents < 0 && cents >= -10);
  }
});

test('note acute da ascoltare per la mappa', () => {
  const names = (instrument) => extraNotes(instrument).map((n) => noteInfo(n.midi).name + noteInfo(n.midi).octave);
  assert.deepEqual(names(euphonium(4)), ['Re4', 'Fa4']);
  assert.deepEqual(names(tuba), ['Re3']);
  assert.deepEqual(names(variant('tromba')), ['Re5', 'Fa5', 'Sib5']);
  assert.deepEqual(names(variant('trombone', { build: 'fa' })), []);
});

test('5° e 6° cilindro: giusti insieme al 4°, lunghi da soli', () => {
  const fa = variant('tuba', { key: 'fa', build: '6' });
  const model = base(fa);
  assert.ok(Math.abs(pressError(model, [4, 5])) < 1e-6);
  assert.ok(Math.abs(pressError(model, [4, 6])) < 1e-6);
  assert.ok(Math.abs(pressError(model, [5]) + 62) < 2);
  assert.ok(Math.abs(pressError(model, [6]) + 32) < 2);
});

const chart = (instrument, low, high) => {
  const out = [];
  for (let midi = low; midi <= high; midi++) {
    const n = normalFingering(instrument, midi);
    out.push(`${instrument.sides.length > 1 ? (n.side ? 'F' : 'B') : ''}${n.press.join('')}` || '0');
  }
  return out.join(' ');
};

test('posizioni della tromba, dal Fa# grave scritto al Do sopra il rigo', () => {
  assert.equal(chart(variant('tromba'), 52, 82),
    '123 13 23 12 1 2 0 123 13 23 12 1 2 0 23 12 1 2 0 12 1 2 0 1 2 0 23 12 1 2 0');
});

test('posizioni del corno, dal Do scritto al Sol sopra il rigo', () => {
  // Do4 Do# Re Mib Mi Fa Fa# Sol Lab La Sib Si Do5 Do# Re Mib Mi Fa Fa# Sol
  assert.equal(chart(variant('corno', { key: 'fa' }), 53, 72), '0 12 1 2 0 1 2 0 23 12 1 2 0 2 0 2 0 1 2 0');
  assert.equal(chart(variant('corno', { key: 'doppio' }), 53, 72), 'F F12 F1 F2 F F1 F2 F B23 B12 B1 B2 B B23 B12 B1 B2 B B2 B');
});

test('corno doppio: fra le alternative c’è il cambio di lato', () => {
  const corno = variant('corno', { key: 'doppio' });
  const list = alternatives(corno, 60).map((a) => `${a.side}/${pressKey(a.press)}/${a.partial}`);
  assert.ok(list.includes('0/1/5'), 'Sol scritto: lato Sib con il 1°');
  const { pick } = chooseFingerings(corno, buildModel(corno, { a4: 442, openErrors: [0, -25] })).find((n) => n.midi === 60);
  assert.equal(pick.side, 0);
});

test('il ritocco rispetta i fine corsa e non muove mai la generale', () => {
  const instrument = euphonium(4);
  const positions = { main: 10, v1: 8, v2: 10, v3: 20, v4: 20 };
  const limits = { v1: 8, v3: 22 };
  const { moves } = findRetouch(instrument, base(instrument, { v1: 20 }), { positions, limits });
  assert.ok(!('main' in moves));
  assert.ok((moves.v1 ?? 0) <= 8 && (moves.v3 ?? 0) <= 22);
  for (const [id, mm] of Object.entries(moves)) assert.ok(mm >= 0 && Math.abs(mm - positions[id]) >= 3);
});

test('il ritocco più lungo da calcolare resta sotto il secondo', () => {
  for (const instrument of [variant('tuba', { key: 'fa', build: '6' }), variant('tuba', { build: '5' }), variant('corno', { key: 'doppio' })]) {
    const ids = instrument.slides.map((s) => s.id);
    const positions = Object.fromEntries(ids.map((id) => [id, 10]));
    const start = performance.now();
    findRetouch(instrument, base(instrument, Object.fromEntries(ids.map((id, i) => [id, [22, -12, 15][i % 3]]))), { positions, limits: { v1: 10 } });
    const ms = performance.now() - start;
    assert.ok(ms < 1000, `${instrument.title}: ${ms.toFixed(0)} ms`);
  }
});

test('applyMoves allunga solo i tubi delle pompe mosse', () => {
  const m = base(tuba);
  const n = applyMoves(m, { v3: 10 });
  assert.ok(Math.abs(n.sides[0].loops[3] - m.sides[0].loops[3] - 20) < 1e-9);
  assert.equal(n.sides[0].loops[1], m.sides[0].loops[1]);
});

// --- Percorso completo con una pompa a fine corsa ---

/** Come stanno le note con le posizioni consigliate: solo quelle oltre 10 cent. */
const advised = (s, result) => chooseFingerings(s.instrument, result.model, result.measured).filter((n) => Math.abs(n.normalError) > 10);

function play(config, virtual, { decline = false } = {}) {
  let s = new Session(config);
  const v = new VirtualInstrument(resolveInstrument(config.config), config.a4, virtual);
  const stops = virtual.stops ?? {};
  const log = { statuses: {}, retouches: 0, before: null, played: 0 };
  let guard = 0;
  while (s.phase !== 'done') {
    assert.ok(++guard < 500, 'il percorso non finisce');
    if (guard % 7 === 0) s = Session.restore(JSON.parse(JSON.stringify(s))); // interruzione e ripresa
    if (s.phase === 'measure') {
      const { side, partial, press, midi } = s.note;
      if (s.stage === 'retouch' && !s.control) log.played++;
      s.addTake(centsBetween(v.frequency(partial, press, side), midiToHz(midi, s.a4)));
    } else if (s.phase === 'advice') {
      const a = s.advice;
      log.statuses[a.slideId] = a.status;
      if (a.status !== 'move') s.nextSlide();
      else if (a.to > (stops[a.slideId] ?? Infinity)) s.reportLimit(stops[a.slideId]);
      else s.confirmMove();
      assert.ok(Object.entries(stops).every(([id, mm]) => s.positions[id] <= mm), 'oltre il fine corsa');
    } else {
      log.before ??= { ...s.positions };
      log.retouches++;
      if (decline) s.declineRetouch();
      else s.acceptRetouch();
    }
    v.positions = { ...s.positions };
  }
  v.jitter = 0;
  const result = s.summary();
  return { s, v, log, result, fingerings: advised(s, result) };
}

/** Errori veri, sullo strumento virtuale, di tutte le note con le posizioni date. */
function trueErrors(s, v, positions, fingerings = []) {
  v.positions = positions;
  const [low, high] = s.instrument.range;
  const out = [];
  for (let midi = low; midi <= high; midi++) {
    const use = fingerings.find((x) => x.midi === midi)?.pick ?? normalFingering(s.instrument, midi);
    out.push(centsBetween(v.frequency(use.partial, use.press, use.side), midiToHz(midi, s.a4)));
  }
  return out;
}
const rms = (list) => Math.sqrt(list.reduce((a, b) => a + b * b, 0) / list.length);

const setups = [
  { config: configOf('euphonium', { build: '4c' }), a4: 442 },
  { config: configOf('tuba', { build: '4' }), a4: 442 },
  { config: configOf('tuba', { build: '3' }), a4: 440 },
  { config: configOf('euphonium', { build: '3' }), a4: 442 },
];

const others = [
  ['tromba'], ['flicorno', { build: '4' }], ['contralto'], ['corno', { key: 'fa' }], ['corno', { key: 'doppio' }],
  ['baritono', { build: '3c' }], ['tuba', { key: 'fa', build: '6' }],
].map(([family, choice]) => ({ config: configOf(family, choice), a4: 442 }));

for (const config of [...setups, ...others]) {
  const instrument = resolveInstrument(config.config);
  const name = instrument.title;
  // Il 5° e il 6° non entrano nelle posizioni normali: bloccarli non cambia nulla.
  for (const id of instrument.slides.map((s) => s.id).filter((x) => !['v5', 'v6'].includes(x))) {
    test(`${name}, ${id} a fine corsa: il ritocco migliora e non peggiora mai`, () => {
      let gain = 0;
      let count = 0;
      let worst = -Infinity;
      for (let seed = 1; seed <= 25; seed++) {
        const random = seeded(seed * 31);
        const sharp = { main: 10 + 15 * random(), v2: 5 + 12 * random(), v1: 5 + 15 * random(), v3: 5 + 15 * random(), v4: 5 + 15 * random() };
        if (!setups.includes(config)) Object.assign(sharp, { fa: 25 + 10 * random(), f1: 5 + 15 * random(), f2: 5 + 12 * random(), f3: 5 + 15 * random() });
        sharp[id] += 15;
        const size = (2 ** ((34 - instrument.fundamentalMidi) / 12)) * (3 - instrument.slides.find((x) => x.id === id).legs);
        const stops = { [id]: Math.round((3 + 5 * random()) * size) };
        const { s, v, log, fingerings } = play(config, { sharp, stops, jitter: 2, response: 0.8 + 0.4 * random(), random });
        if (!log.before) continue;
        count++;
        const before = rms(trueErrors(s, v, log.before));
        // La generale si ripassa dopo: qui conta solo che cosa guadagna il ritocco.
        const after = rms(trueErrors(s, v, { ...s.positions, main: log.before.main }, fingerings));
        gain += before - after;
        worst = Math.max(worst, after - before);
        assert.ok(log.retouches <= 2);
      }
      // Sul corno molte note non usano la pompa bloccata, e spesso non c’è nulla da ritoccare.
      assert.ok(count >= (setups.includes(config) ? 12 : 6), `solo ${count} casi bloccati`);
      assert.ok(worst <= 0.5, `peggiora di ${worst.toFixed(1)} cent`);
      assert.ok(gain / count > (setups.includes(config) ? 0.5 : 0.2), `guadagno medio ${(gain / count).toFixed(2)}`);
    });
  }
}

const stuck = { sharp: { main: 20, v1: 24, v2: 12, v3: 18, v4: 18 }, stops: { v1: 8 }, jitter: 0 };

test('1° bloccato: stato, fine corsa ricordato e posizioni consigliate verificate', () => {
  const { s, log, fingerings } = play(setups[0], stuck);
  assert.equal(log.statuses.v1, 'stuck');
  assert.equal(s.limits.v1, 8);
  assert.ok(log.played > 0);
  for (const f of fingerings) if (f.pick) assert.ok(Math.abs(f.normalError) - Math.abs(f.pickError) >= 8);
  assert.ok(fingerings.some((f) => f.pick && f.measured));
});

test('la volta dopo il consiglio si ferma al fine corsa noto', () => {
  const s = new Session({ ...setups[0], limits: { main: 6 } });
  for (let i = 0; i < 6; i++) s.addTake(25);
  assert.equal(s.advice.to, 6);
  assert.equal(s.advice.capped, true);
  s.confirmMove(9); // in realtà esce di più
  assert.equal(s.limits.main, undefined);
});

test('ritocco rifiutato: le pompe restano ferme, le alternative si vedono come stime', () => {
  const { s, log, fingerings } = play(setups[0], stuck, { decline: true });
  assert.deepEqual({ ...s.positions, main: 0 }, { ...log.before, main: 0 });
  assert.ok(fingerings.some((f) => f.pick));
  assert.ok(fingerings.every((f) => !f.measured));
});

test('generale crescente a fine corsa: i pistoni seguono l’intonatore', () => {
  const { s, v, log } = play(setups[0], { sharp: { main: 30 }, stops: { main: 8 }, jitter: 0 });
  assert.equal(log.statuses.main, 'stuck');
  v.positions = log.before;
  const la = centsBetween(v.frequency(4, [2]), midiToHz(57, s.a4));
  assert.ok(Math.abs(la) <= 7, `La: ${la.toFixed(1)}`);
});

test('nessuna pompa bloccata, o solo generale calante: nessun ritocco', () => {
  assert.equal(play(setups[0], { jitter: 0 }).log.retouches, 0);
  const cold = play(setups[0], { sharp: { main: -15, v1: 12, v2: 12, v3: 12, v4: 12 }, jitter: 0 });
  assert.equal(cold.log.statuses.main, 'flat');
  assert.equal(cold.log.retouches, 0);
});

// La verifica trova le pompe fuori posto: si corregge una volta sola, senza superare la corsa stimata.
for (const offset of [14, -14]) test(`ritocco con scarto ${offset} cent: rispetta la corsa e non si ripete`, () => {
  const s = new Session(setups[1]);
  const v = new VirtualInstrument(s.instrument, 442, { sharp: { main: 24, v1: 22 }, stops: { v1: 16 }, response: 0.85, jitter: 0 });
  let fixes = 0;
  for (let i = 0; i < 300 && s.phase !== 'done'; i++) {
    if (s.phase === 'measure') {
      const { partial, press, midi, slideId } = s.note;
      const off = s.stage === 'retouch' && slideId ? offset : 0;
      s.addTake(centsBetween(v.frequency(partial, press), midiToHz(midi, 442)) + off);
    } else if (s.phase === 'retouch') {
      if (s.retouch.round === 'fix') {
        fixes++;
        for (const [id, mm] of Object.entries(s.retouch.moves)) assert.ok(mm <= s.slides.find((x) => x.id === id).longPull, `${id} a ${mm} mm`);
      }
      s.acceptRetouch();
    } else if (s.advice.status !== 'move') s.nextSlide();
    else if (s.slide.id === 'v1') s.reportLimit(16);
    else s.confirmMove();
    v.positions = { ...s.positions };
  }
  assert.equal(s.phase, 'done');
  assert.equal(fixes, 1);
});
