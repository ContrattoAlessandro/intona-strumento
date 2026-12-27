import test from 'node:test';
import assert from 'node:assert/strict';
import { NoteTracker } from '../www/js/tracker.js';
import { midiToHz } from '../www/js/acoustics.js';

const DT = 2048 / 48000;
const run = (tracker, seconds, centsAt, from = 0) => {
  const seen = [];
  for (let t = 0; t < seconds; t += DT) {
    const c = centsAt(t);
    const frame = c === null
      ? { hz: null, clarity: 0, rms: 0 }
      : { hz: midiToHz(58, 442) * 2 ** (c / 1200), clarity: 0.97, rms: 0.05 };
    const r = tracker.push({ ...frame, time: from + t });
    seen.push(r.state);
    if (r.state === 'done') return { ...r, seen, at: t };
  }
  return { state: seen.at(-1), seen };
};
const make = (o) => new NoteTracker({ midi: 58, a4: 442, ...o });

test('nota ferma: scarta l’attacco e misura', () => {
  const r = run(make(), 4, (t) => (t < 0.3 ? -40 : 12));
  assert.equal(r.state, 'done');
  assert.ok(Math.abs(r.cents - 12) < 0.1);
  assert.ok(r.at > 2.3 && r.at < 2.8);
});

test('il vibrato è accettato', () => {
  const r = run(make(), 5, (t) => 8 + 12 * Math.sin(2 * Math.PI * 5 * t));
  assert.equal(r.state, 'done');
  assert.ok(Math.abs(r.cents - 8) < 3);
});

test('una nota che scivola non viene misurata', () => {
  const r = run(make(), 5, (t) => -30 + 15 * t);
  assert.equal(r.state, 'unstable');
});

test('nota sbagliata riconosciuta, poi si riparte con quella giusta', () => {
  const tr = make();
  const w = run(tr, 1, () => -500);
  assert.equal(w.state, 'wrong');
  assert.equal(tr.push({ hz: midiToHz(53, 442), clarity: 1, rms: 0.1, time: 1 }).midi, 53);
  assert.equal(run(tr, 4, () => 5, 1.1).state, 'done');
});

test('un respiro azzera la tenuta', () => {
  const r = run(make(), 3.5, (t) => (t > 1.5 && t < 2 ? null : 5));
  assert.notEqual(r.state, 'done');
});

test('tra due prese la nota deve finire', () => {
  const tr = make({ needRelease: true });
  assert.equal(run(tr, 4, () => 5).state, 'release');
  run(tr, 0.5, () => null, 4);
  assert.equal(run(tr, 4, () => 5, 4.6).state, 'done');
});

test('la tenuta non si completa sul silenzio o su una nota errata', () => {
  for (const end of [null, 100, Infinity]) {
    const r = run(make(), 2.6, t => t < 2.43 ? 0 : end);
    assert.notEqual(r.state, 'done');
  }
});

test('un’interruzione dei campioni non vale come tenuta', () => {
  const tracker = make();
  run(tracker, 1.8, () => 0);
  assert.notEqual(run(tracker, 1.2, () => 0, 2.2).state, 'done');
});

test('in una sala che risuona la nota è finita quando cala di 12 dB', () => {
  const tail = (level) => {
    const tracker = make({ needRelease: true, level });
    for (let t = 0; t < 0.6; t += DT) tracker.push({ hz: midiToHz(58, 442), clarity: 0.97, rms: 0.01, time: t });
    return tracker.needRelease;
  };
  assert.equal(tail(0.1), false, 'coda del riverbero');
  assert.equal(tail(0.02), true, 'la nota continua, solo più piano');
});

test('la presa dice quanto era forte, il rumore non è silenzio', () => {
  assert.ok(Math.abs(run(make(), 4, () => 0).level - 0.05) < 1e-9);
  const tracker = make();
  assert.equal(tracker.push({ hz: null, clarity: 0.3, rms: 0.02, time: 0 }).noisy, true);
  assert.equal(tracker.push({ hz: null, clarity: 0.3, rms: 0.002, time: 0.1 }).noisy, false);
});
