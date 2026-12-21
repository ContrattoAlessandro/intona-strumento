import { FAMILIES, configFromId, noteInfo, optionsFor, resolveInstrument } from './instruments.js';
import { TOLERANCE, midiToHz } from './acoustics.js';
import {
  blockedPlan, closeSlidesText, fingerText, insteadText, liveTip, lowerFirst, noteLabel, playedWith, pressText,
} from './texts.js';
import { emptyData, loadSaved, setupFor } from './storage.js';
import { Session } from './session.js';
import { NoteTracker } from './tracker.js';
import { Listener, microphoneProblem } from './audio.js';
import { VirtualInstrument } from './simulator.js';
import { instrumentDrawing, slideDrawing, staffDrawing, valvesDrawing } from './drawings.js';

const app = document.getElementById('app');
const simulated = new URLSearchParams(location.search).get('sim') === '1';
const STORE = simulated ? 'intona-sim' : 'intona';
const WARMUP_SECONDS = 5 * 60;
const HIGH_NOTE = 400; // hertz: da qui in su l'ascolto è più fine

// --- Dati salvati sul dispositivo ---

let saved = emptyData();
let session = null;
try {
  saved = loadSaved(JSON.parse(localStorage.getItem(STORE)));
  if (saved.session) session = Session.restore(saved.session);
} catch {
  saved.session = null; // dati illeggibili: si riparte da capo
}

