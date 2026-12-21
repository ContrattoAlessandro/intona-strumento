import test from 'node:test';
import assert from 'node:assert/strict';
import { Session } from '../www/js/session.js';
import { resolveInstrument } from '../www/js/instruments.js';
import { VirtualInstrument } from '../www/js/simulator.js';
import { centsBetween, midiToHz } from '../www/js/acoustics.js';
import { allConfigs, configOf, seeded } from './helpers.mjs';

function play(config, virtual) {
  const s = new Session(config);
  const v = new VirtualInstrument(resolveInstrument(config.config), config.a4, virtual);
  const log = [];
  let guard = 0;
  while (s.phase !== 'done') {
    assert.ok(++guard < 500, 'il percorso non finisce');
    if (s.phase === 'measure') {
      const hz = v.frequency(s.note.partial, s.slide.press, s.note.side);
      s.addTake(centsBetween(hz, midiToHz(s.note.midi, s.a4)));
    } else {
      log.push({ ...s.advice, moves: s.moves });
      if (s.advice.status === 'move') {
        s.confirmMove();
        v.positions = { ...s.positions };
      } else s.nextSlide();
    }
  }
  v.jitter = 0;
  return { s, v, log };
}

/** Errore vero, misurato senza variabilità e togliendo lo scostamento dell'armonico. */
function trueError(s, v, slide) {
  const midi = s.instrument.sides[slide.side].fundamental + 24 - slide.n;
  return centsBetween(v.frequency(4, slide.press, slide.side), midiToHz(midi, s.a4)) + 1;
}

const setups = [
  { config: configOf('euphonium', { build: '4c' }), a4: 442 },
  { config: configOf('tuba', { build: '4' }), a4: 442 },
  { config: configOf('tuba', { build: '3' }), a4: 440 },
  { config: configOf('euphonium', { build: '3' }), a4: 442 },
];

const s0 = ({ config }) => resolveInstrument(config).title;
for (const config of setups) {
  for (const response of [0.75, 1, 1.3]) {
    test(`${s0(config)}, risposta ${response}: tutto entro tolleranza`, () => {
      for (let seed = 1; seed <= 60; seed++) {
        const r = seeded(seed);
        const sharp = { main: 8 + 25 * r(), v2: 2 + 18 * r(), v1: 2 + 22 * r(), v3: 2 + 22 * r(), v4: 2 + 25 * r() };
        const { s, v } = play(config, { sharp, response, jitter: 2, random: r });
        for (const slide of s.slides) {
          if (s.positions[slide.id] === 0 && s.residuals[slide.id] < 0) continue; // già chiusa
          const e = trueError(s, v, slide);
          // 5 di tolleranza + margine per la variabilità del musicista e per le combinazioni
          assert.ok(Math.abs(e) <= 7.5, `seme ${seed} ${slide.id}: ${e.toFixed(1)} cent`);
        }
      }
    });
  }
}

test('strumento già intonato: nessuna pompa da muovere', () => {
  const { s, log } = play(setups[0], { sharp: { main: 0, v2: 0, v1: 0, v3: 12, v4: 0 }, jitter: 0 });
  assert.ok(log.filter((a) => a.slideId !== 'v3').every((a) => a.status === 'ok'));
  assert.equal(s.positions.main, 0);
});

test('calante a pompa chiusa: lo dice, e i pistoni seguono la generale', () => {
  const { s, log } = play(setups[0], { sharp: { main: -20, v2: 0, v1: 0, v3: 15, v4: 0 }, jitter: 0 });
  assert.equal(log[0].status, 'flat');
  assert.equal(log.find((a) => a.slideId === 'v2').status, 'ok');
  assert.ok(Object.values(s.positions).every((p) => p >= 0));
});

test('estrazione insolita segnalata', () => {
  const { log } = play(setups[0], { sharp: { main: 70 }, jitter: 0 });
  assert.equal(log[0].long, true);
});

test('due prese discordanti ne richiedono una terza; nella verifica ne basta una', () => {
  const s = new Session(setups[0]);
  s.addTake(10); assert.equal(s.noteIndex, 0);
  s.addTake(25); assert.equal(s.noteIndex, 0);
  s.addTake(12); assert.equal(s.noteIndex, 1);
  assert.equal(s.readings[0].cents, 11);
  for (const c of [11, 11, 11, 11]) s.addTake(c);
  assert.equal(s.advice.status, 'move');
  s.confirmMove();
  for (const c of [0, 0, 0]) s.addTake(c);
  assert.equal(s.advice.status, 'ok');
});

