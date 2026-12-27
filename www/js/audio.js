// Microfono (o strumento virtuale) -> altezza del suono, circa 23 volte al secondo.
import { detectPitch } from './pitch.js';
import { VirtualPlayer } from './simulator.js';

const WINDOW_SECONDS = 0.17;

/** Sui telefoni resume() può restare in attesa per sempre se il browser vuole un tocco. */
async function running(context) {
  let timeout;
  const late = new Promise((_, reject) => {
    timeout = setTimeout(() => reject(new DOMException('', 'AudioSuspended')), 2500);
  });
  try {
    await Promise.race([context.resume(), late]);
  } finally {
    clearTimeout(timeout);
  }
}

export class Listener {
  constructor({ simulated = false } = {}) {
    this.simulated = simulated;
    this.high = false; // la nota attesa è acuta
    this.expected = null; // la sua altezza in hertz, se si sa quale nota arriverà
    this.onFrame = null;
    this.onLost = null;
  }

  /** Richieste ripetute mentre il microfono si sta aprendo aspettano la stessa apertura. */
  start() {
    this.opening ??= this.open().finally(() => { this.opening = null; });
    return this.opening;
  }

  async open() {
    if (this.context) {
      await running(this.context);
      return;
    }
    let stream = null;
    if (!this.simulated) {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'InsecureContext');
      // I filtri pensati per la voce rovinano le note gravi: vanno spenti.
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      });
    }
    const context = new AudioContext();
    try {
      await context.audioWorklet.addModule(new URL('./capture-worklet.js', import.meta.url));
      const capture = new AudioWorkletNode(context, 'capture', { numberOfOutputs: 1 });
      if (stream) {
        context.createMediaStreamSource(stream).connect(capture);
        stream.getAudioTracks()[0].addEventListener('ended', () => {
          this.stop();
          this.onLost?.();
        });
      } else {
        this.player = new VirtualPlayer(context);
        this.player.output.connect(capture);
      }
      capture.connect(context.destination); // uscita muta, tiene attivo il nodo
      const ring = new Float32Array(Math.round(context.sampleRate * WINDOW_SECONDS));
      let filled = 0;
      capture.port.onmessage = ({ data: { samples, time } }) => {
        const keep = ring.length - samples.length;
        if (!this.onFrame) {
          filled = 0; // in pausa: il suono di prima non deve entrare nella prossima misura
          return;
        }
        ring.copyWithin(0, samples.length);
        ring.set(samples, keep);
        filled = Math.min(ring.length, filled + samples.length);
        if (filled < ring.length) return;
        this.onFrame({ ...detectPitch(ring, context.sampleRate, this.high, this.expected), time });
      };
      await running(context);
    } catch (error) {
      stream?.getTracks().forEach((t) => t.stop());
      context.close();
      throw error;
    }
    this.context = context;
    this.stream = stream;
  }

  stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.context?.close();
    this.context = this.stream = this.player = null;
  }
}

export function microphoneProblem(error) {
  switch (error?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Il browser non ha il permesso di usare il microfono. Consentilo dall’icona accanto all’indirizzo o dalle impostazioni del telefono, poi riprova.';
    case 'NotFoundError':
      return 'Nessun microfono trovato. Collegane uno e riprova.';
    case 'NotReadableError':
      return 'Il microfono è occupato da un altro programma. Chiudilo e riprova.';
    case 'AudioSuspended':
      return 'Il telefono ha messo in pausa l’audio. Tocca di nuovo per ascoltare.';
    case 'InsecureContext':
      return 'Il microfono funziona solo da un indirizzo https oppure da localhost. Apri l’app da uno di questi.';
    default:
      return `Il microfono non si avvia (${error?.name ?? 'errore sconosciuto'}). Ricarica la pagina e riprova.`;
  }
}