function save() {
  saved.session = session;
  if (session) saved.limits[session.instrument.id] = session.limits;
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
const pitchWord = (c) => (exact(c) ? 'entro 1 cent dal riferimento'
  : `${c > 0 ? 'crescenti' : 'calanti'} di ${Math.abs(Math.round(c))} cent`);
const moveCents = (from, to) => `da ${signed(from)} a ${signed(to)} cent`;
const button = (kind, act, text) => `<button class="${kind}" data-act="${act}">${text}</button>`;

/** Contatore in millimetri. */
const stepper = (id, label, mm) => `<div class="stepper"><span id="label-${id}">${label}</span>
  <button data-act="less" data-id="${id}" aria-label="Un millimetro in meno">−</button>
  <output id="mm-${id}" aria-labelledby="label-${id}">${mm} mm</output>
  <button data-act="more" data-id="${id}" aria-label="Un millimetro in più">+</button></div>`;

/** Una nota per riga, con il pentagramma per distinguere le ottave. */
const noteRow = ({ reading }, midi, title, detail) => `<li>${staffDrawing(midi, reading)}
  <div><b>${noteInfo(midi, reading).name}</b> ${title}<small>${detail}</small></div></li>`;

// --- Schermate ---

function layout(kind, hero, desk) {
  app.className = kind;
  app.innerHTML = `<section class="case">${hero}</section><section class="desk">${desk}</section>`;
  scrollTo(0, 0);
}

const plainBar = (text) => `<header class="bar"><span class="who">${text}</span><button class="quiet" data-act="home">Esci</button></header>`;

function stepsBar() {
  const { slides, step } = session;
  if (slides.length > 5 || window.innerWidth < 460) {
    return `<header class="bar"><div class="steps-many"><p>Pompa ${step + 1} di ${slides.length}: <b>${slides[step].short}</b></p>
      <progress max="${slides.length}" value="${step}" aria-hidden="true"></progress></div>
      <button class="quiet" data-act="home">Esci</button></header>`;
  }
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
  const choices = Object.entries(FAMILIES).map(([id, family]) => `
    <button class="pick" data-act="pick" data-id="${id}">${instrumentDrawing(resolveInstrument(setupFor(saved, id)))}<span>${family.name}</span></button>`).join('');
  const last = Object.entries(saved.last).sort(([, a], [, b]) => b.date - a.date).map(([id, l]) => {
    const when = new Date(l.date).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
    return `<button class="row" data-act="last" data-id="${id}">
      <span>${resolveInstrument(l.config).title}. Intonazione del ${when}</span><b>Rivedi</b></button>`;
  }).join('');
  const resume = session
    ? button('primary', 'resume', `Riprendi ${lowerFirst(session.instrument.name)}, ${session.retouch ? 'ritocco finale' : lowerFirst(session.slide.name)}`) : '';
  const stops = Object.entries(saved.limits).filter(([, l]) => Object.keys(l).length).map(([id, l]) => {
    const { slides, title } = resolveInstrument(configFromId(id));
    const list = slides.filter((s) => s.id in l).map((s) => `${s.short} a ${l[s.id]} mm`).join(', ');
    return `<button class="row" data-act="forget" data-id="${id}">
      <span>${title}. Fine corsa: ${list}</span><b>Dimentica</b></button>`;
  }).join('');
  layout('home', `<p class="brand">Intona</p>${resume}<h1>Scegli il tuo strumento</h1><div class="picks">${choices}</div>`, `
    ${last || stops ? `<div><h2>Le tue intonazioni</h2>${last}${stops}</div>`
    : '<div class="guide"><p class="eyebrow">Guida rapida</p><h2>Come funziona</h2><ol><li><b>Prepara lo strumento</b>Controlla il modello e scaldalo con note lunghe.</li><li><b>Suona le note indicate</b>Segui il pentagramma e le posizioni sullo schermo.</li><li><b>Regola e verifica</b>Muovi una pompa per volta, poi ripeti le note.</li></ol><p class="note">Ti servono il microfono e un righello in millimetri. L’audio resta sul dispositivo.</p></div>'}`);
}

let setup = null; // la variante che si sta scegliendo

/** Taglio, modello, lettura: solo le scelte che per quello strumento esistono davvero. */
function showSetup() {
  const options = optionsFor(setup);
  setup = options.config;
  const instrument = resolveInstrument(setup);
  const group = (name, legend, items, current) => (items.length < 2 ? '' : `<fieldset><legend>${legend}</legend>
    <div class="choices ${items.some((i) => i.label.length > 6) ? 'wide' : ''}">${items.map((i) => `<label>
      <input type="radio" name="${name}" value="${i.id}" ${i.id === current ? 'checked' : ''}><span>${i.label}</span></label>`).join('')}</div></fieldset>`);
  layout('setup', `${plainBar(instrument.name)}${instrumentDrawing(instrument)}<p class="say">${instrument.title}</p>`, `
    <h1>Com’è il tuo strumento?</h1>
    ${options.readings.length > 1 ? '<p class="note">Scegli la lettura del tuo spartito. Cambiano le note sullo schermo, non il suono atteso.</p>' : ''}
    ${group('key', options.keyLabel, options.keys, setup.key)}
    ${group('build', instrument.family === 'trombone' ? 'Modello' : `Quanti ${instrument.words}`, options.builds, setup.build)}
    ${group('action', 'Meccanica', options.actions, setup.action)}
    ${group('reading', 'Come leggi le note', options.readings, setup.reading)}
    <details class="advanced"><summary>La di riferimento · <span id="tuning">${saved.a4}</span> Hz</summary>
    <p class="note">Scegli lo stesso La della tua banda, orchestra o accordatore.</p>
    ${group('a4', 'La di riferimento, in hertz', [440, 441, 442, 443].map((v) => ({ id: v, label: String(v) })), saved.a4)}</details>
    ${session ? '<p class="warn">Una nuova sessione sostituirà quella in pausa.</p>' : ''}
    <div class="actions">${button('primary', 'start', session ? 'Inizia una nuova sessione' : 'Continua')}
    ${session ? button('secondary', 'resume', 'Riprendi la sessione precedente') : ''}</div>`);
}

let timer = null;

function showPrepare(problem = '') {
  clearInterval(timer);
  const started = session.step > 0 || session.moves > 0 || session.readings.length > 0 || session.takes.length > 0 || session.retouch || session.paused;
  layout('prepare', `${plainBar(session.instrument.name)}
    ${slideDrawing({ from: started ? session.positions[session.slide.id] : 0, to: started ? session.positions[session.slide.id] : 0, span: Math.max(40, session.positions[session.slide.id]), label: started ? 'Posizione salvata' : 'Pompa completamente chiusa', legs: session.slide.legs })}<p class="say" id="clock" role="timer">5:00</p>`, `
    <h1>${started ? 'Riprendiamo da dove eri' : 'Chiudi le pompe e scalda lo strumento'}</h1>
    <p>${started
    ? 'Lascia le pompe dove le hai messe. Se lo strumento si è raffreddato, scaldalo di nuovo con note lunghe.'
    : `${closeSlidesText(session.instrument)} Poi suona note lunghe nel registro medio: a freddo l’intonazione può cambiare.`}</p>
    <p class="error" id="problem" role="alert">${problem}</p>
    <div class="actions">
      <button class="primary" data-act="warm">Avvia i 5 minuti</button>
      <button class="secondary" data-act="listen">È già caldo, ascolta</button>
    </div>
    <p class="note">La a ${session.a4} Hz · Il suono resta sul dispositivo.</p>`);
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
    clock.textContent = '5 minuti';
    listen.className = 'primary';
    listen.textContent = 'Comincia ad ascoltare';
  };
  clearInterval(timer);
  timer = setInterval(tick, 250);
  tick();
}

