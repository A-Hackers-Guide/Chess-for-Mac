// Interactive chessboard: drag/click moves, animation, highlights, arrows, promotion picker, premoves.
import { el, reducedMotion } from './util.js';
import { settings, PIECE_STYLES, DEFAULT_PIECES, pieceUrl } from './settings.js';

const FILES = 'abcdefgh';
const GLYPH = { wK: '♔', wQ: '♕', wR: '♖', wB: '♗', wN: '♘', wP: '♙', bK: '♚', bQ: '♛', bR: '♜', bB: '♝', bN: '♞', bP: '♟' };
const PNAME = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' };
/** spoken name of a piece code like 'wN' → 'white knight' */
export const pieceName = code => (code[0] === 'w' ? 'white ' : 'black ') + PNAME[code[1]];
let boardSeq = 0;
export const ARROW_COLORS = { green: '#15781bcc', red: '#c33a3acc', blue: '#2f6fd6cc', yellow: '#e6a817cc', good: '#5fb34bdd', mid: '#e0b33ad0', bad: '#d9473fd0', best: '#4aa3ffdd', user: '#f1a33ccc', engine: '#3f8fe0cc' };

export function parseFen(fen) {
  const map = {}; const rows = fen.split(' ')[0].split('/');
  rows.forEach((row, r) => { let f = 0; for (const ch of row) { if (/\d/.test(ch)) f += +ch; else { map[FILES[f] + (8 - r)] = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase(); f++; } } });
  return map;
}
export function pieceNode(code, cls = 'piece', set = null) {
  const s = settings();
  const st = PIECE_STYLES[set || s.pieceSet] || PIECE_STYLES[DEFAULT_PIECES];
  if (st.glyph) return el('div.' + cls + '.glyph.' + code[0] + (st.fx ? '.fx-' + st.fx : ''), GLYPH[code]);
  return el('div.' + cls + (st.fx ? '.fx-' + st.fx + '.fx-' + st.fx + '-' + code[0] : ''), { style: { backgroundImage: `url(${pieceUrl(code, set || s.pieceSet)})` } });
}

export class Board {
  constructor(host, opts = {}) {
    this.opts = { orientation: 'white', getDests: null, onMove: null, onPremove: null, premoveColor: null, onSquareClick: null, ...opts };
    this.orientation = this.opts.orientation;
    this.pos = {}; this.pieceEls = {}; this.lastMove = null; this.check = null; this.selected = null;
    this.engineArrows = []; this.userShapes = []; this.marks = {}; this.hl = {}; this.premove = null;
    this.uid = 'bd' + (++boardSeq);
    // VoiceOver / keyboard: the squares form an 8×8 grid (rows are linked with aria-owns, so the layout stays one flat layer)
    this.root = el('div.board', { oncontextmenu: e => e.preventDefault(), role: 'grid', 'aria-label': opts.label || 'Chess board' });
    this.sqLayer = el('div.squares'); this.pcLayer = el('div.pieces');
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.svg.setAttribute('viewBox', '0 0 8 8'); this.svg.classList.add('arrows');
    this.markLayer = el('div.marks');
    for (const n of [this.pcLayer, this.svg, this.markLayer]) n.setAttribute('aria-hidden', 'true');
    const rows = el('div.sr-rows');
    this.root.append(this.sqLayer, this.pcLayer, this.svg, this.markLayer, rows);
    this.squares = {};
    for (let i = 0; i < 64; i++) { const s = el('div.sq', { id: `${this.uid}-${i}`, role: 'gridcell', tabindex: -1 }); this.sqLayer.append(s); }
    for (let y = 0; y < 8; y++) rows.append(el('div', { role: 'row', 'aria-owns': [0, 1, 2, 3, 4, 5, 6, 7].map(x => `${this.uid}-${y * 8 + x}`).join(' ') }));
    this.root.addEventListener('keydown', e => this._key(e));
    this.root.addEventListener('focusin', e => { const sq = e.target.dataset?.sq; if (sq) this.focusSq = sq; });
    host.append(this.root);
    this._layoutSquares();
    this.root.addEventListener('pointerdown', e => this._down(e));
    window.addEventListener('pointermove', this._mv = e => this._move(e));
    window.addEventListener('pointerup', this._up = e => this._release(e));
    window.addEventListener('settings', this._st = () => this.redraw(true));
  }
  destroy() { window.removeEventListener('pointermove', this._mv); window.removeEventListener('pointerup', this._up); window.removeEventListener('settings', this._st); this.root.remove(); }

