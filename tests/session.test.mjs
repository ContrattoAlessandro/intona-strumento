import test from 'node:test';
import assert from 'node:assert/strict';
import { Session } from '../www/js/session.js';
import { INSTRUMENTS } from '../www/js/instruments.js';
import { VirtualInstrument } from '../www/js/simulator.js';
import { centsBetween, midiToHz } from '../www/js/acoustics.js';
import { seeded } from './helpers.mjs';

function play(config, virtual) {
  const s = new Session(config);
  const v = new VirtualInstrument(INSTRUMENTS[config.instrumentId], config.a4, virtual);
  const log = [];
  let guard = 0;
  while (s.phase !== 'done') {
    assert.ok(++guard < 500, 'il percorso non finisce');
    if (s.phase === 'measure') {
      const hz = v.frequency(s.note.partial, s.slide.press);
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
  const midi = INSTRUMENTS[s.instrumentId].fundamentalMidi + 24 - slide.n;
  return centsBetween(v.frequency(4, slide.press), midiToHz(midi, s.a4)) + 1;
}

const setups = [
  { instrumentId: 'euphonium', valves: 4, a4: 442 },
  { instrumentId: 'tuba', valves: 4, a4: 442 },
  { instrumentId: 'tuba', valves: 3, a4: 440 },
  { instrumentId: 'euphonium', valves: 3, a4: 442 },
];

for (const config of setups) {
  for (const response of [0.75, 1, 1.3]) {
    test(`${config.instrumentId} a ${config.valves} pistoni, risposta ${response}: tutto entro tolleranza`, () => {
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
