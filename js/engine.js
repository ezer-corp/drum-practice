// 메트로놈 엔진. 곡의 재생 시각을 따라가며 클릭을 소리 시계에 미리 예약한다.
import { timeAt, indexAt, mod } from './grid.js';
import { median } from './analyze.js';

// 드문드문 튀는 시계 값을 가운데값으로 고른다. 크게 벌어지면(건너뛰기) 바로 새로 잡는다
class Offset {
  constructor(n, jump) { this.n = n; this.jump = jump; this.a = []; }
  add(v) { if (this.a.length && Math.abs(v - this.value) > this.jump) { this.miss = (this.miss || 0) + 1; if (this.miss < 3) return false; this.a = []; this.miss = 0; this.a.push(v); this.value = v; return true; } this.miss = 0; this.a.push(v); if (this.a.length > this.n) this.a.shift(); this.value = median(this.a); return false; }
  reset() { this.a = []; this.miss = 0; }
}
const now = () => performance.now() / 1000;

export class Engine {
  constructor(player) { this.player = player; this.vo = new Offset(40, 0.09); this.co = new Offset(40, 0.05); this.nodes = []; this.latency = 0; this.volume = 0.8; this.click = true; this.muted = false; this.next = null; this.free = null; this.rate = 1; this.log = []; this.drumVolume = 1; this.bufs = {}; this.take = null; this.takeNext = null;
    setInterval(() => this.tick(), 25); }
  unlock() {
    if (!this.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {} // 아이폰 무음 스위치에서도 클릭이 들리게
      this.ctx = new C({ latencyHint: 'interactive' }); this.out = this.ctx.createDynamicsCompressor(); this.out.threshold.value = -6; this.out.connect(this.ctx.destination);
      this.dg = this.ctx.createGain(); this.dg.gain.value = this.drumVolume; this.dg.connect(this.out);
      const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), sr = this.ctx.sampleRate; // 소리 계산은 뒤에서 해서 화면이 멈추지 않게 한다
      w.onmessage = e => { const { name, x, end } = e.data, b = this.ctx.createBuffer(1, x.length, sr); b.getChannelData(0).set(x); this.bufs[name] = b; if (end) w.terminate(); };
      w.postMessage({ drums: sr }); }
    if (this.ctx.state !== 'running') this.ctx.resume?.().catch(() => {});
  }
  // 지금 곡 시각(초). 재생 중이 아니면 재생기 값 그대로
  songTime() { if (this.free) return now() - this.free.start; if (!this.player.playing || !this.vo.a.length) return this.player.time(); return (now() + this.vo.value) * this.rate; }
  ctxToSong(c) { return (c - this.co.value + this.vo.value) * this.rate; }
  get running() { return !!this.free || this.player.playing; }
  setDrumVolume(v) { this.drumVolume = v; if (this.dg) this.dg.gain.value = v; }
  // 드럼 한 번. 닫은 하이햇은 열린 하이햇 소리를 끊는다
  drum(name, when = 0) {
    const c = this.ctx, b = this.bufs[name]; if (!b) return; const at = Math.max(c.currentTime, when), s = c.createBufferSource(), g = c.createGain(); s.buffer = b;
    if (name.startsWith('hat')) { if (this.hat) { this.hat.g.gain.setTargetAtTime(0, at, 0.012); } this.hat = { g }; }
    s.connect(g).connect(this.dg); s.start(at); if (when) this.nodes.push({ o: s, when }); return s;
  }
  setTake(hits, onHit) { this.take = hits; this.onHit = onHit; this.flush(); }
  flush() { this.takeNext = null; for (const n of this.nodes) try { n.o.stop(); } catch {} this.nodes = []; this.next = null; }
  resync() { this.vo.reset(); this.flush(); }
  setPattern(p) { this.p = p; this.flush(); } // { grid, bar, per, div, accents }
  startFree(bpm) { this.flush(); this.free = { start: now() + 0.15, grid: { t0: 0, period: 60 / bpm } }; }
  setFreeBpm(bpm) { if (!this.free) return; const i = indexAt(this.free.grid, this.songTime()), period = 60 / bpm; this.free.grid = { t0: this.songTime() - i * period, period }; this.flush(); }
  stopFree() { this.free = null; this.flush(); }
  grid() { return this.free ? this.free.grid : this.p?.grid; }
  // 화면 표시용: 마디 안 몇 번째 박인지
  position() { const g = this.grid(); if (!g || !this.running || !this.p) return null; const i = indexAt(g, this.songTime()), k = Math.floor(i + 0.02), per = this.p.per; return { beat: mod(k - (this.free ? 0 : this.p.bar), per), frac: i - k, index: k }; }
  tick() {
    const c = this.ctx; if (c?.state === 'running') this.co.add(c.currentTime - now());
    if (!this.free) {
      if (!this.player.playing) { if (this.nodes.length || this.next !== null) this.flush(); this.vo.reset(); return; }
      const r = this.player.rate(); if (r !== this.rate) { this.rate = r; this.resync(); }
      if (this.vo.add(this.player.time() / r - now())) this.flush();
      if (this.vo.a.length < 6) return;
    }
    if (this.take && !this.free && !this.muted && c?.state === 'running') this.playTake(c);
    const g = this.grid(), p = this.p; if (!g || !p || !this.click || this.muted || c?.state !== 'running') return;
    const rate = this.free ? 1 : this.rate, t = this.songTime(), div = p.div;
    if (this.next === null) this.next = Math.ceil(indexAt(g, t + 0.02 * rate) * div - 1e-6);
    const lat = Math.min(0.4, (c.outputLatency || c.baseLatency || 0)) + this.latency, ahead = (0.14 + Math.max(0, lat)) * rate;
    for (let guard = 0; guard < 32; guard++) {
      const s = timeAt(g, this.next / div); if (s > t + ahead) break;
      const when = now() + (s - t) / rate + this.co.value - lat;
      if (when > c.currentTime - 0.01) this.hit(Math.max(c.currentTime, when), this.next, s);
      this.next++;
    }
    const past = c.currentTime - 0.2; this.nodes = this.nodes.filter(n => n.when > past);
  }
  playTake(c) {
    const t = this.songTime(), lat = Math.min(0.4, (c.outputLatency || c.baseLatency || 0)) + this.latency, ahead = (0.14 + Math.max(0, lat)) * this.rate, h = this.take;
    if (this.takeNext === null) { this.takeNext = h.findIndex(x => x[0] > t); if (this.takeNext < 0) this.takeNext = h.length; }
    while (this.takeNext < h.length && h[this.takeNext][0] <= t + ahead) { const [s, id] = h[this.takeNext++], w = (s - t) / this.rate; this.drum(id, now() + w + this.co.value - lat); setTimeout(() => this.take === h && this.onHit?.(id), Math.max(0, w * 1000)); }
  }
  hit(when, n, songAt) {
    const { div, per, bar, accents } = this.p, onBeat = mod(n, div) === 0, b = mod(Math.floor(n / div) - (this.free ? 0 : bar), per), a = accents[b] ?? 1;
    if (a === 0) return;
    const [f, v, len] = !onBeat ? [780, 0.22, 0.025] : a === 2 ? [1900, 1, 0.06] : [1150, 0.6, 0.045];
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = 'square'; o.frequency.setValueAtTime(f * 1.5, when); o.frequency.exponentialRampToValueAtTime(f, when + 0.008);
    g.gain.setValueAtTime(Math.max(0.0001, v * this.volume), when); g.gain.exponentialRampToValueAtTime(0.0001, when + len);
    o.connect(g).connect(this.out); o.start(when); o.stop(when + len + 0.01); this.nodes.push({ o, when });
    this.log.push({ when, songAt, beat: onBeat ? b : -1 }); if (this.log.length > 200) this.log.shift();
  }
}
