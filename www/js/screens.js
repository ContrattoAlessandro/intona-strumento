// Le schermate: funzioni pure dai dati all'HTML, così si verificano anche senza browser.
// Ogni schermata ha una custodia di velluto (hero: lo strumento, la nota) e un banco (desk: le parole, i comandi).
import { FAMILIES, optionsFor, resolveInstrument } from './instruments.js';
import { TOLERANCE } from './acoustics.js';
import { OFF_PITCH } from './fingerings.js';
import { CARD, SCALE } from './ruler.js';
import { conditions, missingNotes, noteMap } from './results.js';
import {
  adviceText, closeSlidesText, fingerText, insteadText, liveTip, lowerFirst, measureText, nextText, noteLabel, noteParts,
  pitchText, pressText, retouchText, signed, upperFirst,
} from './texts.js';
import {
  gaugeDrawing, instrumentDrawing, mapDrawing, mapX, ringDrawing, rulerDrawing, slideDrawing, staffDrawing, valvesDrawing,
} from './drawings.js';

const data = (attributes) => Object.entries(attributes).map(([k, v]) => ` data-${k}="${v}"`).join('');
const button = (kind, act, text, { small = '', ...more } = {}) => `<button class="${kind}"${data({ act, ...more })}>${text}${small ? `<small>${small}</small>` : ''}</button>`;
const bar = (text, act = 'home', label = 'Inizio') => `<header class="bar"><p class="who">${text}</p>${button('quiet', act, label)}</header>`;
const heading = (text) => `<h1 tabindex="-1">${text}</h1>`;

/** Contatore, con un gradino per volta. */
const stepper = (act, id, label, value, unit) => `<div class="stepper"><span id="label-${id}">${label}</span>
  <button${data({ act, id, step: -1 })} aria-label="Uno in meno">−</button>
  <output id="value-${id}" aria-labelledby="label-${id}">${value} ${unit}</output>
  <button${data({ act, id, step: 1 })} aria-label="Uno in più">+</button></div>`;
const tuningStepper = (a4) => stepper('a4', 'a4', 'La di riferimento', a4, 'Hz');

const DAY = 24 * 60 * 60 * 1000;
/** "di oggi", "di ieri", "del 21 dicembre" */
export function dateText(date, now = Date.now()) {
  const day = (t) => new Date(t).toDateString();
  if (day(date) === day(now)) return 'di oggi';
  if (day(date) === day(now - DAY)) return 'di ieri';
  return `del ${new Date(date).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}`;
}

/** Le misure delle pompe, con il disegno in proporzione. */
function rack(instrument, positions, from = positions) {
  const slides = instrument.slides.filter((s) => s.id in positions);
  const span = Math.max(30, ...slides.flatMap((s) => [positions[s.id], from[s.id]]));
  return `<ol class="rack">${slides.map((s) => `<li><span>${s.short}</span>
    ${slideDrawing({ from: from[s.id], to: positions[s.id], span, legs: s.legs })}<b>${positions[s.id]} mm</b></li>`).join('')}</ol>`;
}
const positionsText = (instrument, positions) => instrument.slides.map((s) => `${s.short} <b>${positions[s.id]}</b>`).join(', ');

// --- Inizio ---

const guide = `<h2>Come funziona</h2>
  <ol class="guide"><li><b>Prepara lo strumento</b> Scegli il modello, chiudi le pompe e scaldalo con note lunghe.</li>
  <li><b>Suona le note indicate</b> Tienile ferme tre secondi, senza correggerle con le labbra.</li>
  <li><b>Sposta una pompa per volta</b> Ti dico a quanti millimetri metterla, poi riascolto e controllo.</li></ol>
  <p class="note">Servono il microfono e un righello in millimetri. Il suono resta sul dispositivo.</p>`;

