import { think } from './vbot.js';
self.onmessage = e => {
  const { id, def, st, level } = e.data;
  try { self.postMessage({ id, res: think(def, st, level) }); } catch (err) { self.postMessage({ id, error: String(err && err.message || err) }); }
};