test('una sessione salvata riprende dallo stesso punto', () => {
  const s = new Session(setups[1]);
  for (const c of [20, 20, 20, 20, 20, 20]) s.addTake(c);
  const copy = Session.restore(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(copy.advice, s.advice);
  copy.confirmMove(30);
  assert.equal(copy.positions.main, 30);
});

const random = (r) => ({ main: 8 + 25 * r(), fa: 28 + 12 * r(), ...Object.fromEntries(['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'f1', 'f2', 'f3'].map((id) => [id, 4 + 14 * r()])) });

for (const config of allConfigs()) {
  test(`${resolveInstrument(config).title}: percorso completo entro tolleranza`, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const r = seeded(seed * 7);
      const { s, v } = play({ config, a4: 442 }, { sharp: random(r), response: 0.8 + 0.4 * r(), jitter: 2, random: r });
      for (const slide of s.slides) {
        if (s.positions[slide.id] === 0 && s.residuals[slide.id] < 0) continue;
        const e = trueError(s, v, slide);
        // Sugli strumenti più corti un millimetro vale già 2 o 3 cent.
        assert.ok(Math.abs(e) <= 9, `seme ${seed} ${slide.id}: ${e.toFixed(1)} cent`);
      }
    }
  });
}

test('il cannello è un tubo solo: va estratto il doppio di una pompa a due bracci', () => {
  const to = (family) => {
    const s = new Session({ config: configOf(family), a4: 442 });
    for (let i = 0; i < 6; i++) s.addTake(15);
    return s.advice.to;
  };
  assert.ok(Math.abs(to('flicorno') - 2 * to('tromba')) <= 1);
});

test('corno doppio: ordine delle pompe, e il lato Fa segue il lato Sib', () => {
  const config = configOf('corno', { key: 'doppio' });
  const { s, log } = play({ config, a4: 442 }, { sharp: { main: -15, fa: 5 }, jitter: 0 });
  assert.deepEqual(s.slides.map((x) => x.short), ['Generale', 'Fa', 'Sib 2°', 'Sib 1°', 'Sib 3°', 'Fa 2°', 'Fa 1°', 'Fa 3°']);
  assert.equal(log[0].status, 'flat');
  assert.ok(Math.abs(s.openResidual[1] - s.openResidual[0]) <= 6, 'i due lati restano accordati fra loro');
});

test('trombone: pompa bloccata, nessun ritocco e nessuna diteggiatura', () => {
  const s = new Session({ config: configOf('trombone', { key: 'basso' }), a4: 442, limits: { main: 4 } });
  for (let i = 0; s.phase !== 'done' && i < 200; i++) {
    if (s.phase === 'measure') s.addTake(20);
    else if (s.advice.status === 'move') s.confirmMove();
    else s.nextSlide();
  }
  assert.equal(s.phase, 'done');
  assert.equal(s.blocked.main, 'stuck');
  assert.equal(s.retouch, null);
  assert.deepEqual(s.summary().combinations, []);
});

test('misure discordanti: ripresa della stessa nota senza perdere le precedenti', () => {
  for (const third of [36, 7]) {
    const s = new Session(setups[0]);
    for (const c of [4, 5, 0, 14, third]) s.addTake(c);
    assert.equal(s.phase, 'retry');
    assert.equal(s.advice, null);
    assert.deepEqual(s.takes, []);
    const resumed = Session.restore(JSON.parse(JSON.stringify(s)));
    resumed.retryNote();
    assert.equal(resumed.noteIndex, 1);
    for (const c of [NaN, Infinity, 5, 7]) resumed.addTake(c);
    assert.deepEqual(resumed.readings.map(r => r.cents), [4.5, 6]);
  }
});

test('la pompa generale recupera la lunghezza mancante, per tutto il catalogo', () => {
  for (const config of allConfigs()) {
    const s = new Session({ config, a4: 440 });
    const targetHz = 440 * Math.pow(Math.pow(2, 1 / 12), s.instrument.fundamentalMidi - 69);
    for (const ratio of [1.01, 1.04]) {
      const currentHz = targetHz * ratio;
      const expected = Math.round(173500 * (1 / targetHz - 1 / currentHz) / s.slide.legs);
      s.readings = s.notes.map(note => ({ ...note, cents: 1200 * Math.log(ratio) / Math.LN2 }));
      assert.equal(s.judge().to, expected, s.instrument.title);
    }
  }
});