/** Il catalogo. first: chi apre l'app per la prima volta non ha un inizio a cui tornare. */
export function catalogScreen({ first = false, setupOf }) {
  const picks = Object.entries(FAMILIES).map(([id, { name }]) => `<button class="pick"${data({ act: 'pick', id })}>
    ${instrumentDrawing(resolveInstrument(setupOf(id)))}<span>${name}</span></button>`).join('');
  return {
    kind: 'catalog',
    hero: `${first ? '<p class="brand">Intona</p>' : bar('Un altro strumento')}${heading('Quale strumento suoni?')}<div class="picks">${picks}</div>`,
    desk: `${guide}<div class="rows">${button('row', 'tuner', 'Accordatore', { small: 'Per leggere subito una nota qualsiasi' })}</div>`,
  };
}

/** Per chi torna: prima il suo strumento e quello che può farci. */
export function homeScreen({ instrument, a4, last = null, session = null, others = [], now }) {
  const { id } = instrument;
  const single = instrument.slides.length === 1;
  const paused = session?.instrument.id === id;
  const where = paused && (session.stage === 'slides' ? lowerFirst(session.slide.name)
    : { final: session.only ? 'ritocco della generale' : 'ultimo tocco', retouch: 'posizioni alternative', extra: 'note della mappa' }[session.stage]);
  const kind = (main) => (main ? 'primary' : 'row');
  const actions = [
    paused && button('primary', 'resume', 'Riprendi', { small: `Eri fermo qui: ${where}` }),
    last && !single && button(kind(!paused), 'retouch', 'Ritocco prima delle prove', { id, small: `Tre note a vuoto, si muove solo ${instrument.leadpipe ? 'il cannello' : 'la generale'}` }),
    button(kind(!paused && (!last || single)), 'full', last ? 'Intonazione completa' : 'Intona lo strumento', { id, small: single ? 'Tre note a vuoto per la pompa generale' : 'Tutte le pompe, una per volta' }),
    last && button('row', 'last', 'Ultime misure', { id, small: instrument.coulisse ? 'Le posizioni delle pompe' : 'Le posizioni delle pompe e la mappa delle note' }),
    button('row', 'tuner', 'Accordatore', { id, small: 'Legge qualsiasi nota e ricorda la posizione' }),
  ].filter(Boolean);
  const rows = others.map((o) => button('row', 'mine', o.instrument.title, { id: o.instrument.id, small: o.paused || !o.last ? 'In pausa' : `Misure ${dateText(o.last.date, now)}` })).join('');
  return {
    kind: 'home',
    hero: `<p class="brand">Intona</p>${instrumentDrawing(instrument)}<div class="mine">${heading(instrument.title)}
      ${last ? `<p>${positionsText(instrument, last.positions)} mm</p><p class="note">Misure ${dateText(last.date, now)}</p>` : ''}
      ${button('quiet', 'edit', `La a ${a4} Hz, ${lowerFirst(instrument.reading.label)}`, { id })}</div>`,
    desk: `<div class="rows">${actions.join('')}</div>
      <div class="rows"><h2>Altri strumenti</h2>${rows}${button('row', 'catalog', 'Aggiungi uno strumento')}</div>`,
  };
}

