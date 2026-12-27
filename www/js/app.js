// Il regista: collega schermate, sessione, microfono e dati salvati. L'HTML sta in screens.js, il percorso in session.js.
import { noteInfo, optionsFor, resolveInstrument, variantId } from './instruments.js';
import { midiToHz } from './acoustics.js';
import { normalFingering } from './fingerings.js';
import { TUNING, configFor, emptyData, loadSaved, setupFor } from './storage.js';
import { mergeResult, noteMap, testSheet } from './results.js';
import { noteLabel, pitchText, upperFirst } from './texts.js';
import { mapIndex, mapX, staffDrawing } from './drawings.js';
import { SCALE, fits } from './ruler.js';
import * as screens from './screens.js';
import { Session } from './session.js';
import { NoteTracker } from './tracker.js';
import { Tuner } from './tuner.js';
import { Listener, microphoneProblem } from './audio.js';
import { VirtualInstrument } from './simulator.js';

const app = document.getElementById('app');
const query = new URLSearchParams(location.search);
const simulated = query.get('sim') === '1';
const STORE = simulated ? 'intona-sim' : 'intona';
const WARMUP = 5 * 60 * 1000;
const HIGH_NOTE = 400; // hertz: da qui in su l'ascolto è più fine
const IN_TUNE = 5; // cent
const RULER_ROOM = 340; // pixel che le parole occupano sotto il righello

// --- Dati salvati sul dispositivo ---

let saved = emptyData();
let session = null;
let active = false; // la sessione è sullo schermo, non in pausa
try {
  saved = loadSaved(JSON.parse(localStorage.getItem(STORE)));
  if (saved.session) session = Session.restore(saved.session);
} catch {
  saved.session = null; // dati illeggibili: si riparte da capo
}

function save() {
  if (session) {
    if (active) session.savedAt = Date.now();
    saved.limits[session.instrument.id] = session.limits;
  }
  saved.session = session;
  try {
    localStorage.setItem(STORE, JSON.stringify(saved));
  } catch { /* memoria non disponibile: l'app funziona lo stesso */ }
}

// --- Che cosa c'è sullo schermo ---

let focus = null; // id dello strumento in primo piano all'inizio
let setup = null; // la variante che si sta scegliendo
let editing = false; // si sta cambiando uno strumento già scelto
let plan = null; // { mode, config, from }: la sessione da cominciare
let actual = {}; // millimetri a cui l'utente dice di aver messo le pompe
let map = null; // { instrument, result, rows }: la mappa che si sta guardando
let warmUntil = 0; // fine del riscaldamento
let timer = null;

const on = (kind) => app.classList.contains(kind);
const byId = (id) => document.getElementById(id);

function show({ kind, hero, desk }) {
  clearInterval(timer);
  const first = !app.className;
  app.className = kind;
  app.innerHTML = `<section class="case">${hero}</section><section class="desk">${desk}</section>`;
  simulator?.toggleAttribute('hidden', !on('measure') && !on('tuner'));
  scrollTo(0, 0);
  if (!first) app.querySelector('h1')?.focus({ preventScroll: true });
}

/** Il tasto indietro del telefono riporta all'inizio invece di chiudere l'app. */
function enter() {
  if (!history.state?.inside) history.pushState({ inside: true }, '');
}
const goHome = () => (history.state?.inside ? history.back() : leave());
addEventListener('popstate', () => {
  if (history.state?.inside) return;
  if (on('ruler')) {
    enter();
    showSession();
  } else leave();
});

/** Torna all'inizio. Se c'è una sessione resta in pausa, con le note già suonate. */
function leave() {
  stopListening();
  if (session && active) {
    session.retryNote();
    session.takes = [];
  }
  save();
  active = false;
  plan = null;
  showHome();
}

const setupOf = (family) => setupFor(saved, family);

function showHome() {
  const { last } = saved;
  const ids = new Set(Object.keys(last).sort((a, b) => last[b].date - last[a].date));
  if (session) ids.add(session.instrument.id);
  if (focus) ids.add(focus);
  if (!ids.size) {
    show(screens.catalogScreen({ first: true, setupOf }));
    return;
  }
  const mine = focus ?? session?.instrument.id ?? [...ids][0];
  const card = (id) => {
    const paused = session?.instrument.id === id;
    return { instrument: resolveInstrument(paused ? session.config : configFor(saved, id)), last: last[id] ?? null, paused };
  };
  show(screens.homeScreen({ ...card(mine), a4: saved.a4, session, others: [...ids].filter((id) => id !== mine).map(card) }));
}

