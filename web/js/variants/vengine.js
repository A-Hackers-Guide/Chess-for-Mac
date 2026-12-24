// Generic rules engine for chess variants: any board size (up to 12×12), custom pieces,
// and rule switches (checkmate / capture-the-king / capture-all / antichess, N-check, goal zones,
// drops, atomic explosions, forced captures, no-check racing, stalemate result, Chess960 castling).
// Positions are plain objects so they can be sent to a Worker.

export const FILES = 'abcdefghijkl';
const opp = c => (c === 'w' ? 'b' : 'w');

function sym(a, b) {
  const seen = new Set(), out = [];
  for (const [x, y] of [[a, b], [b, a]]) for (const sx of [1, -1]) for (const sy of [1, -1]) {
    const k = x * sx + ',' + y * sy; if (!seen.has(k)) { seen.add(k); out.push([x * sx, y * sy]); }
  }
  return out;
}

/** movement building blocks for custom pieces */
export const GROUPS = {
  orth: { label: 'Straight lines (like a rook)', short: 'Straight', vecs: sym(1, 0), slide: true, base: 150, step: 115, max: 500 },
  diag: { label: 'Diagonals (like a bishop)', short: 'Diagonal', vecs: sym(1, 1), slide: true, base: 130, step: 70, max: 330 },
  knight: { label: 'Knight jump (1,2)', short: 'Knight', vecs: sym(1, 2), base: 300 },
  camel: { label: 'Camel jump (1,3)', short: 'Camel', vecs: sym(1, 3), base: 230 },
  zebra: { label: 'Zebra jump (2,3)', short: 'Zebra', vecs: sym(2, 3), base: 220 },
  alfil: { label: 'Long diagonal hop (2,2)', short: 'Hop ⤢', vecs: sym(2, 2), base: 120 },
  dabbaba: { label: 'Long straight hop (2,0)', short: 'Hop ✚', vecs: sym(2, 0), base: 120 },
};

const STD = (name, moves, extra = {}) => ({ name, moves, img: true, ...extra });
/** the piece library: standard pieces + ready-made fairy pieces */
export const PIECE_LIB = {
  K: STD('King', [{ g: 'orth', range: 1 }, { g: 'diag', range: 1 }]),
  Q: STD('Queen', [{ g: 'orth' }, { g: 'diag' }]),
  R: STD('Rook', [{ g: 'orth' }]),
  B: STD('Bishop', [{ g: 'diag' }]),
  N: STD('Knight', [{ g: 'knight' }]),
  P: STD('Pawn', [], { pawn: true }),
  A: { name: 'Archbishop', glyph: '🧙', moves: [{ g: 'diag' }, { g: 'knight' }], desc: 'Bishop + knight' },
  C: { name: 'Chancellor', glyph: '🛡️', moves: [{ g: 'orth' }, { g: 'knight' }], desc: 'Rook + knight' },
  M: { name: 'Amazon', glyph: '👸', moves: [{ g: 'orth' }, { g: 'diag' }, { g: 'knight' }], desc: 'Queen + knight' },
  L: { name: 'Camel', glyph: '🐫', moves: [{ g: 'camel' }], desc: 'Jumps 1 and 3' },
  Z: { name: 'Zebra', glyph: '🦓', moves: [{ g: 'zebra' }], desc: 'Jumps 2 and 3' },
  F: { name: 'Ferz', glyph: '✦', moves: [{ g: 'diag', range: 1 }], desc: 'One step diagonally' },
  W: { name: 'Wazir', glyph: '✚', moves: [{ g: 'orth', range: 1 }], desc: 'One step straight' },
  E: { name: 'Elephant', glyph: '🐘', moves: [{ g: 'alfil' }, { g: 'diag', range: 1 }], desc: 'Steps or hops diagonally' },
  G: { name: 'Guard', glyph: '💂', moves: [{ g: 'orth', range: 1 }, { g: 'diag', range: 1 }], desc: 'Moves like a king, but isn\'t royal' },
};

export const DEFAULT_RULES = {
  win: 'checkmate', // checkmate | captureKing | captureAll | antichess
  royal: 'K', checks: 0, zone: null, zoneName: '', zoneDrawChance: false,
  castling: true, pawnDouble: true, enPassant: true, promoteTo: ['Q', 'R', 'B', 'N'],
  drops: false, atomic: false, forcedCapture: false, stalemate: 'draw', noGivingCheck: false, fifty: true,
};

