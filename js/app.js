import * as db from './store.js';
import { Player } from './player.js';
import { Engine } from './engine.js';
import { Sheet } from './sheet.js';
import { Kit } from './kit.js';
import { Conti } from './conti.js';
import { bpmOf, indexAt, timeAt, shift, double, halve, fitTaps, videoId, mod } from './grid.js';

const $ = s => document.querySelector(s), METERS = ['2/4', '3/4', '4/4', '6/8'], DIVS = [[1, '없음'], [2, '2개'], [3, '3개'], [4, '4개']], SPEEDS = [1, 0.75, 0.5, 1.25];
const ACC = m => ({ '2/4': [2, 1], '3/4': [2, 1, 1], '4/4': [2, 1, 1, 1], '6/8': [2, 1, 1, 1, 1, 1] })[m];
const PLAY = 'M7 4l14 8-14 8z', PAUSE = 'M6 4h4v16H6zM14 4h4v16h-4z', reduced = matchMedia('(prefers-reduced-motion:reduce)');
let lib = [], song = null, loop = {}, seeking = false, taps = [], tapTimer, wake;
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`, el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
let toastT; const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200); };

const player = new Player($('#yt'), $('#audio'), {
  ready() { $('#playErr').hidden = true; player.setVolume(prefs.svol); if (!song) return; player.setRate(song.speed || 1); if (song.auto && player.title()) { song.title = player.title(); delete song.auto; $('#title').textContent = song.title; save(); } },
  state(p, ended) { engine.resync(); if (ended) { if (kit.rec) kit.stopRec(); if (engine.take) { engine.setTake(null); kit.label(); } } if (p && engine.free) { engine.stopFree(); apply(); } face(); wakeLock(p); if (listen.on && !p) listen.paused(ended); if (ended && loop.b) { player.seek(loop.a); player.play(); } },
  error(m) { $('#playErr').textContent = m; $('#playErr').hidden = false; }
});
const engine = new Engine(player), sheet = new Sheet(toast);
window.__drum = { player, engine, get kit() { return kit; }, get song() { return song; } }; // 점검용

const prefs = JSON.parse(localStorage.getItem('drum-prefs') || '{"lat":0,"vol":1}'); engine.latency = prefs.lat / 1000; engine.volume = prefs.vol; engine.setDrumVolume(prefs.dvol ??= 1); engine.safe = !!prefs.safe; player.setVolume(prefs.svol ??= 1);
const savePrefs = () => localStorage.setItem('drum-prefs', JSON.stringify(prefs));
const kit = new Kit(engine, player, prefs, savePrefs, toast);
const save = () => song && db.put('songs', { ...song, used: Date.now() }).catch(e => { console.error(e); toast('저장하지 못했습니다. 저장 공간을 확인해 주세요.'); });
async function wakeLock(on) { try { if (on && !wake) { wake = await navigator.wakeLock?.request('screen'); wake?.addEventListener('release', () => wake = null); } else if (!on && !engine.free) await wake?.release(); } catch {} }

// 곡 목록
const fromLib = l => ({ id: 'yt-' + l.yt, kind: 'yt', yt: l.yt, title: l.title, meter: l.meter, bpm: l.bpm, grid: l.beats ? { beats: l.beats } : null, bar: l.bar || 0, barOk: l.barSure >= 1.4, from: l.beats ? 'lib' : 'bpm', div: 1 });
const blank = o => ({ meter: '4/4', bpm: 90, grid: null, bar: 0, div: 1, from: null, ...o });
const row = (s, extra) => { const li = el('li'), a = el('a'); a.href = '#/' + s.id; const n = el('span', 'n', s.from || s.bpmSet ? Math.round(s.bpm) : '?'); n.append(el('i', '', s.meter)); a.append(el('b', '', s.title), n, el('small', '', extra)); li.dataset.id = s.id; li.append(delKey(li, s.title), a, ...sortKeys(li, s.title)); return li; };
async function home() {
  const mine = (await db.all('songs')).sort(byOrder), ids = new Set(mine.map(s => s.id)), pages = await db.all('pages'), has = new Set(pages.map(p => p.song));
  $('#mine').replaceChildren(...mine.map(s => row(s, [s.grid ? '박자 맞춤' : '박자 맞추기 전', has.has(s.id) && '악보 있음'].filter(Boolean).join(', '))));
  if (!mine.length) $('#mine').append(el('li', 'none', '연습한 곡이 여기에 모입니다. 유튜브 주소를 넣거나 아래 예배 곡을 골라 보세요.'));
  const at = l => { const i = (prefs.libOrder || []).indexOf('yt-' + l.yt); return i < 0 ? 1e6 : i; }; $('#sortMine').hidden = !mine.length; const gone = new Set(prefs.libHidden || []), left = lib.filter(l => gone.has('yt-' + l.yt) && !ids.has('yt-' + l.yt)).length; $('#unhide').hidden = !left; $('#unhide').textContent = `지운 예배 곡 ${left}개 되살리기`;
  $('#lib').replaceChildren(...lib.filter(l => !ids.has('yt-' + l.yt) && !gone.has('yt-' + l.yt)).sort((a, b) => at(a) - at(b)).map(l => row({ ...fromLib(l), bpmSet: 1 }, [l.sub, l.key + '키', l.beats ? '' : '빠르기만'].filter(Boolean).join(', '))));
}
// 곡 삭제. 내 곡은 박자 설정, 악보, 메모까지 지우고, 예배 곡은 목록에서만 감춘다
async function removeSong(id) { for (const p of await db.pagesOf(id)) await db.del('pages', p.id); await db.del('audio', id); await db.del('songs', id); }
function delKey(li, title) {
  const b = el('button', 'mv del', '삭제'); b.type = 'button'; b.ariaLabel = `${title} 삭제`;
  b.onclick = async () => {
    const id = li.dataset.id;
    if (li.parentNode.id === 'lib') { prefs.libHidden = [...new Set([...(prefs.libHidden || []), id])]; savePrefs(); toast('예배 곡 목록에서 지웠습니다'); return home(); }
    if (!confirm(`"${title}"을(를) 삭제할까요?\n박자 설정과 악보, 메모, 녹음도 함께 지워지며 되돌릴 수 없습니다.`)) return;
    try { await removeSong(id); } catch (e) { console.error(e); return toast('삭제하지 못했습니다'); } toast(lib.some(l => 'yt-' + l.yt === id) && !(prefs.libHidden || []).includes(id) ? '삭제했습니다. 곡은 아래 예배 곡 목록에 처음 상태로 남아 있습니다' : '삭제했습니다'); home();
  }; return b;
}
$('#unhide').onclick = () => { delete prefs.libHidden; savePrefs(); home(); };
// 콘티대로 정렬: 콘티 곡을 내 곡 맨 위에 순서대로 놓고, 나머지 내 곡은 그 아래에 원래 순서로 둔다
const byOrder = (a, b) => (a.order ?? -a.used) - (b.order ?? -b.used);
const conti = new Conti({ toast,
  async songs() { const mine = await db.all('songs'), ids = new Set(mine.map(s => s.id)); return [...mine.map(s => ({ id: s.id, title: s.title, alias: lib.find(l => 'yt-' + l.yt === s.id)?.alias })), ...lib.filter(l => !ids.has('yt-' + l.yt)).map(l => ({ id: 'yt-' + l.yt, title: l.title, alias: l.alias }))]; },
  async done(ids, sheets) {
    const mine = new Map((await db.all('songs')).sort(byOrder).map(s => [s.id, s])), rest = [...mine.keys()].filter(x => !ids.includes(x)); let i = 0, added = 0;
    for (const id of [...ids, ...rest]) { const l = lib.find(x => 'yt-' + x.yt === id), s = mine.get(id) || { ...fromLib(l), used: Date.now() }; await db.put('songs', { ...s, order: i++ }); }
    for (const [id, pages] of sheets) { if ((await db.pagesOf(id)).length) continue; for (const p of pages) await sheet.addPage(p, id); added++; }
    toast(`${ids.length}곡을 콘티 순서로 정렬했습니다${added ? `. 악보도 ${added}곡에 넣었습니다` : ''}`); await home(); $('#mineH').scrollIntoView({ block: 'start' });
  } });
$('#contiBtn').onclick = () => conti.open();
// 순서 바꾸기: 손잡이를 끌거나 위아래 단추를 누른다. 순서를 정하기 전에는 최근에 연 곡이 위, 정한 뒤에 새로 넣은 곡은 맨 위
const SAVE = {
  async mine(ids) { const by = new Map((await db.all('songs')).map(s => [s.id, s])); await Promise.all(ids.map((id, i) => by.has(id) && db.put('songs', { ...by.get(id), order: i }))); },
  async lib(ids) { prefs.libOrder = [...ids, ...(prefs.libOrder || []).filter(x => !ids.includes(x))]; savePrefs(); }
};
const saveOrder = ul => SAVE[ul.id]([...ul.children].map(li => li.dataset.id)).catch(e => { console.error(e); toast('순서를 저장하지 못했습니다'); });
function sortKeys(li, title) {
  const btn = (t, l, f) => { const b = el('button', 'mv', t); b.type = 'button'; b.ariaLabel = `${title} ${l}`; b.onclick = f; return b; };
  const up = btn('▲', '위로', () => { const p = li.previousElementSibling; if (p) { li.parentNode.insertBefore(p, li.nextElementSibling); saveOrder(li.parentNode); li.scrollIntoView({ block: 'nearest' }); } });
  const down = btn('▼', '아래로', () => { const n = li.nextElementSibling; if (n) { li.parentNode.insertBefore(n, li); saveOrder(li.parentNode); li.scrollIntoView({ block: 'nearest' }); } });
  const grip = el('span', 'grip', '≡'); grip.ariaHidden = 'true'; let y = null, timer;
  // 끄는 줄은 그대로 두고 옆줄을 옮긴다. 끄는 줄을 떼었다 붙이면 손가락 추적이 끊긴다
  const step = () => { const ul = li.parentNode, p = li.previousElementSibling, n = li.nextElementSibling; if (p) { const r = p.getBoundingClientRect(); if (y < r.top + r.height / 2) { ul.insertBefore(p, n); return true; } } if (n) { const r = n.getBoundingClientRect(); if (y > r.top + r.height / 2) { ul.insertBefore(n, li); return true; } } };
  const move = () => { while (step()); };
  grip.onpointerdown = e => { e.preventDefault(); grip.setPointerCapture(e.pointerId); y = e.clientY; li.classList.add('drag'); timer = setInterval(() => { const d = y < 90 ? -12 : y > innerHeight - 90 ? 12 : 0; if (d) { scrollBy(0, d); move(); } }, 16); };
  grip.onpointermove = e => { if (y === null) return; y = e.clientY; move(); };
  grip.onpointerup = grip.onpointercancel = () => { if (y === null) return; y = null; clearInterval(timer); li.classList.remove('drag'); saveOrder(li.parentNode); };
  return [up, down, grip];
}
for (const [b, u] of [['#sortMine', '#mine'], ['#sortLib', '#lib']]) $(b).onclick = () => { const on = $(u).classList.toggle('sorting'); $(b).textContent = on ? '완료' : '편집'; $(b).setAttribute('aria-pressed', on); };
$('#add').onsubmit = async e => { e.preventDefault(); const id = videoId($('#url').value); if (!id) { $('#addMsg').textContent = '유튜브 영상 주소를 찾지 못했습니다. 유튜브의 공유에서 링크를 복사해 붙여 넣어 주세요.'; return; } $('#addMsg').textContent = ''; $('#url').value = ''; const k = 'yt-' + id; if (!await db.get('songs', k) && !lib.some(l => l.yt === id)) await db.put('songs', { ...blank({ id: k, kind: 'yt', yt: id, title: '새 곡', auto: true }), used: Date.now() }); location.hash = '#/' + k; };
$('#addFile').onclick = () => { fileFor = 'new'; $('#audioFile').click(); };
let fileFor;
$('#audioFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (fileFor === 'grid') return fileGrid(f);
  const id = 'f-' + db.uid(); try { await db.put('audio', { id, blob: f }); await db.put('songs', { ...blank({ id, kind: 'file', title: f.name.replace(/\.\w+$/, '') }), used: Date.now() }); } catch { return toast('음원을 저장하지 못했습니다. 저장 공간을 확인해 주세요.'); }
  location.hash = '#/' + id; await new Promise(r => setTimeout(r, 300)); analyzeFile(f, id);
};

// 화면 이동
async function route() {
  const id = decodeURIComponent(location.hash.slice(2)); listen.stop(); engine.stopFree(); document.body.classList.remove('wide', 'kitting'); $('#wide').setAttribute('aria-pressed', false);
  if (!id) { player.stop(); wakeLock(false); song = null; $('#practice').hidden = true; $('#home').hidden = false; document.title = '드럼 연습'; return home(); }
  const l = lib.find(x => 'yt-' + x.yt === id); let s = await db.get('songs', id); if (!s && l) { s = fromLib(l); const o = (await db.all('songs')).map(x => x.order).filter(x => x != null); if (o.length) s.order = Math.max(...o) + 1; } // 순서를 정한 뒤 연 예배 곡은 맨 아래로 if (!s) { location.hash = ''; return; }
  song = s; song.accents ??= ACC(song.meter); song.shift ??= 0; loop = {}; taps = []; $('#playErr').hidden = true;
  $('#home').hidden = true; $('#practice').hidden = false; $('#title').textContent = song.title; document.title = song.title + ' 드럼 연습'; $('#fileFace').hidden = song.kind !== 'file';
  engine.loadDrums().catch(() => toast('드럼 소리를 받지 못했습니다. 인터넷 연결을 확인해 주세요.')); tab('beat'); sheet.load(song.id); kit.load(song, save); apply(); showLoop(); save(); speedLabel();
  player.load(song, song.kind === 'file' ? (await db.get('audio', id))?.blob : null).catch(() => player.on.error('이 기기에 음원 파일이 없습니다. 음원을 다시 추가해 주세요.'));
}
const TABS = [['beat', '#tabBeat'], ['sheet', '#tabSheet'], ['kit', '#tabKit']];
const tab = t => { document.body.classList.toggle('kitting', t === 'kit'); if (t === 'kit') document.body.classList.remove('wide'); else if (document.fullscreenElement) document.exitFullscreen(); if (t !== 'kit') kit.stopRec(true); for (const [a, b] of TABS) { $('#' + a).hidden = a !== t; $(b).setAttribute('aria-selected', a === t); $(b).tabIndex = a === t ? 0 : -1; } $('#wide').hidden = t !== 'sheet' || !sheet.pages.length; $('#colors').hidden = t !== 'sheet' || !['pen', 'text'].includes(sheet.tool); if (t === 'sheet') sheet.layout(); if (t === 'kit') { engine.unlock(); engine.loadDrums().catch(() => {}); kit.draw(); } };
$('#tabBeat').onclick = () => tab('beat'); $('#tabSheet').onclick = () => tab('sheet'); $('#tabKit').onclick = () => tab('kit'); $('#kitExit').onclick = () => tab('beat');
$('.tabs').onkeydown = e => { if (!/Arrow(Left|Right)/.test(e.key)) return; const i = TABS.findIndex(x => !$('#' + x[0]).hidden), n = TABS[mod(i + (e.key === 'ArrowRight' ? 1 : -1), 3)]; tab(n[0]); $(n[1]).focus(); };
$('#wide').onclick = () => $('#wide').setAttribute('aria-pressed', document.body.classList.toggle('wide'));

// 박자 상태를 엔진과 화면에 적용
const per = () => song.accents.length;
const liveGrid = () => song.grid && (song.shift ? shift(song.grid, song.shift / 1000) : song.grid);
function apply() {
  engine.setPattern({ grid: liveGrid(), bar: song.bar, per: per(), div: song.div, accents: song.accents });
  if (document.activeElement !== $('#bpm')) $('#bpm').value = Math.round(song.bpm);
  const S = { unsure: '자동으로 맞췄지만 <b>확실하지 않습니다</b>. 클릭이 곡과 어긋나면 곡을 틀고 북을 박자대로 두드려 주세요.', lib: song.barOk ? '영상 소리로 미리 맞춘 박자입니다.' : '영상 소리로 미리 맞춘 박자입니다. 첫 박이 다르면 1에 맞춰 <b>지금이 첫 박</b>을 눌러 주세요.', auto: '자동으로 맞춘 박자입니다. 너무 촘촘하면 <b>½</b>, 너무 성기면 <b>2배</b>, 첫 박이 다르면 <b>지금이 첫 박</b>을 눌러 주세요.', tap: '두드린 박자에 맞췄습니다. 뒤로 가며 어긋나면 그 자리에서 다시 두드려 주세요.', set: '빠르기를 직접 정했습니다.', bpm: '빠르기만 알고 있는 곡입니다. 곡을 틀고 첫 박에 <b>지금이 첫 박</b>을 누르면 클릭이 따라갑니다.' };
  $('#sync').innerHTML = song.grid ? S[song.from] || S.set : S[song.from === 'bpm' ? 'bpm' : 0] || '아직 곡과 맞추지 않았습니다. <b>자동으로 맞추기</b>를 누르거나, 곡을 틀고 위의 북을 박자대로 8번 두드려 주세요.';
  [...$('#meter').children].forEach(b => b.setAttribute('aria-pressed', b.textContent === song.meter)); [...$('#div').children].forEach(b => b.setAttribute('aria-pressed', +b.value === song.div));
  $('#acc').replaceChildren(...song.accents.map((v, i) => { const b = el('button', '', i + 1), n = ['끔', '보통', '강하게'][v]; b.type = 'button'; b.dataset.v = v; b.append(el('small', '', ['끔', '보통', '강'][v])); b.ariaLabel = `${i + 1}박 ${n}`; b.onclick = () => { song.accents[i] = [2, 0, 1][v]; apply(); save(); $('#acc').children[i].focus(); }; return b; }));
  $('#shiftOut').textContent = (song.shift > 0 ? '+' : '') + song.shift + 'ms'; $('#reset').hidden = !song.first; $('#solo').textContent = engine.free ? '메트로놈 멈춤' : '곡 없이 메트로놈만'; $('#vol').value = prefs.vol; $('#vol2').value = prefs.vol; $('#dvol').value = prefs.dvol; $('#svol').value = prefs.svol; $('#click').setAttribute('aria-pressed', engine.click); $('#click').textContent = engine.click ? '클릭 켬' : '클릭 끔';
  const n = per(), g = $('#lugs'); g.replaceChildren(); for (let i = 0; i < n; i++) { const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle'), a = i / n * 2 * Math.PI - Math.PI / 2; c.setAttribute('cx', 100 + 80 * Math.cos(a)); c.setAttribute('cy', 100 + 80 * Math.sin(a)); c.setAttribute('r', 8); c.setAttribute('class', 'lug' + (i ? '' : ' first')); g.append(c); } face();
}
function setGrid(grid, bar, from) { if (song.grid && !song.first) song.first = { grid: song.grid, bar: song.bar, bpm: song.bpm, from: song.from, barOk: song.barOk }; Object.assign(song, { grid, bar: mod(bar, per()), from, bpm: bpmOf(grid) }); if (engine.free) engine.setFreeBpm(song.bpm); apply(); save(); }
function setBpm(b) { b = Math.max(30, Math.min(260, b)); if (!b) return apply(); if (song.grid && Math.abs(b - song.bpm) < .05) return; if (song.grid) { const t = engine.free ? 0 : engine.songTime(), i = Math.round(indexAt(song.grid, t)), at = timeAt(song.grid, i), p = 60 / b; setGrid({ t0: at, period: p }, song.bar - i, 'set'); song.bpm = b; } else { song.bpm = b; song.bpmSet = 1; song.from ??= null; if (engine.free) engine.setFreeBpm(b); } apply(); save(); }
$('#bpmDown').onclick = () => setBpm(Math.round(song.bpm) - 1); $('#bpmUp').onclick = () => setBpm(Math.round(song.bpm) + 1); $('#bpm').onchange = e => { const v = parseFloat(e.target.value); e.target.blur(); setBpm(v || song.bpm); };
$('#half').onclick = () => { if (song.bpm < 50) return; if (!song.grid) return setBpm(song.bpm / 2); const r = halve(song.grid, song.bar); setGrid(r.grid, r.bar, song.from); };
$('#twice').onclick = () => { if (song.bpm > 150) return; if (!song.grid) return setBpm(song.bpm * 2); const r = double(song.grid, song.bar); setGrid(r.grid, r.bar, song.from); };
$('#reset').onclick = () => { Object.assign(song, song.first, { shift: 0 }); delete song.first; apply(); save(); toast('처음 맞춘 박자로 되돌렸습니다'); };
$('#one').onclick = () => {
  if (!player.playing) return toast('곡을 틀어 놓고 1에 맞춰 눌러 주세요');
  const t = engine.songTime(); if (song.grid) { song.bar = mod(Math.round(indexAt(liveGrid(), t)), per()); song.barOk = true; apply(); save(); } else setGrid({ t0: t, period: 60 / song.bpm }, 0, 'tap'); toast('첫 박을 맞췄습니다');
};
METERS.forEach(m => { const b = el('button', '', m); b.type = 'button'; b.onclick = () => { song.meter = m; song.accents = ACC(m); song.bar = mod(song.bar, per()); apply(); save(); }; $('#meter').append(b); });
DIVS.forEach(([v, t]) => { const b = el('button', '', t); b.type = 'button'; b.value = v; b.onclick = () => { song.div = v; apply(); save(); }; $('#div').append(b); });
for (const [id, o] of [['#vol', '#vol2'], ['#vol2', '#vol']]) $(id).oninput = e => { prefs.vol = engine.volume = +e.target.value; $(o).value = prefs.vol; savePrefs(); };
$('#svol').oninput = e => { player.setVolume(prefs.svol = +e.target.value); savePrefs(); };
$('#dvol').oninput = e => { engine.setDrumVolume(prefs.dvol = +e.target.value); savePrefs(); }; $('#dvol').onchange = () => { engine.unlock(); engine.drum('snare'); };
for (const [id, d] of [['#early', -10], ['#late', 10]]) $(id).onclick = () => { song.shift += d; apply(); save(); };
$('#click').onclick = () => { engine.click = !engine.click; engine.flush(); apply(); };
$('#solo').onclick = () => { engine.unlock(); if (engine.free) engine.stopFree(); else { player.pause(); engine.click = true; engine.startFree(song.bpm); wakeLock(true); } apply(); };

// 북 두드리기: 6번부터 맞추고 계속 두드리면 더 정확해진다
$('#drum').onpointerdown = e => { e.preventDefault(); tapDrum(); };
$('#drum').onclick = e => { if (e.detail === 0) tapDrum(); };
function tapDrum() {
  if (!$('#kit').hidden) return toast('박자는 박자 화면에서 맞출 수 있습니다'); // 드럼을 치다가 빠르기가 바뀌지 않게
  engine.unlock(); const live = player.playing, t = live ? engine.songTime() : performance.now() / 1000;
  if (taps.length && (t - taps.at(-1) > 2.6 || t <= taps.at(-1) || taps.live !== live)) taps = []; taps.live = live; taps.push(t);
  clearTimeout(tapTimer); tapTimer = setTimeout(() => { taps = []; face(); }, 2600); engine.muted = live; clearTimeout(tapDrum.m); tapDrum.m = setTimeout(() => { if (!listen.on) { engine.muted = false; engine.flush(); } }, 1200);
  if (taps.length >= 6) { const f = fitTaps(taps); if (f) { if (live) { // 이미 잡은 박자와 거의 같으면 첫 박 번호를 이어 간다
        let bar = 0; if (song.grid && Math.abs(bpmOf(song.grid) / (60 / f.period) - 1) < .04) bar = song.bar - Math.round(indexAt(song.grid, f.t0)); setGrid(f, bar, 'tap'); } else if (!song.grid) setBpm(Math.round(60 / f.period)); else if (taps.length === 6) toast('곡을 틀어 놓고 두드리면 곡에 맞춰집니다'); } }
  face();
}
function face() { if (!song) return; $('#face').textContent = taps.length > 1 ? (taps.length < 6 ? `${taps.length}번` : `${Math.round(song.bpm)} BPM`) : `${Math.round(song.bpm)} BPM`; const on = player.playing; $('#play path').setAttribute('d', on ? PAUSE : PLAY); $('#play').ariaLabel = on ? '멈춤' : '재생'; }

// 재생 조작
$('#play').onclick = () => { if (player.playing) return player.pause(); if (engine.free) { engine.stopFree(); apply(); } player.play(); setTimeout(() => { if (song && !player.playing && player.time() < .1 && $('#playErr').hidden && song.kind === 'yt') toast('영상 화면의 재생 단추를 한 번 눌러 주세요'); }, 3500); };
$('#rew').onclick = () => { const g = liveGrid(), t = engine.free ? 0 : engine.songTime(); if (!g) return player.seek(t - 5); const n = per(), i = indexAt(g, t); player.seek(timeAt(g, Math.floor((i - song.bar) / n) * n + song.bar - ((mod(i - song.bar, n) < 1.5) ? n : 0))); };
const speedLabel = () => { const s = song.speed || 1; $('#speed').textContent = s + '배'; $('#speed').classList.toggle('set', s !== 1); };
$('#speed').onclick = () => { song.speed = SPEEDS[(SPEEDS.indexOf(song.speed || 1) + 1) % SPEEDS.length]; player.setRate(song.speed); speedLabel(); save(); };
$('#seek').oninput = e => { seeking = true; $('#cur').textContent = fmt(e.target.value / 1000 * player.duration()); }; $('#seek').onchange = e => { player.seek(e.target.value / 1000 * player.duration()); seeking = false; };
const barTime = (t, up) => { const g = liveGrid(); if (!g) return t; const n = per(); return timeAt(g, Math[up ? 'ceil' : 'round']((indexAt(g, t) - song.bar) / n) * n + song.bar); };
$('#loop').onclick = () => { const t = player.playing ? engine.songTime() : player.time(); if (loop.b) loop = {}; else if (loop.a == null) { loop = { a: Math.max(0, barTime(t)) }; toast('반복할 끝에서 한 번 더 눌러 주세요'); } else { const b = barTime(t, true); if (b - loop.a < 1) { loop = {}; toast('구간이 너무 짧아 취소했습니다'); } else { loop.b = b; player.seek(loop.a); toast(`${fmt(loop.a)}부터 ${fmt(loop.b)}까지 반복합니다`); } } showLoop(); };
function showLoop() { const b = $('#loop'), d = player.duration(); b.textContent = loop.b ? '반복 풀기' : loop.a != null ? '여기까지' : '구간 반복'; b.classList.toggle('set', loop.a != null); const i = $('#loopBar'); i.hidden = !(loop.b && d); if (!i.hidden) { i.style.left = loop.a / d * 100 + '%'; i.style.width = (loop.b - loop.a) / d * 100 + '%'; } }

let headR, lastK = null, lastSec = -1, jumped = 0;
(function frame() {
  requestAnimationFrame(frame); if (!song) return;
  const pos = engine.position(), k = pos ? pos.index : null;
  if (k !== lastK) { lastK = k; const c = $('#count'); c.textContent = pos ? pos.beat + 1 : engine.running ? '?' : '1'; c.classList.toggle('idle', !pos); c.classList.toggle('first', pos?.beat === 0); [...$('#lugs').children].forEach((l, i) => l.classList.toggle('on', pos?.beat === i)); }
  const r = pos && !reduced.matches ? 70 + 5 * Math.max(0, 1 - pos.frac * 4) : 70; if (r !== headR) $('.head').setAttribute('r', headR = r);
  const t = engine.free ? player.time() : engine.songTime(), d = player.duration();
  if (loop.b && player.playing && !listen.on && t >= loop.b && performance.now() - jumped > 700) { jumped = performance.now(); player.seek(loop.a); engine.resync(); }
  const s = Math.floor(t * 4) + '/' + Math.round(d); if (s !== lastSec && !seeking) { lastSec = s; $('#cur').textContent = fmt(t); $('#dur').textContent = fmt(d); $('#seek').value = d ? t / d * 1000 : 0; if (loop.b && $('#loopBar').hidden) showLoop(); }
})();

// 자동 박자
let worker, jobs = new Map(), jid = 0;
const run = (x, sr, opt) => new Promise(ok => { if (!worker) { worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); worker.onmessage = e => { jobs.get(e.data.id)?.(e.data.r); jobs.delete(e.data.id); }; worker.onerror = e => { console.error(e.message); jobs.forEach(f => f({ error: 'worker' })); jobs.clear(); worker = null; }; } const id = ++jid; jobs.set(id, ok); worker.postMessage({ id, x, sr, opt }, [x.buffer]); });
const WHY = { short: '들은 시간이 짧습니다. 10초 넘게 들려주세요.', quiet: '소리가 거의 들리지 않습니다. 볼륨을 키우고 이어폰을 빼 주세요.', nobeat: '박자를 찾지 못했습니다. 드럼이 또렷한 부분에서 다시 해 보세요.' };
const why = r => WHY[r.error] || '분석하지 못했습니다. 북을 두드려 맞춰 주세요.';
async function analyzeFile(f, id, forYt) {
  toast('음원에서 박자를 찾는 중입니다'); let b; try { engine.unlock(); b = await engine.ctx.decodeAudioData(await f.arrayBuffer()); } catch { return toast('이 음원 파일은 읽을 수 없습니다. MP3나 M4A로 다시 시도해 주세요.'); }
  const m = Float32Array.from(b.getChannelData(0)); if (b.numberOfChannels > 1) { const r = b.getChannelData(1); for (let i = 0; i < m.length; i++) m[i] = (m[i] + r[i]) / 2; }
  const r = await run(m, b.sampleRate, { meter: per() }); if (song?.id !== id) return; if (r.error) return toast(why(r)); setGrid({ beats: r.beats }, r.bar, r.unsure ? 'unsure' : 'auto'); song.barOk = r.barSure >= 1.4;
  toast(forYt ? `${Math.round(song.bpm)} BPM으로 맞췄습니다. 영상과 시작이 다르면 지금이 첫 박을 눌러 주세요` : `${Math.round(song.bpm)} BPM으로 맞췄습니다`);
}
// 유튜브와 같은 곡의 음원 파일: 길이가 같을 때만 박 목록을 그대로 쓰고, 다르면 빠르기만 쓴다
async function fileGrid(f) {
  $('#listen').close(); const id = song.id, d = player.duration(); toast('음원에서 박자를 찾는 중입니다'); let b; try { engine.unlock(); b = await engine.ctx.decodeAudioData(await f.arrayBuffer()); } catch { return toast('이 음원 파일은 읽을 수 없습니다. MP3나 M4A로 다시 시도해 주세요.'); }
  const same = d && Math.abs(d - b.duration) < 0.6; if (same) return analyzeFile(f, id, true);
  const r = await run(Float32Array.from(b.getChannelData(0)), b.sampleRate, { meter: per() }); if (song?.id !== id) return; if (r.error) return toast(why(r));
  song.grid = null; song.bpm = r.bpm; song.from = 'bpm'; song.bpmSet = 1; apply(); save(); toast(`${Math.round(r.bpm)} BPM입니다. 영상과 길이가 달라 첫 박은 직접 눌러 주세요`);
}
const listen = {
  on: false,
  async start() {
    engine.unlock(); $('#lsMsg').textContent = ''; const token = this.token = {};
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); await engine.ctx.audioWorklet.addModule(new URL('./rec-worklet.js', import.meta.url)); }
    catch (e) { console.warn(e); this.stop(); $('#lsMsg').textContent = e.name === 'NotAllowedError' ? '마이크 사용이 막혀 있습니다. 브라우저 설정에서 이 페이지의 마이크를 허용해 주세요.' : '마이크를 쓸 수 없습니다. 북을 두드려 맞춰 주세요.'; return; }
    if (this.token !== token) return this.stop();
    this.on = true; this.chunks = []; this.marks = []; this.len = 0; this.res = null; this.done = false; this.lastRun = 0; engine.muted = true; engine.flush(); engine.unlock(); player.setRate(1);
    $('#ls1').hidden = true; $('#ls2').hidden = false; $('#lsUse').disabled = true; $('#lsBig').textContent = '곡을 트는 중'; $('#lsNow').textContent = '곡이 나오지 않으면 그만두고 영상의 재생 단추를 눌러 주세요.';
    this.src = engine.ctx.createMediaStreamSource(this.stream); this.node = new AudioWorkletNode(engine.ctx, 'rec', { numberOfOutputs: 1 }); const z = engine.ctx.createGain(); z.gain.value = 0; this.src.connect(this.node).connect(z).connect(engine.ctx.destination);
    this.node.port.onmessage = e => this.feed(e.data); if (!player.playing) player.play();
  },
  feed({ x, t }) {
    let m = 0; for (let i = 0; i < x.length; i += 8) m = Math.max(m, Math.abs(x[i])); $('#lsLevel').style.transform = `scaleX(${Math.min(1, m * 1.5)})`;
    if (this.done || !player.playing || engine.vo.a.length < 20) return; const sr = engine.ctx.sampleRate; this.marks.push(engine.ctxToSong(t) - this.len / sr); this.chunks.push(x); this.len += x.length;
    const sec = this.len / sr; $('#lsBig').textContent = `${Math.floor(sec)}초 들음`; if (sec < 20) $('#lsNow').textContent = '박자를 찾는 중입니다. 조금만 더 들려주세요.';
    if (!this.busy && ((sec > 20 && !this.lastRun) || (this.lastRun && sec > this.lastRun * 1.5))) this.calc(); if (sec > 600) this.done = true;
  },
  async calc() {
    if (!this.len) return { error: 'short' }; this.busy = true; const token = this.token, sr = engine.ctx.sampleRate; this.lastRun = this.len / sr; const x = new Float32Array(this.len); let o = 0; for (const c of this.chunks) { x.set(c, o); o += c.length; }
    const s = [...this.marks].sort((a, b) => a - b), off = s[s.length >> 1] - 0.02 - Math.min(0.1, this.stream?.getAudioTracks()[0]?.getSettings?.().latency || 0); const r = await run(x, sr, { meter: per() }); this.busy = false; if (this.token !== token) return r;
    if (r.error) { $('#lsNow').textContent = why(r); return r; } r.beats = r.beats.map(b => b + off); this.res = r; $('#lsUse').disabled = false; $('#lsNow').textContent = `지금까지 결과는 ${Math.round(r.bpm)} BPM입니다. ${r.unsure ? '아직 확실하지 않으니 더 들려주세요.' : '더 들으면 더 정확해집니다.'}`; return r;
  },
  async use() { this.done = true; $('#lsUse').disabled = true; $('#lsBig').textContent = '정리하는 중'; while (this.busy) await new Promise(r => setTimeout(r, 60)); if (this.len / engine.ctx.sampleRate > this.lastRun * 1.15) await this.calc(); const r = this.res; this.stop(); $('#listen').close(); if (!r) return toast('박자를 찾지 못했습니다. 북을 두드려 맞춰 주세요'); song.shift = 0; setGrid({ beats: r.beats }, r.bar, r.unsure ? 'unsure' : 'auto'); song.barOk = r.barSure >= 1.4; toast(`${Math.round(song.bpm)} BPM으로 맞췄습니다`); },
  paused(ended) { if (this.done || !this.len) return; if (ended && this.len / engine.ctx.sampleRate > 10) return this.use(); if (this.res) { this.done = true; $('#lsNow').textContent = `곡이 멈췄습니다. 지금까지 결과는 ${Math.round(this.res.bpm)} BPM입니다.`; } else { this.chunks = []; this.marks = []; this.len = 0; this.lastRun = 0; $('#lsNow').textContent = '곡이 멈췄습니다. 다시 틀면 처음부터 듣습니다.'; } },
  stop() { const was = this.on; this.token = null; this.on = this.busy = false; this.stream?.getTracks().forEach(t => t.stop()); this.src?.disconnect(); this.node?.disconnect(); this.stream = this.src = this.node = null; this.chunks = []; engine.muted = false; engine.flush(); if (was && song) player.setRate(song.speed || 1); try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {} $('#ls1').hidden = false; $('#ls2').hidden = true; }
};
$('#auto').onclick = async () => { if (song.kind === 'file') { const a = await db.get('audio', song.id); return a && analyzeFile(a.blob, song.id); } $('#lsMsg').textContent = ''; $('#listen').showModal(); };
$('#lsGo').onclick = () => listen.start(); $('#lsUse').onclick = () => listen.use(); $('#lsStop').onclick = () => { listen.stop(); player.pause(); }; $('#listen').onclose = () => listen.on && listen.stop(); $('#lsFile').onclick = () => { fileFor = 'grid'; $('#audioFile').click(); };

// 곡 정보, 설정
$('#edit').onclick = () => { const d = $('#info'); $('#iTitle').value = song.title; $('#iMemo').value = song.memo || ''; d.returnValue = ''; d.showModal(); };
$('#info').onclose = async e => { const v = e.target.returnValue; if (v === 'ok') { song.title = $('#iTitle').value.trim() || song.title; song.memo = $('#iMemo').value; delete song.auto; $('#title').textContent = song.title; save(); } if (v === 'del' && confirm('이 곡의 박자 설정과 악보, 메모를 모두 지울까요? 되돌릴 수 없습니다.')) { const id = song.id; player.stop(); song = null; await removeSong(id); location.hash = ''; } };
const latText = () => $('#latOut').textContent = `${prefs.lat > 0 ? '+' : ''}${prefs.lat}ms`;
const lagText = () => { const t = [...engine.touch].sort((a, b) => a - b)[engine.touch.length >> 1]; $('#lag').textContent = engine.ctx ? `소리 장치 ${Math.round(engine.outLag * 1000)}ms${t == null ? '' : `, 터치 처리 ${Math.round(t)}ms`}` : '드럼을 몇 번 친 뒤 다시 열면 나옵니다'; };
$('#safe').onchange = e => { prefs.safe = e.target.checked; savePrefs(); engine.setSafe(prefs.safe); setTimeout(lagText, 500); };
$('#openSettings').onclick = () => { $('#lat').value = prefs.lat; latText(); $('#safe').checked = !!prefs.safe; lagText(); $('#setMsg').textContent = ''; $('#settings').showModal(); }; $('#lat').oninput = e => { prefs.lat = +e.target.value; engine.latency = prefs.lat / 1000; latText(); savePrefs(); };
$('#save').onclick = async () => { const b = await db.backup(), a = el('a'); a.href = URL.createObjectURL(b); a.download = `드럼연습_백업_${new Date().toLocaleDateString('sv')}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
$('#load').onclick = () => $('#loadFile').click(); $('#loadFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f || !confirm('백업에 있는 곡은 백업 내용으로 바뀝니다. 불러올까요?')) return; try { $('#setMsg').textContent = `${await db.restore(f)}곡을 불러왔습니다.`; home(); } catch (x) { console.error(x); $('#setMsg').textContent = '이 앱의 백업 파일이 아니거나 파일이 손상되었습니다.'; } };
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());

addEventListener('pointerdown', () => engine.unlock(), true); addEventListener('keydown', e => { engine.unlock(); if (e.code === 'Space' && song && !e.target.closest('input,textarea,button,dialog,a')) { e.preventDefault(); $('#play').click(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (engine.ctx) engine.unlock(); engine.resync(); if (player.playing) wakeLock(true); } });
addEventListener('hashchange', route);
lib = await fetch('data/songs.json').then(r => r.json()).catch(() => []); route();
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