function showSetup() {
  enter();
  setup = optionsFor(setup).config;
  show(screens.setupScreen(setup, { a4: saved.a4, editing }));
}

function prepare(mode, id) {
  plan = { mode, config: configFor(saved, id), from: saved.last[id] ? 'last' : 'closed' };
  showPrepare();
}

/** Prima di aprire il microfono: per una sessione nuova (plan) o per riprendere quella in pausa. */
function showPrepare(problem = '') {
  enter();
  const instrument = plan ? resolveInstrument(plan.config) : session.instrument;
  const last = saved.last[instrument.id] ?? null;
  show(screens.prepareScreen({
    instrument,
    mode: plan?.mode ?? 'resume',
    from: plan?.from,
    last,
    positions: plan ? last?.positions ?? {} : session.positions,
    a4: plan ? saved.a4 : session.a4,
    problem,
    replaces: Boolean(plan && session),
  }));
  if (warmUntil > Date.now()) warmUp();
}

function warmUp() {
  app.querySelector('[data-act=warm]').remove();
  const listen = app.querySelector('[data-act=listen]');
  listen.className = 'secondary';
  const tick = () => {
    const left = Math.max(0, Math.round((warmUntil - Date.now()) / 1000));
    byId('clock').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    app.querySelector('.loop').style.setProperty('--breath', 1 - (left * 1000) / WARMUP);
    if (left > 0) return;
    clearInterval(timer);
    listen.className = 'primary';
    listen.textContent = 'Comincia ad ascoltare';
  };
  timer = setInterval(tick, 250);
  tick();
}

function startPlanned() {
  const { mode, config, from } = plan;
  const id = variantId(config);
  const last = saved.last[id];
  const only = mode === 'full' ? null : mode;
  // Un'intonazione completa riprende solo le posizioni: gli armonici si riascoltano tutti.
  const start = only ? last : from === 'last' ? { positions: last.positions, response: last.response } : {};
  session = new Session({ config, a4: saved.a4, limits: saved.limits[id], start, only });
  plan = null;
  focus = id;
}

function showSession() {
  active = true;
  enter();
  const { phase, slide } = session;
  if (phase === 'measure') listenForNote();
  else if (phase === 'retry') {
    stopListening();
    show(screens.retryScreen(session));
  } else if (phase === 'advice') {
    pauseListening();
    const { to } = session.advice;
    actual = { [slide.id]: to };
    show(screens.adviceScreen(session, { ruler: to > 0 && canRule(to) }));
  } else if (phase === 'retouch') {
    pauseListening();
    actual = { ...session.retouch.moves };
    show(screens.retouchScreen(session));
  } else finish();
  save();
}

function finish() {
  stopListening();
  const { only, instrument: { id } } = session;
  const last = saved.last[id];
  // La mappa si completa sulle stesse posizioni: la data resta quella in cui si sono regolate le pompe.
  saved.last[id] = { ...mergeResult(last, only, session.summary()), date: only === 'extra' ? last.date : Date.now() };
  session = null;
  active = false;
  showSummary(id, only ?? 'full');
}

function showSummary(id, fresh = null) {
  enter();
  const result = saved.last[id];
  const instrument = resolveInstrument(result.config);
  map = { instrument, result, rows: noteMap(instrument, result) };
  show(screens.summaryScreen({ instrument, result, limits: saved.limits[id], fresh }));
  if (byId('map')) pickNote(chosen());
}

const chosen = () => Number(byId('map').getAttribute('aria-valuenow')) - 1;

function pickNote(index) {
  const { instrument, result, rows } = map;
  const at = Math.max(0, Math.min(rows.length - 1, index));
  const box = byId('map');
  const read = byId('map-read');
  read.innerHTML = screens.mapReadout(instrument, result.a4, rows[at]);
  box.style.setProperty('--x', `${mapX(at, rows.length)}px`);
  box.setAttribute('aria-valuenow', at + 1);
  box.setAttribute('aria-valuetext', read.textContent.trim());
}

// --- Lo schermo come righello, solo su telefono ---

const handheld = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
const canRule = (mm) => handheld && fits(mm, saved.scale ?? SCALE.usual, innerHeight - RULER_ROOM);

function showRuler() {
  const { slide, advice: { to } } = session;
  actual = { [slide.id]: to };
  if (saved.scale) show(screens.rulerScreen({ slide, mm: to, scale: saved.scale }));
  else show(screens.calibrateScreen({ scale: null }));
}

// --- Ascolto ---

