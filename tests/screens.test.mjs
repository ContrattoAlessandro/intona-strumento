import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as screens from '../www/js/screens.js';
import { resolveInstrument, optionsFor } from '../www/js/instruments.js';
import { normalFingering } from '../www/js/fingerings.js';
import { noteMap, mergeResult } from '../www/js/results.js';
import { instrumentDrawing, staffDrawing } from '../www/js/drawings.js';
import { setupFor, emptyData } from '../www/js/storage.js';
import { VirtualInstrument } from '../www/js/simulator.js';
import { Session } from '../www/js/session.js';
import { centsBetween, midiToHz } from '../www/js/acoustics.js';
import { allConfigs, configOf, seeded, variant, walk } from './helpers.mjs';

const file = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const commands = new Set([...file('www/js/app.js').split('const actions = {')[1].split('\n};')[0].matchAll(/^ {2}(?:async )?'?([a-z0-9-]+)'?(?=[(:,])/gm)].map((m) => m[1]));
const VOID = new Set(['input', 'br']);

/** Una schermata sana: niente valori mancanti, etichette chiuse, un solo titolo, al più un comando principale, comandi che esistono. */
function check(screen, where) {
  const html = `${screen.hero}${screen.desk}`;
  const broken = html.match(/.{0,40}(\bundefined\b|\bNaN\b|\bnull\b|Infinity|\[object|=>).{0,40}/);
  assert.equal(broken?.[0], undefined, where);
  const open = [];
  for (const [, slash, tag, rest] of html.matchAll(/<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|[^">])*)>/gi)) {
    if (slash) assert.equal(open.pop(), tag, `${where}: </${tag}> fuori posto`);
    else if (!rest.endsWith('/') && !VOID.has(tag)) open.push(tag);
  }
  assert.deepEqual(open, [], `${where}: etichette aperte`);
  assert.equal(html.match(/<h1/g)?.length, 1, `${where}: un titolo`);
  assert.ok((html.match(/class="primary"/g)?.length ?? 0) <= 1, `${where}: un solo comando principale`);
  for (const [, act] of html.matchAll(/data-act="([^"]+)"/g)) assert.ok(commands.has(act), `${where}: manca il comando ${act}`);
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, `${where}: id ripetuti`);
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

const render = (session) => ({
  measure: screens.measureScreen, retry: screens.retryScreen, advice: screens.adviceScreen, retouch: screens.retouchScreen,
}[session.phase](session, { ruler: true }));

/** Una sessione completa in cui ogni schermata viene disegnata e controllata. built: il La per cui è costruito lo strumento. */
function play(options, { built = 442, ...virtual } = {}, slip = 0) {
  const s = new Session(options);
  const instrument = resolveInstrument(options.config);
  const v = new VirtualInstrument(instrument, built, { response: 0.9, drift: 10, random: seeded(3), ...virtual });
  const seen = new Set();
  let texts = '';
  const real = () => { v.positions = Object.fromEntries(Object.entries(s.positions).map(([id, mm]) => [id, mm ? Math.max(0, mm - slip) : 0])); };
  real();
  const look = () => {
    if (s.phase === 'done') return;
    seen.add(s.phase === 'advice' ? s.advice.status : s.phase);
    texts += check(render(s), `${instrument.title} ${s.stage} ${s.phase} ${s.advice?.status ?? ''}`);
  };
  look();
  walk(s, ({ partial, press, side, midi }) => {
    v.minutes += 0.2;
    return centsBetween(v.frequency(partial, press, side), midiToHz(midi, s.a4));
  }, { moved() { real(); look(); } });
  return { s, seen, texts, instrument };
}

const zero = (instrument) => Object.fromEntries(instrument.slides.map((s) => [s.id, 0]));

test('tutto il catalogo: ogni schermata, dall’inizio al riepilogo', () => {
  const seen = new Set();
  for (const config of allConfigs()) {
    const run = play({ config, a4: 442 });
    const { s, instrument } = run;
    for (const state of run.seen) seen.add(state);
    const { title } = instrument;
    const result = { ...s.summary(), date: 0 };
    check(screens.summaryScreen({ instrument, result, fresh: 'full' }), `${title} riepilogo`);
    check(screens.homeScreen({ instrument, a4: 442, last: result, others: [{ instrument, last: result }] }), `${title} inizio`);
    check(screens.homeScreen({ instrument, a4: 442, session: new Session({ config, a4: 442 }) }), `${title} in pausa`);
    check(screens.setupScreen(config, { a4: 442 }), `${title} scelta`);
    check(screens.tunerScreen({ instrument, a4: 442 }), `${title} accordatore`);
    for (const mode of ['full', 'final', 'extra', 'resume']) {
      check(screens.prepareScreen({ instrument, mode, from: 'last', last: result, positions: result.positions, a4: 442, replaces: true, problem: 'x' }), `${title} ${mode}`);
      check(screens.prepareScreen({ instrument, mode, positions: zero(instrument), a4: 442 }), `${title} ${mode} chiuse`);
    }
  }
  for (const state of ['measure', 'move', 'ok']) assert.ok(seen.has(state), state);
});

test('letture trasposte, pompe bloccate, misure sbagliate: tutti gli esiti hanno la loro schermata', () => {
  const seen = new Set();
  const run = (family, choice, virtual, limits, slip) => {
    const result = play({ config: configOf(family, choice), a4: 442, limits }, virtual, slip);
    for (const state of result.seen) seen.add(state);
    return result;
  };
  const blocked = run('euphonium', { build: '4', reading: 'scritte' }, { stops: { v1: 6 } }, { v1: 6 });
  assert.match(blocked.texts, /non esce di più/);
  run('tromba', { reading: 'reali' }, { stops: { v3: 3 } }, { v3: 3 });
  run('tuba', { build: '3' }, { sharp: { v2: -20, v1: -20 } });
  run('euphonium', { build: '4c' }, { sharp: { main: -30 } });
  const slipped = run('tuba', { build: '4' }, { sharp: { main: 40 } }, {}, 30);
  assert.match(slipped.texts, /è davvero a \d+ mm\?/);
  assert.deepEqual([...seen].sort(), ['doubt', 'flat', 'measure', 'move', 'ok', 'retouch', 'stuck'].sort());
});

test('le schermate meno frequenti: nota instabile, ultimo consiglio, estrazione lunga', () => {
  const s = new Session({ config: configOf('corno'), a4: 442 });
  assert.match(check(screens.prepareScreen({ instrument: s.instrument, mode: 'full', positions: zero(s.instrument), a4: 442 }), 'corno'), /mano nella campana/);
  s.phase = 'retry';
  assert.match(check(screens.retryScreen(s), 'instabile'), /non sta ferma/);
  s.phase = 'measure';
  walk(s, () => 30, { moved() { if (s.phase === 'advice') check(render(s), s.advice.status); } });
  const first = new Session({ config: configOf('trombone'), a4: 442 });
  for (let i = 0; i < 6; i++) first.addTake(90);
  assert.ok(first.advice.long);
  assert.match(check(render(first), 'lunga'), /insolitamente lunga/);
});

test('ritocco e note della mappa: schermate, e fusione con le ultime misure', () => {
  const config = configOf('euphonium', { build: '4c' });
  const steady = { drift: 0 }; // la stessa temperatura in tutte e tre le sessioni
  const { s, instrument } = play({ config, a4: 442 }, steady);
  const last = { ...s.summary(), date: 5 };
  const before = noteMap(instrument, last);
  assert.ok(before.some((r) => r.guess) && before.some((r) => r.heard));
  assert.ok(before.every((r) => !r.guess || (!r.off && !r.pick)), 'la teoria non dà consigli');
  assert.match(check(screens.summaryScreen({ instrument, result: last }), 'da completare'), /Completa la mappa/);

  const extra = play({ config, a4: 442, start: last, only: 'extra' }, steady);
  const full = mergeResult(last, 'extra', extra.s.summary());
  const after = noteMap(instrument, full);
  assert.ok(after.every((r) => !r.guess));
  assert.doesNotMatch(check(screens.summaryScreen({ instrument, result: full, fresh: 'extra' }), 'completa'), /Completa la mappa/);
  // Il 6° armonico del simulatore cresce di 6 cent, il 4° cala di 1, il 2° è giusto, il 3° cresce di 4.
  const high = after.find((r) => r.midi === 65);
  assert.ok(high.heard && Math.abs(high.error - 6) < 4, String(high.error));

  const touch = play({ config, a4: 440, start: full, only: 'final' }, steady);
  const merged = mergeResult(full, 'final', touch.s.summary());
  assert.equal(merged.a4, 440);
  assert.ok(merged.positions.main > full.positions.main, 'con un La più basso la generale esce');
  assert.deepEqual([merged.positions.v1, merged.model, merged.residuals.v1], [full.positions.v1, full.model, full.residuals.v1]);
  assert.match(check(screens.summaryScreen({ instrument, result: { ...merged, date: 5 }, limits: { v1: 9 }, fresh: 'final' }), 'ritocco'), /Generale a \d+ mm.*Fine corsa segnati/);
});

test('misure salvate dalle versioni precedenti: il riepilogo si apre senza mappa', () => {
  const instrument = variant('euphonium');
  const result = { config: instrument.config, a4: 442, positions: { main: 21, v2: 4, v1: 9, v3: 12, v4: 8 }, residuals: { main: 2 }, date: 0 };
  const text = check(screens.summaryScreen({ instrument, result }), 'vecchie misure');
  assert.doesNotMatch(text, /mappa/);
  check(screens.homeScreen({ instrument, a4: 442, last: result }), 'vecchie misure, inizio');
});

test('ogni pompa del catalogo si accende sullo strumento', () => {
  for (const config of allConfigs()) {
    const instrument = resolveInstrument(config);
    const drawings = instrument.slides.map((s) => instrumentDrawing(instrument, s.id));
    for (const svg of drawings) assert.match(svg, /class="lit"><path class="halo" d="M/, instrument.title);
    assert.equal(new Set(drawings).size, drawings.length, `${instrument.title}: due pompe uguali`);
    assert.doesNotMatch(instrumentDrawing(instrument), /undefined|NaN|lit/);
  }
});

test('la nota sentita si disegna accanto, se sta sul rigo', () => {
  const { reading } = variant('euphonium');
  assert.match(staffDrawing(56, reading, 58), /opacity/);
  assert.doesNotMatch(staffDrawing(56, reading), /opacity/);
  assert.doesNotMatch(staffDrawing(56, reading, 110), /opacity/);
});

test('catalogo, accordatore senza strumento, righello', () => {
  const setupOf = (family) => setupFor(emptyData(), family);
  assert.equal(optionsFor(setupOf('tuba')).config.family, 'tuba');
  check(screens.catalogScreen({ first: true, setupOf }), 'catalogo');
  check(screens.catalogScreen({ setupOf }), 'un altro strumento');
  check(screens.tunerScreen({ a4: 442 }), 'accordatore');
  const instrument = variant('flicorno');
  const [cannello] = instrument.slides;
  check(screens.rulerScreen({ slide: cannello, mm: 12, scale: 6.1 }), 'righello');
  check(screens.calibrateScreen({ scale: null }), 'taratura');
  const normal = normalFingering(instrument, 60);
  check({ hero: '<h1></h1>', desk: screens.tunerTip(instrument, { guess: false, normalError: 8 }, normal) + screens.tunerTip(instrument, null, null) }, 'posizione');
});

test('il service worker tiene da parte proprio i file che esistono', () => {
  const names = file('www/sw.js').match(/\.\.\.\[([^\]]+)\]/)[1].match(/[a-z-]+/g).sort();
  const real = readdirSync(new URL('../www/js/', import.meta.url)).map((f) => f.replace('.js', '')).sort();
  assert.deepEqual(names, real);
});

test('date come si dicono', () => {
  const now = new Date(2026, 11, 27, 10).getTime();
  assert.equal(screens.dateText(now - 3600e3, now), 'di oggi');
  assert.equal(screens.dateText(now - 24 * 3600e3, now), 'di ieri');
  assert.equal(screens.dateText(new Date(2026, 11, 21).getTime(), now), 'del 21 dicembre');
});