/** Taglio, modello, lettura: solo le scelte che per quello strumento esistono davvero. */
export function setupScreen(config, { a4, editing = false }) {
  const options = optionsFor(config);
  const instrument = resolveInstrument(options.config);
  const group = (name, legend, items) => (items.length < 2 ? '' : `<fieldset><legend>${legend}</legend>
    <div class="choices${items.some((i) => i.label.length > 6) ? ' wide' : ''}">${items.map((i) => `<label>
      <input type="radio" name="${name}" value="${i.id}"${i.id === options.config[name] ? ' checked' : ''}><span>${i.label}</span></label>`).join('')}</div></fieldset>`);
  const compensated = options.builds.some((b) => b.id.endsWith('c'));
  return {
    kind: 'setup',
    hero: `${bar(instrument.name)}${instrumentDrawing(instrument)}<p class="mine">${instrument.title}</p>`,
    desk: `${heading('Com’è il tuo strumento?')}
      ${group('key', options.keyLabel, options.keys)}
      ${group('build', instrument.family === 'trombone' ? 'Modello' : `Quanti ${instrument.words}`, options.builds)}
      ${compensated ? `<details><summary>Come riconosco un compensato?</summary>
        <p>Guarda dietro i ${instrument.words}. Se ognuno ha, oltre alla sua pompa, un secondo tubicino corto che non si sfila, lo strumento è compensato. Sugli euphonium compensati il 4° sta quasi sempre di lato, lontano dagli altri tre.</p></details>` : ''}
      ${group('action', 'Meccanica', options.actions)}
      ${group('reading', 'Come leggi le note', options.readings)}
      <div>${tuningStepper(a4)}<p class="note">Lo stesso La della tua banda o orchestra.</p></div>
      <div class="actions">${editing ? button('primary', 'keep', 'Salva') : button('primary', 'choose', 'Continua')}</div>`,
  };
}

/**
 * Prima di ascoltare.
 * mode: full | final | extra | resume. from: 'closed' o 'last', il punto di partenza di un'intonazione completa
 */
export function prepareScreen({ instrument, mode, from = 'closed', last = null, positions, a4, problem = '', replaces = false }) {
  const full = mode === 'full';
  const closed = full ? from === 'closed' : Object.values(positions).every((mm) => mm === 0);
  const title = { full: 'Prepara lo strumento', resume: 'Riprendiamo da dove eri' }[mode] ?? 'Rimetti le pompe a queste misure';
  const choice = full && last ? `<fieldset><legend>Da dove parti</legend><div class="choices wide">
    ${[['last', 'Dalle ultime misure'], ['closed', 'Da pompe chiuse']].map(([id, label]) => `<label>
      <input type="radio" name="from" value="${id}"${id === from ? ' checked' : ''}><span>${label}</span></label>`).join('')}</div></fieldset>` : '';
  const where = closed ? `<p>${closeSlidesText(instrument)}</p>` : `<p>${mode === 'resume' ? 'Le pompe devono essere qui, in millimetri' : 'Millimetri di tubo scoperto'}: ${positionsText(instrument, positions)}.</p>`;
  const warm = `Poi suona note lunghe nel registro medio: uno strumento freddo cala, e le misure non varrebbero.${
    instrument.live === 'mano' ? ' Tieni la mano nella campana come fai sempre: anche quella cambia l’intonazione.' : ''}`;
  const listen = full ? 'È già caldo, ascolta' : 'Comincia ad ascoltare';
  return {
    kind: 'prepare',
    hero: `${bar(instrument.title)}<div class="loop">${ringDrawing()}<p class="clock"><span id="clock" role="timer">5:00</span><small>di note lunghe</small></p></div>`,
    desk: `${heading(title)}${choice}${where}<p>${warm}</p>
      ${replaces ? '<p class="warn">L’intonazione in pausa si chiuderà: le sue misure non finite andranno perse.</p>' : ''}
      <p class="warn" id="problem" role="alert">${problem}</p>
      <div class="actions">${full ? button('primary', 'warm', 'Avvia i 5 minuti') + button('secondary', 'listen', listen)
    : button('primary', 'listen', listen) + button('secondary', 'warm', 'Avvia i 5 minuti')}</div>
      <p class="note">La a ${a4} Hz. Il suono resta sul dispositivo.</p>`,
  };
}

// --- Il percorso ---

const STAGES = { retouch: 'Posizioni alternative', final: 'Ritocco prima delle prove', extra: 'Mappa delle note' };