  // ---------- geometry ----------
  _xy(sq) { const f = FILES.indexOf(sq[0]), r = +sq[1] - 1; return this.orientation === 'white' ? [f, 7 - r] : [7 - f, r]; }
  _sqAt(clientX, clientY) {
    const b = this.root.getBoundingClientRect(); const x = Math.floor((clientX - b.left) / b.width * 8), y = Math.floor((clientY - b.top) / b.height * 8);
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    return this.orientation === 'white' ? FILES[x] + (8 - y) : FILES[7 - x] + (y + 1);
  }
  _layoutSquares() {
    const nodes = this.sqLayer.children; this.squares = {};
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const sq = this.orientation === 'white' ? FILES[x] + (8 - y) : FILES[7 - x] + (y + 1);
      const n = nodes[y * 8 + x]; n.className = 'sq ' + ((x + y) % 2 ? 'dark' : 'light'); n.dataset.sq = sq; n.innerHTML = '';
      if (x === 0) n.append(el('span.coord.rank', { 'aria-hidden': 'true' }, sq[1]));
      if (y === 7) n.append(el('span.coord.file', { 'aria-hidden': 'true' }, sq[0]));
      this.squares[sq] = n;
    }
  }
  _place(node, sq) { const [x, y] = this._xy(sq); node.style.transform = `translate(${x * 100}%, ${y * 100}%)`; }

  // ---------- position ----------
  setFen(fen, { lastMove = null, check = null, animate = true } = {}) {
    const next = parseFen(fen); this.fen = fen;
    const ms = animate && !reducedMotion() ? settings().animMs : 0;
    const old = this.pieceEls; const keep = {}; const gone = {};
    for (const [sq, node] of Object.entries(old)) { if (next[sq] === this.pos[sq]) keep[sq] = node; else gone[sq] = node; }
    const fresh = {};
    for (const [sq, code] of Object.entries(next)) {
      if (keep[sq]) { fresh[sq] = keep[sq]; continue; }
      // find a vanished piece of the same type to slide in (nearest)
      let best = null, bd = 99;
      for (const [osq, node] of Object.entries(gone)) if (this.pos[osq] === code) {
        const d = Math.abs(FILES.indexOf(osq[0]) - FILES.indexOf(sq[0])) + Math.abs(osq[1] - sq[1]); if (d < bd) { bd = d; best = osq; }
      }
      if (best && ms) { const node = gone[best]; delete gone[best]; node.style.transitionDuration = ms + 'ms'; node.classList.add('moving'); this._place(node, sq); fresh[sq] = node; setTimeout(() => node.classList.remove('moving'), ms + 20); }
      else { const node = pieceNode(code); node.dataset.code = code; this._place(node, sq); this.pcLayer.append(node); fresh[sq] = node; }
    }
    for (const node of Object.values(gone)) { if (ms) { node.classList.add('fade'); setTimeout(() => node.remove(), ms); } else node.remove(); }
    this.pos = next; this.pieceEls = fresh; this.lastMove = lastMove; this.check = check; this.selected = null;
    this._paintSquares();
  }
  redraw(full) {
    if (full && this.fen) { for (const n of Object.values(this.pieceEls)) n.remove(); this.pieceEls = {}; this.pos = {}; this.setFen(this.fen, { lastMove: this.lastMove, check: this.check, animate: false }); }
    this._paintSquares(); this._drawArrows(); this._drawMarks();
  }
  flip(o) { this.orientation = o || (this.orientation === 'white' ? 'black' : 'white'); this._layoutSquares(); for (const [sq, n] of Object.entries(this.pieceEls)) { n.style.transitionDuration = '0ms'; this._place(n, sq); } this._paintSquares(); this._drawArrows(); this._drawMarks(); }

  // ---------- highlights ----------
  _paintSquares() {
    const s = settings();
    for (const [sq, n] of Object.entries(this.squares)) {
      n.classList.remove('last', 'sel', 'check', 'dot', 'cap', 'pre', 'hl-good', 'hl-bad', 'hl-mid', 'hl-hint', 'hl-red', 'hl-blue', 'circle');
      const h = this.hl[sq]; if (h) n.classList.add('hl-' + h);
    }
    if (this.lastMove && s.highlightLast) this.lastMove.forEach(q => this.squares[q]?.classList.add('last'));
    if (this.check) this.squares[this.check]?.classList.add('check');
    if (this.premove) [this.premove.from, this.premove.to].forEach(q => this.squares[q]?.classList.add('pre'));
    if (this.selected) {
      this.squares[this.selected].classList.add('sel');
      if (s.legalDots) for (const d of this._dests(this.selected)) this.squares[d]?.classList.add(this.pos[d] ? 'cap' : 'dot');
    }
    for (const sh of this.userShapes) if (!sh.to) this.squares[sh.from]?.classList.add('circle');
    this._label();
  }
  /** aria labels like "e4, white knight, last move" and one keyboard tab stop */
  _label() {
    if (!this.focusSq || !this.squares[this.focusSq]) this.focusSq = this.orientation === 'white' ? 'e2' : 'e7';
    for (const [sq, n] of Object.entries(this.squares)) {
      const p = this.pos[sq]; const parts = [sq, p ? pieceName(p) : 'empty'];
      if (n.classList.contains('sel')) parts.push('selected'); if (n.classList.contains('dot') || n.classList.contains('cap')) parts.push(p ? 'can capture' : 'can move here');
      if (n.classList.contains('last')) parts.push('last move'); if (n.classList.contains('check')) parts.push('in check');
      const label = parts.join(', '); if (n.getAttribute('aria-label') !== label) n.setAttribute('aria-label', label);
      n.setAttribute('aria-selected', sq === this.selected ? 'true' : 'false');
      n.tabIndex = sq === this.focusSq ? 0 : -1;
    }
  }
  /** keyboard play: arrows move between squares, Enter/Space picks a piece and drops it, Escape cancels */
  _key(e) {
    const sq = e.target.dataset?.sq; if (!sq) return;
    const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (d) {
      const [x, y] = this._xy(sq); const nx = Math.max(0, Math.min(7, x + d[0])), ny = Math.max(0, Math.min(7, y + d[1]));
      const to = this.orientation === 'white' ? FILES[nx] + (8 - ny) : FILES[7 - nx] + (ny + 1);
      this.focusSq = to; this._label(); this.squares[to].focus(); e.preventDefault(); e.stopPropagation(); return;
    }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); this._activate(sq); }
    else if (e.key === 'Escape' && this.selected) { e.stopPropagation(); this.selected = null; this._paintSquares(); }
  }
  _activate(sq) {
    if (this.premove && !this._movable(sq)) { this.premove = null; this.opts.onPremove && this.opts.onPremove(null); }
    this.opts.onSquareClick && this.opts.onSquareClick(sq);
    if (this.selected && this.selected !== sq && this._dests(this.selected).includes(sq)) { this._attempt(this.selected, sq); return; }
    this.selected = this._movable(sq) && this.selected !== sq ? sq : null; this._paintSquares();
  }
  /** play a move given as squares (typed moves); goes through the same checks as a click */
  tryMove(from, to, promo) {
    if (!this._dests(from).includes(to)) return false;
    const isPremove = !(this.opts.getDests && this.opts.getDests()?.get(from)?.includes(to));
    if (isPremove) { this.premove = { from, to, promotion: promo }; this.opts.onPremove && this.opts.onPremove(this.premove); this._paintSquares(); return true; }
    this.selected = null; this._paintSquares(); this.opts.onMove && this.opts.onMove(from, to, promo); return true;
  }
  setHighlights(map = {}) { this.hl = map; this._paintSquares(); }
  setMarks(map = {}) { this.marks = map; this._drawMarks(); }
  _drawMarks() {
    this.markLayer.innerHTML = '';
    for (const [sq, m] of Object.entries(this.marks)) {
      const [x, y] = this._xy(sq);
      this.markLayer.append(el('div.mark', { style: { left: (x + 1) * 12.5 + '%', top: y * 12.5 + '%', background: m.color }, title: m.title || '' }, m.icon));
    }
  }
  setArrows(list = []) { this.engineArrows = list; this._drawArrows(); }
  clearUserShapes() { this.userShapes = []; this._drawArrows(); this._paintSquares(); }
  _drawArrows() {
    const svg = this.svg; svg.innerHTML = '';
    const all = [...this.engineArrows, ...this.userShapes.filter(s => s.to).map(s => ({ ...s, color: ARROW_COLORS[s.color] }))];
    const c = sq => { const [x, y] = this._xy(sq); return [x + 0.5, y + 0.5]; };
    all.forEach(a => {
      if (!a.from || !a.to || a.from === a.to) return;
      const col = ARROW_COLORS[a.color] || a.color || ARROW_COLORS.green; const w = a.width || 0.17;
      let [x1, y1] = c(a.from); const [x2, y2] = c(a.to);
      const dx = x2 - x1, dy = y2 - y1; const knight = (Math.abs(dx) === 1 && Math.abs(dy) === 2) || (Math.abs(dx) === 2 && Math.abs(dy) === 1);
      const g = document.createElementNS(svg.namespaceURI, 'g'); g.setAttribute('opacity', a.opacity ?? 1);
      const head = (hx, hy, ux, uy) => { const L = 0.42, W = 0.36; const bx = hx - ux * L, by = hy - uy * L; const p = document.createElementNS(svg.namespaceURI, 'polygon'); p.setAttribute('points', `${hx},${hy} ${bx - uy * W},${by + ux * W} ${bx + uy * W},${by - ux * W}`); p.setAttribute('fill', col); g.append(p); return [bx, by]; };
      const line = pts => { const pl = document.createElementNS(svg.namespaceURI, 'polyline'); pl.setAttribute('points', pts.map(p => p.join(',')).join(' ')); pl.setAttribute('stroke', col); pl.setAttribute('stroke-width', w); pl.setAttribute('fill', 'none'); pl.setAttribute('stroke-linejoin', 'round'); g.append(pl); };
      if (knight) {
        const corner = Math.abs(dx) === 2 ? [x2, y1] : [x1, y2];
        const ux = Math.sign(x2 - corner[0]), uy = Math.sign(y2 - corner[1]);
        const [bx, by] = head(x2, y2, ux, uy);
        const sx = Math.sign(corner[0] - x1), sy = Math.sign(corner[1] - y1);
        line([[x1 + sx * 0.2, y1 + sy * 0.2], corner, [bx + ux * 0.01, by + uy * 0.01]]);
      } else {
        const len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
        x1 += ux * 0.2; y1 += uy * 0.2;
        const [bx, by] = head(x2 - ux * 0.08, y2 - uy * 0.08, ux, uy);
        line([[x1, y1], [bx + ux * 0.01, by + uy * 0.01]]);
      }
      if (a.label) {
        const t = document.createElementNS(svg.namespaceURI, 'g');
        const cc = document.createElementNS(svg.namespaceURI, 'circle'); cc.setAttribute('cx', x2 + 0.3); cc.setAttribute('cy', y2 - 0.3); cc.setAttribute('r', 0.17); cc.setAttribute('fill', col); cc.setAttribute('stroke', '#fff'); cc.setAttribute('stroke-width', 0.03);
        const tx = document.createElementNS(svg.namespaceURI, 'text'); tx.setAttribute('x', x2 + 0.3); tx.setAttribute('y', y2 - 0.24); tx.setAttribute('text-anchor', 'middle'); tx.setAttribute('font-size', 0.2); tx.setAttribute('font-weight', 700); tx.setAttribute('fill', '#fff'); tx.textContent = a.label;
        t.append(cc, tx); g.append(t);
      }
      svg.append(g);
    });
  }

  // ---------- interaction ----------
  _dests(sq) {
    const d = this.opts.getDests && this.opts.getDests();
    if (d && d.get(sq)) return d.get(sq);
    if (this._premoveAllowed(sq)) return pseudoDests(sq, this.pos);
    return [];
  }
  _premoveAllowed(sq) { const pc = this.opts.premoveColor && this.opts.premoveColor(); return pc && settings().premoves && this.pos[sq] && this.pos[sq][0] === pc[0]; }
  _movable(sq) { const d = this.opts.getDests && this.opts.getDests(); return (d && d.has(sq)) || this._premoveAllowed(sq); }

  _down(e) {
    const sq = this._sqAt(e.clientX, e.clientY); if (!sq) return;
    if (e.button === 2) { this.drawing = { from: sq, color: e.shiftKey ? 'red' : e.altKey ? 'blue' : (e.ctrlKey || e.metaKey) ? 'yellow' : 'green' }; return; }
    if (e.button !== 0) return;
    if (this.userShapes.length) this.clearUserShapes();
    if (this.premove && !this._movable(sq)) { this.premove = null; this.opts.onPremove && this.opts.onPremove(null); this._paintSquares(); }
    this.opts.onSquareClick && this.opts.onSquareClick(sq);
    if (this.selected && this.selected !== sq && this._dests(this.selected).includes(sq)) { this._attempt(this.selected, sq); return; }
    if (this._movable(sq)) {
      const wasSel = this.selected === sq;
      this.selected = sq; this._paintSquares();
      const node = this.pieceEls[sq];
      this.drag = { from: sq, node, x: e.clientX, y: e.clientY, started: false, wasSel };
      import('./sound.js').then(m => m.haptic('pickup')).catch(() => {});
      e.preventDefault();
    } else { this.selected = null; this._paintSquares(); }
  }
  _move(e) {
    const d = this.drag; if (!d) return;
    if (!d.started && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
    if (!d.started) { d.started = true; d.node.classList.add('dragging'); }
    const b = this.root.getBoundingClientRect(); const sz = b.width / 8;
    d.node.style.transitionDuration = '0ms';
    d.node.style.transform = `translate(${(e.clientX - b.left - sz / 2) / sz * 100}%, ${(e.clientY - b.top - sz / 2) / sz * 100}%)`;
    const over = this._sqAt(e.clientX, e.clientY);
    for (const n of Object.values(this.squares)) n.classList.remove('over');
    if (over) this.squares[over].classList.add('over');
  }
  _release(e) {
    if (this.drawing) {
      const to = this._sqAt(e.clientX, e.clientY); const { from, color } = this.drawing; this.drawing = null; if (!to) return;
      const i = this.userShapes.findIndex(s => s.from === from && (s.to || null) === (to === from ? null : to));
      if (i >= 0) this.userShapes.splice(i, 1); else this.userShapes.push({ from, to: to === from ? null : to, color });
      this._drawArrows(); this._paintSquares(); return;
    }
    const d = this.drag; if (!d) return; this.drag = null;
    for (const n of Object.values(this.squares)) n.classList.remove('over');
    if (!d.started) { if (d.wasSel) { this.selected = null; this._paintSquares(); } return; }
    d.node.classList.remove('dragging');
    const to = this._sqAt(e.clientX, e.clientY);
    if (to && to !== d.from && this._dests(d.from).includes(to)) { this._place(d.node, d.from); d.node.style.transitionDuration = '0ms'; this._attempt(d.from, to, true); }
    else { d.node.style.transitionDuration = '120ms'; this._place(d.node, d.from); }
  }
  async _attempt(from, to, dragged) {
    this.selected = null;
    const code = this.pos[from];
    const isPremove = !(this.opts.getDests && this.opts.getDests()?.get(from)?.includes(to));
    let promo;
    if (code && code[1] === 'P' && (to[1] === '8' || to[1] === '1')) {
      promo = settings().autoQueen ? 'q' : await this.pickPromotion(to, code[0]);
      if (!promo) { this._paintSquares(); return; }
    }
    if (isPremove) { this.premove = { from, to, promotion: promo }; this.opts.onPremove && this.opts.onPremove(this.premove); this._paintSquares(); return; }
    if (dragged) { // snap visually to destination instantly so the controller's setFen doesn't re-animate
      const n = this.pieceEls[from]; if (n) { n.style.transitionDuration = '0ms'; this._place(n, to); delete this.pieceEls[from]; if (this.pieceEls[to]) this.pieceEls[to].remove(); this.pieceEls[to] = n; this.pos = { ...this.pos, [to]: code }; delete this.pos[from]; }
    }
    this._paintSquares();
    this.opts.onMove && this.opts.onMove(from, to, promo);
  }
  takePremove() { const p = this.premove; this.premove = null; this._paintSquares(); return p; }
  pickPromotion(sq, color) {
    return new Promise(res => {
      const [x] = this._xy(sq); const top = (this.orientation === 'white') === (color === 'w');
      const box = el('div.promo', { style: { left: x * 12.5 + '%', top: top ? '0' : '50%' } });
      const opts = ['q', 'n', 'r', 'b']; if (!top) opts.reverse();
      let done = false; const pick = (e, v) => { e.stopPropagation(); e.preventDefault?.(); if (done) return; done = true; cover.remove(); res(v); this.squares[this.focusSq]?.focus?.(); };
      opts.forEach(p => box.append(el('button.promo-opt', { type: 'button', 'aria-label': 'Promote to ' + PNAME[p.toUpperCase()], onpointerdown: e => pick(e, p), onclick: e => pick(e, p), onkeydown: e => { if (e.key === 'Escape') pick(e, null); } }, pieceNode(color + p.toUpperCase(), 'pp'))));
      const cover = el('div.promo-cover', { onpointerdown: e => { if (e.target === cover) pick(e, null); } }, box);
      this.root.append(cover); box.querySelector('button')?.focus();
    });
  }
}