const listener = new Listener({ simulated });
let wakeLock = null;
let request = 0; // annulla gli avvii del microfono superati da altri comandi

listener.onLost = () => {
  const text = 'Il microfono si è scollegato. Ricollegalo e riprendi: le note già suonate sono salve.';
  if (on('measure')) showPrepare(text);
  else if (on('tuner')) byId('problem').textContent = text;
};

/** Smette di analizzare ma tiene il microfono: così il telefono non richiede il permesso a ogni pompa. */
function pauseListening() {
  request++;
  listener.onFrame = null;
}

function stopListening() {
  pauseListening();
  listener.stop();
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}

/** Apre il microfono e poi chiama ready, se nel frattempo non è stato chiesto altro. */
async function open(ready, failed) {
  const mine = ++request;
  listener.onFrame = null;
  try {
    await listener.start();
  } catch (error) {
    if (mine === request) failed(microphoneProblem(error));
    return;
  }
  if (mine !== request) {
    if (!on('measure') && !on('tuner')) listener.stop();
    return;
  }
  ready();
  // Lo schermo non deve spegnersi mentre si suona.
  wakeLock ??= (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
}

const beginListening = () => open(() => {
  if (plan) startPlanned();
  showSession();
}, showPrepare);

/** previous: quanto era forte la presa appena fatta. Prima di ascoltare la prossima si aspetta che finisca. */
function listenForNote(previous = 0) {
  const { note, notes, a4, instrument: { reading } } = session;
  show(screens.measureScreen(session));
  const tracker = new NoteTracker({ midi: note.midi, a4, needRelease: previous > 0, level: previous });
  listener.expected = midiToHz(note.midi, a4);
  listener.high = listener.expected > HIGH_NOTE;
  const loop = app.querySelector('.loop');
  const label = noteLabel(note, notes, reading);
  const wanted = noteInfo(note.midi, reading).name;
  let quietSince = null;
  let unstableSince = null;
  let shown = '';
  let other = null; // la nota sbagliata disegnata sul rigo
  const tell = (text) => {
    if (text !== shown) byId('say').textContent = shown = text;
  };
  const draw = (midi) => {
    if (midi === other) return;
    other = midi;
    byId('staff').innerHTML = staffDrawing(note.midi, reading, midi);
  };
  if (previous) {
    loop.style.setProperty('--breath', 1); // l'anello resta pieno finché la nota non finisce
    tell('Presa. Stacca la nota');
  }

  listener.onFrame = (frame) => {
    const r = tracker.push(frame);
    loop.style.setProperty('--breath', r.state === 'release' ? 1 : r.progress ?? 0);
    loop.classList.toggle('wrong', r.state === 'wrong');
    draw(r.state === 'wrong' ? r.midi : null);
    if (r.state !== 'silence') quietSince = null;
    else quietSince ??= frame.time;

    if (r.state !== 'unstable') unstableSince = null;
    else {
      unstableSince ??= frame.time;
      if (frame.time - unstableSince >= 1.5) {
        session.takes = [];
        session.phase = 'retry';
        showSession();
        return;
      }
    }

    if (r.state === 'done') {
      listener.onFrame = null;
      session.addTake(r.cents);
      save();
      if (session.phase === 'measure') listenForNote(r.level);
      else showSession();
    } else if (r.state === 'release') tell('Presa. Stacca la nota');
    else if (r.state === 'unstable') tell('La nota si muove: tienila ferma');
    else if (r.state === 'wrong') {
      const heard = noteInfo(r.midi, reading).name;
      tell(heard === wanted ? `Serve il ${heard} più ${r.midi > note.midi ? 'grave' : 'acuto'}` : `Sento il ${heard}, serve il ${label}`);
    } else if (r.state !== 'silence') tell('Ti sento, tieni la nota');
    else if (frame.time - quietSince < 12) tell(`Suona il ${label}`);
    else tell(r.noisy ? 'C’è rumore, ma non sento una nota' : 'Non sento nulla: avvicinati al microfono');
  };
}

// --- Accordatore ---

let tuner = null; // { id, tuner }

function showTuner(id = null) {
  enter();
  const instrument = id && resolveInstrument(configFor(saved, id));
  const rows = instrument && saved.last[id] ? noteMap(instrument, saved.last[id]) : [];
  const reading = instrument?.reading ?? { clef: 'basso' };
  show(screens.tunerScreen({ instrument, a4: saved.a4 }));
  tuner = { id, reader: new Tuner(saved.a4) };
  listener.expected = null;
  listener.high = false;
  let drawn = null;
  const paint = (r) => {
    app.classList.toggle('live', Boolean(r?.live));
    if (!r) return;
    const fine = Math.abs(r.cents) <= IN_TUNE;
    app.style.setProperty('--cents', Math.max(-55, Math.min(55, r.cents)).toFixed(1));
    byId('say').textContent = fine ? 'Intonata' : upperFirst(pitchText(r.cents));
    if (r.midi === drawn) return;
    drawn = r.midi;
    // Senza strumento la chiave segue l'altezza della nota.
    const clef = instrument ? reading : { clef: r.midi < 60 ? 'basso' : 'violino' };
    byId('tuner-name').textContent = noteInfo(r.midi, reading).name;
    byId('staff').innerHTML = staffDrawing(r.midi, clef);
    if (!instrument || instrument.coulisse) return;
    const [low, high] = instrument.range;
    byId('tuner-tip').innerHTML = screens.tunerTip(
      instrument,
      rows.find((row) => row.midi === r.midi),
      r.midi >= low && r.midi <= high ? normalFingering(instrument, r.midi) : null,
    );
  };
  open(() => {
    listener.onFrame = (frame) => {
      if (frame.hz) listener.high = frame.hz > HIGH_NOTE;
      paint(tuner.reader.push(frame));
    };
  }, (problem) => { byId('problem').textContent = problem; });
}

// In secondo piano il microfono si spegne; tornando all'app si riprende dalla stessa nota.
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    if (listener.context) stopListening();
  } else if (on('tuner')) showTuner(tuner.id);
  else if (on('measure') && !on('retry')) {
    session.resume(Date.now() - hiddenAt);
    beginListening();
  }
});

