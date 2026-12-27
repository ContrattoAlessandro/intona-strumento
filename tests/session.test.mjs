import test from 'node:test';
import assert from 'node:assert/strict';
import { Session } from '../www/js/session.js';
import { resolveInstrument } from '../www/js/instruments.js';
import { VirtualInstrument } from '../www/js/simulator.js';
import { centsBetween, midiToHz } from '../www/js/acoustics.js';
import { pressError } from '../www/js/fingerings.js';
import { allConfigs, configOf, seeded, walk } from './helpers.mjs';

/** Percorso completo con lo strumento virtuale. Ogni nota dura 6 secondi e ogni lettura del consiglio 40. */
function play(options, virtual, steps) {
  const s = new Session(options);
  const v = new VirtualInstrument(resolveInstrument(options.config), options.a4, virtual);
  v.positions = { ...s.positions };
  const hear = ({ partial, press, side, midi }) => {
    v.minutes += 0.1;
    return centsBetween(v.frequency(partial, press, side), midiToHz(midi, s.a4));
  };
  const log = walk(s, hear, {
    moved() {
      if (s.phase !== 'measure') v.minutes += 0.7;
      v.positions = { ...s.positions };
    },
    ...steps,
  });
  v.jitter = 0;
  return { s, v, log };
}

/** Scarto vero di una pompa, senza variabilità: la generale rispetto al La, i pistoni rispetto al suono a vuoto e al bersaglio. */
function trueError(s, v, slide) {
  const at = (n, press) => {
    const midi = s.instrument.sides[slide.side].fundamental + 24 - n;
    return centsBetween(v.frequency(4, press, slide.side), midiToHz(midi, s.a4)) + 1; // il 4° armonico simulato è calante di 1
  };
  if (slide.id === 'main') return at(0, []);
  if (slide.valve === null) return at(0, []) - centsBetween(v.frequency(4, [], 0), midiToHz(s.instrument.fundamentalMidi + 24, s.a4)) - 1;
  return at(slide.n, slide.press) - at(0, []) - s.targetFor(slide);
}
const alreadyClosed = (s, slide) => s.positions[slide.id] === 0 && s.residuals[slide.id] < 0;

const setups = [
  { config: configOf('euphonium', { build: '4c' }), a4: 442 },
  { config: configOf('tuba', { build: '4' }), a4: 442 },
  { config: configOf('tuba', { build: '3' }), a4: 440 },
  { config: configOf('euphonium', { build: '3' }), a4: 442 },
];