/** value of a piece (centipawns) for the bot */
export function pieceValue(def, rules) {
  if (def.pawn) return 100;
  const known = { King: 0, Queen: 900, Rook: 500, Bishop: 330, Knight: 310 };
  if (def.img && known[def.name] != null) return def.name === 'King' && rules?.win === 'antichess' ? 250 : known[def.name];
  let v = 0;
  for (const m of def.moves || []) {
    const g = GROUPS[m.g]; if (!g) continue;
    let gv = g.slide ? (m.range ? Math.min(g.max, g.base + g.step * (m.range - 1)) : g.max) : g.base;
    if (m.mode && m.mode !== 'both') gv *= 0.6;
    v += gv;
  }
  return Math.max(60, Math.round(v));
}

/** prepare a variant definition for play (adds compiled move patterns etc.). Safe to call repeatedly. */
export function compile(def) {
  const V = { ...def, rules: { ...DEFAULT_RULES, ...(def.rules || {}) } };
  V.defs = { ...PIECE_LIB, ...(def.custom || {}) };
  V.pat = {}; V.val = {};
  for (const [t, d] of Object.entries(V.defs)) {
    V.pat[t] = (d.moves || []).map(m => ({ vecs: GROUPS[m.g]?.vecs || [], max: GROUPS[m.g]?.slide ? (m.range || 99) : 1, mode: m.mode || 'both' }));
    V.val[t] = pieceValue(d, V.rules);
  }
  V.zoneSet = new Set((V.rules.zone || []).map(s => sqIdx(V, s)));
  return V;
}

export const sqName = (V, i) => FILES[i % V.w] + (Math.floor(i / V.w) + 1);
export const sqIdx = (V, s) => FILES.indexOf(s[0]) + (parseInt(s.slice(1), 10) - 1) * V.w;

/** parse a FEN-like setup (ranks top→bottom, multi-digit empties OK, '~' after a letter = promoted) */
export function parseSetup(V, setup) {
  const b = new Array(V.w * V.h).fill(null);
  const ranks = setup.split(' ')[0].split('/');
  ranks.forEach((row, ri) => {
    const y = V.h - 1 - ri; let x = 0;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (/\d/.test(ch)) { let n = ch; while (/\d/.test(row[i + 1] || '')) n += row[++i]; x += +n; continue; }
      if (x < V.w && y >= 0) b[y * V.w + x] = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase();
      x++;
    }
  });
  return b;
}
export function boardToSetup(V, b) {
  const rows = [];
  for (let y = V.h - 1; y >= 0; y--) {
    let s = '', e = 0;
    for (let x = 0; x < V.w; x++) { const p = b[y * V.w + x]; if (!p) { e++; continue; } if (e) { s += e; e = 0; } s += p[0] === 'w' ? p[1] : p[1].toLowerCase(); }
    if (e) s += e; rows.push(s);
  }
  return rows.join('/');
}

/** random Chess960 back rank */
export function random960() {
  const r = new Array(8).fill(null); const free = () => r.map((v, i) => v ? -1 : i).filter(i => i >= 0);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  r[pick([0, 2, 4, 6])] = 'B'; r[pick([1, 3, 5, 7])] = 'B';
  r[pick(free())] = 'Q'; r[pick(free())] = 'N'; r[pick(free())] = 'N';
  const f = free(); r[f[0]] = 'R'; r[f[1]] = 'K'; r[f[2]] = 'R';
  return r.join('');
}

/** starting position */
export function initial(V) {
  let setup = V.setup;
  if (V.is960) { const br = random960(); setup = `${br.toLowerCase()}/pppppppp/8/8/8/8/PPPPPPPP/${br}`; }
  const board = parseSetup(V, setup);
  const R = V.rules, st = { board, turn: 'w', castle: { w: [], b: [] }, ep: -1, checks: { w: 0, b: 0 }, hands: R.drops ? { w: {}, b: {} } : null, half: 0, ply: 0, royalSides: { w: false, b: false }, setup };
  for (const c of ['w', 'b']) {
    const k = board.indexOf(c + R.royal);
    st.royalSides[c] = k >= 0 && R.win !== 'antichess' && R.win !== 'captureAll';
    if (R.castling && k >= 0) {
      const y = c === 'w' ? 0 : V.h - 1; if (Math.floor(k / V.w) !== y) continue;
      const row = [...Array(V.w).keys()].map(x => y * V.w + x).filter(i => board[i] === c + 'R');
      const left = row.filter(i => i < k), right = row.filter(i => i > k);
      if (left.length) st.castle[c].push(left[0]); if (right.length) st.castle[c].push(right[right.length - 1]);
    }
  }
  return st;
}