// Pseudo-legal destinations for premoves (ignores check & occupancy of own pieces at target time).
function pseudoDests(sq, pos) {
  const code = pos[sq]; if (!code) return [];
  const f = FILES.indexOf(sq[0]), r = +sq[1], c = code[0], t = code[1]; const out = [];
  const add = (df, dr) => { const nf = f + df, nr = r + dr; if (nf >= 0 && nf < 8 && nr >= 1 && nr <= 8) out.push(FILES[nf] + nr); };
  const ray = (df, dr) => { for (let i = 1; i < 8; i++) { const nf = f + df * i, nr = r + dr * i; if (nf < 0 || nf > 7 || nr < 1 || nr > 8) break; out.push(FILES[nf] + nr); if (pos[FILES[nf] + nr] && pos[FILES[nf] + nr][0] !== c) break; if (pos[FILES[nf] + nr] && i > 0 && pos[FILES[nf] + nr][0] === c) { /* own piece may move away */ } } };
  if (t === 'P') { const d = c === 'w' ? 1 : -1; add(0, d); if ((c === 'w' && r === 2) || (c === 'b' && r === 7)) add(0, 2 * d); add(-1, d); add(1, d); }
  if (t === 'N') [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]].forEach(([a, b]) => add(a, b));
  if (t === 'B' || t === 'Q') [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([a, b]) => ray(a, b));
  if (t === 'R' || t === 'Q') [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => ray(a, b));
  if (t === 'K') { [[1, 1], [1, 0], [1, -1], [0, 1], [0, -1], [-1, 1], [-1, 0], [-1, -1]].forEach(([a, b]) => add(a, b)); if (sq === (c === 'w' ? 'e1' : 'e8')) { add(2, 0); add(-2, 0); } }
  return out;
}