// --- Strumento simulato (?sim=1) ---

/** "v1:8,main:10" come { v1: 8, main: 10 } */
const pairs = (name) => Object.fromEntries((query.get(name) ?? '').split(',').filter(Boolean)
  .map((part) => [part.split(':')[0], Number(part.split(':')[1])]));

// stop: pompe che si fermano prima. drift: cent di cui sale scaldandosi. slip: mm di errore fra dove è la pompa e dove si dice.
const pretend = { stops: pairs('stop'), drift: Number(query.get('drift') ?? 0), slip: pairs('slip') };
let virtual = null;
let simulator = null;

if (simulated) {
  simulator = document.createElement('aside');
  simulator.className = 'sim';
  simulator.innerHTML = '<button data-act="sim-right">Suona la nota</button><button data-act="sim-wrong">Suona un’altra nota</button>';
  document.body.append(simulator);
  simulator.addEventListener('click', act);
}

function simulate(wrong) {
  if (on('tuner')) {
    const [low, high] = tuner.id ? resolveInstrument(configFor(saved, tuner.id)).range : [40, 76];
    const midi = low + Math.floor(Math.random() * (high - low + 1));
    listener.player?.play(midiToHz(midi, saved.a4) * 2 ** ((Math.random() * 60 - 30) / 1200));
    return;
  }
  const { instrument, a4, note, positions } = session;
  if (virtual?.id !== instrument.id) virtual = Object.assign(new VirtualInstrument(instrument, a4, { response: 0.85, ...pretend }), { id: instrument.id });
  virtual.positions = Object.fromEntries(Object.entries(positions).map(([id, mm]) => [id, mm ? Math.max(0, mm + (pretend.slip[id] ?? 0)) : 0]));
  virtual.minutes += 0.5;
  const partial = wrong ? (note.partial === 3 ? 4 : 3) : note.partial;
  listener.player?.play(virtual.frequency(partial, note.press, note.side));
}

// --- Comandi ---

function setActual(id, step) {
  actual[id] = Math.max(0, actual[id] + step);
  byId(`value-${id}`).textContent = `${actual[id]} mm`;
  if (byId(`cta-${id}`)) byId(`cta-${id}`).textContent = actual[id];
}

function setTuning(step) {
  saved.a4 = Math.max(TUNING.min, Math.min(TUNING.max, saved.a4 + step));
  byId('value-a4').textContent = `${saved.a4} Hz`;
  if (on('tuner')) tuner.reader.a4 = saved.a4;
  save();
}

/** Va avanti: riapre il microfono se c'è da suonare, altrimenti mostra la schermata. */
function proceed() {
  if (session.phase === 'measure') beginListening();
  else showSession();
}

