// Engine registry: every engine the app knows about, which ones are installed (native Mac binaries or browser builds),
// and "the best engine for the job" picking.
import { isNative, native } from './util.js';
import { Engine, wasm as wasmEngine, setEngineRouter } from './engine.js';

/** id = folder name under Chess.app/Contents/Resources/engines (native) — `wasm` = a browser build shipped in web/js/vendor */
export const CATALOG = [
  // Stockfish generations
  { id: 'stockfish-19', name: 'Stockfish 19', family: 'Stockfish', year: 2026, elo: 3660, kind: 'native', tags: ['analysis', 'max'] },
  { id: 'stockfish-18', name: 'Stockfish 18', family: 'Stockfish', year: 2026, elo: 3650, kind: 'native', tags: ['analysis'] },
  { id: 'stockfish-17', name: 'Stockfish 17.1', family: 'Stockfish', year: 2025, elo: 3630, kind: 'native', tags: ['analysis'] },
  { id: 'stockfish-16', name: 'Stockfish 16.1', family: 'Stockfish', year: 2024, elo: 3600, kind: 'native' },
  { id: 'stockfish-15', name: 'Stockfish 15.1', family: 'Stockfish', year: 2022, elo: 3560, kind: 'native' },
  { id: 'stockfish-14', name: 'Stockfish 14.1', family: 'Stockfish', year: 2021, elo: 3530, kind: 'native' },
  { id: 'stockfish-13', name: 'Stockfish 13', family: 'Stockfish', year: 2021, elo: 3500, kind: 'native' },
  { id: 'stockfish-12', name: 'Stockfish 12 (first NNUE)', family: 'Stockfish', year: 2020, elo: 3470, kind: 'native' },
  { id: 'stockfish-11', name: 'Stockfish 11 (classical)', family: 'Stockfish', year: 2020, elo: 3400, kind: 'native', tags: ['classical'] },
  { id: 'stockfish-10', name: 'Stockfish 10 (classical)', family: 'Stockfish', year: 2018, elo: 3350, kind: 'native', tags: ['classical'] },
  { id: 'stockfish-9', name: 'Stockfish 9', family: 'Stockfish', year: 2018, elo: 3300, kind: 'native', tags: ['classical'] },
  { id: 'stockfish-8', name: 'Stockfish 8 (AlphaZero match)', family: 'Stockfish', year: 2016, elo: 3250, kind: 'native', tags: ['classical'] },
  { id: 'stockfish-7', name: 'Stockfish 7', family: 'Stockfish', year: 2016, elo: 3200, kind: 'native', tags: ['classical'] },
  { id: 'fairy-stockfish', name: 'Fairy-Stockfish', family: 'Stockfish', year: 2025, elo: 3400, kind: 'native', tags: ['variants'] },
  { id: 'wasm-sf18-lite', name: 'Stockfish 19 lite (built in)', family: 'Stockfish', year: 2026, elo: 3300, kind: 'wasm', builtin: true, tags: ['analysis'] },
  // human-like
  ...[1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900].map(r => ({ id: 'maia-' + r, name: `Maia ${r}`, family: 'Maia', elo: r, kind: 'native', via: 'lc0', tags: ['human'], desc: `Trained on millions of real games by ${r}-rated players: plays like a human at that level.` })),
  { id: 'rodent', name: 'Rodent IV (personalities)', family: 'Rodent', elo: 2900, kind: 'native', tags: ['human', 'styles'] },
  // neural network
  { id: 'lc0', name: 'Leela Chess Zero', family: 'Lc0', elo: 3600, kind: 'native', tags: ['analysis', 'nn'] },
  // top classical / open source
  ...[['ethereal', 'Ethereal', 3500], ['berserk', 'Berserk', 3580], ['koivisto', 'Koivisto', 3550], ['weiss', 'Weiss', 3400], ['igel', 'Igel', 3500], ['minic', 'Minic', 3400], ['stash', 'Stash', 3250], ['rubichess', 'RubiChess', 3450]]
    .map(([id, name, elo]) => ({ id, name, family: name, elo, kind: 'native', tags: ['classical-top'] })),
  // fun / retro
  ...[['fruit', 'Fruit 2.1 (2005)', 2700], ['crafty', 'Crafty', 2650], ['gnuchess', 'GNU Chess', 2600], ['tscp', 'TSCP (tiny)', 1700], ['sunfish', 'Sunfish (Python-size)', 1800], ['vice', 'VICE (tutorial engine)', 2000]]
    .map(([id, name, elo]) => ({ id, name, family: name, elo, kind: 'native', tags: ['retro'] })),
];
export const catalogById = id => CATALOG.find(e => e.id === id);

