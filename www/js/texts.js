// Le parole dell'app: cambiano da strumento a strumento e da un esito all'altro. Solo funzioni pure.
import { noteInfo } from './instruments.js';
import { currentLength, openLength, pullForCents } from './acoustics.js';

export const lowerFirst = (text) => text[0].toLowerCase() + text.slice(1);
export const upperFirst = (text) => text[0].toUpperCase() + text.slice(1);
const whole = (cents) => Math.round(Math.abs(cents));

/** "+7", "−12", "0" */
export const signed = (cents) => (whole(cents) === 0 ? '0' : `${cents > 0 ? '+' : '−'}${whole(cents)}`);

/** Il nome, e "acuto" o "grave" quando nello stesso elenco compare in due ottave. */
export function noteParts(note, notes, reading) {
  const name = (midi) => noteInfo(midi, reading).name;
  const twin = notes.find((n) => n.midi !== note.midi && name(n.midi) === name(note.midi));
  return { name: name(note.midi), register: twin ? (note.midi > twin.midi ? 'acuto' : 'grave') : '' };
}
export function noteLabel(note, notes, reading) {
  const { name, register } = noteParts(note, notes, reading);
  return register ? `${name} ${register}` : name;
}

/** "il 2°", "il 2° e il 3°" */
const ordinals = (press) => press.map((p) => `il ${p}°`).join(', ').replace(/, (?=[^,]*$)/, ' e ');
const sideName = (instrument, side = 0) => instrument.sides[side].name;

/** Che cosa premere per suonare la nota. */
export function pressText(instrument, { press, side }) {
  if (instrument.coulisse) {
    if (press.length > 1) return 'Coulisse tutta chiusa, con tutte e due le ritorte';
    if (press.length) return `Coulisse tutta chiusa, con la ritorta in ${instrument.loops[press[0] - 1]}`;
    return `Coulisse tutta chiusa${['', ', senza ritorta', ', senza ritorte'][instrument.valves]}`;
  }
  const text = press.length ? `Premi ${ordinals(press)}` : `Senza premere ${instrument.words}`;
  const where = sideName(instrument, side);
  return where ? `${upperFirst(where)}. ${text}` : text;
}

/** "Le note ... crescono" */
function playedWith(instrument, { press, side }) {
  if (instrument.coulisse && press.length) {
    return press.length > 1 ? 'con le due ritorte' : `con la ritorta in ${instrument.loops[press[0] - 1]}`;
  }
  const where = sideName(instrument, side);
  return `${press.length ? `con ${ordinals(press)}` : 'a vuoto'}${where ? ` sul ${where}` : ''}`;
}

const keys = (press) => (press.length ? `con ${press.join('+')}` : 'a vuoto');
const onSide = (instrument, side) => {
  const where = sideName(instrument, side);
  return where ? ` (${where})` : '';
};

export const fingerText = (instrument, { press, side }) => keys(press) + onSide(instrument, side);

export function insteadText(instrument, pick, normal) {
  const usual = normal.press.length ? `di ${normal.press.join('+')}` : 'che a vuoto';
  return `${keys(pick.press)}${onSide(instrument, pick.side)} invece ${usual}${onSide(instrument, normal.side)}`;
}

/** "crescono di 12 cent", "cala di 7 cent" */
export function pitchText(cents, many = false) {
  if (whole(cents) === 0) return many ? 'sono intonate' : 'è intonata';
  return `${cents > 0 ? `cresc${many ? 'ono' : 'e'}` : `cala${many ? 'no' : ''}`} di ${whole(cents)} cent`;
}

export function closeSlidesText({ coulisse, valves, words, sides }) {
  if (coulisse) return `Spingi fino in fondo la pompa generale${valves ? ' e quelle delle ritorte' : ''}.`;
  return `Spingi tutte le pompe fino in fondo, anche quelle dei ${words}${sides.length > 1 ? ' sui due lati' : ''}.`;
}

/** Come aiutare una nota mentre la si suona. error: il suo scarto in cent. */
export function liveTip(instrument, a4, { press, side = 0, error }) {
  const lips = `${error > 0 ? 'abbassala' : 'alzala'} con le labbra`;
  if (instrument.live === 'mano') return error > 0 ? 'chiudi un poco la mano nella campana' : lips;
  const finger = [3, 1].find((v) => press.includes(v));
  if (error < 0 || instrument.live !== 'anello' || !finger) return lips;
  const semitones = press.reduce((n, v) => n + instrument.drops[v], 0);
  const mm = Math.round(pullForCents(currentLength(openLength(instrument.sides[side].fundamental, a4), error), semitones, error));
  const { longPull } = instrument.slides.find((s) => s.valve === finger);
  // Anello e leva hanno una corsa breve: oltre, il resto tocca alle labbra.
  return `tira ${finger === 3 ? 'l’anello del 3°' : 'la leva del 1°'} ${mm > longPull ? 'più che puoi, senza forzare' : `di circa ${mm} mm`}`;
}

// --- Il percorso ---

/** Che cosa c'è da sapere mentre si suona. */
export function measureText(session) {
  const { stage, only, control, takes, moves, note, instrument, slides } = session;
  if (control) {
    if (takes.length) return 'È diversa da prima. Ripetila, così capisco se è stato un caso.';
    return stage === 'extra' ? 'Prima questa, che già conosco: mi fa da riferimento per le note acute.'
      : 'Nota di controllo. Suonando lo strumento si scalda e sale: la riascolto per tenerne conto.';
  }
  if (takes.length === 2) return 'Le prime due erano diverse fra loro. Ne serve una terza, con un soffio regolare.';
  if (stage === 'extra') return 'Tienila tre secondi. Se non ci arrivi, saltala.';
  if (stage === 'retouch') return note.slideId ? 'Controllo la pompa che hai spostato.' : `È una posizione insolita: guarda bene i ${instrument.words}.`;
  if (moves > 0) return 'Controllo se adesso è a posto. Basta una volta per nota.';
  if (stage === 'final' && !only) return `Ultimo tocco: adesso lo strumento è caldo, ripasso la ${lowerFirst(slides[0].name)}.`;
  if (takes.length === 1) return 'Stacca e ripetila: due prese uguali valgono più di una.';
  return 'Tienila tre secondi con un soffio regolare. Non correggerla con le labbra: devo sentirla com’è.';
}