// ---------- attacks & checks ----------
function attacksSq(V, b, from, to) {
  const p = b[from]; if (!p) return false; const t = p[1], c = p[0], w = V.w;
  const fx = from % w, fy = (from / w) | 0, tx = to % w, ty = (to / w) | 0, dx = tx - fx, dy = ty - fy;
  if (V.defs[t]?.pawn) return Math.abs(dx) === 1 && dy === (c === 'w' ? 1 : -1);
  for (const P of V.pat[t] || []) {
    if (P.mode === 'move') continue;
    for (const [vx, vy] of P.vecs) {
      let k;
      if (vx === 0) { if (dx !== 0 || dy % vy) continue; k = dy / vy; }
      else if (vy === 0) { if (dy !== 0 || dx % vx) continue; k = dx / vx; }
      else { if (dx % vx || dy % vy || dx / vx !== dy / vy) continue; k = dx / vx; }
      if (k < 1 || k > P.max) continue;
      let clear = true;
      for (let s = 1; s < k; s++) if (b[(fy + vy * s) * w + fx + vx * s]) { clear = false; break; }
      if (clear) return true;
    }
  }
  return false;
}
export function attacked(V, st, sq, by) {
  const b = st.board, royal = V.rules.royal;
  for (let i = 0; i < b.length; i++) {
    const p = b[i]; if (!p || p[0] !== by) continue;
    if (V.rules.atomic && p[1] === royal) continue; // kings can't capture in atomic
    if (attacksSq(V, b, i, sq)) return true;
  }
  return false;
}
const adjacent = (V, a, b) => Math.abs(a % V.w - b % V.w) <= 1 && Math.abs(((a / V.w) | 0) - ((b / V.w) | 0)) <= 1;
export function inCheck(V, st, c) {
  if (!st.royalSides[c]) return false;
  const k = st.board.indexOf(c + V.rules.royal); if (k < 0) return false;
  if (V.rules.atomic) { const ok = st.board.indexOf(opp(c) + V.rules.royal); if (ok >= 0 && adjacent(V, k, ok)) return false; }
  return attacked(V, st, k, opp(c));
}

// ---------- move generation ----------
function pseudo(V, st) {
  const { board: b, turn: c } = st, w = V.w, h = V.h, R = V.rules, out = [];
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
  for (let i = 0; i < b.length; i++) {
    const p = b[i]; if (!p || p[0] !== c) continue; const t = p[1], x = i % w, y = (i / w) | 0;
    if (V.defs[t]?.pawn) {
      const dy = c === 'w' ? 1 : -1, last = c === 'w' ? h - 1 : 0;
      const push = (to, extra = {}) => {
        if (((to / w) | 0) === last) for (const pr of R.promoteTo) out.push({ from: i, to, promo: pr, ...extra });
        else out.push({ from: i, to, ...extra });
      };
      if (inside(x, y + dy) && !b[(y + dy) * w + x]) {
        push((y + dy) * w + x);
        const startRank = c === 'w' ? y <= 1 : y >= h - 2;
        if (R.pawnDouble && startRank && inside(x, y + 2 * dy) && !b[(y + 2 * dy) * w + x]) out.push({ from: i, to: (y + 2 * dy) * w + x, dbl: true });
      }
      for (const dx of [-1, 1]) {
        if (!inside(x + dx, y + dy)) continue; const to = (y + dy) * w + x + dx;
        if (b[to] && b[to][0] !== c) push(to, { cap: true });
        else if (R.enPassant && to === st.ep && !b[to]) out.push({ from: i, to, ep: true, cap: true });
      }
      continue;
    }
    for (const P of V.pat[t] || []) for (const [vx, vy] of P.vecs) {
      for (let s = 1; s <= P.max; s++) {
        const nx = x + vx * s, ny = y + vy * s; if (!inside(nx, ny)) break;
        const to = ny * w + nx, q = b[to];
        if (!q) { if (P.mode !== 'capture') out.push({ from: i, to }); continue; }
        if (q[0] !== c && P.mode !== 'move' && !(R.atomic && t === R.royal)) out.push({ from: i, to, cap: true });
        break;
      }
    }
  }
  // castling (Chess960-style rules work for every setup)
  if (R.castling && st.castle[c].length && st.royalSides[c] !== undefined) {
    const k = b.indexOf(c + R.royal), y = c === 'w' ? 0 : h - 1;
    if (k >= 0 && ((k / w) | 0) === y && !inCheck(V, st, c)) for (const r of st.castle[c]) {
      if (b[r] !== c + 'R') continue;
      const kingSide = r > k, kt = y * w + (kingSide ? w - 2 : 2), rt = y * w + (kingSide ? w - 3 : 3);
      const lo = Math.min(k, r, kt, rt), hi = Math.max(k, r, kt, rt); let ok = true;
      for (let s = lo; s <= hi; s++) if (s !== k && s !== r && b[s]) { ok = false; break; }
      if (ok && st.royalSides[c]) for (let s = Math.min(k, kt); s <= Math.max(k, kt); s++) if (attacked(V, st, s, opp(c))) { ok = false; break; }
      if (ok) out.push({ from: k, to: kt, castle: r });
    }
  }
  // drops
  if (st.hands) for (const [t, n] of Object.entries(st.hands[c])) {
    if (!n) continue;
    for (let i = 0; i < b.length; i++) {
      if (b[i]) continue; const y = (i / w) | 0;
      if (V.defs[t]?.pawn && (y === 0 || y === h - 1)) continue;
      out.push({ from: -1, to: i, drop: t });
    }
  }
  return out;
}

