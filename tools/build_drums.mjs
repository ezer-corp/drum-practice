// 드럼 소리 만들기: node tools/build_drums.mjs <받은 FLAC 폴더>
// 원본: github.com/sfzinstruments/virtuosity_drums (CC0). 앞 무음을 잘라 누르는 순간 바로 소리가 나게 한다.
import { spawnSync } from 'node:child_process'; import { writeFileSync, mkdirSync } from 'node:fs';
const dir = process.argv[2], SR = 44100, out = new URL('../sounds/', import.meta.url).pathname; mkdirSync(out, { recursive: true });
const load = (f, pitch, af) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-i', `${dir}/${f}.flac`, '-af', [`aformat=channel_layouts=mono`, `aresample=${SR}`, `asetrate=${Math.round(SR * 2 ** (pitch / 12))}`, `aresample=${SR}`, af].filter(Boolean).join(','), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }); if (r.status) throw Error(r.stderr); return new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.length)); };
const peak = x => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
// [이름, [[파일, 섞는 크기]], 길이(초), 음높이(반음), 최고 크기, 음색]
const K = 'equalizer=f=62:t=q:w=1:g=5,equalizer=f=320:t=q:w=1:g=-5,equalizer=f=3500:t=q:w=1:g=5', S = 'equalizer=f=190:t=q:w=1:g=3,equalizer=f=5000:t=q:w=.8:g=2', T = 'equalizer=f=400:t=q:w=1:g=-3,highpass=f=50', C = 'highpass=f=180', H = 'highpass=f=300';
const km = 'kickmic_kick_snoff_vl4_rr', ko = 'oh_kick_snoff_vl4_rr', sm = 'snaremic_snare_center_vl', so = 'oh_snare_center_vl';
const LIST = [
  ...[1, 2].map(i => [`kick-${i}`, [[km + i, 1], [ko + i, .35]], .7, -3, .95, K]),
  ...[30, 31, 32].map((v, i) => [`snare-${i + 1}`, [[sm + v, 1], [so + v, .7]], .8, 0, .85, S]),
  ...[14, 15].flatMap((v, i) => [[`tom1-${i + 1}`, [[`oh_htom_center_vl${v}`, 1]], 1, 0, .8, T], [`tom2-${i + 1}`, [[`oh_htom_center_vl${v}`, 1]], 1.2, -3, .82, T], [`tom3-${i + 1}`, [[`oh_ltom_center_vl${v}`, 1]], 1.3, 0, .85, T], [`floor-${i + 1}`, [[`oh_ltom_center_vl${v}`, 1]], 1.6, -4, .9, T]]),
  ...[1, 2, 3].map(i => [`hatC-${i}`, [[`oh_hh_closed_vl4_rr${i}`, 1]], .35, 0, .95, H]),
  ['hatO-1', [['oh_hh_open_vl4_rr1', 1]], 2, 0, .9, H],
  ['crash-1', [['oh_crash_crash_vl3_rr1', 1]], 3.5, 0, .7, C], ['crash2-1', [['oh_crash_crash_vl3_rr2', 1]], 3, 2, .65, C], ['splash-1', [['oh_crash_crash_vl3_rr2', 1]], 1.1, 7, .6, C],
  ['ride-1', [['oh_ride_ride_vl3_rr1', 1]], 3, 0, .9, C]];
let total = 0;
for (const [name, mix, len, pitch, top, af] of LIST) {
  const xs = mix.map(([f, g]) => { const x = load(f, pitch, af), p = peak(x); return x.map(v => v / p * g); }), n = Math.max(...xs.map(x => x.length)), m = new Float32Array(n); for (const x of xs) for (let i = 0; i < x.length; i++) m[i] += x[i];
  const p = peak(m); let on = 0; while (Math.abs(m[on]) < p * .06) on++; const at = Math.max(0, on - 22), N = Math.min(n - at, Math.round(len * SR)), y = m.slice(at, at + N), F = Math.round(N * .45);
  for (let i = 0; i < 22; i++) y[i] *= i / 22; for (let i = 0; i < F; i++) y[N - 1 - i] *= (i / F) ** 1.5;
  const b = Buffer.alloc(44 + N * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + N * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(N * 2, 40);
  let half = 0; for (let i = 0; i < N; i++) { const v = y[i] / p * top; if (!half && Math.abs(v) > top * .5) half = i; b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2); }
  const e = t => { let s = 0, c = 0; for (let i = Math.round(t * SR); i < Math.min(N, Math.round((t + .05) * SR)); i++) { s += (y[i] / p * top) ** 2; c++; } return c ? (10 * Math.log10(s / c + 1e-9)).toFixed(0) : '-'; };
  writeFileSync(`${out}${name}.wav`, b); total += b.length; console.log(name.padEnd(9), `앞무음 ${(at / SR * 1000).toFixed(1)}ms 잘라냄, 절반 크기까지 ${(half / SR * 1000).toFixed(1)}ms, dB`, e(0), e(.1), e(.3), e(.6), e(1));
}
console.log('합계', (total / 1e6).toFixed(2), 'MB');
