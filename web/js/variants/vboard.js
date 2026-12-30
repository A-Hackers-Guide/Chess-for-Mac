// Board for any size (5×5 … 12×12) with standard and custom pieces. Click or drag to move.
// In "free" mode any piece can go anywhere, and dragging a piece off the board removes it.
import { el } from '../util.js';
import { FILES } from './vengine.js';
import { pieceUrl, PIECE_STYLES, DEFAULT_PIECES } from '../settings.js';
const plainUrl = code => pieceUrl(code, PIECE_STYLES[document.documentElement.dataset.pieces]?.glyph ? DEFAULT_PIECES : undefined);

const SVGNS = 'http://www.w3.org/2000/svg';
export function vPieceNode(defs, code, cls = 'vpiece') {
  const c = code[0], t = code[1], d = defs[t] || {};
  if (d.img || (!d.glyph && 'KQRBNP'.includes(t))) return el('img.' + cls, { src: plainUrl(c + t), draggable: false, alt: t });
  return el('div.' + cls + '.vglyph.' + c, el('span', d.glyph || t));
}

export class VBoard {
  constructor(host, opts = {}) {
    this.o = opts; this.orientation = 'white'; this.sel = null; this.dests = [];
    this.root = el('div.vboard-wrap'); this.grid = el('div.vboard'); this.svg = document.createElementNS(SVGNS, 'svg'); this.svg.classList.add('varrows');
    this.root.append(this.grid, this.svg); host.append(this.root);
    this.ro = new ResizeObserver(() => this.fit()); this.ro.observe(host); this.host = host;
    this.grid.addEventListener('pointerdown', e => { e.preventDefault(); this.down(e); });
    this.grid.addEventListener('dragstart', e => e.preventDefault());
    this.grid.addEventListener('contextmenu', e => { e.preventDefault(); if (this.o.annotate) return; const i = this.idxAt(e); if (i >= 0) this.o.onRightClick?.(i); });
    this.move = e => this.drag(e); this.up = e => this.release(e);
  }
  destroy() { this.ro.disconnect(); this.root.remove(); window.removeEventListener('pointermove', this.move); window.removeEventListener('pointerup', this.up); }
  setVariant(V) { this.V = V; this.built = false; this.sel = null; this.dests = []; }
  flip() { this.orientation = this.orientation === 'white' ? 'black' : 'white'; this.built = false; this.render(); }
  setOrientation(o) { if (o !== this.orientation) this.flip(); }
  fit() {
    if (!this.V) return; const r = this.host.getBoundingClientRect();
    const pad = this.o.reserve || 0;
    const s = Math.floor(Math.max(24, Math.min((r.width - 4) / this.V.w, (r.height - pad - 4) / this.V.h)));
    this.sq = s; this.grid.style.width = s * this.V.w + 'px'; this.grid.style.height = s * this.V.h + 'px';
    this.root.style.setProperty('--vsq', s + 'px');
    this.svg.setAttribute('width', s * this.V.w); this.svg.setAttribute('height', s * this.V.h); this.drawArrows();
  }
  /** square index → [col,row] on screen */
  pos(i) { const V = this.V, x = i % V.w, y = (i / V.w) | 0; return this.orientation === 'white' ? [x, V.h - 1 - y] : [V.w - 1 - x, y]; }
  idxAt(e) {
    const r = this.grid.getBoundingClientRect(); const V = this.V;
    const cx = Math.floor((e.clientX - r.left) / this.sq), cy = Math.floor((e.clientY - r.top) / this.sq);
    if (cx < 0 || cy < 0 || cx >= V.w || cy >= V.h) return -1;
    const x = this.orientation === 'white' ? cx : V.w - 1 - cx, y = this.orientation === 'white' ? V.h - 1 - cy : cy;
    return y * V.w + x;
  }
  /** board: array of piece codes. marks: { last:[a,b], check:idx, hl:{idx:cls} } */
  set(board, marks = {}) { this.board = board; this.marks = marks; this.render(); }
  render() {
    const V = this.V; if (!V || !this.board) return;
    if (!this.built) {
      this.grid.replaceChildren(); this.cells = [];
      this.grid.style.gridTemplateColumns = `repeat(${V.w}, 1fr)`; this.grid.style.gridTemplateRows = `repeat(${V.h}, 1fr)`;
      const order = [];
      for (let r = 0; r < V.h; r++) for (let c = 0; c < V.w; c++) { const x = this.orientation === 'white' ? c : V.w - 1 - c, y = this.orientation === 'white' ? V.h - 1 - r : r; order.push(y * V.w + x); }
      for (const i of order) {
        const x = i % V.w, y = (i / V.w) | 0; const cell = el('div.vsq.' + ((x + y) % 2 ? 'light' : 'dark'));
        const [sx, sy] = this.pos(i);
        if (sy === V.h - 1) cell.append(el('span.vcoord.f', FILES[x]));
        if (sx === 0) cell.append(el('span.vcoord.r', String(y + 1)));
        this.cells[i] = cell; this.grid.append(cell);
      }
      this.built = true; this.fit();
    }
    const m = this.marks || {};
    for (let i = 0; i < this.board.length; i++) {
      const cell = this.cells[i]; const p = this.board[i];
      cell.classList.toggle('last', !!m.last && m.last.includes(i));
      cell.classList.toggle('check', m.check === i);
      cell.classList.toggle('zone', !!m.zone && m.zone.has(i));
      cell.classList.toggle('sel', this.sel === i);
      cell.classList.toggle('dest', this.dests.includes(i)); cell.classList.toggle('occ', !!p);
      cell.classList.remove('hl-both', 'hl-move', 'hl-capture', 'hl-piece'); if (m.hl && m.hl[i]) cell.classList.add('hl-' + m.hl[i]);
      const cur = cell.querySelector('.vpiece');
      if (cur && cur.dataset.code === p) continue;
      cur?.remove(); if (p) { const n = vPieceNode(V.defs, p); n.dataset.code = p; cell.append(n); }
    }
    if (m.anim && this.sq) {
      const { from, to } = m.anim; const node = this.cells[to]?.querySelector('.vpiece');
      if (node && from >= 0 && from !== to) { const [fx, fy] = this.pos(from), [tx, ty] = this.pos(to); node.animate([{ transform: `translate(${(fx - tx) * this.sq}px, ${(fy - ty) * this.sq}px)` }, { transform: 'none' }], { duration: m.animMs || 280, easing: 'cubic-bezier(.3,.7,.4,1)' }); }
      m.anim = null;
    }
  }
  setArrows(list) { this.arrows = list || []; this.drawArrows(); }
  drawArrows() {
    const svg = this.svg; svg.replaceChildren(); if (!this.arrows?.length || !this.sq) return;
    const s = this.sq, cen = i => { const [x, y] = this.pos(i); return [x * s + s / 2, y * s + s / 2]; };
    for (const a of this.arrows) {
      if (a.circle) {
        const [cx, cy] = cen(a.at); const c = document.createElementNS(SVGNS, 'circle');
        c.setAttribute('cx', cx); c.setAttribute('cy', cy); c.setAttribute('r', s * 0.44); c.setAttribute('fill', 'none'); c.setAttribute('stroke', a.color || '#15781B'); c.setAttribute('stroke-width', s * 0.07); c.setAttribute('opacity', a.opacity ?? 0.85);
        svg.append(c); continue;
      }
      const [x1, y1] = cen(a.from), [x2, y2] = cen(a.to); const ang = Math.atan2(y2 - y1, x2 - x1), len = Math.hypot(x2 - x1, y2 - y1) - s * 0.3;
      const g = document.createElementNS(SVGNS, 'g'); g.setAttribute('transform', `translate(${x1},${y1}) rotate(${ang * 180 / Math.PI})`); g.setAttribute('opacity', a.opacity ?? 0.85);
      const line = document.createElementNS(SVGNS, 'path'); const wd = s * 0.16, hw = s * 0.32, hl = s * 0.38;
      line.setAttribute('d', `M0,${-wd / 2} L${len - hl},${-wd / 2} L${len - hl},${-hw} L${len},0 L${len - hl},${hw} L${len - hl},${wd / 2} L0,${wd / 2} Z`);
      line.setAttribute('fill', a.color || '#15781B'); g.append(line); svg.append(g);
    }
  }
  select(i, dests) { this.sel = i; this.dests = dests || []; this.render(); }
  clearSel() { this.sel = null; this.dests = []; this.render(); }