const title = ({ config }) => resolveInstrument(config).title;
for (const config of setups) {
  for (const response of [0.75, 1, 1.3]) {
    test(`${title(config)}, risposta ${response}: tutto entro tolleranza`, () => {
      for (let seed = 1; seed <= 60; seed++) {
        const r = seeded(seed);
        const sharp = { main: 8 + 25 * r(), v2: 2 + 18 * r(), v1: 2 + 22 * r(), v3: 2 + 22 * r(), v4: 2 + 25 * r() };
        const { s, v } = play(config, { sharp, response, jitter: 2, random: r });
        for (const slide of s.slides) {
          if (alreadyClosed(s, slide)) continue;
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
        if (alreadyClosed(s, slide)) continue;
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
  walk(s, () => 20);
  assert.equal(s.blocked.main, 'stuck');
  assert.equal(s.retouch, null);
  assert.deepEqual(s.targets, {});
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

// --- Lo strumento che si scalda ---

const average = (list) => list.reduce((a, b) => a + b, 0) / list.length;

for (const config of setups.slice(0, 3)) {
  test(`${title(config)}, si scalda di 12 cent: pompe giuste rispetto al suono a vuoto, generale giusta alla fine`, () => {
    const valves = [];
    const mains = [];
    for (let seed = 1; seed <= 60; seed++) {
      const r = seeded(seed * 13);
      const sharp = { main: 15 + 15 * r(), v2: 5 + 10 * r(), v1: 5 + 12 * r(), v3: 5 + 12 * r(), v4: 5 + 12 * r() };
      const { s, v } = play(config, { sharp, response: 0.85 + 0.3 * r(), jitter: 3, drift: 12, random: r });
      for (const slide of s.slides) (slide.id === 'main' ? mains : valves).push(trueError(s, v, slide));
    }
    // Senza nota di controllo i pistoni restavano calanti di 6 cent e la generale crescente di 7.
    // Una sola presa conta per il 60%: insegue lo strumento con un cent di ritardo, ma filtra gli errori di chi suona.
    assert.ok(Math.abs(average(valves)) < 1.5, `pistoni ${average(valves).toFixed(1)}`);
    assert.ok(Math.abs(average(mains)) < 1.5, `generale ${average(mains).toFixed(1)}`);
    assert.ok(valves.filter((e) => Math.abs(e) > 7).length < valves.length * 0.03);
    assert.ok(mains.every((e) => Math.abs(e) < 6), `generale fino a ${Math.max(...mains.map(Math.abs)).toFixed(1)}`);
  });
}

/** Una sessione con la generale già a posto, ferma sulla nota di controllo del 2° pistone. */
function atControl() {
  const s = new Session(setups[0]);
  for (let i = 0; i < 6; i++) s.addTake(0);
  s.nextSlide();
  return s;
}

test('la nota di controllo si suona a vuoto una volta sola, poi vengono le note della pompa', () => {
  const s = atControl();
  assert.equal(s.control, true);
  assert.deepEqual([s.note.midi, s.note.press, s.notes.length], [58, [], 3]);
  s.addTake(5);
  assert.equal(s.control, false);
  assert.deepEqual([s.note.press, s.notes.length, s.noteIndex], [[2], 2, 0]);
  assert.ok(Math.abs(s.openResidual[0] - 3) < 1e-9, 'una sola presa conta per il 60%');
  assert.ok(Math.abs(s.drift - 3) < 1e-9);
});

test('una nota di controllo molto diversa va ripetuta: vale la media, o la più vicina se discordano', () => {
  const agree = atControl();
  agree.addTake(14);
  assert.equal(agree.control, true);
  agree.addTake(12);
  assert.ok(Math.abs(agree.openResidual[0] - 0.6 * 13) < 1e-9);
  const outlier = atControl();
  outlier.addTake(20);
  outlier.addTake(2);
  assert.ok(Math.abs(outlier.openResidual[0] - 0.6 * 2) < 1e-9);
});

test('dopo una pausa lunga si riparte dalla nota di controllo, dopo una breve no', () => {
  const s = atControl();
  for (const c of [0, 10, 10]) s.addTake(c);
  assert.equal(s.noteIndex, 1);
  s.resume(60 * 1000);
  assert.deepEqual([s.noteIndex, s.control], [1, false]);
  s.resume(10 * 60 * 1000);
  assert.deepEqual([s.noteIndex, s.control, s.readings.length], [0, true, 0]);
  const main = new Session(setups[0]);
  main.addTake(3);
  main.resume(10 * 60 * 1000);
  assert.equal(main.control, false, 'la generale si misura già a vuoto');
});

// --- La pompa non è dove si crede ---

test('pompa rimasta ferma: chiede conferma e ricalcola senza far risuonare le note', () => {
  const s = new Session(setups[0]);
  const v = new VirtualInstrument(s.instrument, 442, { sharp: { main: 25 }, jitter: 0 });
  const hear = () => {
    const { partial, press, midi } = s.note;
    s.addTake(centsBetween(v.frequency(partial, press), midiToHz(midi, 442)));
  };
  while (s.phase === 'measure') hear();
  const { to } = s.advice;
  s.confirmMove(); // l'utente dice di averla messa a `to`, ma è rimasta chiusa
  while (s.phase === 'measure') hear();
  assert.equal(s.advice.status, 'doubt');
  assert.ok(s.advice.expected > 20 && Math.abs(s.advice.observed) < 2);
  assert.deepEqual(s.response, {}, 'non si impara nulla da uno spostamento sbagliato');

  const wrong = Session.restore(JSON.parse(JSON.stringify(s)));
  wrong.settleDoubt(0);
  assert.deepEqual([wrong.advice.status, wrong.positions.main, wrong.advice.to], ['move', 0, to]);

  s.settleDoubt(); // "è davvero lì": ci si fida, con prudenza
  assert.equal(s.advice.status, 'move');
  assert.ok(s.advice.to > to && s.response.main >= 0.6);
});

test('spostamenti piccoli e risposte insolite ma credibili non fanno nascere dubbi', () => {
  for (const response of [0.6, 0.8, 1.3, 1.6]) {
    for (let seed = 1; seed <= 30; seed++) {
      const r = seeded(seed);
      const { log } = play(setups[0], { response, jitter: 3, random: r });
      assert.ok(log.every((a) => a.status !== 'doubt'), `risposta ${response}, seme ${seed}`);
    }
  }
});

// --- Ultimo tocco, ritocco prima delle prove, note della mappa ---

test('alla fine si ripassa dalla generale; con una sola pompa non serve', () => {
  const { log } = play(setups[0], { drift: 12, jitter: 0 });
  assert.deepEqual(log.at(-1).stage, 'final');
  assert.ok(log.some((a) => a.stage === 'final' && a.status === 'move' && a.to > a.from));
  const { log: solo } = play({ config: configOf('trombone', { build: 'solo' }), a4: 442 }, { jitter: 0 });
  assert.ok(solo.every((a) => a.stage === 'slides'));
});

test('ritocco prima delle prove: parte dalle misure salvate e muove solo la generale', () => {
  const first = play(setups[0], { jitter: 0 });
  const last = first.s.summary();
  const { s, v, log } = play({ ...setups[0], start: last, only: 'final' }, { jitter: 0, sharp: { main: 24 + 12 } }); // oggi fa più caldo
  assert.ok(log.length <= 3 && log.every((a) => a.slideId === 'main'));
  assert.ok(s.positions.main > last.positions.main);
  assert.ok(Math.abs(trueError(s, v, s.slides[0])) <= 4);
  const { main, ...rest } = s.positions;
  assert.deepEqual(rest, Object.fromEntries(Object.entries(last.positions).filter(([id]) => id !== 'main')));
  assert.deepEqual(Object.keys(s.summary()).sort(), ['a4', 'openResidual', 'positions', 'report', 'residuals', 'response']);
});

test('intonazione completa a partire dalle ultime misure', () => {
  const last = play(setups[0], { jitter: 0 }).s.summary();
  const { log } = play({ ...setups[0], start: last }, { jitter: 0 });
  assert.ok(log.every((a) => a.status === 'ok'), log.map((a) => `${a.slideId} ${a.status}`).join(', '));
});

test('note acute della mappa: si misurano gli armonici mancanti, e si possono saltare', () => {
  const last = play(setups[0], { jitter: 0 }).s.summary();
  const s = new Session({ ...setups[0], start: last, only: 'extra' });
  assert.deepEqual(s.notes.map((n) => [n.partial, n.midi]), [[4, 58], [5, 62], [6, 65]]);
  s.addTake(9 + last.tendency[0][4]); // oggi lo strumento è crescente di 9
  s.skipNote();
  s.addTake(9 + 17);
  assert.equal(s.phase, 'done');
  assert.equal(s.summary().tendency[0][5], undefined);
  assert.ok(Math.abs(s.summary().tendency[0][6] - 17) < 1e-9);
});

// --- Compromesso e scheda della prova ---

test('il compromesso avvicina 1+2 senza portare fuori tolleranza i pistoni singoli', () => {
  const { s } = play(setups[0], { sharp: { v1: 15, v2: 12 }, jitter: 0 });
  const { model } = s.summary();
  assert.deepEqual(s.targets, { v2: -3, v1: -4 });
  assert.ok(pressError(model, [1, 2]) < 7, `1+2 a ${pressError(model, [1, 2]).toFixed(1)}`);
  for (const press of [[1], [2]]) assert.ok(Math.abs(pressError(model, press)) < 6);
});

test('scheda della prova: una riga per nota, prima e dopo lo spostamento', () => {
  const { s } = play(setups[0], { sharp: { main: 25 }, jitter: 0 });
  const rows = s.report.filter((r) => r.stage === 'slides' && r.slide === 'main');
  assert.deepEqual(rows.map((r) => r.midi), [58, 53, 46]);
  for (const r of rows) {
    assert.equal(r.start, 0);
    assert.equal(r.advised, r.end);
    assert.ok(r.before > 15 && Math.abs(r.after) < 10);
  }
  assert.ok(s.report.some((r) => r.stage === 'final'));
});
