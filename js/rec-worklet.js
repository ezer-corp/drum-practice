registerProcessor('rec', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(4096); this.n = 0; }
  process(inp) { const x = inp[0]?.[0]; if (!x) return true; if (!this.n) this.t = currentTime; this.b.set(x, this.n); this.n += x.length; if (this.n >= 4096) { this.port.postMessage({ x: this.b, t: this.t }); this.b = new Float32Array(4096); this.n = 0; } return true; }
});
