import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSaved, setupFor } from '../www/js/storage.js';
import { Session } from '../www/js/session.js';
import { configOf } from './helpers.mjs';

const old = () => ({
  a4: 440,
  valves: { euphonium: 4, tuba: 3 },
  limits: { euphonium: { v1: 8 }, tuba: {} },
  last: {
    tuba: {
      instrumentId: 'tuba', valves: 4, a4: 442, positions: { main: 20, v2: 1, v1: 2, v3: 3, v4: 4 },
      residuals: {}, combinations: [], fingerings: null, date: 5,
    },
  },
  session: null,
});

test('i dati della prima versione si convertono', () => {
  const data = loadSaved(old());
  assert.equal(data.a4, 440);
  assert.deepEqual(setupFor(data, 'euphonium'), configOf('euphonium', { build: '4c' }));
  assert.equal(setupFor(data, 'tuba').build, '3');
  assert.deepEqual(data.limits, { 'euphonium-sib-4c-pistoni': { v1: 8 } });
  assert.equal(data.last['tuba-sib-4-pistoni'].positions.main, 20);
  assert.deepEqual(loadSaved(JSON.parse(JSON.stringify(data))), data);
});

test('una sessione a metà continua, un ritocco a metà si scarta', () => {
  const session = {
    instrumentId: 'euphonium', valves: 4, a4: 442, step: 1, moves: 0, phase: 'measure', noteIndex: 1, takes: [3],
    readings: [{ partial: 3, weight: 0.5, midi: 52, press: [2], cents: 12 }], advice: null, tendency: { 2: 1, 3: 2, 4: -1 },
    openResidual: 2, response: { main: 0.9 }, positions: { main: 12, v2: 0, v1: 0, v3: 0, v4: 0 }, residuals: { main: 2 },
    limits: {}, blocked: {}, retouch: null, pending: null, length: 2965,
  };
  const s = Session.restore(loadSaved({ ...old(), session }).session);
  assert.equal(s.note.midi, 57);
  s.addTake(4);
  assert.equal(s.phase, 'advice');
  assert.ok(Number.isFinite(s.advice.error));
  assert.equal(loadSaved({ ...old(), session: { ...session, retouch: {} } }).session, null);
});

test('i dati della seconda versione restano, senza gli elenchi che ora si calcolano al momento', () => {
  const id = 'euphonium-sib-4c-pistoni';
  const config = configOf('euphonium', { build: '4c' });
  const last = { [id]: { config, a4: 442, positions: { main: 21 }, residuals: { main: 3 }, combinations: [], fingerings: null, date: 7 } };
  const session = { config, a4: 442, step: 1, moves: 0, phase: 'measure', noteIndex: 0, takes: [], readings: [], tendency: [{ 4: 0, 3: 2, 2: 0 }], openResidual: [2], positions: { main: 21, v2: 0, v1: 0, v3: 0, v4: 0 }, retouch: null };
  const data = loadSaved({ version: 2, a4: 440, setups: {}, last, limits: { [id]: { v1: 8 } }, session });
  assert.deepEqual([data.version, data.a4, data.limits[id].v1, data.scale], [3, 440, 8, null]);
  assert.deepEqual(data.last[id], { config, a4: 442, positions: { main: 21 }, residuals: { main: 3 }, date: 7 });
  const s = Session.restore(data.session);
  assert.deepEqual([s.stage, s.control, s.targets, s.note.midi], ['slides', false, {}, 52]);
  assert.deepEqual(loadSaved(JSON.parse(JSON.stringify(data))), data);
  assert.equal(loadSaved({ version: 2, last: {}, limits: {}, session: { ...session, retouch: {} } }).session, null);
});

test('memoria vuota, con strumenti sconosciuti o con valori impossibili', () => {
  assert.equal(loadSaved(null).a4, 442);
  assert.deepEqual(loadSaved({ version: 2, last: { 'arpa-x-1-y': {} }, limits: {} }).last, {});
  assert.deepEqual([loadSaved({ version: 3, a4: 12, scale: 900 }).a4, loadSaved({ version: 3, a4: 12, scale: 900 }).scale], [442, null]);
  assert.equal(loadSaved({ version: 3, scale: 6.2 }).scale, 6.2);
});
