import test from 'node:test';
import assert from 'node:assert/strict';
import { Tuner } from '../www/js/tuner.js';
import { CARD, SCALE, fits, validScale } from '../www/js/ruler.js';
import { midiToHz } from '../www/js/acoustics.js';

const DT = 2048 / 48000;
/** Suona una nota alla volta: [midi o null, cent, secondi]. Restituisce l'ultima lettura di ognuna. */
function play(tuner, notes) {
  let time = 0;
  return notes.map(([midi, cents = 0, seconds = 1]) => {
    let reading;
    for (const end = time + seconds; time < end; time += DT) {
      const frame = midi === null ? { hz: null, clarity: 0, rms: 0 } : { hz: midiToHz(midi + cents / 100, 442), clarity: 0.98, rms: 0.05 };
      reading = tuner.push({ ...frame, time });
    }
    return reading;
  });
}

test('nota e scarto, anche quando si cambia nota', () => {
  const [a, b] = play(new Tuner(442), [[58, 7], [53, -12]]);
  assert.equal(a.midi, 58);
  assert.ok(Math.abs(a.cents - 7) < 0.01 && a.live);
  assert.equal(b.midi, 53);
  assert.ok(Math.abs(b.cents + 12) < 0.01);
});

test('una nota molto stonata non salta avanti e indietro fra due nomi', () => {
  const readings = play(new Tuner(442), [[58, 30], [58, 55], [58, 48], [58, 60]]);
  assert.ok(readings.every((r) => r.midi === 58));
  assert.equal(play(new Tuner(442), [[58, 30], [58, 75]])[1].midi, 59);
});

test('la lettura resta un momento dopo la nota, poi sparisce', () => {
  const tuner = new Tuner(442);
  const [, still, gone] = play(tuner, [[58, 5], [null, 0, 1], [null, 0, 1]]);
  assert.deepEqual([still.midi, still.live], [58, false]);
  assert.equal(gone, null);
});

test('silenzio e rumore non danno una nota', () => {
  const tuner = new Tuner(442);
  assert.equal(tuner.push({ hz: null, clarity: 0, rms: 0, time: 0 }), null);
  for (let i = 1; i < 20; i++) assert.equal(tuner.push({ hz: 100, clarity: 0.6, rms: 0.1, time: i * DT }), null);
});

test('righello: la tessera sta in larghezza sui telefoni, e i valori impossibili si scartano', () => {
  assert.ok(CARD * SCALE.usual < 340);
  assert.ok(validScale(SCALE.usual) && !validScale(null) && !validScale(NaN) && !validScale(40));
  assert.ok(fits(60, 6.1, 560) && !fits(100, 6.1, 560));
});
