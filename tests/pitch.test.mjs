import test from 'node:test';
import assert from 'node:assert/strict';
import { detectPitch } from '../www/js/pitch.js';
import { centsBetween } from '../www/js/acoustics.js';
import { seeded, tone } from './helpers.mjs';

const cases = {
  'suono pieno': {},
  'fondamentale assente': { amps: [0, 0.6, 0.8, 0.7, 0.5, 0.3] },
  'con rumore': { noise: 0.04 },
  'quasi sinusoidale': { amps: [1, 0.05] },
};

for (const rate of [44100, 48000]) {
  for (const [name, options] of Object.entries(cases)) {
    test(`altezza entro 1 cent: ${name}, ${rate} Hz`, () => {
      let worst = 0;
      for (let hz = 40; hz <= 400; hz *= 1.037) {
        const r = detectPitch(tone(hz, { rate, ...options }), rate);
        assert.ok(r.hz, `nessuna altezza a ${hz.toFixed(1)} Hz`);
        worst = Math.max(worst, Math.abs(centsBetween(r.hz, hz)));
      }
      assert.ok(worst < 1, `errore massimo ${worst.toFixed(2)} cent`);
    });
  }
}

test('silenzio e rumore puro non danno una nota affidabile', () => {
  assert.equal(detectPitch(new Float32Array(8160), 48000).hz, null);
  const r = detectPitch(tone(100, { amps: [0], noise: 0.1 }), 48000);
  assert.ok(r.hz === null || r.clarity < 0.85);
});

for (const [name, options] of Object.entries(cases)) {
  test(`note acute, da 400 a 1500 Hz: ${name}`, () => {
    for (let hz = 400; hz <= 1500; hz *= 1.037) {
      const r = detectPitch(tone(hz, options), 48000, true);
      assert.ok(r.hz && Math.abs(centsBetween(r.hz, hz)) < 1, `${hz.toFixed(0)} Hz: ${r.hz}`);
    }
  });
}

// --- Quando si sa quale nota deve arrivare ---

const notes = [58.5, 87.6, 117.1, 175.4, 234.1, 350];
const heard = (samples, hz) => {
  const r = detectPitch(samples, 48000, false, hz);
  return r.hz !== null && Math.abs(centsBetween(r.hz, hz)) < 65;
};
/** Timbro di un ottone gravi compresi, come lo sente un telefono. odd: quanto restano le armoniche dispari. */
const brass = (hz, odd = 1) => Array.from({ length: Math.floor(5000 / hz) }, (_, k) => {
  const f = hz * (k + 1);
  return Math.exp(-(Math.log(f / 350) ** 2) / 1.6) * (f / 250) ** 2 / (1 + (f / 250) ** 2) * (k % 2 ? 1 : odd);
});
const loudness = (samples) => Math.sqrt(samples.reduce((t, v) => t + v * v, 0) / samples.length);

test('un altro strumento in sala non nasconde la nota giusta', () => {
  for (const interval of [1.4983, 1.2599, 0.6674, 1.0595]) {
    for (const hz of notes) {
      const mine = tone(hz, { amps: brass(hz), random: seeded(3) });
      const other = tone(hz * interval, { amps: brass(hz * interval), random: seeded(4) });
      const level = (0.32 * loudness(mine)) / loudness(other); // 10 dB più piano
      assert.ok(heard(mine.map((v, i) => v + level * other[i]), hz), `${hz} Hz con un altro a ${(hz * interval).toFixed(0)} Hz`);
    }
  }
});

test('armoniche dispari quasi assenti: non è un’ottava sopra', () => {
  for (const hz of notes) assert.ok(heard(tone(hz, { amps: brass(hz, 0.2) }), hz), `${hz} Hz`);
});

test('una nota sbagliata resta sbagliata anche se se ne aspettava un’altra', () => {
  for (const hz of notes) {
    for (const played of [hz * 2, hz / 2, hz / 1.4983, hz * 1.4983, hz * 1.3348]) {
      if (played > 30) assert.ok(!heard(tone(played, { amps: brass(played) }), hz), `attesa ${hz}, suonata ${played.toFixed(0)}`);
    }
  }
});
