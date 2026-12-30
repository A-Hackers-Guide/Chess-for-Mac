// UCI engine wrapper (Stockfish WASM by default, the native built-in engine in the App Store build, or any native engine
// through a transport) with a cancel-previous job queue.
import { isNative, native } from './util.js';
import { Chess } from './vendor/chess.js';

/** App Store build: the native built-in engine ('core') replaces the Stockfish WASM worker (not in that bundle).
 *  A plain browser has no native side, so dev previews keep using Stockfish. */
export const CORE = window.__engine === 'core' && isNative;
/** catalog id of the engine that ships inside the app */
export const BUILTIN_ID = CORE ? 'wasm-core' : 'wasm-sf18-lite';

/** line transport to a native UCI engine (Mac engines, or the built-in core engine) */
export class NativeTransport {
  constructor(key, id) {
    this.key = key; this.cb = null;
    this.handler = e => { if (e.detail.key !== key) return; for (const l of e.detail.lines) this.cb && this.cb(l); };
    window.addEventListener('native-uci', this.handler);
    this.started = native('uciStart', { key, engine: id });
  }
  onLine(cb) { this.cb = cb; }
  post(line) { this.started.then(() => native('uciSend', { key: this.key, line })).catch(() => this.cb && this.cb(line.startsWith('go') ? 'bestmove (none)' : line === 'uci' ? 'uciok' : line === 'isready' ? 'readyok' : '')); }
  close() { window.removeEventListener('native-uci', this.handler); native('uciStop', { key: this.key }).catch(() => {}); }
}

/** The core engine is about 2000 Elo and reaches depth ~10 in a second: turn Stockfish-sized depth/node targets into
 *  time budgets so analysis, review, hints and coach stay quick. Depth stays as an upper bound. */
function coreLimits(o) {
  if (o.infinite) return o;
  const mp = Math.max(1, o.multipv || 1); const wide = mp > 3 ? 1 + Math.min(1.5, (mp - 3) * 0.12) : 1;
  const r = { ...o };
  if (o.nodes && o.nodes > 1 && !o.movetime && !o.depth) { r.nodes = 0; r.movetime = Math.round(Math.min(900, 250 + o.nodes / 400)); }
  if (o.depth && !o.movetime) {
    const d = o.depth; const ms = d <= 6 ? 120 : d <= 8 ? 220 : d <= 10 ? 380 : d <= 12 ? 650 : d <= 14 ? 900 : d <= 16 ? 1200 : d <= 18 ? 1600 : 2500;
    r.movetime = Math.round(ms * wide); r.depth = Math.min(d, 30);
  }
  return r;
}

export class Engine {
  /** transport: {post(line), onLine(cb), close()} — defaults to the bundled Stockfish WASM worker */
  constructor(name = 'engine', transport = null, init = {}) {
    this.name = name; this.listeners = new Set();
    const emit = line => { for (const l of this.listeners) l(line); };
    if (!transport) {
      const w = new Worker(init.script || 'js/vendor/stockfish-19-lite-single.js');
      w.onmessage = e => emit(typeof e.data === 'string' ? e.data : e.data?.data || '');
      transport = { post: c => w.postMessage(c), close: () => w.terminate() };
    } else transport.onLine(emit);
    this.transport = transport; this.info = { name: init.core ? 'Built-in engine' : 'Stockfish' }; this.core = !!init.core;
    this.ready = this._wait('uciok', () => this.send('uci'), line => { if (line.startsWith('id name ')) this.info.name = line.slice(8); }).then(() => {
      this.send(`setoption name Hash value ${init.hash || 32}`); if (init.threads && !init.core) this.send(`setoption name Threads value ${init.threads}`);
      for (const [k, v] of Object.entries(init.options || {})) this.send(`setoption name ${k} value ${v}`);
      return this.isReady(); });
    this.chain = Promise.resolve(); this.job = null; this.opts = {};
  }
  send(cmd) { this.transport.post(cmd); }
  _wait(token, kick, each) { return new Promise(res => { const l = line => { each && each(line); if (line.startsWith(token)) { this.listeners.delete(l); res(line); } }; this.listeners.add(l); kick && kick(); }); }
  isReady() { return this._wait('readyok', () => this.send('isready')); }
  setOption(name, value) { if (this.opts[name] === value) return; this.opts[name] = value; this.send(`setoption name ${name} value ${value}`); }
  newGame() { this.send('ucinewgame'); }

  /** Stop the current search (its promise resolves with what it found so far). */
  stop() { this.stops = (this.stops || 0) + 1; if (this.job && !this.job.done) this.send('stop'); }

