// Shared game layout: eval bar + board + player bars, a move list, and a position model.
import { el, fmtClock } from './util.js';
import { Board, parseFen } from './board.js';
import { Chess } from './vendor/chess.js';
import { settings } from './settings.js';
import { evalText, winPct, toCp, VAL, CLASS } from './analysis.js';

const FIG = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞' };
export function figSan(san) { return settings().figurine ? san.replace(/[KQRBN]/g, c => FIG[c]) : san; }

/** Linear game with a cursor. moves[i] = {san, uci, from, to, fen (after), color, captured, piece, flags} */
export class GameModel {
  constructor(startFen) { this.reset(startFen); }
  reset(startFen) { this.chess = new Chess(startFen || undefined); this.startFen = this.chess.fen(); this.moves = []; this.cursor = 0; this.headers = {}; }
  get fen() { return this.cursor === 0 ? this.startFen : this.moves[this.cursor - 1].fen; }
  get atEnd() { return this.cursor === this.moves.length; }
  get turn() { return this.fen.split(' ')[1]; }
  get sans() { return this.moves.map(m => m.san); }
  chessAt(ply = this.cursor) { const c = new Chess(this.startFen); for (let i = 0; i < ply; i++) c.move(this.moves[i].san); return c; }
  /** play move from the cursor; truncates any moves after the cursor. returns move or null */
  play(move) {
    const c = new Chess(this.fen);
    let m; try { m = c.move(typeof move === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move) ? { from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] } : move); } catch { return null; }
    if (!m) return null;
    this.moves.length = this.cursor;
    const rec = { san: m.san, uci: m.from + m.to + (m.promotion || ''), from: m.from, to: m.to, fen: c.fen(), color: m.color, captured: m.captured, piece: m.piece, flags: m.flags, promotion: m.promotion, check: c.inCheck(), mate: c.isCheckmate() };
    this.moves.push(rec); this.cursor++;
    return rec;
  }
  undo() { if (!this.moves.length) return; this.moves.pop(); this.cursor = Math.min(this.cursor, this.moves.length); }
  go(ply) { this.cursor = Math.max(0, Math.min(this.moves.length, ply)); }
  dests() { const c = new Chess(this.fen); const d = new Map(); for (const m of c.moves({ verbose: true })) { if (!d.has(m.from)) d.set(m.from, []); d.get(m.from).push(m.to); } return d; }
  status() {
    const c = new Chess(this.fen);
    if (c.isCheckmate()) return { over: true, result: c.turn() === 'w' ? '0-1' : '1-0', reason: 'checkmate' };
    if (c.isStalemate()) return { over: true, result: '1/2-1/2', reason: 'stalemate' };
    if (c.isInsufficientMaterial()) return { over: true, result: '1/2-1/2', reason: 'insufficient material' };
    if (this.isThreefold()) return { over: true, result: '1/2-1/2', reason: 'threefold repetition' };
    if (c.isDrawByFiftyMoves()) return { over: true, result: '1/2-1/2', reason: '50-move rule' };
    return { over: false };
  }
  isThreefold() { const key = f => f.split(' ').slice(0, 4).join(' '); const seen = {}; const fens = [this.startFen, ...this.moves.slice(0, this.cursor).map(m => m.fen)]; for (const f of fens) { const k = key(f); seen[k] = (seen[k] || 0) + 1; if (seen[k] >= 3) return true; } return false; }
  kingInCheckSq() { const c = new Chess(this.fen); if (!c.inCheck()) return null; for (const row of c.board()) for (const p of row) if (p && p.type === 'k' && p.color === c.turn()) return p.square; return null; }
  pgn(headers = {}) {
    const c = new Chess(this.startFen);
    const h = { Event: 'Casual game', Site: 'Chess for Mac', Date: new Date().toISOString().slice(0, 10).replace(/-/g, '.'), White: '?', Black: '?', Result: '*', ...this.headers, ...headers };
    if (this.startFen !== new Chess().fen()) { h.SetUp = '1'; h.FEN = this.startFen; }
    for (const [k, v] of Object.entries(h)) c.setHeader(k, String(v));
    for (const m of this.moves) c.move(m.san);
    return c.pgn();
  }
  static fromPgn(pgn) {
    const c = new Chess(); c.loadPgn(pgn);
    const h = c.getHeaders(); const g = new GameModel(h.FEN || undefined); g.headers = h;
    for (const m of c.history()) g.play(m);
    return g;
  }
}