/** Le pompe già fatte, quella di adesso e quelle che mancano. */
function sessionBar(session) {
  const { slides, step, stage, only, positions } = session;
  if (only || stage === 'retouch') return bar(STAGES[stage], 'pause', 'Pausa');
  const item = (state, text, value = '') => `<li class="${state}"${state === 'now' ? ' aria-current="step"' : ''}><span>${text}</span>${value}</li>`;
  const items = slides.map((s, i) => {
    const past = stage === 'final' || i < step;
    return item(past ? 'past' : i === step ? 'now' : 'next', s.short, past ? ` <b>${positions[s.id]} mm</b>` : '');
  });
  if (slides.length > 1) items.push(item(stage === 'final' ? 'now' : 'next', 'Ultimo tocco'));
  return `<header class="bar"><ol class="steps" aria-label="Pompe da regolare">${items.join('')}</ol>${button('quiet', 'pause', 'Pausa')}</header>`;
}

/** Le note di questa pompa, con un pallino per ogni presa. */
function takesList(session) {
  const { control, ownNotes, noteIndex, takes, takesNeeded, isCheck, instrument } = session;
  const dots = (done, total) => `<span aria-hidden="true">${Array.from({ length: total }, (_, i) => `<i${i < done ? ' class="full"' : ''}></i>`).join('')}</span>`;
  const items = ownNotes.map((n, i) => {
    const now = !control && i === noteIndex;
    const past = !control && i < noteIndex;
    const total = now ? Math.max(takesNeeded, isCheck ? 1 : 2) : isCheck ? 1 : 2;
    return `<li${now ? ' class="now"' : ''}>${noteLabel(n, ownNotes, instrument.reading)} ${dots(past ? total : now ? takes.length : 0, total)}</li>`;
  });
  if (control) items.unshift(`<li class="now">Controllo ${dots(takes.length, takesNeeded)}</li>`);
  const label = control ? 'Nota di controllo' : `Nota ${noteIndex + 1} di ${ownNotes.length}`;
  return `<ol class="takes" aria-label="${label}${takes.length ? `, ${['', 'seconda', 'terza'][takes.length]} volta` : ''}">${items.join('')}</ol>`;
}

/** La nota da suonare dentro il suo tubo. tag: h1 mentre si suona, p quando il titolo è un altro. */
const noteBlock = ({ note, notes, instrument }, tag) => {
  const { name, register } = noteParts(note, notes, instrument.reading);
  return `<div class="loop">${ringDrawing()}<div class="note-now"><div id="staff">${staffDrawing(note.midi, instrument.reading)}</div>
    <div><${tag} class="name"${tag === 'h1' ? ' tabindex="-1"' : ''}>${name}${register ? `<small>${register}</small>` : ''}</${tag}>
    ${valvesDrawing(note.press, instrument)}<p>${pressText(instrument, note)}</p></div></div></div>`;
};

export function measureScreen(session) {
  const { note, notes, instrument, stage, only, slide, control, readings, takes } = session;
  const started = readings.length > 0 || takes.length > 0;
  const foot = [
    stage === 'extra' && !control && button('secondary', 'skip', 'Non ci arrivo, salta'),
    started && stage !== 'extra' && button('link', 'remeasure', stage === 'slides' ? 'Ricomincia questa pompa' : 'Ricomincia da capo'),
  ].filter(Boolean).join('');
  return {
    kind: 'measure',
    hero: `${sessionBar(session)}${noteBlock(session, 'h1')}
      <p class="say" id="say" role="status">Suona il ${noteLabel(note, notes, instrument.reading)}</p>${takesList(session)}`,
    desk: `<h2 class="roomy">${{ slides: slide.name, final: only ? STAGES.final : 'Ultimo tocco' }[stage] ?? STAGES[stage]}</h2>
      <p>${measureText(session)}</p><div class="foot">${foot}</div>`,
  };
}

export function retryScreen(session) {
  const label = noteLabel(session.note, session.notes, session.instrument.reading);
  return {
    kind: 'measure retry',
    hero: `${sessionBar(session)}${noteBlock(session, 'p')}`,
    desk: `${heading('Questa nota non sta ferma')}
      <p>Riposa le labbra un momento, poi ripeti il ${label} con un soffio regolare, lontano da chi sta suonando. Le pompe restano dove sono e le altre note sono salve.</p>
      <div class="actions">${button('primary', 'retry', 'Riprova')}</div>`,
  };
}

