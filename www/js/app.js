import { INSTRUMENTS, VALVE_SEMITONES, noteInfo, slidesFor } from './instruments.js';
import { TOLERANCE, pullForCents } from './acoustics.js';
import { Session } from './session.js';
import { NoteTracker } from './tracker.js';
import { Listener, microphoneProblem } from './audio.js';
import { VirtualInstrument } from './simulator.js';
import { instrumentDrawing, slideDrawing, staffDrawing, valvesDrawing } from './drawings.js';

const app = document.getElementById('app');
const simulated = new URLSearchParams(location.search).get('sim') === '1';
const STORE = simulated ? 'intona-sim' : 'intona';
const WARMUP_SECONDS = 5 * 60;

// --- Dati salvati sul dispositivo ---

const saved = { a4: 442, valves: { euphonium: 4, tuba: 4 }, last: {}, limits: {}, session: null };
let session = null;
try {
  const { tubaValves, ...stored } = JSON.parse(localStorage.getItem(STORE)) ?? {};
  Object.assign(saved, stored);
  if (tubaValves) saved.valves.tuba = tubaValves; // formato della prima versione
  if (saved.session) session = Session.restore(saved.session);
} catch {
  saved.session = null; // dati illeggibili: si riparte da capo
}

function save() {
  saved.session = session;
  if (session) saved.limits[session.instrumentId] = session.limits;
  try {
    localStorage.setItem(STORE, JSON.stringify(saved));
  } catch { /* memoria non disponibile: l'app funziona lo stesso */ }
}

// --- Testi ---

const signed = (c) => {
  const n = Math.round(c);
  return n === 0 ? '0' : `${n > 0 ? '+' : '−'}${Math.abs(n)}`;
};
const exact = (c) => Math.round(c) === 0;
const pitchWord = (c) => (exact(c) ? 'perfettamente intonate'
  : `${c > 0 ? 'crescenti' : 'calanti'} di ${Math.abs(Math.round(c))} cent`);
const ordinals = (press) => press.map((p) => `${p}°`).join(', ').replace(/, (?=[^,]*$)/, ' e ');
const pressText = (press) => (press.length ? `Premi ${ordinals(press)}` : 'Senza premere pistoni');
const playedWith = (press) => (press.length ? `con ${ordinals(press)}` : 'a vuoto');

/** "Sib acuto" e "Sib grave" quando la stessa pompa usa due volte lo stesso nome. */
function noteLabel(note, notes) {
  const { name } = noteInfo(note.midi);
  const twin = notes.find((n) => n.midi !== note.midi && noteInfo(n.midi).name === name);
  return twin ? `${name} ${note.midi > twin.midi ? 'acuto' : 'grave'}` : name;
}

const fingerText = (press) => (press.length ? `con ${press.join('+')}` : 'a vuoto');
const insteadText = (pick, normal) => `${fingerText(pick.press)} invece ${normal.press.length ? `di ${normal.press.join('+')}` : 'che a vuoto'}`;
const moveCents = (from, to) => `da ${signed(from)} a ${signed(to)} cent`;
const button = (kind, act, text) => `<button class="${kind}" data-act="${act}">${text}</button>`;

/** Contatore in millimetri. */
const stepper = (id, label, mm) => `<div class="stepper"><span id="label-${id}">${label}</span>
  <button data-act="less" data-id="${id}" aria-label="Un millimetro in meno">−</button>
  <output id="mm-${id}" aria-labelledby="label-${id}">${mm} mm</output>
  <button data-act="more" data-id="${id}" aria-label="Un millimetro in più">+</button></div>`;

/** Una nota per riga, con il pentagramma per distinguere le ottave. */
const noteRow = (midi, title, detail) => `<li>${staffDrawing(midi)}
  <div><b>${noteInfo(midi).name}</b> ${title}<small>${detail}</small></div></li>`;

// --- Schermate ---

function layout(kind, hero, desk) {
  app.className = kind;
  app.innerHTML = `<section class="case">${hero}</section><section class="desk">${desk}</section>`;
  scrollTo(0, 0);
}