const actions = {
  home: goHome,
  pause: goHome,
  catalog() {
    enter();
    show(screens.catalogScreen({ setupOf }));
  },
  mine({ id }) {
    focus = id;
    showHome();
  },
  pick({ id }) {
    editing = false;
    setup = setupOf(id);
    showSetup();
  },
  edit({ id }) {
    editing = true;
    setup = configFor(saved, id);
    showSetup();
  },
  keep() {
    saved.setups[setup.family] = setup;
    focus = variantId(setup);
    if (saved.last[focus]) saved.last[focus].config = setup;
    if (session?.instrument.id === focus) session.config = setup;
    save();
    goHome();
  },
  choose() {
    saved.setups[setup.family] = setup;
    focus = variantId(setup);
    if (saved.last[focus]) saved.last[focus].config = setup;
    save();
    prepare('full', focus);
  },
  full: ({ id }) => prepare('full', id),
  retouch: ({ id }) => prepare('final', id),
  extra: ({ id }) => prepare('extra', id),
  last: ({ id }) => showSummary(id),
  tuner: ({ id }) => showTuner(id),
  a4: ({ step }) => setTuning(Number(step)),
  resume() {
    plan = null;
    if (session.savedAt) session.resume(Date.now() - session.savedAt);
    if (session.phase === 'measure') showPrepare();
    else showSession();
  },
  warm() {
    warmUntil = Date.now() + WARMUP;
    warmUp();
  },
  listen: beginListening,
  retry() {
    session.retryNote();
    beginListening();
  },
  remeasure() {
    session.remeasure();
    beginListening();
  },
  skip() {
    session.skipNote();
    proceed();
  },
  position: ({ id, step }) => setActual(id, Number(step)),
  moved() {
    const mm = actual[session.slide.id];
    if (app.querySelector('input[name=stop]')?.checked) session.reportLimit(mm);
    else session.confirmMove(mm);
    proceed();
  },
  settle() {
    session.settleDoubt(actual[session.slide.id]);
    proceed();
  },
  next() {
    session.nextSlide();
    proceed();
  },
  retouched() {
    session.acceptRetouch(actual);
    proceed();
  },
  decline() {
    session.declineRetouch();
    proceed();
  },
  ruler: showRuler,
  calibrate: () => show(screens.calibrateScreen({ scale: saved.scale })),
  calibrated() {
    saved.scale = Number(app.querySelector('input[name=scale]').value);
    save();
    showRuler();
  },
  back: () => showSession(),
  forget({ id }) {
    delete saved.limits[id];
    if (session?.instrument.id === id) session.limits = {};
    save();
    showSummary(id);
  },
  async copy({ id }, el) {
    const result = saved.last[id];
    try {
      await navigator.clipboard.writeText(testSheet(resolveInstrument(result.config), result));
      el.textContent = 'Copiati: incollali in prove-ottoni.csv';
    } catch {
      el.textContent = 'Il browser non lascia copiare';
    }
  },
  'sim-right': () => simulate(false),
  'sim-wrong': () => simulate(true),
};

function act(event) {
  const el = event.target.closest('[data-act]');
  if (el) actions[el.dataset.act](el.dataset, el);
}
app.addEventListener('click', act);

app.addEventListener('input', ({ target }) => {
  if (target.name === 'scale') byId('card').style.width = `${screens.cardWidth(Number(target.value))}px`;
});

app.addEventListener('change', ({ target }) => {
  if (target.type !== 'radio') return;
  const at = scrollY;
  if (target.name === 'from') {
    plan.from = target.value;
    showPrepare();
  } else {
    setup = { ...setup, [target.name]: target.value };
    showSetup(); // le altre scelte possono cambiare
  }
  scrollTo(0, at);
  app.querySelector(`input[name=${target.name}]:checked`)?.focus({ preventScroll: true });
});

// Sulla mappa basta passare sopra le note, con il mouse o con il dito.
for (const type of ['pointerdown', 'pointermove']) {
  app.addEventListener(type, (event) => {
    const box = event.target.closest('#map');
    if (!box) return;
    const { left, width } = box.getBoundingClientRect();
    pickNote(mapIndex((event.clientX - left) / width, map.rows.length));
  });
}

document.addEventListener('keydown', (event) => {
  if (event.target.id === 'map') {
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    pickNote(chosen() + step);
  } else if (event.key === 'Enter' && !event.target.closest('button, a, input, summary')) {
    // Con lo strumento in mano: Invio, anche da un pedale voltapagine, vale come il comando principale.
    app.querySelector('.primary')?.click();
  }
});

if (history.state) history.replaceState(null, '');
showHome();

// Sul sito pubblicato l'app si può installare e funziona anche senza rete.
if (location.protocol === 'https:') navigator.serviceWorker?.register('sw.js').catch(() => {});