/** Che cosa ha sentito l'app, e perché consiglia quella misura. */
function whyDetails(session, { heard, reasons }) {
  const { advice, instrument, a4 } = session;
  const readings = [...advice.readings].sort((p, q) => p.midi - q.midi);
  const rows = readings.map((r) => `<div><dt>${noteLabel(r, readings, instrument.reading)}</dt><dd>${signed(r.cents)} cent</dd></div>`).join('');
  return `<details><summary>${heard}</summary><dl class="facts">${rows}</dl>${reasons.map((r) => `<p>${r}</p>`).join('')}
    <p class="note">Scarti sul La a ${a4} Hz: + cresce, − cala. La media dà più peso alle note centrali e toglie il difetto proprio di ogni armonico.</p></details>`;
}

/** Il pannello per chi ha messo la pompa a un'altra misura, o per chi non riesce ad arrivarci. */
const otherPosition = (slide, mm, open, canStop) => `<details${open ? ' open' : ''}><summary>È a un’altra misura${canStop ? ', o non esce di più' : ''}</summary>
  ${stepper('position', slide.id, 'Tubo scoperto', mm, 'mm')}
  ${canStop ? '<label class="check"><input type="checkbox" name="stop"> <span>Più di così non esce: ricordalo anche per le prossime volte</span></label>' : ''}</details>`;

/** ruler: lo schermo può fare da righello per questa misura */
export function adviceScreen(session, { ruler = false } = {}) {
  const { advice: a, slide, instrument } = session;
  const { title, body, ...why } = adviceText(session);
  const mm = `<span id="cta-${slide.id}">${a.to}</span> mm`;
  const next = button('primary', 'next', nextText(session));
  const again = button('secondary', 'remeasure', 'Riascolta');
  const controls = {
    move: () => button('primary', 'moved', a.to === 0 ? 'Fatto, è chiusa' : `Fatto, è a ${mm}`) + otherPosition(slide, a.to, false, a.to > a.from && !a.capped)
      + (ruler ? button('link', 'ruler', 'Usa lo schermo come righello') : ''),
    // Qui la pompa non va mossa, perché le note sono già state suonate: niente righello, solo dove si trova.
    doubt: () => button('primary', 'settle', `È a ${mm}`) + otherPosition(slide, a.to, true, false),
    ok: () => next,
    flat: () => (slide.id === 'main' ? button('primary', 'remeasure', 'Riascolta') + button('secondary', 'next', 'Continua comunque') : next + again),
    stuck: () => next + again,
    limit: () => next + again,
  }[a.status]();
  return {
    kind: `advice ${a.status}`,
    hero: `${sessionBar(session)}<figure class="where">${instrumentDrawing(instrument, slide.id)}<figcaption><b>${slide.name}</b> ${slide.hint ?? ''}</figcaption></figure>
      ${slideDrawing({ from: a.from, to: a.to, span: Math.max(30, a.to, a.from), legs: slide.legs, quota: true })}`,
    desk: `${heading(title)}${body ? `<p>${body}</p>` : ''}
      ${a.capped ? `<p>Servirebbe di più, ma questa pompa si ferma a ${a.to} mm.</p>` : ''}
      ${a.long ? '<p class="warn">È un’estrazione insolitamente lunga. Se la pompa balla o sta per sfilarsi, fermati prima e segna dove si trova.</p>' : ''}
      ${whyDetails(session, why)}<div class="actions">${controls}</div>`,
  };
}

/** Una nota per riga, con il pentagramma per distinguere le ottave. */
const noteRow = (instrument, { midi, name }, title, detail) => `<li>${staffDrawing(midi, instrument.reading)}
  <div><b>${name}</b> ${title}<small>${detail}</small></div></li>`;