const plainBar = (text) => `<header class="bar"><span class="who">${text}</span><button class="quiet" data-act="home">Esci</button></header>`;

function stepsBar() {
  const items = session.slides.map((s, i) => {
    const state = i < session.step ? 'past' : i === session.step ? 'now' : 'next';
    const value = i < session.step ? `${session.positions[s.id]} mm` : '';
    return `<li class="${state}" ${state === 'now' ? 'aria-current="step"' : ''}>${s.short}<b>${value}</b></li>`;
  }).join('');
  return `<header class="bar"><ol class="steps" aria-label="Pompe da regolare">${items}</ol>
    <button class="quiet" data-act="home">Esci</button></header>`;
}

function showHome() {
  stopListening();
  const choices = Object.values(INSTRUMENTS).map((i) => `
    <button class="pick" data-act="pick" data-id="${i.id}">${instrumentDrawing(i.id, saved.valves[i.id])}<span>${i.name}</span></button>`).join('');
  const last = Object.values(saved.last).map((l) => {
    const when = new Date(l.date).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
    return `<button class="row" data-act="last" data-id="${l.instrumentId}">
      <span>${INSTRUMENTS[l.instrumentId].name}, intonazione del ${when}</span><b>Rivedi</b></button>`;
  }).join('');
  const resume = session
    ? button('primary', 'resume', `Riprendi ${session.instrument.name.toLowerCase()}, ${session.retouch ? 'ritocco finale' : session.slide.name.toLowerCase()}`) : '';
  const stops = Object.entries(saved.limits).filter(([, l]) => Object.keys(l).length).map(([id, l]) => {
    const list = slidesFor(4).filter((s) => s.id in l).map((s) => `${s.short.toLowerCase()} a ${l[s.id]} mm`).join(', ');
    return `<button class="row" data-act="forget" data-id="${id}">
      <span>Fine corsa ${INSTRUMENTS[id].name.toLowerCase()}: ${list}</span><b>Dimentica</b></button>`;
  }).join('');
  const radios = (name, values, current) => values.map((v) => `<label>
    <input type="radio" name="${name}" value="${v}" ${v === current ? 'checked' : ''}><span>${v}</span></label>`).join('');
  const valveChoices = Object.values(INSTRUMENTS).map((i) => `<fieldset><legend>${i.valveLabel}</legend>
    <div class="choices">${radios(`valves-${i.id}`, i.valveOptions, saved.valves[i.id])}</div></fieldset>`).join('');
  layout('home', `<h1>Che strumento intoniamo?</h1><div class="picks">${choices}</div>`, `
    ${resume}
    <fieldset><legend>La di riferimento, in hertz</legend><div class="choices">${radios('a4', [440, 441, 442, 443], saved.a4)}</div></fieldset>
    ${valveChoices}
    ${last || stops ? `<div>${last}${stops}</div>` : ''}`);
}

let timer = null;

function showPrepare(problem = '') {
  clearInterval(timer);
  const started = session.step > 0 || session.moves > 0 || session.readings.length > 0;
  layout('prepare', `${plainBar(session.instrument.name)}
    ${slideDrawing({ label: 'Pompa completamente chiusa' })}<p class="say" id="clock" role="timer">5:00</p>`, `
    <h1>${started ? 'Riprendiamo da dove eri' : 'Chiudi le pompe e scalda lo strumento'}</h1>
    <p>${started
    ? 'Lascia le pompe dove le hai messe. Se lo strumento si è raffreddato, scaldalo di nuovo con note lunghe.'
    : 'Spingi tutte le pompe fino in fondo, anche quelle dei pistoni. Poi suona note lunghe nel registro medio: uno strumento freddo è calante e falserebbe le misure.'}</p>
    <p class="error" id="problem" role="alert">${problem}</p>
    <div class="actions">
      <button class="primary" data-act="warm">Avvia i 5 minuti</button>
      <button class="secondary" data-act="listen">È già caldo, ascolta</button>
    </div>
    <p class="note">Il suono viene analizzato qui e non lascia il tuo dispositivo.</p>`);
}

