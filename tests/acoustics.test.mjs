import test from 'node:test';
import assert from 'node:assert/strict';
import { centsForPull, learnResponse, openLength, pullForCents } from '../www/js/acoustics.js';
import { noteInfo, targetNotes } from '../www/js/instruments.js';
import { variant } from './helpers.mjs';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} invece di ${b}`);

test('lunghezza dello strumento', () => {
  near(openLength(34, 442), 2965, 15);
  near(openLength(22, 442), 5930, 30);
});

test('millimetri per 10 cent, come nella tabella del piano', () => {
  const expected = { euphonium: [8.6, 9.1, 9.6, 10.8, 11.5], tuba: [17.2, 18.2, 19.3, 21.6, 22.9] };
  for (const [id, values] of Object.entries(expected)) {
    const L = openLength(variant(id).fundamentalMidi, 442);
    variant(id).slides.forEach((s, i) => near(pullForCents(L, s.n, 10), values[i], 0.1, `${id} ${s.id}`));
  }
});

test('cent -> mm -> cent torna al punto di partenza', () => {
  for (const c of [-20, -3, 0, 7, 45]) near(centsForPull(3000, 4, pullForCents(3000, 4, c)), c, 1e-9);
});

test('note da suonare', () => {
  const names = (id) => variant(id).slides.map((s) => targetNotes(variant(id), s)
    .map((n) => noteInfo(n.midi)).map((n) => n.name + n.octave).sort().join(' '));
  assert.deepEqual(names('euphonium'), ['Fa3 Sib2 Sib3', 'La3 Mi3', 'Lab3 Mib3', 'Reb3 Solb3', 'Do3 Fa3']);
  assert.deepEqual(names('tuba'), ['Fa2 Sib1 Sib2', 'La2 Mi2', 'Lab2 Mib2', 'Reb2 Solb2', 'Do2 Fa2']);
});

test('risposta della pompa: prudente e limitata', () => {
  assert.equal(learnResponse(2, 9), 1);
  assert.ok(learnResponse(30, 300) <= 1.6);
  assert.ok(learnResponse(30, -10) >= 0.6);
  near(learnResponse(20, 16), 0.84, 0.01);
});

test('il consiglio evita alternative peggiori, anche quando sono calanti', async () => {
  const { liveTip } = await import('../www/js/texts.js');
  const combo = { press: [1, 3], cents: 18, instead: [4] };
  const tip = insteadCents => liveTip(variant('euphonium'), 440, { ...combo, insteadCents }, 5);
  assert.doesNotMatch(tip(-24), /Prova 4/);
  assert.doesNotMatch(tip(22), /Prova 4/);
  assert.match(tip(-2), /Prova 4/);
});