export function retouchScreen(session) {
  const { retouch, slides, positions, instrument } = session;
  const { moves, before, after, round } = retouch;
  const moved = slides.filter((s) => s.id in moves);
  const { title, body } = retouchText(session);
  const changes = (text, items) => (items.length ? `<h2>${text}</h2><ul class="notes">${items.map((n) => noteRow(
    instrument,
    { midi: n.midi, name: noteLabel(n, [n], instrument.reading) },
    n.pick ? insteadText(instrument, n.pick, n.normal) : fingerText(instrument, n.normal),
    `Stima: da ${signed(n.old)} a ${signed(n.pickError)} cent`,
  )).join('')}</ul>` : '');
  const rows = round === 'fix' ? [] : after.map((n, i) => ({ ...n, old: before[i].normalError, gain: Math.abs(before[i].normalError) - Math.abs(n.pickError) }));
  return {
    kind: 'advice retouch',
    hero: `${sessionBar(session)}${moved.length ? rack(instrument, moves, positions) : '<p class="mine">Le pompe restano dove sono</p>'}`,
    desk: `${heading(title)}<p>${body}</p>
      ${moved.some((s) => moves[s.id] > s.longPull) ? '<p class="warn">Una di queste estrazioni è lunga. Se la pompa balla, fermati prima e segna dove si trova.</p>' : ''}
      <div class="actions">${button('primary', 'retouched', moved.length ? 'Fatto, riascolta' : 'Prova le posizioni')}
      ${moved.length ? `<details><summary>Una pompa è a un’altra misura</summary>${moved.map((s) => stepper('position', s.id, s.name, moves[s.id], 'mm')).join('')}</details>` : ''}
      ${button('secondary', 'decline', moved.length ? 'Lascia le pompe come sono' : 'Salta')}</div>
      ${changes('Che cosa migliora', rows.filter((n) => n.gain >= 5).sort((p, q) => q.gain - p.gain))}
      ${changes('Che cosa peggiora', rows.filter((n) => n.gain <= -5).sort((p, q) => p.gain - q.gain))}`,
  };
}

// --- Dopo ---

/** La riga che racconta la nota scelta sulla mappa. */
export function mapReadout(instrument, a4, row) {
  const how = row.pick ? insteadText(instrument, row.pick, row.normal) : fingerText(instrument, row.normal);
  const source = row.guess ? ': solo teoria, non l’ho mai sentita' : row.heard ? '' : ', stima dalle tue misure';
  const tip = row.off ? `${upperFirst(liveTip(instrument, a4, { ...row.position, error: row.error }))}.` : '';
  return `${staffDrawing(row.midi, instrument.reading)}<p><b>${row.name}</b> ${how}<small>${row.pick ? `Da ${signed(row.normalError)} a ${signed(row.error)} cent${source}.`
    : `${upperFirst(pitchText(row.error))}${source}.`} ${tip}</small></p>`;
}