function startWarmup(button) {
  const end = Date.now() + WARMUP_SECONDS * 1000;
  button.remove();
  const clock = document.getElementById('clock');
  const slide = app.querySelector('.slide');
  const listen = app.querySelector('[data-act=listen]');
  const tick = () => {
    const left = Math.max(0, Math.round((end - Date.now()) / 1000));
    clock.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    slide.style.setProperty('--breath', 1 - left / WARMUP_SECONDS);
    if (left > 0) return;
    clearInterval(timer);
    clock.textContent = 'Caldo';
    listen.className = 'primary';
    listen.textContent = 'Comincia ad ascoltare';
  };
  clearInterval(timer);
  timer = setInterval(tick, 250);
  tick();
}

function showMeasure() {
  const { note, notes, retouch, instrument } = session;
  const label = noteLabel(note, notes);
  const at = session.positions[retouch ? note.slideId : session.slide.id] ?? 0;
  const count = `${session.isCheck ? 'Verifica, nota' : 'Nota'} ${session.noteIndex + 1} di ${notes.length}`;
  const take = session.isCheck ? '' : `, ${['prima', 'seconda', 'terza'][session.takes.length]} volta`;
  layout('measure', `${retouch ? plainBar('Ritocco finale') : stepsBar()}
    ${slideDrawing({ from: at, to: at, span: Math.max(40, at), label: 'Avanzamento della nota' })}
    <p class="say" id="say" aria-live="polite">Suona ${label}</p>`, `
    <div class="score">${staffDrawing(note.midi)}
      <div><h1>${label}</h1>${valvesDrawing(note.press, session.valves, instrument.compensating)}<p>${pressText(note.press)}</p></div></div>
    <p>${retouch && !note.slideId ? 'È una posizione alternativa: controlla bene i pistoni. ' : ''}Suona come fai di solito, senza correggere con le labbra.</p>
    <div class="foot"><p>${count}${take}</p><button class="link" data-act="remeasure">${retouch ? 'Ricomincia la verifica' : 'Ricomincia questa pompa'}</button></div>`);
  if (simulated) addSimulator();
}

let actual = {}; // millimetri a cui l'utente dice di aver messo le pompe