let installed = null;
/** native engines present in the app bundle (or ~/Library/Application Support/Chess/engines) */
export async function installedEngines(refresh = false) {
  if (installed && !refresh) return installed;
  const set = new Set(CATALOG.filter(e => e.builtin).map(e => e.id));
  if (isNative) try { for (const e of await native('uciList')) set.add(e.id); } catch {}
  installed = set; return set;
}
export const isInstalled = id => !!installed?.has(id);

class NativeTransport {
  constructor(key, id) {
    this.key = key; this.cb = null; this.queue = [];
    this.handler = e => { if (e.detail.key !== key) return; for (const l of e.detail.lines) this.cb && this.cb(l); };
    window.addEventListener('native-uci', this.handler);
    this.started = native('uciStart', { key, engine: id });
  }
  onLine(cb) { this.cb = cb; }
  post(line) { this.started.then(() => native('uciSend', { key: this.key, line })).catch(() => this.cb && this.cb('bestmove (none)')); }
  close() { window.removeEventListener('native-uci', this.handler); native('uciStop', { key: this.key }).catch(() => {}); }
}
const live = {};
/** a running engine by catalog id (native) — falls back to the built-in WASM Stockfish */
export function engineFor(id, role = 'x', init = {}) {
  const key = id + ':' + role;
  if (live[key]) return live[key];
  if (!id || id.startsWith('wasm') || !isNative || !isInstalled(id)) return wasmEngine(role);
  const cores = Math.max(1, (navigator.hardwareConcurrency || 4) - 1);
  const e = new Engine(key, new NativeTransport(key, id), { threads: init.threads || Math.min(cores, role === 'bulk' || role === 'arena' ? 4 : 2), hash: init.hash || 64, options: init.options });
  if (catalogById(id)?.via === 'lc0' || id === 'lc0') e.noStrength = true;
  return (live[key] = e);
}
/** the strongest installed analysis engine, preferring full native Stockfish */
export function bestAnalysisId() {
  for (const id of ['stockfish-19', 'stockfish-18', 'stockfish-17', 'stockfish-16', 'lc0']) if (isInstalled(id)) return id;
  return 'wasm-sf18-lite';
}
/** the "panel" used for consensus analysis: strongest Stockfish + Lc0 + a different classical engine + Maia at your level */
export function panelIds(myElo = 1000) {
  const out = [bestAnalysisId()];
  if (isInstalled('lc0')) out.push('lc0');
  const other = ['berserk', 'koivisto', 'ethereal', 'stockfish-11'].find(isInstalled); if (other) out.push(other);
  const m = Math.max(1100, Math.min(1900, Math.round(myElo / 100) * 100)); if (isInstalled('maia-' + m)) out.push('maia-' + m);
  return out;
}
// coach / review / analysis / explain / bulk use the strongest installed native engine automatically
const ROUTED = new Set(['coach', 'review', 'analysis', 'explain', 'bulk', 'learn']);
setEngineRouter(name => { if (!isNative || !installed || !ROUTED.has(name)) return null; const id = bestAnalysisId(); return id.startsWith('wasm') ? null : engineFor(id, name); });
installedEngines();