export function materialInfo(fen) {
  const pos = parseFen(fen); const count = { w: {}, b: {} };
  for (const code of Object.values(pos)) count[code[0]][code[1]] = (count[code[0]][code[1]] || 0) + 1;
  const start = { P: 8, N: 2, B: 2, R: 2, Q: 1 };
  const captured = { w: [], b: [] }; let diff = 0;
  for (const t of ['Q', 'R', 'B', 'N', 'P']) for (const c of ['w', 'b']) {
    const lost = Math.max(0, start[t] - (count[c][t] || 0)); for (let i = 0; i < lost; i++) captured[c === 'w' ? 'b' : 'w'].push(c + t);
    diff += (c === 'w' ? 1 : -1) * (count[c][t] || 0) * VAL[t.toLowerCase()];
  }
  return { captured, diff }; // captured.w = black pieces White has taken
}

export class GameView {
  constructor(host, { orientation = 'white', getDests, onMove, premoveColor, onPremove } = {}) {
    this.root = el('div.stage');
    this.evalbar = el('div.evalbar', el('div.eval-fill'), el('div.eval-num'));
    this.top = el('div.player.top'); this.bottom = el('div.player.bottom');
    this.boardHost = el('div.board-host');
    this.pickBtn = el('button.btn.small.board-pick', { title: 'Change board', onclick: async () => { const { openBoardPicker } = await import('./boards.js'); openBoardPicker({ current: this.boardKey, onPick: (k, sc) => { if (sc === 'game') this.setBoard(k); else this.setBoard(null); this.onBoardPick?.(k, sc); } }); } }, '🎨');
    this.snapBtn = el('button.btn.small.board-snap', { title: 'Save position as image', onclick: async () => { const { savePosition } = await import('./snapshot.js'); const p = this.players || {}; savePosition(this.board, `${p.white?.name || 'White'} vs ${p.black?.name || 'Black'}`); } }, '📸');
    this.root.append(el('div.board-wrap', this.evalbar, el('div.board-col', this.top, this.boardHost, this.bottom), this.pickBtn, this.snapBtn));
    host.append(this.root);
    this.board = new Board(this.boardHost, { orientation, getDests, onMove, premoveColor, onPremove }); this.board.host = this.boardHost;
    this.players = { white: { name: 'White' }, black: { name: 'Black' } };
    this.showEval(settings().showEvalBar);
    this._ro = new ResizeObserver(() => this.fit()); this._ro.observe(this.root); this.fit();
  }
  /** per-game board: key, or null to follow the default */
  async setBoard(key) { this.boardKey = key || null; const { applyBoard } = await import('./boards.js'); if (key) applyBoard(key, this.root); else for (const v of ['--sq-light', '--sq-dark', '--sq-tex']) this.root.style.removeProperty(v); }
  fit() {
    const r = this.root.getBoundingClientRect(); const bar = this.evalbar.style.display === 'none' ? 0 : 34;
    const size = Math.max(240, Math.floor(Math.min(r.width - bar - 8, r.height - 2 * 44 - 8) / 8) * 8);
    this.root.style.setProperty('--board', size + 'px');
  }
  destroy() { this._ro.disconnect(); this.board.destroy(); this.root.remove(); }
  showEval(on) { this.evalbar.style.display = on ? '' : 'none'; this.fit(); }
  get orientation() { return this.board.orientation; }
  flip() { this.board.flip(); this.evalbar.classList.toggle('flipped', this.board.orientation === 'black'); this.renderPlayers(); }
  setOrientation(o) { if (this.board.orientation !== o) this.flip(); }
  setEval(wcp, wmate, { pending = false } = {}) {
    const cp = toCp(wcp, wmate); const p = wmate != null ? (wmate > 0 ? 100 : wmate < 0 ? 0 : 50) : winPct(cp);
    this.evalbar.querySelector('.eval-fill').style.height = p + '%';
    const num = this.evalbar.querySelector('.eval-num'); num.textContent = evalText(wcp != null ? Math.abs(wcp) : null, wmate != null ? Math.abs(wmate) : null).replace('+', '');
    num.classList.toggle('black-adv', cp < 0); this.evalbar.classList.toggle('pending', pending);
  }
  setPlayers(white, black) { this.players = { white: { ...this.players.white, ...white }, black: { ...this.players.black, ...black } }; this.renderPlayers(); }
  renderPlayers(fen = this.board.fen) {
    const mat = fen ? materialInfo(fen) : { captured: { w: [], b: [] }, diff: 0 };
    const make = color => {
      const p = this.players[color]; const c = color[0];
      const diff = c === 'w' ? mat.diff : -mat.diff;
      return [
        el('div.avatar' + (p.avatar ? '' : '.blank'), { style: p.avatar ? { backgroundImage: `url(${p.avatar})` } : null }, p.avatar ? '' : (p.icon || (color === 'white' ? '♔' : '♚'))),
        el('div.pinfo', el('div.pname', p.name || color, p.rating ? el('span.prating', ` (${p.rating})`) : '', p.flag ? el('span.flag', ' ' + p.flag) : ''),
          el('div.captured', mat.captured[c].map(code => el('span.cap.cap-' + code[1], { style: { backgroundImage: `url(img/pieces/${code}.svg)` } })), diff > 0 ? el('span.matdiff', '+' + diff) : '')),
        p.clock != null ? el('div.clock' + (p.active ? '.active' : '') + (p.clock < 20000 ? '.low' : ''), fmtClock(p.clock)) : (p.thinking ? el('div.thinking', 'thinking…') : ''),
      ];
    };
    const topColor = this.board.orientation === 'white' ? 'black' : 'white';
    this.top.replaceChildren(...make(topColor)); this.bottom.replaceChildren(...make(topColor === 'white' ? 'black' : 'white'));
  }
  /** show the model's current position */
  show(model, { animate = true } = {}) {
    const last = model.cursor ? model.moves[model.cursor - 1] : null;
    this.board.setFen(model.fen, { lastMove: last ? [last.from, last.to] : null, check: model.kingInCheckSq(), animate });
    this.renderPlayers(model.fen);
  }
}