function showAdvice() {
  pauseListening();
  const a = session.advice;
  const { slide } = session;
  const name = slide.name.toLowerCase();
  const next = session.slides[session.step + 1];
  const goOn = next ? `Passa alla ${next.name.toLowerCase()}`
    : session.needsRetouch ? 'Cerca posizioni alternative' : 'Vedi il riepilogo';
  const later = next ? 'Quando avrai finito le altre pompe cercherò' : 'Ora cerco';
  const plan = `${later} posizioni alternative e ritoccherò le altre pompe di conseguenza.`;
  const notes = `Le note ${playedWith(slide.press)} sono in media ${pitchWord(a.error)}`;
  const move = a.to - a.from;
  let say;
  let title;
  let body;
  let controls;
  actual = { [slide.id]: a.to };

  if (a.status === 'move') {
    say = `${a.to} mm`;
    if (a.from === 0) title = `Estrai la ${name} di ${a.to} mm`;
    else if (a.to === 0) title = `Richiudi del tutto la ${name}`;
    else title = `${move > 0 ? 'Estrai ancora' : 'Fai rientrare'} di ${Math.abs(move)} mm la ${name}`;
    body = `<p>${notes}. ${a.to > 0 ? `Il tubo interno deve restare scoperto di ${a.to} mm${a.from > 0 ? ' in totale' : ''}.` : ''}
      ${slide.id === 'main' ? 'È la pompa che non appartiene a nessun pistone.' : ''}</p>
      ${a.capped ? `<p>Servirebbe di più, ma questa pompa si ferma a ${a.to} mm. Mettila lì e verifico quanto resta.</p>` : ''}
      ${a.long ? '<p class="warn">È un’estrazione insolitamente lunga. Se la pompa balla o sta per sfilarsi fermati e tocca “Non esce fin lì”.</p>' : ''}`;
    controls = stepper(slide.id, 'Pompa messa a', a.to) + button('primary', 'moved', 'Fatto, verifica')
      + (move > 0 && !a.capped ? button('secondary', 'stops', 'Non esce fin lì') : '');
  } else if (a.status === 'ok') {
    say = 'Intonata';
    title = `${slide.name} a posto`;
    body = `<p>${notes}${exact(a.error) ? '' : ', una differenza che quasi non si sente'}. ${a.to === 0 ? 'Lasciala chiusa.' : `Resta a ${a.to} mm.`}</p>`;
    controls = button('primary', 'next', goOn);
  } else if (a.status === 'flat') {
    say = 'Già chiusa';
    title = `La ${name} non può accorciarsi oltre`;
    if (slide.id === 'main') {
      body = `<p>${notes}, ma la pompa è già tutta dentro. Di solito lo strumento è ancora freddo: suona qualche minuto e rimisura. Se non cambia, controlla il La di riferimento (ora ${session.a4} Hz).</p>`;
      controls = button('primary', 'remeasure', 'Rimisura') + button('secondary', 'next', 'Continua comunque');
    } else {
      body = `<p>${notes}, ma la pompa è già tutta dentro. Lasciala chiusa. ${plan}</p>`;
      controls = button('primary', 'next', goOn) + button('secondary', 'remeasure', 'Rimisura');
    }
  } else if (a.status === 'stuck') {
    say = `${a.to} mm`;
    title = `La ${name} è al massimo`;
    body = `<p>${notes} e la pompa non esce di più. Lasciala a ${a.to} mm. ${plan}</p>`;
    controls = button('primary', 'next', goOn) + button('secondary', 'remeasure', 'Rimisura');
  } else {
    say = `${a.to} mm`;
    title = `Lascia la ${name} a ${a.to} mm`;
    body = `<p>${notes}. Dopo tre correzioni la misura cambia ancora: ormai conta più la stabilità del suono che la pompa. Vai avanti, oppure riprova a labbra riposate.</p>`;
    controls = button('primary', 'next', goOn) + button('secondary', 'remeasure', 'Rimisura');
  }

  const readings = [...a.readings].sort((p, q) => p.midi - q.midi);
  const table = readings.map((r) => `<div><dt>${noteLabel(r, readings)}</dt><dd>${signed(r.cents)} cent</dd></div>`).join('');
  layout(`advice ${a.status}`, `${stepsBar()}
    ${slideDrawing({ from: a.from, to: a.to, span: Math.max(30, a.to, a.from), ruler: true })}
    <p class="say" role="status">${say}</p>`,
  `<h1>${title}</h1>${body}
    <details><summary>Le note misurate</summary><dl>${table}</dl></details>
    <div class="actions">${controls}</div>`);
}

/** A quanti millimetri si ferma la pompa? */
function showStopQuestion() {
  const { advice: a, slide } = session;
  const top = a.to - 1;
  const start = Math.min(top, a.from || Math.round(a.to / 2));
  actual = { [slide.id]: start };
  layout('advice stop', `${stepsBar()}
    ${slideDrawing({ from: start, to: start, span: Math.max(30, a.to) })}
    <p class="say" id="stop-mm">${start} mm</p>`, `
    <h1>Dove si ferma la pompa?</h1>
    <p>Estraila finché esce senza forzare e senza ballare, poi misura il tubo interno scoperto. Me ne ricorderò anche le prossime volte.</p>
    <input type="range" name="stop" min="0" max="${top}" value="${start}" aria-label="Millimetri di fine corsa">
    <div class="actions">${button('primary', 'stopped', 'Si ferma qui, verifica')}${button('secondary', 'back', 'Torna al consiglio')}</div>`);
}

const moveText = (from, to) => `da ${from} a ${to} mm`;

