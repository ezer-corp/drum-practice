// 드럼 소리. 녹음 파일 없이 계산으로 만들어 메모리에 올려 두므로 누르는 순간 바로 난다.
function rng(s) { return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2147483648 - 1; }; }
const TAU = 2 * Math.PI;

function drum(sr, { f0, f1, drop, decay, len, noise = 0, noiseDecay = 0.02, click = 0, body2 = 0 }, seed) {
  const n = Math.round(sr * len), x = new Float32Array(n), r = rng(seed); let ph = 0, lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr, f = f1 + (f0 - f1) * Math.exp(-t / drop); ph += TAU * f / sr;
    lp += 0.35 * (r() - lp);
    x[i] = (Math.sin(ph) + body2 * Math.sin(ph * 1.59) * Math.exp(-t / (decay * .4))) * Math.exp(-t / decay) + noise * lp * Math.exp(-t / noiseDecay) + click * r() * Math.exp(-t / 0.003);
  }
  return x;
}
function snare(sr) {
  const n = Math.round(sr * .32), x = new Float32Array(n), r = rng(7); let a = 0, b = 0;
  for (let i = 0; i < n; i++) { const t = i / sr, w = r(); a += .18 * (w - a); b += .75 * (w - a - b); x[i] = .55 * Math.sin(TAU * 188 * t + 3 * Math.exp(-t / .012)) * Math.exp(-t / .07) + .3 * Math.sin(TAU * 331 * t) * Math.exp(-t / .045) + .75 * b * (.65 * Math.exp(-t / .055) + .35 * Math.exp(-t / .12)); }
  return x;
}
// 심벌: 서로 어긋나는 쇳소리 여러 개와 높은 잡음을 섞는다
function cymbal(sr, { len, decay, base, tone, bell = 0, hp, attack = 0, bright = 1 }, seed) {
  const n = Math.round(sr * len), x = new Float32Array(n), r = rng(seed), P = [];
  for (let k = 0; k < 26; k++) { const f = base * (1 + k * .47 + .23 * r()); if (f < sr * .45) P.push([TAU * f / sr, Math.PI * r(), decay * (.5 + .5 * Math.abs(r())) / (1 + k * .05 / bright)]); }
  let p1 = 0, p2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr; let s = 0; for (const [w, p, d] of P) s += Math.sin(w * i + p) * Math.exp(-t / d);
    const w = r(); p1 += hp * (w - p1); p2 += hp * (w - p1 - p2); const nz = w - p1 - p2;
    x[i] = (tone * s / Math.sqrt(P.length) + nz * (.7 * Math.exp(-t / (decay * .35)) + .3 * Math.exp(-t / decay))) * (attack ? Math.min(1, .5 + t / attack) : 1) + bell * (Math.sin(TAU * 2310 * t) + .6 * Math.sin(TAU * 3470 * t)) * Math.exp(-t / .16);
  }
  return x;
}
const MAKE = {
  kick: sr => drum(sr, { f0: 165, f1: 52, drop: .028, decay: .16, len: .5, click: .5, noise: .25, noiseDecay: .008 }, 1),
  snare,
  tom1: sr => drum(sr, { f0: 260, f1: 178, drop: .05, decay: .19, len: .65, noise: .35, body2: .25 }, 2),
  tom2: sr => drum(sr, { f0: 205, f1: 138, drop: .055, decay: .23, len: .75, noise: .35, body2: .25 }, 3),
  tom3: sr => drum(sr, { f0: 165, f1: 108, drop: .06, decay: .27, len: .9, noise: .35, body2: .25 }, 4),
  floor: sr => drum(sr, { f0: 125, f1: 78, drop: .07, decay: .36, len: 1.2, noise: .35, body2: .2 }, 5),
  hatC: sr => cymbal(sr, { len: .16, decay: .035, base: 3300, tone: .5, hp: .6 }, 11),
  hatO: sr => cymbal(sr, { len: 1, decay: .28, base: 3300, tone: .5, hp: .6 }, 11),
  crash: sr => cymbal(sr, { len: 2.6, decay: .85, base: 1150, tone: .55, hp: .4, attack: .01 }, 21),
  crash2: sr => cymbal(sr, { len: 2.2, decay: .7, base: 1420, tone: .55, hp: .42, attack: .01 }, 22),
  splash: sr => cymbal(sr, { len: .9, decay: .24, base: 1900, tone: .5, hp: .48 }, 23),
  ride: sr => cymbal(sr, { len: 2, decay: .6, base: 1650, tone: .22, bell: .55, hp: .5 }, 24)
};
const PEAK = { kick: 1, snare: .85, tom1: .85, tom2: .85, tom3: .85, floor: .9, hatC: .42, hatO: .42, crash: .6, crash2: .55, splash: .5, ride: .42 };
export const NAMES = Object.keys(MAKE);
export function render(name, sr) {
  const x = MAKE[name](sr); let m = 0; for (const v of x) m = Math.max(m, Math.abs(v));
  const g = PEAK[name] / m, end = x.length - Math.round(sr * .03); for (let i = 0; i < x.length; i++) x[i] *= g * (i > end ? (x.length - i) / (x.length - end) : 1);
  return x;
}
