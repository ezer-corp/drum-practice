// 콘티에서 읽은 글자를 곡과 짝짓는다. 글자 인식은 조금씩 틀리므로 자음과 모음 단위로 비슷한 정도를 본다.
const only = s => (s || '').normalize('NFC').replace(/[^가-힣]/g, ''), jamo = s => only(s).normalize('NFD');
// 사람이나 단체 이름, 소개말은 곡 제목으로 보지 않는다
const NOT = /^(예수전도단|마커스워?십?|어노인팅|제이어스|올네이션스|라이브|커버|찬양|예배|가사|찬송가|새찬송가|통일찬송가|드럼|악보|공식|작사|작곡)/;

function dist(a, b) { let p = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = q; } return p; }
const whole = (a, b) => 1 - dist(a, b)[b.length] / Math.max(a.length, b.length, 1);
// 긴 글 어디엔가 제목이 들어 있는 정도(시작과 끝은 아무 데나 괜찮다)
function inside(a, b) { let p = new Array(b.length + 1).fill(0); for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = q; } return 1 - Math.min(...p) / a.length; }

export function names(song) {
  const full = only(song.title), parts = song.title.split(/[\[\](){}|\/:,·_-]+/).map(only).filter(x => x.length >= 3 && x !== full && !NOT.test(x));
  return [...new Set([full, ...(song.alias || []).map(only), ...parts])].filter(Boolean);
}
export function score(song, lines) {
  const L = lines.map(jamo).filter(Boolean), all = L.join(''); let best = 0;
  for (const n of names(song)) { const a = jamo(n); for (const l of L) best = Math.max(best, whole(a, l)); if (n.length >= 5) best = Math.max(best, inside(a, all) * .95); else if (n.length === 4) best = Math.max(best, inside(a, all) * .9); }
  return best;
}
export const SURE = .8, MAYBE = .66;
// pages: 쪽마다 읽은 줄 목록. 한 곡은 한 번만 쓴다. 결과는 쪽 순서대로 { id, score } 또는 null
export function matchAll(pages, songs) {
  const c = []; pages.forEach((l, p) => songs.forEach(s => { const v = score(s, l); if (v >= MAYBE) c.push([v, p, s.id]); })); c.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  const out = pages.map(() => null), used = new Set(); for (const [v, p, id] of c) if (!out[p] && !used.has(id)) { out[p] = { id, score: v }; used.add(id); } return out;
}
// 붙여 넣은 순서 글: 한 줄에 한 곡. 번호, 찬송가 번호, 괄호 안 키는 뺀다
export const textLines = t => t.split(/\r?\n/).map(l => l.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/^\s*\d+\s*[.)번]?\s*/, '').replace(/(새|통일)?찬송가?\s*\d+\s*장?/g, ' ').trim()).filter(l => only(l).length >= 2);