function showRetouch() {
  pauseListening();
  const { retouch, slides, positions, instrument } = session;
  const { moves, before, after, stage } = retouch;
  const moved = slides.filter((s) => s.id in moves);
  const widest = Math.max(30, ...moved.flatMap((s) => [moves[s.id], positions[s.id]]));
  const hero = moved.length
    ? `<ol class="rack">${moved.map((s) => `<li><span>${s.short}</span>
      ${slideDrawing({ from: positions[s.id], to: moves[s.id], span: widest })}<b>${moves[s.id]} mm</b></li>`).join('')}</ol>`
    : '<p class="say">Le pompe restano dove sono</p>';
  actual = { ...moves };

  let title;
  let intro;
  let changes = '';
  if (stage === 'fix') {
    title = 'Un’ultima correzione';
    intro = 'La verifica mostra che serve ancora uno spostamento. Poi riascolto le note interessate.';
  } else {
    const blocked = slides.filter((s) => session.blocked[s.id]).map((s) => s.name.toLowerCase());
    title = moved.length ? 'Ritocca le altre pompe' : 'Usa posizioni alternative';
    intro = `La ${blocked.join(' e la ')} non può correggere oltre. ${moved.length
      ? 'Con questi spostamenti e qualche posizione alternativa lo strumento suona più intonato.'
      : 'Con qualche posizione alternativa lo strumento suona più intonato.'}`;
    const rows = after.map((n, i) => ({ ...n, old: before[i].normalError, gain: Math.abs(before[i].normalError) - Math.abs(n.pickError) }));
    const list = (heading, items) => (items.length ? `<h2>${heading}</h2><ul class="notes">${items.map((n) => noteRow(
      instrument.fundamentalMidi + n.pitch,
      n.pick ? insteadText(n.pick, n.normal) : fingerText(n.normal.press),
      `${moveCents(n.old, n.pickError)}, stimato`,
    )).join('')}</ul>` : '');
    changes = list('Cosa migliora', rows.filter((n) => n.gain >= 5).sort((p, q) => q.gain - p.gain))
      + list('Cosa peggiora', rows.filter((n) => n.gain <= -5).sort((p, q) => p.gain - q.gain));
  }
  layout(`advice retouch ${stage}`, `${plainBar('Ritocco finale')}${hero}`, `
    <h1>${title}</h1><p>${intro}</p>
    <div class="actions">${moved.map((s) => stepper(s.id, `${s.short} ${moveText(positions[s.id], moves[s.id])}`, moves[s.id])).join('')}
      ${button('primary', 'retouched', moved.length ? 'Fatto, verifica' : 'Verifica le posizioni')}
      ${button('secondary', 'decline', moved.length ? 'Lascia le pompe come sono' : 'Salta la verifica')}</div>
    ${changes}`);
}

/** Le posizioni da usare dopo un ritocco, e le note da aiutare con le labbra. */
function fingeringsSection(fingerings) {
  const row = (n) => (n.pick
    ? noteRow(n.midi, insteadText(n.pick, n.normal),
      `${moveCents(n.normalError, n.pickError)}, ${n.measured ? 'misurato' : 'stimato'}`)
    : noteRow(n.midi, fingerText(n.normal.press),
      `${n.normalError > 0 ? 'abbassala' : 'alzala'} di circa ${Math.abs(Math.round(n.normalError))} cent`));
  const part = (title, items) => (items.length ? `<h2>${title}</h2><ul class="notes">${items.map(row).join('')}</ul>` : '');
  return part('Posizioni da usare', fingerings.filter((n) => n.pick))
    + part('Da correggere con le labbra', fingerings.filter((n) => !n.pick));
}