function showMeasure() {
  const { note, notes, retouch, instrument } = session;
  const label = noteLabel(note, notes, instrument.reading);
  const at = session.positions[retouch ? note.slideId : session.slide.id] ?? 0;
  const legs = retouch ? 2 : session.slide.legs;
  const count = `${session.isCheck ? 'Verifica, nota' : 'Nota'} ${session.noteIndex + 1} di ${notes.length}`;
  const take = session.isCheck ? '' : `, ${['prima', 'seconda', 'terza'][session.takes.length]} volta`;
  layout('measure', `${retouch ? plainBar('Ritocco finale') : stepsBar()}
    ${slideDrawing({ from: at, to: at, span: Math.max(40, at), label: 'Avanzamento della nota', legs })}
    <p class="say" id="say" aria-live="polite">Suona ${label}</p>`, `
    <p class="eyebrow">${count}${take}</p>
    <div class="score">${staffDrawing(note.midi, instrument.reading)}
      <div><h1>${label}</h1>${valvesDrawing(note.press, instrument)}<p>${pressText(instrument, note)}</p></div></div>
    <p>${retouch && !note.slideId ? `È una posizione alternativa: controlla bene i ${instrument.words}. ` : ''}${session.takes.length === 2 ? 'Le prime due misure sono diverse. Ripeti la nota con un soffio regolare.' : 'Tieni la nota per circa 3 secondi, senza correggerla con le labbra.'}</p>
    <div class="foot">${button('secondary','pause','Fai una pausa')}<button class="link" data-act="remeasure">${retouch ? 'Ricomincia la verifica' : 'Ricomincia questa pompa'}</button></div>`);
  if (simulated) addSimulator();
}

function showRetry() {
  stopListening();
  const label = noteLabel(session.note, session.notes, session.instrument.reading);
  layout('retry', `${plainBar(session.instrument.name)}${staffDrawing(session.note.midi, session.instrument.reading)}
    <p class="say">${label}</p>`, `
    <p class="eyebrow">Nota ${session.noteIndex + 1} di ${session.notes.length}</p>
    <h1>La nota è ancora instabile</h1>
    <p>Lascia le pompe dove sono. Ripeti ${label} con un soffio regolare, lontano da altre sorgenti sonore.</p>
    <p class="note">Ripartirai da questa nota. Le altre misure restano salvate.</p>
    <div class="actions">${button('primary','retry','Riprova')}${button('secondary','pause','Fai una pausa')}</div>`);
}

let actual = {}; // millimetri a cui l'utente dice di aver messo le pompe

