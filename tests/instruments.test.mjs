import test from 'node:test';
import assert from 'node:assert/strict';
import {
  configFromId, controlNote, naturalOffset, noteInfo, optionsFor, resolveInstrument, variantId,
} from '../www/js/instruments.js';
import { allConfigs, configOf, variant } from './helpers.mjs';

test('il catalogo è completo e ogni variante ha un nome e un identificativo propri', () => {
  const configs = allConfigs();
  const all = configs.map(resolveInstrument);
  assert.equal(new Set(all.map((i) => i.id)).size, all.length);
  assert.equal(new Set(all.map((i) => i.title)).size, all.length);
  for (const i of all) {
    assert.equal(i.id, variantId(configFromId(i.id)));
    assert.equal(new Set(i.slides.map((s) => s.id)).size, i.slides.length);
    for (const s of i.slides) assert.ok(s.longPull >= 4 && s.hint !== '', `${i.title} ${s.id} ${s.longPull}`);
    assert.ok(i.reading);
  }
});

test('ogni pompa ha un indizio per riconoscerla, tranne quinta e sesta e le ritorte', () => {
  for (const i of allConfigs().map(resolveInstrument)) {
    for (const s of i.slides) assert.ok(i.coulisse && s.valve ? true : s.valve > 4 || s.hint?.endsWith('.'), `${i.title} ${s.id}`);
  }
  assert.match(variant('tuba', { build: '4', action: 'cilindri' }).slides[1].hint, /cilindri/);
});

test('nota di controllo: la più importante fra quelle a vuoto', () => {
  assert.deepEqual([controlNote(variant('euphonium')).midi, controlNote(variant('euphonium')).press], [58, []]);
  const corno = variant('corno', { key: 'doppio' });
  assert.equal(controlNote(corno, 0).midi, 58);
  assert.equal(controlNote(corno, 1).midi, 60);
});

test('scarto naturale degli armonici', () => {
  const near = (partial, cents) => assert.ok(Math.abs(naturalOffset(partial) - cents) < 0.05, `${partial}: ${naturalOffset(partial)}`);
  near(2, 0); near(3, 1.96); near(5, -13.69); near(8, 0); near(9, 3.91);
});

test('le scelte impossibili si correggono', () => {
  assert.equal(optionsFor({ family: 'tuba', key: 'sib', build: '6' }).config.build, '4');
  assert.equal(optionsFor({ family: 'tuba', key: 'sib', build: '4c', action: 'cilindri' }).config.action, 'pistoni');
  assert.equal(optionsFor({ family: 'tromba', key: 'psib', build: '3' }).config.build, '4');
  assert.equal(configFromId('arpa-do-1-corde'), null);
});

test('il Do scritto suona come deve', () => {
  const sounding = (family, choice) => {
    const { reading } = variant(family, { reading: 'scritte', ...choice });
    const real = noteInfo(60 - reading.shift);
    assert.equal(noteInfo(60 - reading.shift, reading).name, 'Do');
    return real.name + real.octave;
  };
  assert.equal(sounding('tromba'), 'Sib3');
  assert.equal(sounding('tromba', { key: 'mib' }), 'Mib4');
  assert.equal(sounding('tromba', { key: 'psib' }), 'Sib4');
  assert.equal(sounding('contralto'), 'Mib3');
  assert.equal(sounding('corno'), 'Fa3');
  assert.equal(sounding('corno', { key: 'sib' }), 'Fa3');
  assert.equal(sounding('euphonium'), 'Sib2');
  assert.equal(sounding('tuba'), 'Sib1');
  assert.equal(sounding('tuba', { key: 'mib' }), 'Mib2');
});

test('lettura predefinita', () => {
  for (const f of ['tromba', 'cornetta', 'flicorno', 'contralto', 'corno']) assert.equal(configOf(f).reading, 'scritte');
  for (const f of ['trombone', 'baritono', 'euphonium', 'tuba', 'sousafono']) {
    assert.equal(configOf(f).reading, 'reali');
    assert.equal(variant(f).reading.clef, 'basso');
  }
});

test('Fa# quando si legge in Do, Solb altrimenti', () => {
  assert.equal(noteInfo(64, variant('tromba').reading).name, 'Fa#');
  assert.equal(noteInfo(54).name, 'Solb');
  assert.equal(noteInfo(66, { sharp: true }).diatonic, noteInfo(65).diatonic);
});