function showSummary(result, fresh) {
  stopListening();
  const model = new Session(result);
  const widest = Math.max(30, ...Object.values(result.positions));
  const rows = model.slides.map((s) => `<li><span>${s.short}</span>
    ${slideDrawing({ to: result.positions[s.id], span: widest })}<b>${result.positions[s.id]} mm</b></li>`).join('');
  const semitones = (press) => press.reduce((n, v) => n + VALVE_SEMITONES[v], 0);
  const combos = result.combinations.filter((c) => c.cents > TOLERANCE).map((c) => {
    const tip = c.instead
      ? `Usa ${c.instead.join('+')}${c.insteadCents > TOLERANCE ? `, che cresce solo di ${Math.round(c.insteadCents)} cent` : ''}.`
      : `Correggi con le labbra, oppure estrai il 1° di altri ${Math.round(pullForCents(model.length, semitones(c.press), c.cents))} mm mentre suoni.`;
    return `<div><dt>${c.press.join('+')}</dt><dd>Cresce di circa ${Math.round(c.cents)} cent. ${tip}</dd></div>`;
  }).join('');
  layout('summary', `${plainBar(`${model.instrument.name}, La a ${result.a4} Hz`)}<ol class="rack">${rows}</ol>`, `
    <h1>${fresh ? 'Strumento intonato' : 'Ultima intonazione'}</h1>
    <p>Sono le estrazioni a partire dalle pompe chiuse. Se cambia la temperatura, ritocca solo la generale.</p>
    ${result.fingerings ? fingeringsSection(result.fingerings) : combos ? `<h2>Combinazioni che restano crescenti</h2>
      <p class="note">È un limite degli ottoni a pistoni, non delle tue pompe. Valori calcolati, non misurati.</p>
      <dl class="combos">${combos}</dl>` : ''}
    <div class="actions"><button class="primary" data-act="home">Torna all’inizio</button></div>`);
}

function showSession() {
  if (session.phase === 'measure') listenForNote();
  else if (session.phase === 'advice') showAdvice();
  else if (session.phase === 'retouch') showRetouch();
  else {
    const result = { ...session.summary(), date: Date.now() };
    saved.last[result.instrumentId] = result;
    session = null;
    showSummary(result, true);
  }
  save();
}

// --- Ascolto ---

const listener = new Listener({ simulated });
let wakeLock = null;
let request = 0; // annulla gli avvii del microfono superati da altri comandi

listener.onLost = () => {
  if (app.classList.contains('measure')) {
    showPrepare('Il microfono si è scollegato. Ricollegalo e riprendi: le misure già fatte sono salve.');
  }
};

/** Smette di analizzare ma tiene il microfono: così il telefono non richiede il permesso a ogni pompa. */
function pauseListening() {
  request++;
  clearInterval(timer);
  listener.onFrame = null;
}

function stopListening() {
  pauseListening();
  listener.stop();
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}

async function beginListening() {
  const mine = ++request;
  clearInterval(timer);
  listener.onFrame = null;
  try {
    await listener.start();
  } catch (error) {
    if (mine === request) showPrepare(microphoneProblem(error));
    return;
  }
  if (mine !== request) {
    if (!app.classList.contains('measure')) listener.stop();
    return;
  }
  showSession();
  // Lo schermo non deve spegnersi mentre si suona.
  wakeLock ??= (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
}

// In secondo piano il microfono si spegne; tornando all'app si riprende dalla stessa nota.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (listener.context) stopListening();
  } else if (app.classList.contains('measure')) beginListening();
});

function listenForNote(afterTake = false) {
  const { note, notes } = session;
  showMeasure();
  const tracker = new NoteTracker({ midi: note.midi, a4: session.a4, needRelease: afterTake });
  const label = noteLabel(note, notes);
  const wanted = noteInfo(note.midi).name;
  const say = document.getElementById('say');
  const slide = app.querySelector('.slide');
  let quietSince = null;
  let shown = '';
  const tell = (text) => {
    if (text !== shown) say.textContent = shown = text;
  };

  listener.onFrame = (frame) => {
    const r = tracker.push(frame);
    slide.style.setProperty('--breath', r.state === 'release' ? 1 : r.progress ?? 0);
    slide.classList.toggle('wrong', r.state === 'wrong');
    if (r.state !== 'silence') quietSince = null;
    else quietSince ??= frame.time;

    if (r.state === 'done') {
      listener.onFrame = null;
      session.addTake(r.cents);
      save();
      if (session.phase === 'measure') listenForNote(true);
      else showSession();
    } else if (r.state === 'release') tell('Presa, stacca la nota');
    else if (r.state === 'unstable') tell('La nota si muove, tienila ferma');
    else if (r.state === 'wrong') {
      const heard = noteInfo(r.midi).name;
      tell(heard === wanted
        ? `Serve il ${heard} più ${r.midi > note.midi ? 'grave' : 'acuto'}`
        : `Sento ${heard}, serve ${label}`);
    } else if (r.state === 'silence') {
      tell(frame.time - quietSince > 12 ? 'Non sento nulla: avvicinati al microfono' : `Suona ${label}`);
    } else tell('Ti sento, tieni la nota');
  };
}

