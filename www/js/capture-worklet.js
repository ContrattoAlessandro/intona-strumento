// Gira nel thread audio: raccoglie i campioni in blocchi e li passa alla pagina.
class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(2048);
    this.fill = 0;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    const length = channel?.length ?? 128;
    for (let i = 0; i < length; i++) {
      this.block[this.fill++] = channel ? channel[i] : 0;
      if (this.fill === this.block.length) {
        this.port.postMessage({ samples: this.block.slice(), time: currentTime });
        this.fill = 0;
      }
    }
    return true;
  }
}
registerProcessor('capture', Capture);