/** Move list in two columns with optional classification icons per ply. */
export class MoveList {
  constructor(host, { onJump } = {}) { this.root = el('div.movelist'); host.append(this.root); this.onJump = onJump; }
  render(model, marks = {}) {
    const rows = []; const startBlack = model.startFen.split(' ')[1] === 'b'; let num = +model.startFen.split(' ')[5] || 1;
    let row = null;
    model.moves.forEach((m, i) => {
      if (m.color === 'w' || !row) { row = el('div.mrow', el('span.mnum', num + '.')); rows.push(row); if (m.color === 'b') row.append(el('span.mv.empty', '…')); }
      const k = marks[i]; const cls = k && CLASS[k];
      row.append(el('span.mv' + (i + 1 === model.cursor ? '.cur' : ''), { onclick: () => this.onJump && this.onJump(i + 1), title: cls ? cls.label : '' },
        cls ? el('span.micon', { style: { background: cls.color } }, cls.icon) : '', figSan(m.san)));
      if (m.color === 'b') { num++; row = null; }
    });
    this.root.replaceChildren(...rows);
    if (!rows.length) this.root.append(el('div.muted.center', startBlack ? 'Black to move' : 'No moves yet'));
    const cur = this.root.querySelector('.cur'); if (cur) { const r = this.root; const top = cur.offsetTop; if (top < r.scrollTop || top > r.scrollTop + r.clientHeight - 30) r.scrollTop = top - r.clientHeight / 2; }
  }
}

/** ⏮ ◀ ▶ ⏭ + flip controls bound to a model */
export function navBar(model, refresh, extra = []) {
  const go = p => { model.go(p); refresh(); };
  return el('div.navbar',
    el('button.icon-btn', { title: 'Start (↑)', onclick: () => go(0) }, '⏮'),
    el('button.icon-btn', { title: 'Back (←)', onclick: () => go(model.cursor - 1) }, '◀'),
    el('button.icon-btn', { title: 'Forward (→)', onclick: () => go(model.cursor + 1) }, '▶'),
    el('button.icon-btn', { title: 'End (↓)', onclick: () => go(model.moves.length) }, '⏭'),
    ...extra);
}
/** keyboard arrows for a model; returns remover */
export function bindKeys(model, refresh, more = {}) {
  const h = e => {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    const k = e.key;
    if (k === 'ArrowLeft') { model.go(model.cursor - 1); refresh(); }
    else if (k === 'ArrowRight') { model.go(model.cursor + 1); refresh(); }
    else if (k === 'ArrowUp' || k === 'Home') { model.go(0); refresh(); }
    else if (k === 'ArrowDown' || k === 'End') { model.go(model.moves.length); refresh(); }
    else if (more[k]) more[k](e); else return;
    e.preventDefault();
  };
  window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
}
