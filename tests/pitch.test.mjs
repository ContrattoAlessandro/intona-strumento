import test from 'node:test';
import assert from 'node:assert/strict';
import { detectPitch } from '../www/js/pitch.js';
import { centsBetween } from '../www/js/acoustics.js';
import { tone } from './helpers.mjs';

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
