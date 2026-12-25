// 박 격자. { beats:[초,...] } 는 실제로 잰 박 목록, { t0, period } 는 일정한 빠르기.
import { linfit, median } from './analyze.js';

const edge = (b, tail) => { const n = Math.min(16, b.length - 1); return tail ? (b[b.length - 1] - b[b.length - 1 - n]) / n : (b[n] - b[0]) / n; };

export function timeAt(g, i) {
  if (!g.beats) return g.t0 + i * g.period;
  const b = g.beats, n = b.length;
  if (i < 0) return b[0] + i * edge(b, false);
  if (i > n - 1) return b[n - 1] + (i - n + 1) * edge(b, true);
  const k = Math.min(n - 2, Math.floor(i)); return b[k] + (b[k + 1] - b[k]) * (i - k);
}
export function indexAt(g, t) {
  if (!g.beats) return (t - g.t0) / g.period;
  const b = g.beats, n = b.length;
  if (t <= b[0]) return (t - b[0]) / edge(b, false);
  if (t >= b[n - 1]) return n - 1 + (t - b[n - 1]) / edge(b, true);
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (b[m] <= t) lo = m; else hi = m; }
  return lo + (t - b[lo]) / (b[hi] - b[lo]);
}
export const bpmOf = g => 60 / (g.beats ? median(g.beats.slice(1).map((v, i) => v - g.beats[i])) : g.period);
export const mod = (a, n) => ((a % n) + n) % n;

export function shift(g, s) { return g.beats ? { beats: g.beats.map(v => v + s) } : { ...g, t0: g.t0 + s }; }

// 두 배로 쪼개기. bar(첫 박 번호)도 함께 옮긴다
export function double(g, bar) {
  if (!g.beats) return { grid: { t0: g.t0, period: g.period / 2 }, bar: bar * 2 };
  const b = []; g.beats.forEach((v, i) => { b.push(v); if (i < g.beats.length - 1) b.push((v + g.beats[i + 1]) / 2); });
  return { grid: { beats: b }, bar: bar * 2 };
}
// 절반으로 합치기. 첫 박 자리는 반드시 남긴다
export function halve(g, bar) {
  const s = mod(bar, 2);
  if (!g.beats) return { grid: { t0: g.t0 + s * g.period, period: g.period * 2 }, bar: (bar - s) / 2 };
  return { grid: { beats: g.beats.filter((_, i) => i % 2 === s) }, bar: (bar - s) / 2 };
}

// 두드린 시각들로 일정한 격자를 만든다. 한두 번 빼먹거나 늦게 친 것은 걸러낸다
export function fitTaps(taps) {
  if (taps.length < 4) return null;
  const p0 = median(taps.slice(1).map((v, i) => v - taps[i])); if (!(p0 > 0.2 && p0 < 2.5)) return null;
  let idx = [0]; for (let i = 1; i < taps.length; i++) idx.push(idx[i - 1] + Math.max(1, Math.round((taps[i] - taps[i - 1]) / p0)));
  let f = linfit(idx, taps); const r = taps.map((t, i) => Math.abs(t - f.icpt - f.slope * idx[i])), lim = Math.max(0.03, 2.5 * median(r));
  const ok = taps.map((_, i) => r[i] <= lim), xi = idx.filter((_, i) => ok[i]);
  if (xi.length >= 4) f = linfit(xi, taps.filter((_, i) => ok[i]));
  return { t0: f.icpt, period: f.slope };
}

export function videoId(s) {
  s = (s || '').trim(); if (/^[\w-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|[?&]v=|\/(?:shorts|embed|live|v)\/)([\w-]{11})(?![\w-])/); return m ? m[1] : null;
}
