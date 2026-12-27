// Il percorso completo su strumenti calcolati con l'acustica dei tubi (horn.mjs), che non usano le formule dell'app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Session } from '../www/js/session.js';
import { normalFingering } from '../www/js/fingerings.js';
import { HORNS, Horn } from './horn.mjs';
import { configOf, seeded, variant, walk } from './helpers.mjs';

const A4 = 440;
const cents = (a, b) => 1200 * Math.log2(a / b);

/** Suona tutto il percorso con uno strumento che si scalda di `warming` cent e restituisce gli scarti veri di tutte le note. */
function tune(config, shape, seed, warming) {
  const instrument = variant(config.family, config);
  const random = seeded(seed * 101);
  const scale = 2 ** ((34 - instrument.fundamentalMidi) / 12);
  // Le pompe andranno estratte di 18-28 mm (generale) e 2-8 mm (pistoni), in proporzione alla taglia.
  const closed = Object.fromEntries(instrument.slides.map((s) => [s.id, scale * (s.id === 'main' ? 18 + 10 * random() : 2 + 6 * random())]));
  const horn = new Horn(instrument, { shape, closed, a4: A4 });
  let seconds = 0;
  const heat = () => warming * (1 - Math.exp(-seconds / 400));
  const real = (midi, press) => cents(horn.frequency(midi, press), horn.pitch(midi)) + heat();
  const session = new Session({ config, a4: A4 });
  walk(session, ({ midi, press }) => {
    seconds += 6;
    return real(midi, press) + (random() + random() - 1) * 4;
  }, {
    moved(s) {
      if (s.phase !== 'measure') seconds += 40;
      horn.positions = s.positions;
    },
  });
  const [low, high] = instrument.range;
  const errors = [];
  for (let midi = low; midi <= high; midi++) {
    const { partial, press } = normalFingering(instrument, midi);
    // Il 5° armonico è calante per natura; con l'anello 1+3 e 1+2+3 si correggono suonando.
    if (partial === 5 || (instrument.live === 'anello' && press.includes(1) && press.includes(3))) continue;
    errors.push(real(midi, press));
  }
  return errors;
}

// [strumento, scarto medio massimo in cent, quota massima di note oltre 10 cent]
const cases = [
  ['euphonium', { build: '4c' }, 5, 0.03],
  ['baritono', { build: '3c' }, 5.5, 0.06],
  ['tromba', {}, 6.5, 0.13],
  ['tuba', { build: '4' }, 10, 0.17], // 2+4 resta crescente
  ['tuba', { build: '3' }, 12, 0.24], // 1+2+3 resta crescente
];

for (const [family, choice, rms, far] of cases) {
  for (const warming of [0, 10]) {
    test(`${variant(family, choice).title}, strumento acustico che sale di ${warming} cent`, () => {
      const errors = [];
      for (let shape = 0; shape < HORNS; shape++) for (let seed = 1; seed <= 4; seed++) errors.push(...tune(configOf(family, choice), shape, seed, warming));
      const spread = Math.sqrt(errors.reduce((t, e) => t + e * e, 0) / errors.length);
      const out = errors.filter((e) => Math.abs(e) > 10).length / errors.length;
      const found = `scarto medio ${spread.toFixed(1)} cent, oltre 10 cent ${(100 * out).toFixed(0)}% delle note`;
      assert.ok(spread <= rms && out <= far, found);
    });
  }
}

test('lo strumento acustico è credibile: armonici allineati e pompa che risponde come la formula', () => {
  const instrument = variant('euphonium', { build: '4c' });
  for (let shape = 0; shape < HORNS; shape++) {
    const horn = new Horn(instrument, { shape });
    for (const midi of [46, 53, 58, 65]) {
      const before = cents(horn.frequency(midi, []), horn.pitch(midi));
      assert.ok(Math.abs(before) < 8, `canneggio ${shape}, nota ${midi}: ${before.toFixed(1)}`);
      horn.positions = { main: 10 };
      const drop = before - cents(horn.frequency(midi, []), horn.pitch(midi));
      assert.ok(Math.abs(drop - 11.6) < 1.6, `10 mm valgono ${drop.toFixed(1)} cent`);
      horn.positions = {};
    }
  }
});