const neighbours = (V, sq) => { const out = [], x = sq % V.w, y = (sq / V.w) | 0; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { if (!dx && !dy) continue; const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < V.w && ny < V.h) out.push(ny * V.w + nx); } return out; };

/** apply a move, returning a new position */
export function make(V, st, m) {
  const R = V.rules, w = V.w, c = st.turn, o = opp(c);
  const b = st.board.slice();
  const ns = { board: b, turn: o, castle: { w: st.castle.w.slice(), b: st.castle.b.slice() }, ep: -1, checks: { ...st.checks }, hands: st.hands ? { w: { ...st.hands.w }, b: { ...st.hands.b } } : null, half: st.half + 1, ply: st.ply + 1, royalSides: st.royalSides, setup: st.setup };
  if (m.drop) { b[m.to] = c + m.drop; ns.hands[c][m.drop]--; if (V.defs[m.drop]?.pawn) ns.half = 0; }
  else if (m.castle != null) {
    const k = m.from, r = m.castle, y = (k / w) | 0, kingSide = r > k;
    const kp = b[k], rp = b[r]; b[k] = null; b[r] = null;
    b[m.to] = kp; b[y * w + (kingSide ? w - 3 : 3)] = rp; ns.castle[c] = [];
  } else {
    const pc = b[m.from], t = pc[1];
    let capSq = m.to, cap = b[m.to];
    if (m.ep) { capSq = m.to + (c === 'w' ? -w : w); cap = b[capSq]; b[capSq] = null; }
    b[m.from] = null;
    b[m.to] = m.promo ? c + m.promo + (R.drops ? '~' : '') : pc;
    if (cap) {
      ns.half = 0;
      if (ns.hands) { const ct = cap.length > 2 ? 'P' : cap[1]; ns.hands[c][ct] = (ns.hands[c][ct] || 0) + 1; }
      if (R.atomic) { b[m.to] = null; for (const n of neighbours(V, m.to)) if (b[n] && !V.defs[b[n][1]]?.pawn) b[n] = null; }
    }
    if (V.defs[t]?.pawn) { ns.half = 0; if (m.dbl) ns.ep = (m.from + m.to) / 2; }
    if (t === R.royal) ns.castle[c] = [];
    for (const s of ['w', 'b']) ns.castle[s] = ns.castle[s].filter(r => r !== m.from && r !== m.to && r !== capSq && b[r] === s + 'R');
  }
  if (R.checks && inCheck(V, ns, o)) ns.checks[c]++;
  return ns;
}

