import fs from 'node:fs';
export function readWav(p, maxSec) {
  const b = fs.readFileSync(p); let o = 12, sr = 0, ch = 1;
  while (o < b.length) {
    const id = b.toString('ascii', o, o + 4), n = b.readUInt32LE(o + 4);
    if (id === 'fmt ') { ch = b.readUInt16LE(o + 10); sr = b.readUInt32LE(o + 12); }
    if (id === 'data') {
      const len = Math.min(n, b.length - o - 8, maxSec ? maxSec * sr * ch * 2 : Infinity) / 2 / ch | 0, x = new Float32Array(len);
      for (let i = 0; i < len; i++) x[i] = b.readInt16LE(o + 8 + i * ch * 2) / 32768;
      return { x, sr };
    }
    o += 8 + n + (n & 1);
  }
}