  /**
   * analyse(fen, {depth, movetime, nodes, multipv, moves:[uci], searchmoves:[uci], elo, skill, onInfo})
   * resolves {lines:[{multipv, depth, cp, mate, pv:[uci], wcp, wmate}], bestmove, fen}
   * Scores cp/mate are from side to move; wcp/wmate are from White's view.
   */
  analyse(fen, o = {}) {
    if (this.core) {
      o = coreLimits(o);
      // the core engine has no `searchmoves`: score each candidate by searching the position after it
      if (o.searchmoves && o.searchmoves.length) return this._searchmoves(fen, o);
    }
    return this._analyse(fen, o);
  }
  async _searchmoves(fen, o) {
    const base = new Chess(fen); for (const u of o.moves || []) base.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    const root = base.fen(); const turn = root.split(' ')[1]; const sgn = turn === 'w' ? 1 : -1;
    const per = o.movetime ? Math.max(80, Math.round(o.movetime / Math.min(o.searchmoves.length, 4))) : 300;
    const out = []; const stops = this.stops || 0;
    for (const uci of o.searchmoves) {
      if ((this.stops || 0) !== stops) break;
      const c = new Chess(root); let m; try { m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { m = null; } if (!m) continue;
      let line;
      if (c.isCheckmate()) line = { depth: 1, cp: null, mate: 1, pv: [uci] };
      else if (c.isDraw()) line = { depth: 1, cp: 0, mate: null, pv: [uci] };
      else {
        const p = this._analyse(c.fen(), { depth: Math.max(1, (o.depth || 12) - 1), movetime: per }); const mine = this.gen;
        const r = await p;
        if (r.cancelled || this.gen !== mine) return { lines: [], bestmove: null, fen, cancelled: true };
        const l = r.lines[0]; if (!l) continue;
        line = { depth: l.depth + 1, nodes: l.nodes, cp: l.cp != null ? -l.cp : null, mate: l.mate != null ? (l.mate > 0 ? -l.mate : -l.mate + 1) : null, pv: [uci, ...l.pv] };
      }
      out.push(line);
    }
    const val = l => l.mate != null ? (l.mate > 0 ? 1e5 - l.mate : -1e5 - l.mate) : l.cp;
    out.sort((a, b) => val(b) - val(a));
    const lines = out.slice(0, o.multipv || 1).map((l, i) => ({ ...l, multipv: i + 1, wcp: l.cp != null ? l.cp * sgn : null, wmate: l.mate != null ? l.mate * sgn : null }));
    o.onInfo && lines.length && o.onInfo(lines, lines[0]);
    return { lines, bestmove: lines[0]?.pv[0] || null, fen, cancelled: false };
  }
  _analyse(fen, o = {}) {
    if (this.job && !this.job.done) { this.job.cancelled = true; this.send('stop'); }
    const gen = this.gen = (this.gen || 0) + 1;
    const run = async () => {
      await this.ready;
      if (gen !== this.gen) return { lines: [], bestmove: null, fen, cancelled: true };
      const job = this.job = { done: false, cancelled: false };
      const turn = fen.split(' ')[1] || 'w';
      this.setOption('MultiPV', o.multipv || 1);
      if (!this.noStrength) { if (o.elo) { this.setOption('UCI_LimitStrength', 'true'); this.setOption('UCI_Elo', o.elo); } else this.setOption('UCI_LimitStrength', 'false');
        this.setOption('Skill Level', o.skill ?? 20); }
      await this.isReady();
      if (job.cancelled) { job.done = true; return { lines: [], bestmove: null, fen, cancelled: true }; }
      return new Promise(res => {
        const lines = [];
        const l = line => {
          if (line.startsWith('info') && line.includes(' pv ')) {
            const g = re => { const m = re.exec(line); return m ? m[1] : null; };
            const mp = +(g(/ multipv (\d+)/) || 1); const cp = g(/ score cp (-?\d+)/); const mate = g(/ score mate (-?\d+)/);
            const sgn = turn === 'w' ? 1 : -1;
            const info = { multipv: mp, depth: +g(/ depth (\d+)/), nodes: +(g(/ nodes (\d+)/) || 0), cp: cp != null ? +cp : null, mate: mate != null ? +mate : null, pv: line.split(' pv ')[1].trim().split(' ') };
            if (line.includes(' lowerbound') || line.includes(' upperbound')) { if (lines[mp - 1]) return; }
            info.wcp = info.cp != null ? info.cp * sgn : null; info.wmate = info.mate != null ? info.mate * sgn : null;
            lines[mp - 1] = info;
            o.onInfo && !job.cancelled && o.onInfo(lines.filter(Boolean), info);
          } else if (line.startsWith('bestmove')) {
            this.listeners.delete(l); job.done = true;
            const bm = line.split(' ')[1];
            res({ lines: lines.filter(Boolean), bestmove: bm && bm !== '(none)' ? bm : null, fen, cancelled: job.cancelled });
          }
        };
        this.listeners.add(l);
        this.send(`position fen ${fen}${o.moves && o.moves.length ? ' moves ' + o.moves.join(' ') : ''}`);
        let go = 'go';
        if (o.infinite) go += ' infinite';
        else { if (o.depth) go += ' depth ' + o.depth; if (o.movetime) go += ' movetime ' + o.movetime; if (o.nodes) go += ' nodes ' + o.nodes; if (!o.depth && !o.movetime && !o.nodes) go += this.core ? ' movetime 900' : ' depth 14'; }
        if (o.searchmoves && o.searchmoves.length && !this.core) go += ' searchmoves ' + o.searchmoves.join(' ');
        this.send(go);
      });
    };
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => {});
    return p;
  }
  terminate() { this.transport.close(); }
}

let shared = {}; let router = null;
/** the built-in WASM Stockfish for a role */
export function wasm(name) {
  if (shared[name]) return shared[name];
  return (shared[name] = CORE ? new Engine(name, new NativeTransport('core:' + name, 'core'), { core: true, hash: 16 }) : new Engine(name));
}
/** display name of the engine built into this edition */
export const builtinName = () => CORE ? (window.__engineName || 'Built-in engine') : 'Stockfish 19';
/** Long-lived named engines: 'bot' (opponent), 'coach' (live analysis), 'review' (game review)… — routed to the best installed engine */
export function engine(name) { return (router && router(name)) || wasm(name); }
export function setEngineRouter(fn) { router = fn; }