/** all legal moves for the side to move */
export function legalMoves(V, st) {
  const R = V.rules, c = st.turn, o = opp(c);
  let moves = pseudo(V, st).filter(m => {
    const ns = make(V, st, m);
    if (R.atomic) {
      if (st.royalSides[c] && ns.board.indexOf(c + R.royal) < 0) return false;
      if (st.royalSides[o] && ns.board.indexOf(o + R.royal) < 0) return true;
    }
    if (st.royalSides[c] && R.win === 'checkmate' && inCheck(V, ns, c)) return false;
    if (R.noGivingCheck && inCheck(V, { ...ns, royalSides: { w: true, b: true } }, o)) return false;
    return true;
  });
  if (R.forcedCapture && moves.some(m => m.cap)) moves = moves.filter(m => m.cap);
  return moves;
}

/** game result: null while the game goes on, else { winner: 'w'|'b'|null, reason } */
export function result(V, st, moves = legalMoves(V, st)) {
  const R = V.rules, c = st.turn, o = opp(c), b = st.board;
  const cnt = { w: 0, b: 0 }, roy = { w: -1, b: -1 }; let nonRoyal = 0;
  for (let i = 0; i < b.length; i++) { const p = b[i]; if (!p) continue; cnt[p[0]]++; if (p[1] === R.royal) roy[p[0]] = i; else nonRoyal++; }
  const handN = s => st.hands ? Object.values(st.hands[s]).reduce((a, n) => a + n, 0) : 0;
  if (R.win === 'antichess') {
    if (cnt[c] === 0) return { winner: c, reason: 'lost all their pieces' };
    if (cnt[o] === 0) return { winner: o, reason: 'lost all their pieces' };
    if (!moves.length) return { winner: c, reason: 'has no moves left' };
  }
  if (R.checks && st.checks[o] >= R.checks) return { winner: o, reason: `gave ${R.checks} checks` };
  if (R.checks && st.checks[c] >= R.checks) return { winner: c, reason: `gave ${R.checks} checks` };
  for (const s of [o, c]) if (st.royalSides[s] && roy[s] < 0) return { winner: opp(s), reason: R.atomic ? 'blew up the king' : 'captured the king' };
  if (R.win !== 'antichess') for (const s of [c, o]) if (cnt[s] === 0 && !handN(s)) return { winner: opp(s), reason: 'captured every piece' };
  if (V.zoneSet.size) {
    const zw = roy.w >= 0 && V.zoneSet.has(roy.w), zb = roy.b >= 0 && V.zoneSet.has(roy.b);
    if (zw && zb) return { winner: null, reason: 'both kings reached the goal' };
    if (zw || zb) {
      const s = zw ? 'w' : 'b';
      const chance = R.zoneDrawChance && s === 'w' && c === 'b' && moves.some(m => m.from === roy.b && V.zoneSet.has(m.to));
      if (!chance) return { winner: s, reason: R.zoneName || 'reached the goal' };
    }
  }
  if (!moves.length) {
    if (inCheck(V, st, c)) return { winner: o, reason: 'checkmate' };
    if (R.stalemate === 'draw') return { winner: null, reason: 'stalemate' };
    return { winner: R.stalemate === 'win' ? c : o, reason: 'stalemate' };
  }
  if (R.fifty && st.half >= 100) return { winner: null, reason: '50-move rule' };
  if (!nonRoyal && !handN('w') && !handN('b') && R.win === 'checkmate' && !V.zoneSet.size && !R.checks) return { winner: null, reason: 'insufficient material' };
  return null;
}

/** human-readable move text */
export function moveText(V, st, m, moves) {
  if (m.drop) return m.drop + '@' + sqName(V, m.to);
  if (m.castle != null) return m.castle > m.from ? 'O-O' : 'O-O-O';
  const p = st.board[m.from], t = p[1], to = sqName(V, m.to);
  if (V.defs[t]?.pawn) return (m.cap ? sqName(V, m.from)[0] + 'x' : '') + to + (m.promo ? '=' + m.promo : '');
  let dis = '';
  const others = (moves || []).filter(x => x.to === m.to && x.from !== m.from && x.from >= 0 && st.board[x.from] === p);
  if (others.length) { const f = sqName(V, m.from); dis = others.some(x => sqName(V, x.from)[0] === f[0]) ? f : f[0]; }
  return t + dis + (m.cap ? 'x' : '') + to;
}
export function positionKey(st) {
  return st.board.map(p => p || '.').join('') + st.turn + JSON.stringify(st.hands || '') + st.castle.w.join() + '|' + st.castle.b.join() + st.ep;
}
