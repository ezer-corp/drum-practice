// 드럼 세트 화면, 박자 판정, 녹음
import { timeAt, indexAt, mod } from './grid.js';
const $ = s => document.querySelector(s), NS = 'http://www.w3.org/2000/svg';
const LABEL = { kick: '킥', snare: '스네어', tom1: '탐 1', tom2: '탐 2', tom3: '탐 3', floor: '플로어', hatC: '하이햇 닫기', hatO: '하이햇 열기', crash: '크래시', crash2: '크래시', splash: '스플래시', ride: '라이드' };
// [소리, x, y, 반지름]. 뒤에 적은 것이 위에 놓인다. 하이햇이 오른쪽인 배치가 기본이고 좌우를 바꿀 수 있다
const WIDE = { w: 1000, h: 490, pads: [['kick', 335, 385, 106], ['kick', 665, 385, 106], ['snare', 500, 275, 106], ['tom3', 325, 205, 82], ['tom1', 675, 205, 82], ['tom2', 500, 105, 82], ['floor', 108, 350, 104], ['hatO', 885, 402, 86], ['hatC', 885, 265, 88], ['splash', 345, 72, 66], ['crash2', 655, 72, 72], ['crash', 150, 115, 112], ['ride', 850, 112, 112]] };
const TALL = { w: 400, h: 400, pads: [['kick', 92, 340, 58], ['kick', 220, 346, 54], ['snare', 186, 240, 66], ['tom3', 118, 152, 45], ['tom1', 262, 150, 44], ['tom2', 196, 116, 44], ['floor', 56, 236, 54], ['hatO', 335, 330, 62], ['hatC', 335, 206, 62], ['splash', 153, 44, 42], ['crash2', 236, 42, 40], ['crash', 60, 70, 60], ['ride', 338, 70, 62]] };
const make = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };

