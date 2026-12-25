// 박자 분석 엔진. 브라우저(워커)와 Node(곡 목록 만들기, 시험)가 같은 파일을 쓴다.
// 입력: 모노 소리(Float32Array)와 표본율. 출력: 4분음표 박 시각 목록, BPM, 첫 박 후보, 믿을 만한 정도.

const SR = 22050, HOP = 256, WIN = 1024;

function makeFFT(n) {
  const cos = new Float32Array(n / 2), sin = new Float32Array(n / 2), rev = new Uint32Array(n);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
  const bits = Math.log2(n);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  return (re, im) => {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let s = 2; s <= n; s <<= 1) {
      const h = s >> 1, step = n / s;
      for (let i = 0; i < n; i += s) for (let j = 0, k = 0; j < h; j++, k += step) {
        const a = i + j, b = a + h, tr = re[b] * cos[k] + im[b] * sin[k], ti = im[b] * cos[k] - re[b] * sin[k];
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  };
}

const hann = n => Float32Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));
const mean = a => { let s = 0; for (const v of a) s += v; return s / (a.length || 1); };
export const median = a => { const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length ? (b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2) : NaN; };

export function resample(x, sr) {
  if (sr === SR) return x;
  const r = sr / SR, n = Math.floor(x.length / r), out = new Float32Array(n);
  for (let i = 0; i < n; i++) { // 구간 평균으로 고음 접힘을 줄인다
    const a = i * r, b = Math.min(x.length, a + Math.max(1, r)); let s = 0, c = 0;
    for (let k = Math.floor(a); k < b; k++) { s += x[k]; c++; }
    out[i] = c ? s / c : 0;
  }
  return out;
}

// 소리가 새로 시작되는 세기(온셋)
function onsetEnvelope(x) {
  const n = Math.max(0, Math.floor((x.length - WIN) / HOP) + 1), fft = makeFFT(WIN), w = hann(WIN);
  const nb = 40, edges = [];
  for (let b = 0; b <= nb; b++) edges.push(Math.round(30 * Math.pow(9000 / 30, b / nb) / (SR / WIN)));
  for (let b = 1; b <= nb; b++) if (edges[b] <= edges[b - 1]) edges[b] = edges[b - 1] + 1;
  let prev = new Float32Array(nb), peak = 0;
  for (let i = 0; i < x.length; i += 7) peak = Math.max(peak, Math.abs(x[i]));
  const g = peak > 0 ? 1 / peak : 0, env = new Float32Array(n), re = new Float32Array(WIN), im = new Float32Array(WIN);
  for (let t = 0; t < n; t++) {
    for (let i = 0; i < WIN; i++) { re[i] = x[t * HOP + i] * w[i] * g; im[i] = 0; }
    fft(re, im);
    const cur = new Float32Array(nb); let f = 0;
    for (let b = 0; b < nb; b++) {
      let s = 0; for (let k = edges[b]; k < edges[b + 1]; k++) s += re[k] * re[k] + im[k] * im[k];
      cur[b] = Math.log1p(100 * Math.sqrt(s / (edges[b + 1] - edges[b])));
      if (t) f += Math.max(0, cur[b] - prev[b]);
    }
    env[t] = f; prev = cur;
  }
  const half = Math.round(0.4 * SR / HOP), cum = new Float64Array(n + 1), out = new Float32Array(n);
  for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + env[i];
  let sq = 0;
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - half), b = Math.min(n, i + half); out[i] = Math.max(0, env[i] - (cum[b] - cum[a]) / (b - a)); sq += out[i] * out[i]; }
  const sd = Math.sqrt(sq / (n || 1)) || 1;
  for (let i = 0; i < n; i++) out[i] /= sd;
  return out;
}

function tempoOf(env) {
  const fps = SR / HOP, maxL = Math.min(env.length >> 1, Math.ceil(fps * 8) + 4), ac = new Float32Array(maxL + 2), mu = mean(env); env = env.map(v => v - mu);
  for (let L = 1; L <= maxL; L++) { let s = 0; const m = env.length - L; for (let i = 0; i < m; i++) s += env[i] * env[i + L]; ac[L] = s / m; }
  const at = l => { const i = Math.floor(l), f = l - i; return i + 1 <= maxL ? ac[i] * (1 - f) + ac[i + 1] * f : 0; };
  let best = -Infinity, bpm = 100;
  for (let b = 60; b <= 185; b += 0.25) {
    const P = fps * 60 / b; let s = 0, c = 0;
    for (const m of [1, 2, 3, 4, 6, 8]) if (P * m < maxL) { s += at(P * m); c++; }
    const o = Math.log2(b / 115), v = (s / c) * Math.exp(-0.5 * o * o);
    if (v > best) { best = v; bpm = b; }
  }
  return bpm;
}

// 앞부분과 뒷부분을 따로 재서 전체 결과와 맞는지 본다(2배, 절반 차이는 같은 것으로 친다)
export function agrees(env, bpm) {
  const n = env.length, near = b => [0.5, 1, 2].some(m => Math.abs(b / bpm / m - 1) < 0.045);
  return near(tempoOf(env.slice(0, n * 0.62 | 0))) && near(tempoOf(env.slice(n * 0.38 | 0)));
}

