// 악보와 메모. 메모 좌표는 악보 너비를 1로 본 비율이라 확대해도 자리가 그대로다.
import * as db from './store.js';
const $ = s => document.querySelector(s), PDF = new URL('../vendor/pdfjs/', import.meta.url).href;
const COLORS = [['빨강', '#d92b1c'], ['파랑', '#1457c8'], ['초록', '#0b7a43'], ['검정', '#17211f']], ZOOMS = [1, 1.5, 2];
const CHIPS = ['크래시', '필인', '작게', '크게', '킥만', '하이햇', '라이드', '림', '쉬기', '멈춤', '×2'];

export async function openPdf(f) {
  const lib = await import(PDF + 'pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = PDF + 'pdf.worker.min.mjs';
  const doc = await lib.getDocument({ data: await f.arrayBuffer(), cMapUrl: PDF + 'cmaps/', cMapPacked: true, standardFontDataUrl: PDF + 'standard_fonts/', isEvalSupported: false }).promise;
  const paint = async (n, w) => { const pg = await doc.getPage(n), v = pg.getViewport({ scale: w / pg.getViewport({ scale: 1 }).width }), cv = document.createElement('canvas'); cv.width = Math.round(v.width); cv.height = Math.round(v.height); await pg.render({ canvasContext: cv.getContext('2d'), viewport: v, intent: 'print' }).promise; return cv; }; // print는 화면 갱신을 기다리지 않아 빠르다
  return { doc, paint, pages: doc.numPages, close: () => doc.destroy() };
}
export async function imageCanvas(f, max = 1800) {
  const u = URL.createObjectURL(f), img = new Image(); img.src = u;
  try { await img.decode(); const k = Math.min(1, max / img.naturalWidth, 3200 / img.naturalHeight), cv = document.createElement('canvas'); cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k); const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height); return cv; } finally { URL.revokeObjectURL(u); }
}

