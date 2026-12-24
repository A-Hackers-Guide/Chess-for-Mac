// UCI engine wrapper (Stockfish WASM by default, or any native engine through a transport) with a cancel-previous job queue.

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
    this.transport = transport; this.info = { name: 'Stockfish' };
    this.ready = this._wait('uciok', () => this.send('uci'), line => { if (line.startsWith('id name ')) this.info.name = line.slice(8); }).then(() => {
      this.send(`setoption name Hash value ${init.hash || 32}`); if (init.threads) this.send(`setoption name Threads value ${init.threads}`);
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
  stop() { if (this.job && !this.job.done) this.send('stop'); }

  /**
   * analyse(fen, {depth, movetime, nodes, multipv, moves:[uci], searchmoves:[uci], elo, skill, onInfo})
   * resolves {lines:[{multipv, depth, cp, mate, pv:[uci], wcp, wmate}], bestmove, fen}
   * Scores cp/mate are from side to move; wcp/wmate are from White's view.
   */
  analyse(fen, o = {}) {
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
        else { if (o.depth) go += ' depth ' + o.depth; if (o.movetime) go += ' movetime ' + o.movetime; if (o.nodes) go += ' nodes ' + o.nodes; if (!o.depth && !o.movetime && !o.nodes) go += ' depth 14'; }
        if (o.searchmoves && o.searchmoves.length) go += ' searchmoves ' + o.searchmoves.join(' ');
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
export function wasm(name) { return shared[name] || (shared[name] = new Engine(name)); }
/** Long-lived named engines: 'bot' (opponent), 'coach' (live analysis), 'review' (game review)… — routed to the best installed engine */
export function engine(name) { return (router && router(name)) || wasm(name); }
export function setEngineRouter(fn) { router = fn; }
