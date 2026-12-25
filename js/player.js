// 곡 재생기. 유튜브와 음원 파일을 같은 모양으로 다룬다.
let api;
const loadApi = () => api ??= new Promise((ok, no) => {
  if (window.YT?.Player) return ok();
  window.onYouTubeIframeAPIReady = () => ok();
  const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => { api = null; no(Error('net')); }; document.head.append(s);
});
const ERR = { 2: '영상 주소가 올바르지 않습니다.', 5: '이 영상을 재생하지 못했습니다. 잠시 뒤 다시 열어 주세요.', 100: '삭제되었거나 비공개인 영상입니다.', 101: '이 영상은 다른 앱에서 재생하지 못하게 막혀 있습니다. 같은 곡의 다른 영상 주소를 넣어 주세요.' };
ERR[150] = ERR[101]; ERR[153] = '이 페이지에서는 유튜브를 열 수 없습니다. 웹 주소(https)로 접속해 주세요.';

export class Player {
  constructor(host, audio, on) { this.host = host; this.audio = audio; this.on = on; this.playing = false; this.kind = null; this.token = 0;
    for (const e of ['playing', 'pause', 'ended', 'waiting', 'seeked']) audio.addEventListener(e, () => { if (this.kind === 'file') this.set(e === 'playing' || (e === 'seeked' && !audio.paused), e === 'ended'); });
    audio.addEventListener('loadedmetadata', () => this.kind === 'file' && on.ready?.());
  }
  set(p, ended) { this.playing = p; this.on.state?.(p, ended); }
  async load(song, blob) {
    const k = ++this.token; this.stop(); this.kind = song.kind; this.ready = false;
    this.host.hidden = song.kind !== 'yt';
    if (song.kind === 'file') { this.url = URL.createObjectURL(blob); this.audio.src = this.url; this.audio.preservesPitch = true; this.ready = true; return; }
    try { await loadApi(); } catch { this.on.error?.('유튜브에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.'); return; }
    if (k !== this.token) return;
    if (this.yt) { if (this.ytReady) { this.yt.cueVideoById(song.yt); this.ready = true; } else this.pending = song.yt; return; }
    const el = document.createElement('div'); this.host.append(el);
    this.yt = new YT.Player(el, { width: '100%', height: '100%', videoId: song.yt, playerVars: { playsinline: 1, rel: 0, origin: location.origin }, events: {
      onReady: () => { this.ytReady = this.ready = true; if (this.pending) { this.yt.cueVideoById(this.pending); this.pending = null; } this.on.ready?.(); },
      onStateChange: e => { if (this.kind !== 'yt') return; if (e.data === 5 || e.data === 1) this.on.ready?.(); this.set(e.data === 1, e.data === 0); },
      onError: e => this.kind === 'yt' && this.on.error?.(ERR[e.data] || ERR[5]) } });
  }
  stop() { if (this.yt && this.ytReady && this.kind === 'yt') this.yt.pauseVideo(); this.audio.pause(); if (this.url) { this.audio.removeAttribute('src'); URL.revokeObjectURL(this.url); this.url = null; } this.playing = false; }
  get ok() { return this.ready && (this.kind === 'file' || this.ytReady); }
  play() { if (!this.ok) return; this.kind === 'yt' ? this.yt.playVideo() : this.audio.play().catch(() => {}); }
  pause() { if (!this.ok) return; this.kind === 'yt' ? this.yt.pauseVideo() : this.audio.pause(); }
  seek(t) { if (!this.ok) return; t = Math.max(0, t); this.kind === 'yt' ? this.yt.seekTo(t, true) : (this.audio.currentTime = t); }
  time() { return this.ok ? (this.kind === 'yt' ? this.yt.getCurrentTime() || 0 : this.audio.currentTime) : 0; }
  duration() { return this.ok ? (this.kind === 'yt' ? this.yt.getDuration() || 0 : this.audio.duration || 0) : 0; }
  rate() { return this.ok ? (this.kind === 'yt' ? this.yt.getPlaybackRate() || 1 : this.audio.playbackRate) : 1; }
  setRate(r) { if (!this.ok) return; this.kind === 'yt' ? this.yt.setPlaybackRate(r) : (this.audio.playbackRate = r); }
  setVolume(v) { this.volume = v; if (this.yt && this.ytReady) this.yt.setVolume(v * 100); this.audio.volume = v; }
  title() { return this.kind === 'yt' && this.ytReady ? this.yt.getVideoData?.()?.title || '' : ''; }
}
