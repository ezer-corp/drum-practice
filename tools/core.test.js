import test from 'node:test'; import assert from 'node:assert/strict';
import { analyze } from '../js/analyze.js'; import * as G from '../js/grid.js';
function clicks(bpm, sec = 40, sr = 22050, t0 = .5) { const x = new Float32Array(sr * sec); for (let i = 0; t0 + i * 60 / bpm < sec - .1; i++) { const o = Math.round((t0 + i * 60 / bpm) * sr); for (let k = 0; k < 1500; k++) x[o + k] += Math.sin(k * .4) * Math.exp(-k / 200) * .5; } return x; }
for (const b of [66, 82, 104, 118]) test(`${b} BPM 클릭을 찾고 박 위치가 10ms 안`, () => { const r = analyze(clicks(b), 22050); assert.ok(Math.abs(r.bpm - b) < .2, r.bpm); for (const t of r.beats) { const p = 60 / b, e = G.mod(t - .5 + p / 2, p) - p / 2; assert.ok(Math.abs(e) < .01, e); } });
test('48000Hz 입력', () => assert.ok(Math.abs(analyze(clicks(90, 30, 48000), 48000).bpm - 90) < .2));
test('무음과 짧은 소리는 오류', () => { assert.equal(analyze(new Float32Array(22050 * 20), 22050).error, 'quiet'); assert.equal(analyze(new Float32Array(100), 22050).error, 'short'); });
test('시각과 박 번호 왕복', () => { for (const g of [{ t0: 1.2, period: .7 }, { beats: [1, 1.6, 2.3, 2.9, 3.5, 4.1] }]) for (const i of [-5, -.5, 0, 1.3, 4.9, 5, 20]) assert.ok(Math.abs(G.indexAt(g, G.timeAt(g, i)) - i) < 1e-6); });
test('두 배 뒤 절반이면 원래 격자와 첫 박', () => { for (const bar of [0, 1, 2, 3]) for (const g of [{ t0: 1, period: .5 }, { beats: [1, 1.5, 2, 2.5, 3, 3.5, 4] }]) { const d = G.double(g, bar), h = G.halve(d.grid, d.bar); assert.equal(h.bar, bar); assert.ok(Math.abs(G.timeAt(h.grid, bar) - G.timeAt(g, bar)) < 1e-9); } });
test('절반으로 줄여도 첫 박 시각은 남는다', () => { const g = { beats: Array.from({ length: 20 }, (_, i) => i / 2) }; for (const bar of [0, 1, 2, 3]) { const h = G.halve(g, bar); assert.equal(G.timeAt(h.grid, h.bar), bar / 2); } });
test('두드리기: 흔들림과 빼먹은 박', () => { const t = [0, 1, 2, 3, 5, 6, 7, 8, 9].map((i, k) => 10 + i * .75 + (k % 2 ? .015 : -.015)), f = G.fitTaps(t); assert.ok(Math.abs(60 / f.period - 80) < 1, f.period); });
test('유튜브 주소', () => { const id = 'SsRCbUhrbEw'; for (const u of [id, `https://youtu.be/${id}?si=ab`, `https://www.youtube.com/watch?list=x&v=${id}&t=3`, `https://m.youtube.com/shorts/${id}`, `https://music.youtube.com/watch?v=${id}`, `https://www.youtube.com/live/${id}?feature=share`]) assert.equal(G.videoId(u), id); assert.equal(G.videoId('https://naver.com'), null); });

import { readdirSync, readFileSync } from 'node:fs';
test('드럼 소리: 빠진 파일이 없고 앞 무음이 없다', () => {
  const dir = new URL('../sounds/', import.meta.url), have = readdirSync(dir).filter(f => f.endsWith('.wav')).map(f => f.slice(0, -4)).sort(), eng = readFileSync(new URL('../js/engine.js', import.meta.url), 'utf8').match(/const SOUNDS = \[(.*?)\]/)[1].match(/[\w-]+/g).sort(), sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8').match(/const SOUNDS = '(.*?)'/)[1].split(' ').sort();
  assert.deepEqual(eng, have); assert.deepEqual(sw, have);
  for (const f of have) { const b = readFileSync(new URL(f + '.wav', dir)), sr = b.readUInt32LE(24), n = (b.length - 44) / 2; let m = 0, first = -1; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(b.readInt16LE(44 + i * 2))); for (let i = 0; i < n && first < 0; i++) if (Math.abs(b.readInt16LE(44 + i * 2)) > m * .05) first = i; assert.ok(first / sr < .002, f + ' 앞 무음'); assert.ok(Math.abs(b.readInt16LE(b.length - 2)) < 200, f + ' 끝이 뚝 끊긴다'); }
});

import { matchAll, textLines } from '../js/match.js';
test('콘티 짝짓기: 다른 제목, 인식 오류, 없는 곡, 순서 글', () => {
  const lib = JSON.parse(readFileSync(new URL('../data/songs.json', import.meta.url))).map(s => ({ ...s, id: s.title })), ids = p => matchAll(p, lib).map(x => x?.id ?? null);
  assert.deepEqual(ids([['24012', '주의 보혈', '롬 8:1'], ['은 혜', '^7'], ['김영범', '말씀하시면'], ['하나님의 은혜', '조은아.신상'], ['낮 위해 이 땅에 오신'], ['43.성령이여', '성령이여 - 나의 -영혼을-'], ['전혀 다른 새 노래', '예수전도단']]), ['주의 보혈', '은혜로다', '주님 말씀하시면', '나를 지으신 이가', '날 위해 이 땅에 오신', '성령이여 나의 영혼을', null]);
  const L = textLines('20261211 콘티\n\n1 찬송가 265 주 십자가를 지심으로(C)\n2 찬송가 320 나의 죄를 정케하사(A)\n3 그 사랑(G)\n4. 찬송가 314 내 구주 예수를(G)\n14 나의 믿음(D)'); assert.deepEqual(ids(L.map(l => [l])).filter(Boolean), ['주 십자가를 지심으로', '나의 죄를 정케 하사', '그 사랑', '내 구주 예수를 더욱 사랑', '나의 믿음 주께 있네']);
});
