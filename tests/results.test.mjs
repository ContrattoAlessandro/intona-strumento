import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SHEET, conditions, missingNotes, testSheet } from '../www/js/results.js';
import { mapIndex, mapX, MAP } from '../www/js/drawings.js';
import { variant } from './helpers.mjs';

test('se cambiano le condizioni: più caldo o La più basso, più tubo', () => {
  const euphonium = variant('euphonium');
  const { mm, tunings } = conditions(euphonium, { a4: 442, positions: { main: 21 }, response: { main: 1 } });
  assert.equal(mm, 9); // 10 cent su 2965 mm: 8,6 mm per braccio
  assert.deepEqual(tunings, [{ a4: 440, mm: 28 }, { a4: 441, mm: 24 }, { a4: 443, mm: 18 }]);
  // Una pompa che agisce la metà va mossa del doppio.
  assert.equal(conditions(euphonium, { a4: 442, positions: { main: 21 }, response: { main: 0.5 } }).mm, 17);
  assert.equal(conditions(variant('flicorno'), { a4: 442, positions: { main: 5 } }).mm, 9); // il cannello ha un braccio solo
});

test('la scheda delle prove ha le colonne del file e una riga per nota', () => {
  const [header] = readFileSync(new URL('../prove-ottoni.csv', import.meta.url), 'utf8').split(/\r?\n/);
  assert.equal(SHEET, header);
  const report = [
    { stage: 'slides', slide: 'main', midi: 58, press: [], start: 0, advised: 21, end: 20, before: 12.34, after: -0.5 },
    { stage: 'final', slide: 'main', midi: 58, press: [], start: 20, advised: null, end: 20, before: 1, after: null },
    { stage: 'slides', slide: 'v3', midi: 49, press: [2, 3], start: 0, advised: 4, end: 4, before: 9, after: 2 },
  ];
  const [, ...rows] = testSheet(variant('euphonium'), { report, a4: 442, date: Date.UTC(2026, 11, 27, 12) }).split('\n').map((r) => r.split(';'));
  assert.deepEqual(rows.map((r) => r.length), [24, 24, 24]);
  assert.deepEqual(rows[0], ['2026-12-27', '', 'Euphonium', '', 'Sib', '4 pistoni', 'sì', '', '', '442', '', '', 'Generale', 'Sib3', '0', '1', '0', '21', '20', '12,3', '', '-0,5', '', '']);
  assert.deepEqual([rows[1][12], rows[1][17], rows[1][21]], ['Generale (ultimo tocco)', '20', '']);
  assert.deepEqual([rows[2][12], rows[2][13], rows[2][14]], ['3°', 'Reb3', '2+3']);
});

test('note che mancano alla mappa', () => {
  const heard = { tendency: [{ 2: 0, 3: 1, 4: -1 }] };
  assert.deepEqual(missingNotes(variant('euphonium'), heard).map((n) => n.midi), [62, 65]);
  assert.deepEqual(missingNotes(variant('euphonium'), { tendency: [{ 2: 0, 3: 1, 4: -1, 5: -9, 6: 7 }] }), []);
  assert.deepEqual(missingNotes(variant('trombone'), heard), []);
});

test('il dito sulla mappa sceglie la nota più vicina', () => {
  for (const count of [23, 26, 31]) {
    for (let i = 0; i < count; i++) assert.equal(mapIndex(mapX(i, count) / MAP.width, count), i);
    assert.deepEqual([mapIndex(-0.2, count), mapIndex(1.3, count)], [0, count - 1]);
  }
});
