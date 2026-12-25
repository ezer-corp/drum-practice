import { analyze } from './analyze.js';
onmessage = e => {
  const { id, x, sr, opt } = e.data; let r; try { r = analyze(x, sr, opt); } catch (err) { r = { error: String(err) }; } postMessage({ id, r });
};
