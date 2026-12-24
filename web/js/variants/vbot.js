// Variant bot: alpha-beta search with iterative deepening that understands any rules the engine supports.
import { compile, legalMoves, make, result, inCheck } from './vengine.js';

const MATE = 100000;
export const LEVELS = {
  easy: { label: 'Easy', time: 250, depth: 1, noise: 180, blunder: 0.2 },
  medium: { label: 'Medium', time: 900, depth: 3, noise: 40, blunder: 0.05 },
  hard: { label: 'Hard', time: 2500, depth: 12, noise: 0, blunder: 0 },
};

function evaluate(V, st) {
  const R = V.rules, b = st.board, w = V.w, h = V.h; let s = 0;
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  for (let i = 0; i < b.length; i++) {
    const p = b[i]; if (!p) continue;
    const t = p[1], sign = p[0] === 'w' ? 1 : -1, x = i % w, y = (i / w) | 0;
    let v = V.val[t] || 0;
    const centre = -(Math.abs(x - cx) + Math.abs(y - cy));
    if (V.defs[t]?.pawn) { const adv = p[0] === 'w' ? y : h - 1 - y; v += adv * adv * 2.5 + (Math.abs(x - cx) < 1.5 ? 6 : 0); }
    else if (t === R.royal && st.royalSides[p[0]]) {
      if (V.zoneSet.size) { let best = 99; for (const z of V.zoneSet) best = Math.min(best, Math.max(Math.abs(z % w - x), Math.abs(((z / w) | 0) - y))); v += (8 - best) * (R.zoneDrawChance ? 70 : 45); }
      else v += centre * -2 * (st.ply < 40 ? 1 : -1) - (st.ply < 40 ? 0 : 0);
    } else v += centre * 4;
    s += sign * v;
  }
  if (st.hands) for (const c of ['w', 'b']) for (const [t, n] of Object.entries(st.hands[c])) s += (c === 'w' ? 1 : -1) * n * (V.val[t] || 0) * 1.1;
  if (R.checks) s += (CHK[st.checks.w] || 0) - (CHK[st.checks.b] || 0);
  if (R.win === 'antichess') s = -s;
  return st.turn === 'w' ? s : -s;
}
const CHK = [0, 250, 700, 0];

function order(V, st, moves, first) {
  const b = st.board, score = m => {
    if (first && m.from === first.from && m.to === first.to && m.promo === first.promo && m.drop === first.drop) return 1e9;
    let s = 0;
    if (m.cap) s += 10 * (V.val[b[m.to]?.[1]] || 100) - (V.val[b[m.from]?.[1]] || 0) / 10 + 1000;
    if (m.promo) s += V.val[m.promo] || 0;
    return s;
  };
  return moves.map(m => [score(m), m]).sort((a, c) => c[0] - a[0]).map(x => x[1]);
}

export function think(def, st, levelId = 'medium') {
  const V = compile(def), L = LEVELS[levelId] || LEVELS.medium;
  const t0 = Date.now(); let nodes = 0, stop = false;
  const timeUp = () => { if ((++nodes & 1023) === 0 && Date.now() - t0 > L.time) stop = true; return stop; };

  function quiesce(s, alpha, beta, qd) {
    const moves = legalMoves(V, s); const r = result(V, s, moves);
    if (r) return r.winner == null ? 0 : r.winner === s.turn ? MATE - s.ply : -MATE + s.ply;
    const stand = evaluate(V, s);
    if (qd <= 0) return stand;
    if (stand >= beta) return stand; if (stand > alpha) alpha = stand;
    for (const m of order(V, s, moves.filter(m => m.cap || m.promo))) {
      if (timeUp()) break;
      const v = -quiesce(make(V, s, m), -beta, -alpha, qd - 1);
      if (v >= beta) return v; if (v > alpha) alpha = v;
    }
    return alpha;
  }
  function search(s, depth, alpha, beta) {
    const moves = legalMoves(V, s); const r = result(V, s, moves);
    if (r) return r.winner == null ? 0 : r.winner === s.turn ? MATE - s.ply : -MATE + s.ply;
    if (depth <= 0) return quiesce(s, alpha, beta, 4);
    let best = -Infinity;
    for (const m of order(V, s, moves)) {
      const ns = make(V, s, m);
      const ext = depth === 1 && inCheck(V, ns, ns.turn) ? 1 : 0;
      const v = -search(ns, depth - 1 + ext, -beta, -alpha);
      if (stop) return best === -Infinity ? 0 : best;
      if (v > best) best = v; if (v > alpha) alpha = v; if (alpha >= beta) break;
      timeUp();
    }
    return best;
  }

  const root = legalMoves(V, st); if (!root.length) return null;
  if (root.length === 1) return { move: root[0], score: 0, depth: 0 };
  let ranked = root.map(m => ({ m, v: 0 })), bestMove = null, depthDone = 0;
  for (let d = 1; d <= L.depth; d++) {
    const cur = [];
    let alpha = -Infinity;
    for (const { m } of ranked) {
      const v = -search(make(V, st, m), d - 1, -Infinity, L.noise ? Infinity : -alpha);
      if (stop) break;
      cur.push({ m, v }); if (v > alpha) alpha = v;
    }
    if (stop && cur.length < ranked.length) { if (cur.length && cur.sort((a, b) => b.v - a.v)[0].v > (ranked[0]?.v ?? -Infinity)) ranked = [...cur, ...ranked.filter(x => !cur.includes(x))]; break; }
    ranked = cur.sort((a, b) => b.v - a.v); depthDone = d;
    if (Math.abs(ranked[0].v) > MATE - 1000) break;
    if (Date.now() - t0 > L.time * 0.5) break;
  }
  ranked.sort((a, b) => b.v - a.v);
  bestMove = ranked[0];
  if (L.noise) {
    const pool = ranked.filter(x => x.v >= ranked[0].v - L.noise && Math.abs(x.v) < MATE - 1000 || x === ranked[0]);
    bestMove = Math.random() < L.blunder ? ranked[Math.floor(Math.random() * Math.min(ranked.length, 6))] : pool[Math.floor(Math.random() * pool.length)];
    if (ranked[0].v > MATE - 1000) bestMove = ranked[0]; // never miss a mate-in-few
  }
  return { move: bestMove.m, score: bestMove.v, depth: depthDone, nodes };
}