function showAdvice() {
  pauseListening();
  const a = session.advice;
  const { slide, instrument } = session;
  const name = lowerFirst(slide.name);
  const next = session.slides[session.step + 1];
  const goOn = next ? `Passa alla ${lowerFirst(next.name)}`
    : session.needsRetouch ? 'Cerca posizioni alternative' : 'Vedi il riepilogo';
  const plan = blockedPlan(instrument, a.status, Boolean(next));
  const notes = `Le note ${playedWith(instrument, slide)} risultano in media ${pitchWord(a.error)}`;
  const move = a.to - a.from;
  let say;
  let title;
  let body;
  let controls;
  actual = { [slide.id]: a.to };

  if (a.status === 'move') {
    say = `<small>Posizione finale stimata</small>${a.to} mm`;
    if (a.from === 0) title = `Estrai la ${name} di ${a.to} mm`;
    else if (a.to === 0) title = `Richiudi del tutto la ${name}`;
    else title = `${move > 0 ? 'Estrai ancora' : 'Fai rientrare'} di ${Math.abs(move)} mm la ${name}`;
    body = `<p>${notes}. ${a.to > 0 ? `Misura dalla posizione chiusa. Il tubo interno deve restare scoperto di ${a.to} mm${a.from > 0 ? ' in totale' : ''}.` : ''}
      ${slide.hint ?? ''}</p>
      ${a.capped ? `<p>Servirebbe di più, ma questa pompa si ferma a ${a.to} mm. Mettila lì e verifico quanto resta.</p>` : ''}
      ${a.long ? '<p class="warn">È un’estrazione insolitamente lunga. Se la pompa balla o sta per sfilarsi fermati e tocca “Non esce fin lì”.</p>' : ''}`;
    controls = stepper(slide.id, 'Pompa messa a', a.to) + button('primary', 'moved', 'Fatto, verifica')
      + (move > 0 && !a.capped ? button('secondary', 'stops', 'Non esce fin lì') : '');
  } else if (a.status === 'ok') {
    say = 'Entro ±5 cent';
    title = `${slide.name} a posto`;
    body = `<p>${notes}${exact(a.error) ? '' : ', entro la tolleranza scelta'}. ${a.to === 0 ? 'Lasciala chiusa.' : `Resta a ${a.to} mm.`}</p>`;
    controls = button('primary', 'next', goOn);
  } else if (a.status === 'flat') {
    say = 'Già chiusa';
    title = `La ${name} non può accorciarsi oltre`;
    if (slide.id === 'main') {
      body = `<p>${notes}, ma la pompa è già tutta dentro. Se lo strumento è freddo, suona qualche minuto e rimisura. Se non cambia, controlla il La di riferimento (ora ${session.a4} Hz).${instrument.coulisse ? ` ${plan}` : ''}</p>`;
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
    body = `<p>${notes}. Lo scarto resta oltre la tolleranza. Controlla la posizione con il righello. Vai avanti, oppure riprova a labbra riposate.</p>`;
    controls = button('primary', 'next', goOn) + button('secondary', 'remeasure', 'Rimisura');
  }

  const readings = [...a.readings].sort((p, q) => p.midi - q.midi);
  const table = readings.map((r) => `<div><dt>${noteLabel(r, readings, instrument.reading)}</dt><dd>${signed(r.cents)} cent</dd></div>`).join('');
  layout(`advice ${a.status}`, `${stepsBar()}
    ${slideDrawing({ from: a.from, to: a.to, span: Math.max(30, a.to, a.from), ruler: true, legs: slide.legs })}
    <div class="say" role="status">${say}</div>`,
  `<h1>${title}</h1>${body}
    <details><summary>Le note misurate</summary><dl>${table}</dl><p class="note">Scarti rispetto al La a ${session.a4} Hz. + significa crescente, − calante. La stima tiene conto anche del peso delle note e, per le valvole, delle misure a vuoto.</p></details>
    <div class="actions">${controls}</div>`);
}

/** A quanti millimetri si ferma la pompa? */
function showStopQuestion() {
  const { advice: a, slide } = session;
  const top = a.to - 1;
  const start = Math.min(top, a.from || Math.round(a.to / 2));
  actual = { [slide.id]: start };
  layout('advice stop', `${stepsBar()}
    ${slideDrawing({ from: start, to: start, span: Math.max(30, a.to), legs: slide.legs })}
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
    const blocked = slides.filter((s) => session.blocked[s.id]).map((s) => lowerFirst(s.name));
    title = moved.length ? 'Ritocca le altre pompe' : 'Usa posizioni alternative';
    intro = `La ${blocked.join(' e la ')} ${blocked.length > 1 ? 'non possono' : 'non può'} correggere oltre. ${moved.length
      ? 'Con questi spostamenti e qualche posizione alternativa potresti ridurre lo scarto. Verifica le note dopo la regolazione.'
      : 'Con qualche posizione alternativa potresti ridurre lo scarto. Prova e confronta le note.'}`;
    const rows = after.map((n, i) => ({ ...n, old: before[i].normalError, gain: Math.abs(before[i].normalError) - Math.abs(n.pickError) }));
    const list = (heading, items) => (items.length ? `<h2>${heading}</h2><ul class="notes">${items.map((n) => noteRow(
      instrument,
      n.midi,
      n.pick ? insteadText(instrument, n.pick, n.normal) : fingerText(instrument, n.normal),
      `${moveCents(n.old, n.pickError)}, stimato`,
    )).join('')}</ul>` : '');
    changes = list('Cosa migliora', rows.filter((n) => n.gain >= 5).sort((p, q) => q.gain - p.gain))
      + list('Cosa peggiora', rows.filter((n) => n.gain <= -5).sort((p, q) => p.gain - q.gain));
  }
  layout(`advice retouch ${stage}`, `${plainBar('Ritocco finale')}${hero}`, `
    <h1>${title}</h1><p>${intro}</p>
    ${moved.some(s => moves[s.id] > s.longPull) ? '<p class="warn">Estrazione lunga. Se la pompa perde stabilità, lasciala nella posizione precedente e indica la misura effettiva.</p>' : ''}
    <div class="actions">${moved.map((s) => stepper(s.id, `${s.short} ${moveText(positions[s.id], moves[s.id])}`, moves[s.id])).join('')}
      ${button('primary', 'retouched', moved.length ? 'Fatto, verifica' : 'Verifica le posizioni')}
      ${button('secondary', 'decline', moved.length ? 'Lascia le pompe come sono' : 'Salta la verifica')}</div>
    ${changes}`);
}

/** Le posizioni da usare dopo un ritocco, e le note da aiutare con le labbra. */
function fingeringsSection(instrument, fingerings) {
  const row = (n) => (n.pick
    ? noteRow(instrument, n.midi, insteadText(instrument, n.pick, n.normal),
      `${moveCents(n.normalError, n.pickError)}, ${n.measured ? 'misurato' : 'stimato'}`)
    : noteRow(instrument, n.midi, fingerText(instrument, n.normal),
      `${n.normalError > 0 ? 'abbassala' : 'alzala'} di circa ${Math.abs(Math.round(n.normalError))} cent`));
  const part = (title, items) => (items.length ? `<h2>${title}</h2><ul class="notes">${items.map(row).join('')}</ul>` : '');
  return part('Posizioni da provare', fingerings.filter((n) => n.pick))
    + part('Da correggere con le labbra', fingerings.filter((n) => !n.pick));
}

function showSummary(result, fresh) {
  stopListening();
  const instrument = resolveInstrument(result.config);
  const widest = Math.max(30, ...Object.values(result.positions));
  const rows = instrument.slides.map((s) => `<li><span>${s.short}</span>
    ${slideDrawing({ to: result.positions[s.id], span: widest, legs: s.legs })}<b>${result.positions[s.id]} mm</b></li>`).join('');
  const combos = result.combinations.filter((c) => c.cents > TOLERANCE).map((c) => {
    const where = instrument.sides[c.side ?? 0].name;
    return `<div><dt>${c.press.join('+')}${where ? `<small>${where}</small>` : ''}</dt>
      <dd>Cresce di circa ${Math.round(c.cents)} cent. ${liveTip(instrument, result.a4, c, TOLERANCE)}</dd></div>`;
  }).join('');
  const outside = instrument.slides.filter(s => Math.abs(result.residuals?.[s.id]) > TOLERANCE);
  layout('summary', `${plainBar(`${instrument.title}. La a ${result.a4} Hz`)}<ol class="rack">${rows}</ol>`, `
    <h1>${fresh ? 'Riepilogo delle regolazioni' : 'Ultima intonazione'}</h1>
    ${outside.length ? `<p class="warn">Scarto oltre ±5 cent rispetto al riferimento di regolazione: ${outside.map(s => s.short).join(", ")}.</p>` : ""}
    <p>Le posizioni sono misurate a partire dalle pompe chiuse. Se cambia la temperatura, ricontrolla prima ${instrument.leadpipe ? 'il cannello' : 'la generale'}.</p>
    ${result.fingerings ? fingeringsSection(instrument, result.fingerings) : combos ? `<h2>Combinazioni che restano crescenti</h2>
      <p class="note">Sono stime del modello. Verifica ogni combinazione suonandola prima di correggere.</p>
      <dl class="combos">${combos}</dl>` : ''}
    <div class="actions"><button class="primary" data-act="home">Torna all’inizio</button></div>`);
}

function showSession() {
  if (session.phase === 'measure') listenForNote();
  else if (session.phase === 'retry') showRetry();
  else if (session.phase === 'advice') showAdvice();
  else if (session.phase === 'retouch') showRetouch();
  else {
    const result = { ...session.summary(), date: Date.now() };
    saved.last[session.instrument.id] = result;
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
  session.paused = false;
  save();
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
  const { reading } = session.instrument;
  const label = noteLabel(note, notes, reading);
  const wanted = noteInfo(note.midi, reading).name;
  listener.high = midiToHz(note.midi, session.a4) > HIGH_NOTE;
  const say = document.getElementById('say');
  const slide = app.querySelector('.slide');
  let quietSince = null;
  let unstableSince = null;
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

    if (r.state === 'unstable') {
      unstableSince ??= frame.time;
      if (frame.time - unstableSince >= 1.5) {
        session.takes = [];
        session.phase = 'retry';
        showSession();
        return;
      }
    } else unstableSince = null;

    if (r.state === 'done') {
      listener.onFrame = null;
      session.addTake(r.cents);
      save();
      if (session.phase === 'measure') listenForNote(true);
      else showSession();
    } else if (r.state === 'release') tell('Presa, stacca la nota');
    else if (r.state === 'unstable') tell('La nota si muove, tienila ferma');
    else if (r.state === 'wrong') {
      const heard = noteInfo(r.midi, reading).name;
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
  const { press, side } = session.note;
  const partial = wrong ? (session.note.partial === 3 ? 4 : 3) : session.note.partial;
  listener.player?.play(virtual.frequency(partial, press, side));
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
    setup = setupFor(saved, id);
    showSetup();
  },
  start() {
    saved.setups[setup.family] = setup;
    session = new Session({ config: setup, a4: saved.a4, limits: saved.limits[resolveInstrument(setup).id] });
    virtual = null;
    save();
    showPrepare();
  },
  last: ({ id }) => showSummary(saved.last[id], false),
  resume: () => (session.phase === 'measure' ? showPrepare() : showSession()),
  warm: (_, el) => startWarmup(el),
  listen: beginListening,
  retry() {
    session.retryNote();
    beginListening();
  },
  pause() {
    session.retryNote();
    session.paused = true;
    session.takes = [];
    save();
    showHome();
  },
  remeasure() {
    session.remeasure();
    beginListening();
  },
  less: ({ id }) => setActual(id, -1),
  more: ({ id }) => setActual(id, 1),
  forget({ id }) {
    delete saved.limits[id];
    if (session?.instrument.id === id) session.limits = {};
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
  if (target.type !== 'radio') return;
  if (target.name === 'a4') {
    saved.a4 = Number(target.value);
    document.getElementById('tuning').textContent = saved.a4;
    save();
    return;
  }
  setup = { ...setup, [target.name]: target.value };
  const at = scrollY;
  showSetup(); // le altre scelte possono cambiare
  scrollTo(0, at);
  app.querySelector(`input[name=${target.name}]:checked`)?.focus({ preventScroll: true });
});

showHome();

// Sul sito pubblicato l'app si può installare e funziona anche senza rete.
if (location.protocol === 'https:') navigator.serviceWorker?.register('sw.js').catch(() => {});