// --- Strumento simulato (?sim=1) ---

let virtual = null;

/** ?sim=1&stop=v1:8,main:10 simula pompe che si fermano prima. */
const stops = Object.fromEntries((new URLSearchParams(location.search).get('stop') ?? '')
  .split(',').filter(Boolean).map((part) => [part.split(':')[0], Number(part.split(':')[1])]));

function addSimulator() {
  const bar = document.createElement('div');
  bar.className = 'sim';
  bar.innerHTML = `<span>Simulazione</span><button data-act="sim-right">Suona la nota</button>
    <button data-act="sim-wrong">Suona una nota sbagliata</button>`;
  app.append(bar);
}

function simulate(wrong) {
  virtual ??= new VirtualInstrument(session.instrument, session.a4, { response: 0.85, stops });
  virtual.positions = session.positions;
  const { press } = session.note;
  const partial = wrong ? (session.note.partial === 3 ? 4 : 3) : session.note.partial;
  listener.player?.play(virtual.frequency(partial, press));
}

// --- Comandi ---

function setActual(id, step) {
  actual[id] = Math.max(0, actual[id] + step);
  document.getElementById(`mm-${id}`).textContent = `${actual[id]} mm`;
}

/** Va avanti: riapre il microfono se c'è da suonare, altrimenti mostra la schermata. */
function proceed() {
  if (session.phase === 'measure') beginListening();
  else showSession();
}

const actions = {
  home: showHome,
  pick({ id }) {
    session = new Session({ instrumentId: id, valves: saved.valves[id], a4: saved.a4, limits: saved.limits[id] });
    virtual = null;
    showPrepare();
  },
  last: ({ id }) => showSummary(saved.last[id], false),
  resume: () => (session.phase === 'measure' ? showPrepare() : showSession()),
  warm: (_, el) => startWarmup(el),
  listen: beginListening,
  remeasure() {
    session.remeasure();
    beginListening();
  },
  less: ({ id }) => setActual(id, -1),
  more: ({ id }) => setActual(id, 1),
  forget({ id }) {
    delete saved.limits[id];
    if (session?.instrumentId === id) session.limits = {};
    save();
    showHome();
  },
  stops: showStopQuestion,
  back: () => showSession(),
  stopped() {
    session.reportLimit(actual[session.slide.id]);
    beginListening();
  },
  retouched() {
    session.acceptRetouch(actual);
    proceed();
  },
  decline() {
    session.declineRetouch();
    proceed();
  },
  moved() {
    session.confirmMove(actual[session.slide.id]);
    beginListening();
  },
  next() {
    session.nextSlide();
    proceed();
  },
  'sim-right': () => simulate(false),
  'sim-wrong': () => simulate(true),
};

app.addEventListener('click', (event) => {
  const el = event.target.closest('[data-act]');
  if (el) actions[el.dataset.act](el.dataset, el);
});

app.addEventListener('input', ({ target }) => {
  if (target.name !== 'stop') return;
  const mm = Number(target.value);
  actual[session.slide.id] = mm;
  document.getElementById('stop-mm').textContent = `${mm} mm`;
  const scale = 130 / Math.max(30, session.advice.to);
  app.querySelector('.slide').style.setProperty('--to', `${mm * scale}px`);
});

app.addEventListener('change', ({ target }) => {
  const value = Number(target.value);
  if (target.name === 'a4') saved.a4 = value;
  else if (target.name.startsWith('valves-')) {
    const id = target.name.slice('valves-'.length);
    saved.valves[id] = value;
    app.querySelector(`.pick[data-id=${id}] svg`).outerHTML = instrumentDrawing(id, value);
  } else return;
  save();
});

showHome();

// Sul sito pubblicato l'app si può installare e funziona anche senza rete.
if (location.protocol === 'https:') navigator.serviceWorker?.register('sw.js').catch(() => {});
