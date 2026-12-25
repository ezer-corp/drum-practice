// 이 기기 안에만 저장한다(IndexedDB). 곡 설정, 악보 그림, 음원 파일.
let dbp;
const open = () => dbp ??= new Promise((ok, no) => {
  const r = indexedDB.open('drum-practice', 1);
  r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('songs', { keyPath: 'id' }); d.createObjectStore('pages', { keyPath: 'id' }).createIndex('song', 'song'); d.createObjectStore('audio', { keyPath: 'id' }); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const tx = async (s, mode, fn) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction(s, mode), q = fn(t.objectStore(s)); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); };
export const all = s => tx(s, 'readonly', o => o.getAll());
export const get = (s, k) => tx(s, 'readonly', o => o.get(k));
export const put = (s, v) => tx(s, 'readwrite', o => { o.put(v); });
export const del = (s, k) => tx(s, 'readwrite', o => { o.delete(k); });
export const pagesOf = async id => (await tx('pages', 'readonly', o => o.index('song').getAll(id))).sort((a, b) => a.order - b.order);
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const b64 = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
const toBlob = async u => (await fetch(u)).blob();
export async function backup() {
  const pages = await all('pages');
  return new Blob([JSON.stringify({ app: 'drum-practice', v: 1, songs: await all('songs'), pages: await Promise.all(pages.map(async p => ({ ...p, blob: await b64(p.blob) }))) })], { type: 'application/json' });
}
export async function restore(file) {
  const d = JSON.parse(await file.text()); if (d.app !== 'drum-practice') throw Error('format');
  const pages = await Promise.all(d.pages.map(async p => { if (!/^data:image\//.test(p.blob)) throw Error('format'); return { ...p, blob: await toBlob(p.blob) }; }));
  for (const s of d.songs) await put('songs', s);
  for (const p of pages) await put('pages', p);
  return d.songs.length;
}