function mapSection(instrument, result) {
  const rows = noteMap(instrument, result);
  if (!rows.length) return '';
  const worst = rows.reduce((best, r, i) => (!r.guess && Math.abs(r.error) > Math.abs(rows[best].error) || rows[best].guess ? i : best), 0);
  const missing = missingNotes(instrument, result);
  const list = (text, items, line) => (items.length ? `<h2>${text}</h2><ul class="notes">${items.map(line).join('')}</ul>` : '');
  const table = rows.map((r) => `<tr><th scope="row">${r.name}</th><td>${fingerText(instrument, r.position)}</td><td>${signed(r.error)}</td><td>${r.guess ? 'teoria' : r.heard ? 'sentita' : 'stima'}</td></tr>`).join('');
  return `<section class="mapping"><h2>La mappa delle note</h2>
    <p>Quanto si scosta ogni nota, dalla più grave alla più acuta. Dentro la fascia di ±${OFF_PITCH} cent non serve fare nulla.</p>
    <div class="map-box" id="map" role="slider" tabindex="0" aria-label="Nota" aria-valuemin="1" aria-valuemax="${rows.length}" aria-valuenow="${worst + 1}" style="--x:${mapX(worst, rows.length)}px">${mapDrawing(rows, OFF_PITCH)}</div>
    <div class="map-read" id="map-read">${mapReadout(instrument, result.a4, rows[worst])}</div>
    <p class="legend"><span class="heard">sentita</span><span>stimata</span>${rows.some((r) => r.guess) ? '<span class="theory">solo teoria</span>' : ''}</p>
    ${missing.length ? `<p>Delle note con il trattino so solo la teoria, e ogni strumento fa a modo suo.</p>
      ${button('secondary', 'extra', 'Completa la mappa', { id: instrument.id, small: `${missing.length === 1 ? 'Una nota' : `${['', '', 'Due', 'Tre', 'Quattro', 'Cinque'][missing.length] ?? missing.length} note`} a vuoto: ${missing.map((n) => noteLabel(n, missing, instrument.reading)).join(', ')}` })}` : ''}
    <details><summary>Tutte le note in tabella</summary><table><thead><tr><th scope="col">Nota</th><th scope="col">Posizione</th><th scope="col">Cent</th><th scope="col">Da dove</th></tr></thead><tbody>${table}</tbody></table></details></section>
    ${list('Posizioni da provare', rows.filter((r) => r.pick), (r) => noteRow(instrument, r, insteadText(instrument, r.pick, r.normal), `Da ${signed(r.normalError)} a ${signed(r.error)} cent${r.heard ? '' : ', stima'}`))}
    ${list('Note da aiutare mentre suoni', rows.filter((r) => r.off && !r.pick), (r) => noteRow(instrument, r, fingerText(instrument, r.normal), `${upperFirst(pitchText(r.error))}: ${liveTip(instrument, result.a4, { ...r.position, error: r.error })}`))}`;
}

function conditionsSection(instrument, result) {
  const { degrees, mm, tunings } = conditions(instrument, result);
  const at = result.positions.main;
  const row = (term, position) => `<div><dt>${term}</dt><dd>${position >= 0 ? `${position} mm` : 'chiusa, e può non bastare'}</dd></div>`;
  return `<h2>Se cambiano le condizioni</h2><p>Dove mettere la ${lowerFirst(instrument.slides[0].name)}, che adesso è a ${at} mm.</p>
    <dl class="facts">${row(`${degrees} °C in più`, at + mm)}${row(`${degrees} °C in meno`, at - mm)}${tunings.map((t) => row(`La a ${t.a4} Hz`, t.mm)).join('')}</dl>
    <p class="note">Sono stime: un ottone sale di circa 2 cent per grado. Prima di suonare conferma con il ritocco.</p>`;
}

/**
 * Le posizioni e tutto ciò che ne segue.
 * fresh: null se si riguardano le ultime misure, altrimenti che cosa è appena finito (full | final | extra)
 */
export function summaryScreen({ instrument, result, limits = {}, fresh = null, now }) {
  const outside = instrument.slides.filter((s) => Math.abs(result.residuals?.[s.id]) > TOLERANCE);
  const { main } = result.positions;
  const title = {
    full: outside.length ? 'Pompe regolate' : 'Strumento intonato',
    final: `${instrument.slides[0].short} a ${main} mm`,
    extra: 'Mappa completata',
  }[fresh] ?? `Misure ${dateText(result.date, now)}`;
  const text = {
    full: 'Sono millimetri di tubo scoperto. Restano salvati: la prossima volta basta il ritocco.',
    final: 'Le altre pompe restano dove sono.',
    extra: 'Ora le note acute vengono da quello che ho sentito, non dalla teoria.',
  }[fresh] ?? `Millimetri di tubo scoperto, con il La a ${result.a4} Hz.`;
  const stops = instrument.slides.filter((s) => s.id in limits);
  return {
    kind: 'summary',
    hero: `${bar(instrument.title)}${rack(instrument, result.positions)}`,
    desk: `${heading(title)}<p>${text}</p>
      ${outside.length ? `<p class="warn">Oltre i ±${TOLERANCE} cent: ${outside.map((s) => `${s.short} (${signed(result.residuals[s.id])})`).join(', ')}.</p>` : ''}
      ${mapSection(instrument, result)}${conditionsSection(instrument, result)}
      ${stops.length ? `<h2>Fine corsa segnati</h2><p>${stops.map((s) => `${s.short} a ${limits[s.id]} mm`).join(', ')}. ${button('link', 'forget', 'Dimenticali', { id: instrument.id })}</p>` : ''}
      ${result.report?.length ? button('link', 'copy', 'Copia i dati della prova', { id: instrument.id }) : ''}
      <div class="actions">${button('primary', 'home', 'Torna all’inizio')}</div>`,
  };
}

