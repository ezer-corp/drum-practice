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

const SOUNDS = ['kick-1', 'kick-2', 'snare-1', 'snare-2', 'snare-3', 'tom1-1', 'tom1-2', 'tom2-1', 'tom2-2', 'tom3-1', 'tom3-2', 'floor-1', 'floor-2', 'hatC-1', 'hatC-2', 'hatC-3', 'hatO-1', 'crash-1', 'crash2-1', 'splash-1', 'ride-1'];

export class Engine {
  constructor(player) { this.player = player; this.vo = new Offset(40, 0.09); this.co = new Offset(40, 0.05); this.nodes = []; this.latency = 0; this.volume = 0.8; this.click = true; this.muted = false; this.next = null; this.free = null; this.rate = 1; this.log = []; this.drumVolume = 1; this.bufs = {}; this.turn = {}; this.voices = {}; this.touch = []; this.take = null; this.takeNext = null;
    setInterval(() => this.tick(), 25); }
  unlock() {
    if (!this.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {} // 아이폰 무음 스위치에서도 클릭이 들리게
      // 0은 기기가 낼 수 있는 가장 짧은 지연을 뜻한다. 안드로이드는 'interactive'면 여유를 크게 잡아 드럼이 늦는다
      this.ctx = new C({ latencyHint: this.safe ? 'interactive' : 0 });
      // 큰 소리만 둥글게 누른다. 압축기(DynamicsCompressor)는 미리 듣느라 6ms쯤 늦어져 쓰지 않는다
      this.out = this.ctx.createWaveShaper(); const n = 2049, k = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1) * 2 - 1) * 4, a = Math.abs(x); k[i] = Math.sign(x) * (a < .7 ? a : .7 + .3 * Math.tanh((a - .7) / .3)); } this.out.curve = k;
      const pre = this.ctx.createGain(); pre.gain.value = .25; pre.connect(this.out).connect(this.ctx.destination); this.out = pre;
      this.dg = this.ctx.createGain(); this.dg.gain.value = this.drumVolume; this.dg.connect(this.out);
    }
    if (this.ctx.state !== 'running') this.ctx.resume?.().catch(() => {});
  }
  // 드럼 녹음을 미리 받아 풀어 둔다. 화면을 누르기 전에도 할 수 있다
  loadDrums() {
    return this.loading ??= Promise.all(SOUNDS.map(async f => { const r = await fetch(new URL(`../sounds/${f}.wav`, import.meta.url)); if (!r.ok) throw Error(f); const b = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await r.arrayBuffer()), [n, i] = f.split('-'); (this.bufs[n] ??= [])[i - 1] = b; })).catch(e => { this.loading = null; throw e; });
  }
  setSafe(v) { this.safe = v; const c = this.ctx; if (!c) return; this.flush(); this.ctx = null; this.co.reset(); this.voices = {}; this.hat = null; c.close(); this.unlock(); }
  get outLag() { return this.ctx ? Math.max(this.ctx.outputLatency || 0, this.ctx.baseLatency || 0) : 0; }
  // 지금 곡 시각(초). 재생 중이 아니면 재생기 값 그대로
  songTime() { if (this.free) return now() - this.free.start; if (!this.player.playing || !this.vo.a.length) return this.player.time(); return (now() + this.vo.value) * this.rate; }
  ctxToSong(c) { return (c - this.co.value + this.vo.value) * this.rate; }
  get running() { return !!this.free || this.player.playing; }
  setDrumVolume(v) { this.drumVolume = v; if (this.dg) this.dg.gain.value = v; }
  // 드럼 한 번. 닫은 하이햇은 열린 하이햇 소리를 끊는다
  drum(name, when = 0) {
    const c = this.ctx, set = this.bufs[name]?.filter(Boolean); if (!c || !set?.length) return; const b = set[this.turn[name] = ((this.turn[name] ?? -1) + 1) % set.length], at = Math.max(c.currentTime, when), s = c.createBufferSource(), g = c.createGain(); s.buffer = b;
    if (name.startsWith('hat')) { if (this.hat) { this.hat.g.gain.setTargetAtTime(0, at, 0.012); } this.hat = { g }; }
    const v = this.voices[name] ??= []; v.push(g); if (v.length > 3) v.shift().gain.setTargetAtTime(0, at, 0.03); // 같은 드럼은 세 겹까지만 겹쳐 휴대폰이 버겁지 않게 한다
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
