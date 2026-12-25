// 콘티대로 정렬: 악보(PDF, 사진)의 제목을 이 기기 안에서 읽거나 붙여 넣은 순서 글로 곡 순서를 정한다
import { openPdf, imageCanvas } from './sheet.js';
import { matchAll, textLines, SURE } from './match.js';
const $ = s => document.querySelector(s), OCR = new URL('../vendor/ocr/', import.meta.url).href;
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
let reader; // 글자 인식기는 처음 쓸 때만 받는다
const getReader = () => reader ??= (async () => { const { createWorker } = (await import(OCR + 'tesseract.esm.min.js')).default; const w = await createWorker('kor', 1, { workerPath: OCR + 'worker.min.js', corePath: OCR + 'tesseract-core-simd-lstm.wasm.js', langPath: OCR.replace(/\/$/, ''), gzip: false, cacheMethod: 'none', workerBlobURL: false }); await w.setParameters({ tessedit_pageseg_mode: '11' }); return w; })().catch(e => { reader = null; throw e; });
// 제목은 쪽 위쪽에 있다. 위 36%만 읽어 빠르게 한다
const top = (cv, w) => { const c = el('canvas'), k = Math.min(1, w / cv.width), h = Math.round(cv.height * .36); c.width = Math.round(cv.width * k); c.height = Math.round(h * k); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(cv, 0, 0, cv.width, h, 0, 0, c.width, c.height); return c; };
// 화소를 흑백 그림(PGM)으로 바로 넘긴다. PNG로 바꾸면 화면이 바쁠 때 쪽마다 1초씩 기다린다
const gray = cv => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, h = new TextEncoder().encode(`P5\n${cv.width} ${cv.height}\n255\n`), o = new Uint8Array(h.length + d.length / 4); o.set(h); for (let i = 0, j = h.length; i < d.length; i += 4) o[j++] = d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; return o; };
const read = async (w, cv) => (await w.recognize(gray(cv))).data.text.split('\n').map(s => s.trim()).filter(Boolean);