/** L'accordatore. Senza strumento legge solo i suoni reali. */
export function tunerScreen({ instrument = null, a4 }) {
  return {
    kind: 'tuner',
    hero: `<header class="bar"><h1 class="who" tabindex="-1">Accordatore</h1>${button('quiet', 'home', 'Inizio')}</header>
      <div class="tuner-note"><div id="staff"></div><p class="name" id="tuner-name">–</p></div>
      ${gaugeDrawing()}<p class="say" id="say">Suona una nota</p>`,
    desk: `<div id="tuner-tip"><p>${instrument && !instrument.coulisse ? 'Ti ricordo la posizione normale di ogni nota.' : 'Leggo qualsiasi nota, anche grave.'}</p></div>
      <p class="warn" id="problem" role="alert"></p>
      ${tuningStepper(a4)}<p class="note">${instrument ? `${instrument.title}. Nomi: ${lowerFirst(instrument.reading.label)}.` : 'Nomi delle note in suoni reali.'}</p>`,
  };
}

/** Sotto l'accordatore: come si fa questa nota, e che cosa ne dice la mappa. */
export function tunerTip(instrument, row, normal) {
  if (!normal) return '<p>Questa nota è fuori dal registro di questo strumento.</p>';
  const known = row && !row.guess ? `<p class="note">Sulla tua mappa ${pitchText(row.normalError)}.</p>` : '';
  return `${valvesDrawing(normal.press, instrument)}<p>${pressText(instrument, normal)}</p>${known}`;
}

// --- Il righello sullo schermo ---

export function rulerScreen({ slide, mm, scale }) {
  return {
    kind: 'ruler',
    hero: `${rulerDrawing(mm, scale, slide.legs)}`,
    desk: `${heading(`${slide.short} a ${mm} mm`)}<p>Appoggia il telefono al braccio della pompa, con la prima riga dove finisce il tubo fisso. Muovi la pompa fino alla seconda.</p>
      <div class="actions">${button('primary', 'moved', `Fatto, è a ${mm} mm`)}${button('link', 'back', 'Torna alle istruzioni')}${button('link', 'calibrate', 'Le misure non tornano? Ricalibra')}</div>`,
  };
}

export const cardWidth = (scale) => CARD * scale;

export function calibrateScreen({ scale }) {
  return {
    kind: 'ruler calibrate',
    hero: `<div class="card" id="card" style="width:${cardWidth(scale ?? SCALE.usual).toFixed(1)}px"><p>Il lato corto della tessera</p></div>`,
    desk: `${heading('Quanto è grande lo schermo?')}<p>Prendi una tessera: bancomat, patente o carta d’identità. Appoggia il lato corto sul riquadro e muovi il cursore finché i bordi combaciano.</p>
      <input type="range" name="scale" min="${SCALE.min}" max="${SCALE.max}" step="0.02" value="${scale ?? SCALE.usual}" aria-label="Larghezza del riquadro">
      <div class="actions">${button('primary', 'calibrated', 'Combacia')}${button('secondary', 'back', 'Annulla')}</div>`,
  };
}
