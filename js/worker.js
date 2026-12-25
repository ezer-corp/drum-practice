import { analyze } from './analyze.js';
import { render, NAMES } from './drums.js';
onmessage = e => {
  if (e.data.drums) return NAMES.forEach((name, i) => { const x = render(name, e.data.drums); postMessage({ name, x, end: i === NAMES.length - 1 }, [x.buffer]); });
  const { id, x, sr, opt } = e.data; let r; try { r = analyze(x, sr, opt); } catch (err) { r = { error: String(err) }; } postMessage({ id, r });
};
