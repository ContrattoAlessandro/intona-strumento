// Le parole che cambiano da strumento a strumento. Solo funzioni pure.
import { noteInfo } from './instruments.js';
import { currentLength, openLength, pullForCents } from './acoustics.js';

export const lowerFirst = (text) => text[0].toLowerCase() + text.slice(1);

/** "Sib acuto" e "Sib grave" quando la stessa pompa usa due volte lo stesso nome. */
export function noteLabel(note, notes, reading) {
  const name = (midi) => noteInfo(midi, reading).name;
  const twin = notes.find((n) => n.midi !== note.midi && name(n.midi) === name(note.midi));
  return twin ? `${name(note.midi)} ${note.midi > twin.midi ? 'acuto' : 'grave'}` : name(note.midi);
}

const ordinals = (press) => press.map((p) => `${p}°`).join(', ').replace(/, (?=[^,]*$)/, ' e ');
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
  return where ? `${where[0].toUpperCase()}${where.slice(1)}. ${text}` : text;
}

/** "Le note ... sono crescenti" */
export function playedWith(instrument, { press, side }) {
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

export function closeSlidesText({ coulisse, valves, words, sides }) {
  if (coulisse) return `Spingi fino in fondo la pompa generale${valves ? ' e quelle delle ritorte' : ''}.`;
  return `Spingi tutte le pompe fino in fondo, anche quelle dei ${words}${sides.length > 1 ? ' sui due lati' : ''}.`;
}

/** Come correggere, mentre si suona, una combinazione crescente. */
export function liveTip(instrument, a4, { press, side = 0, cents, instead, insteadCents }, tolerance) {
  if (instead && Math.abs(insteadCents) < Math.abs(cents) - tolerance) {
    return `Prova ${instead.join('+')} e verifica la nota. Scarto stimato: ${Math.round(insteadCents)} cent.`;
  }
  if (instrument.live === 'mano') return 'Abbassala con le labbra o chiudendo un poco la mano nella campana.';
  const semitones = press.reduce((n, v) => n + instrument.drops[v], 0);
  const mm = Math.round(pullForCents(currentLength(openLength(instrument.sides[side].fundamental, a4), cents), semitones, cents));
  if (instrument.live === 'anello') {
    const finger = press.includes(3) ? 3 : 1;
    // Anello e grilletto hanno una corsa breve: oltre, il resto tocca alle labbra.
    if (mm > instrument.slides.find((s) => s.valve === finger).longPull) {
      return `Se hai una leva o un anello, prova una piccola estrazione della pompa del ${finger}° senza forzare. Ricontrolla la nota.`;
    }
    return `Se hai una leva o un anello, prova a estrarre gradualmente la pompa del ${finger}° (stima: ${mm} mm). Verifica la nota.`;
  }
  return 'Controlla la nota con l’accordatore. Se è crescente, prova ad abbassarla leggermente con le labbra.';
}

/** Che cosa fare quando una pompa non può correggere oltre. */
export function blockedPlan(instrument, status, hasNext) {
  if (instrument.coulisse) {
    return status === 'stuck' ? 'Compensa con la coulisse: tienila appena più fuori, anche in prima posizione.'
      : 'In prima posizione alza la nota con le labbra, nelle altre tieni la coulisse appena più dentro.';
  }
  return `${hasNext ? 'Quando avrai finito le altre pompe cercherò' : 'Ora cerco'} posizioni alternative e ritoccherò le altre pompe di conseguenza.`;
}