export class Conti {
  // songs(): 고를 수 있는 곡 전체, done(ids, sheets): 정한 순서와 곡별 악보 쪽
  constructor({ songs, done, toast }) {
    this.songs = songs; this.done = done; this.toast = toast; this.d = $('#conti');
    $('#ctPick').onclick = () => $('#ctFile').click(); $('#ctFile').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) this.files(f); };
    $('#ctText').onsubmit = e => { e.preventDefault(); const L = textLines($('#ctArea').value); if (!L.length) return this.msg('곡 제목을 한 줄에 하나씩 넣어 주세요.'); this.text(L); };
    $('#ctOk').onclick = () => this.finish(); this.d.onclose = () => { if (!this.d.open) this.clear(); }; // 닫힘 신호는 늦게 올 수 있어, 그새 다시 연 작업은 건드리지 않는다
  }
  msg(m) { $('#ctMsg').textContent = m; }
  open() { this.clear(); $('#ctArea').value = ''; this.d.showModal(); }
  clear() { this.token = null; this.rows = []; $('#ctRows').replaceChildren(); $('#ct1').hidden = false; $('#ct2').hidden = true; this.msg(''); }
  async start() { const t = this.token = {}; this.list = await this.songs(); $('#ct1').hidden = true; $('#ct2').hidden = false; $('#ctOk').disabled = true; $('#ctSheet').hidden = true; return t; }
  async text(L) { const t = await this.start(); if (this.token !== t) return; this.rows = L.map(l => ({ name: l })); this.show(matchAll(L.map(l => [l]), this.list)); }
  async files(files) {
    const t = await this.start(), say = m => { $('#ctNow').textContent = m; }; say('글자 인식기를 준비하는 중입니다. 처음 한 번은 조금 걸립니다.');
    const open = []; try {
      const src = []; for (const f of files) { if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) { const p = await openPdf(f); open.push(p); for (let n = 1; n <= p.pages; n++) src.push(() => p.paint(n, 1500)); } else src.push(() => imageCanvas(f, 1500)); }
      const w = await getReader(), lines = [], saves = [];
      for (let i = 0; i < src.length; i++) { if (this.token !== t) return; say(`${src.length}쪽 중 ${i + 1}쪽을 읽는 중입니다`); const cv = await src[i](), c = top(cv, 700), page = { w: cv.width, h: cv.height }; saves.push(new Promise(r => cv.toBlob(b => { page.blob = b; cv.width = 0; r(); }, 'image/jpeg', .86))); lines.push(await read(w, c)); if (this.token !== t) return; this.rows.push({ page, thumb: c }); } // 한 번 그린 쪽을 저장해 두고 악보로도 쓴다
      let m = matchAll(lines, this.list);
      for (const width of [560, 950]) { // 자신 없는 쪽만 크기를 바꿔 다시 읽는다
        const miss = m.map((x, i) => !x || x.score < SURE ? i : -1).filter(i => i >= 0);
        for (const [k, i] of miss.entries()) { say(`잘 안 읽힌 쪽을 다시 보는 중입니다 (${k + 1}/${miss.length})`); await saves[i]; const b = await createImageBitmap(this.rows[i].page.blob); lines[i].push(...await read(w, top(b, width))); b.close(); if (this.token !== t) return; }
        if (miss.length) m = matchAll(lines, this.list);
      }
      await Promise.all(saves); if (this.token !== t) return; $('#ctSheet').hidden = false; this.show(m);
    } catch (e) { console.error(e); if (this.token !== t) return; this.clear(); this.msg('악보를 읽지 못했습니다. 인터넷 연결과 파일(PDF, JPG, PNG)을 확인해 주세요.'); } finally { open.forEach(p => p.close()); }
  }
  show(m) {
    const names = this.list.map(s => [s.id, s.title]).sort((a, b) => a[1].localeCompare(b[1], 'ko'));
    $('#ctRows').replaceChildren(...this.rows.map((r, i) => {
      const li = el('li'), s = el('select'), o = (v, t) => { const x = el('option', '', t); x.value = v; s.append(x); }; o('', '곡을 골라 주세요'); if (r.page && i) o('same', '앞 곡의 다음 쪽'); for (const [v, t] of names) o(v, t);
      s.value = m[i]?.id || ''; s.ariaLabel = `${i + 1}번째 곡`; r.sel = s; const mark = () => { li.className = !s.value ? 'none' : r.check ? 'check' : ''; }; r.check = m[i] && m[i].score < SURE; s.onchange = () => { r.check = false; mark(); this.sum(); }; mark();
      const box = el('div'); if (r.thumb) box.append(r.thumb); else box.append(el('small', '', r.name)); box.append(s); li.append(el('b', '', i + 1), box); return li;
    })); this.sum();
  }
  sum() { const v = this.rows.map(r => r.sel.value), none = v.filter(x => !x).length, chk = this.rows.filter(r => r.check).length, songs = new Set(v.filter(x => x && x !== 'same')); $('#ctOk').disabled = !songs.size; $('#ctNow').textContent = `${songs.size}곡을 찾았습니다.` + (none ? ` 못 찾은 ${none}개는 직접 골라 주세요. 목록에 없는 곡은 비워 두면 빠집니다.` : '') + (chk ? ` 노란 줄 ${chk}개는 맞는지 봐 주세요.` : ''); }
  async finish() {
    const ids = [], sheets = new Map(); let last = null; for (const r of this.rows) { const v = r.sel.value; if (!v) { last = null; continue; } if (v !== 'same') { last = v; if (!ids.includes(v)) ids.push(v); } if (last && r.page) { if (!sheets.has(last)) sheets.set(last, []); sheets.get(last).push(r.page); } }
    $('#ctOk').disabled = true; $('#ctNow').textContent = '정렬하는 중입니다'; const useSheets = !$('#ctSheet').hidden && $('#ctAttach').checked;
    try { await this.done(ids, useSheets ? sheets : new Map()); this.d.close(); } catch (e) { console.error(e); $('#ctOk').disabled = false; $('#ctNow').textContent = e?.name === 'QuotaExceededError' ? '기기 저장 공간이 부족합니다.' : '정렬하지 못했습니다. 다시 눌러 주세요.'; }
  }
}