// 동적 계획법 박 추적
function trackBeats(env, bpm) {
  const fps = SR / HOP, P = fps * 60 / bpm, n = env.length, score = new Float32Array(n), back = new Int32Array(n).fill(-1);
  const lo = Math.round(P * 0.6), hi = Math.round(P * 1.6), pen = new Float32Array(hi + 1);
  for (let d = lo; d <= hi; d++) { const l = Math.log(d / P); pen[d] = -400 * l * l; }
  for (let i = 0; i < n; i++) {
    let b = 0, bi = -1;
    for (let d = lo; d <= hi && d <= i; d++) { const s = score[i - d] + pen[d]; if (s > b) { b = s; bi = i - d; } }
    score[i] = env[i] + b; back[i] = bi;
  }
  let end = n - 1; for (let i = Math.max(0, n - Math.round(P * 1.2)); i < n; i++) if (score[i] > score[end]) end = i;
  const beats = []; for (let i = end; i >= 0; i = back[i]) beats.push(i);
  return beats.reverse();
}

export function linfit(xs, ys) {
  const mx = mean(xs), my = mean(ys); let a = 0, b = 0;
  xs.forEach((x, i) => { a += (x - mx) * (ys[i] - my); b += (x - mx) ** 2; });
  const slope = b ? a / b : 0; return { slope, icpt: my - slope * mx };
}

// 앞뒤 몇 박을 함께 보고 흔들림을 고른다(사람 연주의 느린 빠르기 변화는 남긴다)
function smooth(t, half = 8) {
  return t.map((_, i) => {
    const a = Math.max(0, i - half), b = Math.min(t.length, i + half + 1), xs = [], ys = [];
    for (let k = a; k < b; k++) { xs.push(k); ys.push(t[k]); }
    let f = linfit(xs, ys); const r = ys.map((y, k) => Math.abs(y - f.slope * xs[k] - f.icpt)), lim = Math.max(0.02, 2 * median(r));
    const kx = xs.filter((_, k) => r[k] <= lim), ky = ys.filter((_, k) => r[k] <= lim);
    if (kx.length > 4) f = linfit(kx, ky);
    return f.slope * i + f.icpt;
  });
}

// 박 사이 화음 성분. 첫 박에서는 화음이 바뀌는 일이 많다
function beatChroma(x, t) {
  const N = 4096, fft = makeFFT(N), w = hann(N), re = new Float32Array(N), im = new Float32Array(N), map = new Int8Array(N / 2).fill(-1);
  for (let k = 1; k < N / 2; k++) { const f = k * SR / N; if (f > 80 && f < 2000) map[k] = ((Math.round(12 * Math.log2(f / 440)) % 12) + 12) % 12; }
  return t.map((s, i) => {
    const c = new Float32Array(12), e = i + 1 < t.length ? t[i + 1] : s + 0.4;
    for (const p of [0.35, 0.65]) {
      const o = Math.round((s + (e - s) * p) * SR) - N / 2; if (o < 0 || o + N > x.length) continue;
      for (let k = 0; k < N; k++) { re[k] = x[o + k] * w[k]; im[k] = 0; } fft(re, im);
      for (let k = 1; k < N / 2; k++) if (map[k] >= 0) c[map[k]] += Math.sqrt(re[k] * re[k] + im[k] * im[k]);
    }
    const m = Math.hypot(...c) || 1; return c.map(v => v / m);
  });
}

function phaseScores(ch, mod) {
  const s = new Float32Array(mod), c = new Float32Array(mod);
  for (let i = 1; i < ch.length; i++) { let d = 0; for (let k = 0; k < 12; k++) d += ch[i][k] * ch[i - 1][k]; s[i % mod] += 1 - d; c[i % mod]++; }
  return Array.from(s, (v, i) => v / (c[i] || 1));
}

// 잰 격자가 120을 넘으면 8분음표를 센 경우가 많아 절반을 먼저 권한다(드럼 노트에서 쓰던 규칙).
export function shouldHalve(gridBpm) { return gridBpm > 120 && gridBpm / 2 >= 50; }

export function analyze(raw, sr, opt = {}) {
  const x = resample(raw, sr); if (x.length < SR * 8) return { error: 'short' };
  const env = onsetEnvelope(x); let e = 0; for (let i = 0; i < x.length; i += 5) e = Math.max(e, Math.abs(x[i]));
  if (e < 0.003) return { error: 'quiet' };
  const bpm0 = opt.bpm || tempoOf(env), fr = trackBeats(env, bpm0); if (fr.length < 12) return { error: 'nobeat' };
  const LAG = 0.0325; // 분석 창에 소리가 들어온 뒤 봉우리까지의 거리(합성 클릭으로 맞춘 값)
  let t = smooth(fr.map(f => {
    const a = env[f - 1] || 0, b = env[f], c = env[f + 1] || 0, d = a - 2 * b + c, off = d ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / d)) : 0;
    return (f + off) * HOP / SR + LAG;
  }));
  const iv = t.slice(1).map((v, i) => v - t[i]), grid = 60 / median(iv);
  // 규칙성: 박 자리의 세기가 박 사이 세기보다 얼마나 큰가
  const on = mean(fr.map(f => Math.max(env[f - 1] || 0, env[f], env[f + 1] || 0))), clarity = on / (mean(env) || 1);
  const spread = Math.sqrt(mean(iv.map(v => (60 / v - grid) ** 2)));
  const per = opt.meter || 4, ch = beatChroma(x, t);
  const halve = opt.halve ?? shouldHalve(grid);
  const mod = per * (halve ? 2 : 1), ps = phaseScores(ch, mod); let p = ps.indexOf(Math.max(...ps));
  const rest = ps.filter((_, i) => i !== p), barSure = ps[p] / (Math.max(...rest) || 1);
  let bar = p;
  if (halve) { const s = p % 2; t = t.filter((_, i) => i % 2 === s); bar = (p - s) / 2; }
  return { beats: t.map(v => Math.round(v * 1000) / 1000), bar: bar % per, bpm: 60 / median(t.slice(1).map((v, i) => v - t[i])), grid, halve, clarity, spread, barSure, unsure: clarity < 6 || spread > 2.5 || !agrees(env, grid) };
}