  down(e) {
    if (e.button === 2 && this.o.annotate) {
      const a = this.idxAt(e); if (a < 0) return;
      const up = ev => { window.removeEventListener('pointerup', up); const b = this.idxAt(ev); if (b >= 0) this.o.onAnnot?.(a, b, ev); };
      window.addEventListener('pointerup', up); return;
    }
    if (e.button !== 0) return; const i = this.idxAt(e); if (i < 0) return;
    const free = this.o.free?.();
    // completing a click-move
    if (this.sel != null && (this.dests.includes(i) || (free && i !== this.sel))) { const from = this.sel; this.clearSel(); if (from === 'drop') this.o.onDrop?.(this.dropType, i); else this.o.onMove?.(from, i); return; }
    if (this.sel === 'drop') { this.clearSel(); }
    const p = this.board[i];
    if (!p) { this.clearSel(); this.o.onSquare?.(i, e); return; }
    const dests = free ? [] : (this.o.getDests?.(i) || null);
    if (!free && !dests) { this.clearSel(); return; }
    this.select(i, dests || []);
    const node = this.cells[i].querySelector('.vpiece'); if (!node) return;
    this.dragging = { from: i, node, ghost: null, x: e.clientX, y: e.clientY };
    window.addEventListener('pointermove', this.move); window.addEventListener('pointerup', this.up);
  }
  drag(e) {
    const d = this.dragging; if (!d) return;
    if (!d.ghost) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return; d.ghost = d.node.cloneNode(true); d.ghost.classList.add('vghost'); d.ghost.style.width = d.ghost.style.height = this.sq + 'px'; d.ghost.style.setProperty('--vsq', this.sq + 'px'); document.body.append(d.ghost); d.node.style.opacity = 0.3; }
    d.ghost.style.left = e.clientX - this.sq / 2 + 'px'; d.ghost.style.top = e.clientY - this.sq / 2 + 'px';
  }
  release(e) {
    window.removeEventListener('pointermove', this.move); window.removeEventListener('pointerup', this.up);
    const d = this.dragging; this.dragging = null; if (!d) return;
    const to = this.idxAt(e), free = this.o.free?.();
    if (d.ghost) { d.ghost.remove(); d.node.style.opacity = ''; } else if (to === d.from || to < 0) return;
    if (to === d.from) return;
    this.clearSel();
    if (to < 0) { if (free) this.o.onMove?.(d.from, -1); return; }
    if (free || this.dests.includes(to) || (this.o.getDests?.(d.from) || []).includes(to)) this.o.onMove?.(d.from, to);
  }
  /** start a drop (from a pocket or palette): highlight squares, next click drops */
  startDrop(type, dests) { this.dropType = type; this.sel = 'drop'; this.dests = dests; this.render(); }
}