export class Sheet {
  constructor(toast) { this.toast = toast; this.tool = 'move'; this.color = COLORS[0][1]; this.zoom = 0; this.pages = []; this.hist = []; this.ptr = new Map();
    this.root = $('#sheet'); this.box = $('#pages');
    document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => this.setTool(b.dataset.tool));
    COLORS.forEach(([n, c]) => { const b = document.createElement('button'); b.type = 'button'; b.ariaLabel = n; b.style.setProperty('--c', c); b.setAttribute('aria-pressed', c === this.color); b.onclick = () => { this.color = c; [...$('#colors').children].forEach(x => x.setAttribute('aria-pressed', x === b)); }; $('#colors').append(b); });
    CHIPS.forEach(t => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => { $('#mText').value = t; }; $('#mChips').append(b); });
    $('#undo').onclick = () => this.undo();
    $('#zoom').onclick = () => { const r = this.root, k = r.scrollTop / r.scrollHeight; this.zoom = (this.zoom + 1) % ZOOMS.length; $('#zoom').textContent = ZOOMS[this.zoom] * 100 + '%'; this.layout(); r.scrollTop = k * r.scrollHeight; };
    $('#addPage').onclick = $('#addFirst').onclick = () => $('#sheetFile').click();
    $('#sheetFile').onchange = async e => { const f = [...e.target.files]; e.target.value = ''; try { await this.import(f); } catch (x) { console.error(x); this.toast(x?.name === 'QuotaExceededError' ? '기기 저장 공간이 부족합니다.' : '악보를 읽지 못했습니다. 사진(JPG, PNG)이나 PDF인지 확인해 주세요.'); } };
    new ResizeObserver(() => this.layout()).observe(this.root);
  }
  setTool(t) { this.tool = t; document.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === t)); this.root.classList.toggle('drawing', t !== 'move'); $('#colors').hidden = !['pen', 'text'].includes(t); }
  async load(song) { this.song = song; this.hist = []; this.setTool('move'); this.pages.forEach(p => URL.revokeObjectURL(p.url)); this.pages = []; this.render(); const list = await db.pagesOf(song); if (this.song !== song) return; this.pages = list; this.render(); }
  render() {
    this.box.replaceChildren(); $('#noSheet').hidden = !!this.pages.length; $('#undo').disabled = !this.hist.length; $('#wide').hidden = !this.pages.length || this.root.hidden;
    this.pages.forEach((p, i) => {
      const d = document.createElement('div'), img = new Image(), c = document.createElement('canvas'), rm = document.createElement('button');
      d.className = 'page'; p.url ??= URL.createObjectURL(p.blob); img.src = p.url; img.alt = `악보 ${i + 1}쪽`; img.draggable = false;
      rm.type = 'button'; rm.className = 'rm'; rm.textContent = '쪽 삭제'; rm.onclick = async () => { if (!confirm(`악보 ${i + 1}쪽과 그 위의 메모를 지울까요?`)) return; await db.del('pages', p.id); URL.revokeObjectURL(p.url); this.pages = this.pages.filter(x => x !== p); this.hist = this.hist.filter(h => h.p !== p); this.render(); };
      d.append(img, c, rm); this.box.append(d); p.el = d; p.cv = c; this.bind(p, c);
    }); this.layout();
  }
  layout() { const w = this.root.clientWidth; if (!w) return; const pw = Math.min(w, 1100) * ZOOMS[this.zoom]; for (const p of this.pages) { p.el.style.width = pw + 'px'; p.el.style.height = pw * p.h / p.w + 'px'; const cw = Math.round(Math.min(1500, pw * Math.min(2, devicePixelRatio))); if (p.cv.width !== cw) { p.cv.width = cw; p.cv.height = Math.round(cw * p.h / p.w); } this.draw(p); } }
  draw(p, live) {
    const c = p.cv.getContext('2d'), W = p.cv.width; c.clearRect(0, 0, W, p.cv.height); c.lineCap = c.lineJoin = 'round';
    for (const s of live ? [...p.items, live] : p.items) {
      if (s.t === 'text') { const f = 0.038 * W; c.font = `700 ${f}px -apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif`; c.textBaseline = 'middle'; const m = c.measureText(s.s).width, x = Math.min(s.x * W, W - m - f * .3); s.box = [x / W, s.y - .026, (x + m) / W, s.y + .026]; c.fillStyle = '#ffffffdd'; c.fillRect(x - f * .2, s.y * W - f * .65, m + f * .4, f * 1.3); c.fillStyle = s.c; c.fillText(s.s, x, s.y * W); continue; }
      c.globalAlpha = s.t === 'mark' ? .38 : 1; c.strokeStyle = c.fillStyle = s.t === 'mark' ? '#ffd21f' : s.c; c.lineWidth = (s.t === 'mark' ? .032 : .005) * W; c.beginPath();
      const q = s.p; c.moveTo(q[0] * W, q[1] * W); if (q.length === 2) c.lineTo(q[0] * W + .1, q[1] * W); for (let i = 2; i < q.length - 2; i += 2) c.quadraticCurveTo(q[i] * W, q[i + 1] * W, (q[i] + q[i + 2]) / 2 * W, (q[i + 1] + q[i + 3]) / 2 * W); if (q.length > 2) c.lineTo(q.at(-2) * W, q.at(-1) * W); c.stroke(); c.globalAlpha = 1;
    }
  }
  snap(p) { this.hist.push({ p, items: JSON.stringify(p.items) }); if (this.hist.length > 60) this.hist.shift(); $('#undo').disabled = false; }
  async save(p) { this.draw(p); const { id, song, order, w, h, blob, items } = p; try { await db.put('pages', { id, song, order, w, h, blob, items }); } catch (e) { console.error(e); this.toast('메모를 저장하지 못했습니다. 저장 공간을 확인해 주세요.'); } }
  undo() { const h = this.hist.pop(); if (!h) return; h.p.items = JSON.parse(h.items); $('#undo').disabled = !this.hist.length; this.save(h.p); }
  hit(p, x, y) { for (let i = p.items.length - 1; i >= 0; i--) { const s = p.items[i]; if (s.t === 'text') { const b = s.box; if (b && x > b[0] - .02 && x < b[2] + .02 && y > b[1] - .015 && y < b[3] + .015) return i; continue; } const r = s.t === 'mark' ? .026 : .022, q = s.p; for (let k = 0; k < q.length; k += 2) { const ax = q[k], ay = q[k + 1], bx = q[k + 2] ?? ax, by = q[k + 3] ?? ay, dx = bx - ax, dy = by - ay, u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); if (Math.hypot(x - ax - u * dx, y - ay - u * dy) < r) return i; } } return -1; }
  bind(p, c) {
    const at = e => { const r = c.getBoundingClientRect(); return [+((e.clientX - r.left) / r.width).toFixed(4), +((e.clientY - r.top) / r.width).toFixed(4)]; };
    let live = null, id = null, erased = false;
    const erase = (x, y) => { const i = this.hit(p, x, y); if (i < 0) return; if (!erased) { this.snap(p); erased = true; } p.items.splice(i, 1); this.draw(p); };
    c.onpointerdown = e => {
      if (this.tool === 'move') return; e.preventDefault(); try { c.setPointerCapture(e.pointerId); } catch {}
      this.ptr.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.ptr.size > 1) { live = null; id = null; this.pan = true; this.draw(p); return; } // 두 손가락은 화면 옮기기
      const [x, y] = at(e); id = e.pointerId; erased = false; this.pan = false;
      if (this.tool === 'erase') return erase(x, y);
      if (this.tool === 'text') { this.tap = [e.clientX, e.clientY]; return; }
      live = { t: this.tool, c: this.color, p: [x, y] }; this.draw(p, live);
    };
    c.onpointermove = e => {
      const o = this.ptr.get(e.pointerId); if (!o) return;
      if (this.pan) { this.root.scrollLeft -= (e.clientX - o[0]) / this.ptr.size; this.root.scrollTop -= (e.clientY - o[1]) / this.ptr.size; this.ptr.set(e.pointerId, [e.clientX, e.clientY]); return; }
      if (e.pointerId !== id) return;
      for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const [x, y] = at(q); if (this.tool === 'erase') erase(x, y); else if (live && Math.hypot(x - live.p.at(-2), y - live.p.at(-1)) > .002) live.p.push(x, y); }
      if (live) this.draw(p, live);
    };
    const end = e => {
      if (!this.ptr.delete(e.pointerId)) return; const wasPan = this.pan; if (!this.ptr.size) this.pan = false; if (e.pointerId !== id || wasPan) return; id = null;
      if (live) { this.snap(p); p.items.push(live); live = null; this.save(p); } else if (erased) this.save(p); else if (this.tool === 'text' && e.type === 'pointerup' && Math.hypot(e.clientX - this.tap[0], e.clientY - this.tap[1]) < 12) this.text(p, ...at(e));
    };
    c.onpointerup = c.onpointercancel = end;
  }
  text(p, x, y) {
    const d = $('#memo'), i = this.hit(p, x, y), old = i >= 0 && p.items[i].t === 'text' ? p.items[i] : null;
    $('#mText').value = old?.s || ''; $('#mDel').hidden = !old; $('#memoH').textContent = old ? '글자 고치기' : '악보에 글자 넣기'; d.returnValue = ''; d.showModal();
    d.onclose = () => { const s = $('#mText').value.trim(); if (d.returnValue === 'del' && old) { this.snap(p); p.items.splice(p.items.indexOf(old), 1); this.save(p); } else if (d.returnValue === 'ok' && s) { this.snap(p); if (old) { old.s = s; old.c = this.color; } else p.items.push({ t: 'text', x, y, s, c: this.color }); this.save(p); } };
  }
  async addCanvas(cv, song) { await this.addPage({ blob: await new Promise(r => cv.toBlob(r, 'image/jpeg', .86)), w: cv.width, h: cv.height }, song); cv.width = 0; }
  async addPage(page, song) { const p = { ...page, id: db.uid(), song, order: this.seq = Math.max(Date.now(), (this.seq || 0) + 1), items: [] }; await db.put('pages', p); if (this.song === song) this.pages.push(p); }
  async import(files) {
    const song = this.song; navigator.storage?.persist?.().catch(() => {});
    for (const f of files) {
      if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) { await this.importPdf(f, song); continue; }
      await this.addCanvas(await imageCanvas(f), song);
    }
    if (this.song === song) this.render();
  }
  async importPdf(f, song) {
    this.toast('PDF를 여는 중입니다'); const { doc, paint } = await openPdf(f);
    let want = [1];
    if (doc.numPages > 1) { // 여러 곡이 한 PDF에 있으면 이 곡 쪽만 고른다
      const d = $('#pick'), box = $('#thumbs'); box.replaceChildren(); const sel = new Set(); $('#pickOk').disabled = true;
      const done = new Promise(r => { $('#pickOk').onclick = () => { d.close(); r([...sel].sort((a, b) => a - b)); }; d.onclose = () => r([]); }); d.showModal();
      (async () => { for (let n = 1; n <= doc.numPages && d.open; n++) { const cv = await paint(n, 220), b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-pressed', false); b.append(cv, n + '쪽'); b.onclick = () => { sel.has(n) ? sel.delete(n) : sel.add(n); b.setAttribute('aria-pressed', sel.has(n)); $('#pickOk').disabled = !sel.size; }; box.append(b); } })().catch(console.error);
      want = await done;
    }
    for (const n of want) await this.addCanvas(await paint(n, 1500), song); doc.destroy();
  }
}