/** Dove porta il comando per andare avanti. */
export function nextText(session) {
  const { stage, only, slides, step } = session;
  if (stage === 'final') return only ? 'Vedi le posizioni' : 'Vedi il riepilogo';
  if (slides[step + 1]) return `Passa alla ${lowerFirst(slides[step + 1].name)}`;
  if (session.needsRetouch) return 'Cerca posizioni alternative';
  return slides.length === 1 || session.blocked.main === 'stuck' ? 'Vedi il riepilogo' : `Ultimo tocco alla ${lowerFirst(slides[0].name)}`;
}

/** Che cosa fare quando una pompa non può correggere oltre. */
function blockedPlan(instrument, status, hasNext) {
  if (instrument.coulisse) {
    return status === 'stuck' ? 'Compensa con la coulisse: tienila appena più fuori, anche in prima posizione.'
      : 'In prima posizione alza la nota con le labbra, nelle altre tieni la coulisse appena più dentro.';
  }
  return `${hasNext ? 'Finite le altre pompe cercherò' : 'Ora cerco'} posizioni alternative per le note che restano fuori.`;
}

/** Il consiglio in parole: titolo, che cosa fare, e perché. */
export function adviceText(session) {
  const { advice: a, slide, instrument, a4, stage } = session;
  const name = lowerFirst(slide.name);
  const main = slide.id === 'main';
  const against = main ? ` sul La a ${a4} Hz` : slide.valve === null ? ' rispetto al lato Sib' : ' rispetto a quelle a vuoto';
  const heard = `Le note ${playedWith(instrument, slide)} ${pitchText(a.error + a.target, true)}${whole(a.error + a.target) ? against : ''}.`;
  const plan = blockedPlan(instrument, a.status, stage === 'slides' && Boolean(session.slides[session.step + 1]));
  const reasons = [];
  if (stage === 'final' && !session.only && whole(a.drift) >= 3) {
    reasons.push(`Da quando hai regolato la ${name} lo strumento è ${a.drift > 0 ? 'salito' : 'sceso'} di ${whole(a.drift)} cent.`);
  }
  if (a.target) reasons.push(`Il bersaglio è ${whole(a.target)} cent sotto, di proposito: quando i tubi si sommano le combinazioni crescono, e così lo scarto si divide.`);

  const text = {
    move: () => ({
      title: a.to === 0 ? `Richiudi del tutto la ${name}` : `${a.to > a.from ? 'Estrai' : 'Fai rientrare'} la ${name} fino a ${a.to} mm`,
      body: a.to === 0 ? '' : slide.legs === 1 ? 'Misura quanto cannello resta scoperto.' : 'Misura il tubo scoperto, su un braccio solo.',
    }),
    ok: () => ({
      title: stage === 'final' ? 'Lo strumento è a posto' : `${slide.name} a posto`,
      body: a.to === 0 ? 'Lasciala chiusa.' : `Lasciala a ${a.to} mm.`,
    }),
    flat: () => ({
      title: `La ${name} è già tutta dentro`,
      body: main
        ? `Non c’è altro tubo da togliere. Se lo strumento è freddo, suona ancora qualche minuto e riascolta. Se non cambia, controlla il La: ora è a ${a4} Hz.${instrument.coulisse ? ` ${plan}` : ''}`
        : `Lasciala chiusa. ${plan}`,
    }),
    stuck: () => ({ title: `La ${name} non esce di più`, body: `Lasciala a ${a.to} mm. ${plan}` }),
    limit: () => ({
      title: `Lascia la ${name} a ${a.to} mm`,
      body: 'Lo scarto non scende ancora. Riposa le labbra e riascolta, oppure vai avanti.',
    }),
    doubt: () => {
      const way = a.expected > 0 ? 'scendere' : 'salire';
      const did = a.observed > 0 ? 'è scesa' : 'è salita';
      return {
        title: `La ${name} è davvero a ${a.to} mm?`,
        body: `La nota doveva ${way} di ${whole(a.expected)} cent, invece ${whole(a.observed) ? `${did} di ${whole(a.observed)}` : 'non si è mossa'}. Senza muovere la pompa, rimisura il tubo scoperto e segna quanto è.`,
      };
    },
  }[a.status]();
  return { heard, reasons, ...text };
}

/** Le pompe che bloccano, e che cosa propone il ritocco. */
export function retouchText(session) {
  const { retouch, slides, blocked } = session;
  if (retouch.round === 'fix') {
    return { title: 'Un’ultima correzione', body: 'Le note di controllo dicono che serve ancora uno spostamento. Poi le riascolto.' };
  }
  const stuck = slides.filter((s) => blocked[s.id]).map((s) => lowerFirst(s.name));
  const moved = Object.keys(retouch.moves).length > 0;
  return {
    title: moved ? 'Ritocca le altre pompe' : 'Usa posizioni alternative',
    body: `La ${stuck.join(' e la ')} ${stuck.length > 1 ? 'non possono' : 'non può'} correggere oltre. ${moved
      ? 'Spostando un poco le altre, e con qualche posizione diversa, lo scarto si riduce.' : 'Con qualche posizione diversa lo scarto si riduce.'}`,
  };
}
