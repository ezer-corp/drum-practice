// 드럼 노트 데이터(songs.json 여러 개)와 영상 소리(wav)로 곡 목록 data/songs.json을 만든다.
// 사용: node tools/build_songs.js <오디오 폴더> <드럼노트.json> [<드럼노트.json> ...]
// 소리 파일은 분석에만 쓰고 결과에는 박 시각만 남긴다. 가사와 사람 이름은 넣지 않는다.
import fs from 'node:fs';
import { analyze } from '../js/analyze.js';
import { readWav } from './wav.js';
const alias = Object.fromEntries((fs.existsSync(new URL('../data/songs.json', import.meta.url)) ? JSON.parse(fs.readFileSync(new URL('../data/songs.json', import.meta.url))) : []).map(s => [s.yt, s.alias])); // 악보에 적힌 다른 제목은 손으로 적으므로 이어받는다
const [dir, ...files] = process.argv.slice(2), out = [], seen = new Set();
for (const f of files) {
  const d = JSON.parse(fs.readFileSync(f)), date = d.event.date;
  for (const s of d.songs) {
    if (seen.has(s.yt)) continue; seen.add(s.yt);
    const meter = s.meter, per = parseInt(meter), p = `${dir}/${s.yt}.wav`, row = { yt: s.yt, title: s.title, sub: s.sub || '', key: s.key, meter, bpm: s.bpm, sure: s.confidence, date }; if (alias[s.yt]) row.alias = alias[s.yt];
    let note = '음원 없음';
    if (fs.existsSync(p)) {
      const { x, sr } = readWav(p, s.audio_limit), g = s.grid_bpm || s.bpm, halve = g / s.bpm > 1.5;
      const a = analyze(x, sr), r = analyze(x, sr, { bpm: g, halve, meter: per });
      if (!r.error) { row.beats = r.beats.map(v => Math.round(v * 1000) / 1000); row.bar = r.bar; row.barSure = +r.barSure.toFixed(2); }
      note = `자동 ${a.grid?.toFixed(1)}→${a.bpm?.toFixed(1)} | 기준 ${g}→${s.bpm} | 고정분석 ${r.bpm?.toFixed(1)} 흔들림 ${r.spread?.toFixed(1)} 선명도 ${r.clarity?.toFixed(1)} 첫박 ${r.bar} (${r.barSure?.toFixed(2)})`;
    }
    out.push(row); console.log(date, s.no, s.title, note);
  }
}
fs.writeFileSync(new URL('../data/songs.json', import.meta.url), JSON.stringify(out));