export class Kit {
  constructor(engine, player, prefs, savePrefs, toast) {
    Object.assign(this, { engine, player, prefs, savePrefs, toast }); this.svg = $('#kitSvg'); this.pane = $('#kit'); this.clear();
    new ResizeObserver(() => this.draw()).observe(this.svg.parentElement);
    this.svg.addEventListener('pointerdown', e => { e.preventDefault(); const p = e.target.closest('[data-pad]'); if (p) this.hit(p.dataset.pad, p, e.timeStamp); });
    this.svg.addEventListener('touchstart', e => e.preventDefault(), { passive: false }); this.svg.addEventListener('contextmenu', e => e.preventDefault());
    this.svg.addEventListener('keydown', e => { if (e.code !== 'Space' && e.key !== 'Enter' || e.repeat) return; e.preventDefault(); e.stopPropagation(); const p = e.target.closest('[data-pad]'); if (p) this.hit(p.dataset.pad, p, e.timeStamp); });
    $('#flip').onclick = () => { prefs.flip = !prefs.flip; savePrefs(); this.size = ''; this.draw(); };
    $('#rec').onclick = () => this.rec ? this.stopRec() : this.startRec(); $('#replay').onclick = () => this.replay(); $('#full').onclick = () => this.full();
    $('#mixBtn').onclick = () => { const m = $('#mix'); m.hidden = !m.hidden; $('#mixBtn').setAttribute('aria-expanded', !m.hidden); };
    document.addEventListener('fullscreenchange', () => this.label());
  }
  load(song, save) { this.stopRec(true); this.song = song; this.save = save; this.engine.setTake(null); this.clear(); this.label(); }
  clear() { this.n = this.good = 0; this.sum = 0; this.show('', '드럼을 두드려 보세요'); }
  draw() {
    const b = this.svg.parentElement.getBoundingClientRect(); if (!b.width || !b.height) return; const L = b.width / b.height > 1.35 ? WIDE : TALL, key = [L.w, !!this.prefs.flip, b.width, b.height].join(); if (key === this.size) return; this.size = key;
    const box = this.svg.getBoundingClientRect(), k = Math.min(box.width / L.w, box.height / L.h), ox = box.left - b.left + (box.width - L.w * k) / 2, oy = box.top - b.top + (box.height - L.h * k) / 2; $('#glows').replaceChildren();
    this.svg.setAttribute('viewBox', `0 0 ${L.w} ${L.h}`); this.svg.replaceChildren(this.svg.querySelector('defs'));
    for (const [id, x0, y, r] of L.pads) {
      const x = this.prefs.flip ? L.w - x0 : x0, cy = /hat|crash|splash|ride/.test(id), g = make('g', { 'data-pad': id, class: cy ? 'cym ' + id : 'shell ' + id, tabindex: 0, role: 'button', 'aria-label': LABEL[id] });
      if (cy) { g.append(make('circle', { cx: x, cy: y, r, class: 'plate' })); for (const k of [.86, .72, .58, .44]) g.append(make('circle', { cx: x, cy: y, r: r * k, class: 'groove' })); g.append(make('circle', { cx: x, cy: y, r: r * .2, class: 'bell' }), make('circle', { cx: x, cy: y, r: r * .06, class: 'nut' })); }
      else { g.append(make('circle', { cx: x, cy: y, r, class: 'hoop' })); for (let k = 0; k < 8; k++) { const a = (k + .5) * Math.PI / 4; g.append(make('circle', { cx: x + Math.cos(a) * r * .95, cy: y + Math.sin(a) * r * .95, r: r * .045, class: 'bolt' })); } g.append(make('circle', { cx: x, cy: y, r: r * .87, class: 'skin' }), make('circle', { cx: x, cy: y, r: r * .7, class: 'ring' })); }
      const fs = Math.max(L === WIDE ? 21 : 13, r * .24), t = make('text', { x, y: y + r * (id === 'kick' ? .3 : cy ? .56 : .06), 'font-size': fs }), w = LABEL[id].split(' '); if (cy && w.length > 1) { t.setAttribute('y', y + r * .46); w.forEach((s, i) => { const u = make('tspan', { x, dy: i ? fs * 1.05 : 0 }); u.textContent = s; t.append(u); }); } else t.textContent = LABEL[id]; g.append(t); this.svg.append(g);
      const o = document.createElement('i'); o.style.cssText = `left:${ox + (x - r) * k}px;top:${oy + (y - r) * k}px;width:${2 * r * k}px;height:${2 * r * k}px`; $('#glows').append(o); g.glow = o;
    }
  }
  flash(el) { el?.glow?.animate([{ opacity: .75 }, { opacity: 0 }], { duration: 180, easing: 'ease-out' }); }
  hit(id, el, ts) {
    const e = this.engine; if (e.ctx?.state !== 'running') e.unlock(); e.drum(id); // 소리를 가장 먼저 낸다
    const wait = performance.now() - ts; if (wait >= 0 && wait < 1000) { e.touch.push(wait); if (e.touch.length > 30) e.touch.shift(); }
    this.flash(el); if (!this.warned && e.outLag > .1) { this.warned = true; this.toast(`이 기기는 소리가 ${Math.round(e.outLag * 1000)}ms 늦게 나옵니다. 블루투스 이어폰이면 빼 보세요`); }
    if (!e.running) return this.show('', '곡이나 메트로놈을 켜면 박자를 봐 드립니다');
    const late = Math.min(.2, Math.max(0, (performance.now() - ts) / 1000)), rate = e.free ? 1 : e.rate, t = e.songTime() - late * rate;
    if (this.rec && !e.free) this.rec.push([+t.toFixed(3), id]);
    this.judge(t, rate);
  }
  // 가장 가까운 칸(기본은 8분음표)과의 차이. 음수면 빠르고 양수면 늦다
  judge(t, rate) {
    const g = this.engine.grid(), p = this.engine.p; if (!g || !p) return this.show('', '박자를 맞추면 빠르고 늦음을 봐 드립니다'); const d = Math.max(2, p.div), i = Math.round(indexAt(g, t) * d) / d, ms = Math.round((t - timeAt(g, i)) / rate * 1000);
    this.n++; this.sum += ms; const ok = Math.abs(ms) <= 40; if (ok) this.good++;
    this.show(ok ? 'ok' : ms < 0 ? 'early' : 'late', ok ? '딱 맞음' : `${Math.abs(ms)}ms ${ms < 0 ? '빠름' : '늦음'}`); this.last = ms;
  }
  show(c, m) { const o = $('#judge'); o.className = c; o.firstElementChild.textContent = m; const a = Math.round(this.sum / this.n); o.lastElementChild.textContent = this.n ? `${this.n}번 중 ${Math.round(this.good / this.n * 100)}% 맞음${this.n >= 8 && Math.abs(a) > 15 ? `, 대체로 ${a < 0 ? '빠름' : '늦음'}` : ''}` : ''; }
  startRec() { if (this.engine.free) this.engine.stopFree(); this.engine.setTake(null); this.clear(); this.rec = []; this.from = this.player.time(); if (!this.player.playing) $('#play').click(); this.show('', '녹음 중입니다. 곡에 맞춰 쳐 보세요'); this.label(); }
  stopRec(quiet) { const r = this.rec; this.rec = null; if (r?.length && this.song) { this.song.take = { from: Math.max(0, Math.min(this.from, r[0][0] - 1)), hits: r.sort((a, b) => a[0] - b[0]) }; this.save(); if (!quiet) this.toast('녹음했습니다. 내 연주를 누르면 곡과 함께 들립니다'); } else if (r && !quiet) this.toast('친 소리가 없어 저장하지 않았습니다'); if (r && !quiet) this.player.pause(); this.label(); }
  replay() { if (this.rec) return; if (this.engine.take) { this.engine.setTake(null); this.player.pause(); this.clear(); return this.label(); } const t = this.song.take; this.engine.setTake(t.hits, id => this.flash(this.svg.querySelector(`[data-pad=${id}]`))); this.player.seek(t.from); if (!this.player.playing) $('#play').click(); this.show('', '내 연주를 듣는 중입니다'); this.label(); }
  label() { const r = $('#rec'), p = $('#replay'); r.textContent = this.rec ? '녹음 끝' : '녹음'; r.classList.toggle('on', !!this.rec); p.hidden = !this.song?.take || !!this.rec; p.textContent = this.engine.take ? '그만 듣기' : '내 연주'; $('#full').textContent = document.fullscreenElement ? '작게' : '가로로 크게'; }
  async full() { if (document.fullscreenElement) { try { screen.orientation.unlock(); } catch {} return document.exitFullscreen(); } try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation.lock('landscape'); } catch { if (innerHeight > innerWidth) this.toast('휴대폰을 가로로 돌리면 드럼이 커집니다'); } }
}
