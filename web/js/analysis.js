// Chess knowledge: evaluation math, move classification, accuracy, plain-language move explanations, opening names.
import { Chess } from './vendor/chess.js';

export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

// ---------- scores ----------
/** numeric cp for sorting from a {cp, mate} pair (side-relative or white-relative alike) */
export function toCp(cp, mate) { if (mate != null) return mate > 0 ? 100000 - mate * 100 : mate < 0 ? -100000 - mate * 100 : -100000; return cp ?? 0; }
export const lineCp = l => toCp(l.cp, l.mate);
export const lineWcp = l => toCp(l.wcp, l.wmate);
export function winPct(cp) { cp = Math.max(-1500, Math.min(1500, cp)); return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1); }
export function evalText(cp, mate) {
  if (mate != null) return mate === 0 ? '#' : (mate > 0 ? 'M' : '-M') + Math.abs(mate);
  if (cp == null) return '0.0';
  const v = cp / 100; return (v > 0 ? '+' : '') + v.toFixed(Math.abs(v) >= 10 ? 0 : 1);
}
export function moveAccuracy(winBefore, winAfter) { const d = Math.max(0, winBefore - winAfter); return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * d) - 3.1669)); }
export function gameAccuracy(list) {
  if (!list.length) return null;
  const mean = list.reduce((a, b) => a + b, 0) / list.length;
  const harm = list.length / list.reduce((a, b) => a + 1 / Math.max(b, 5), 0);
  return (mean + harm) / 2;
}
/** rough "played like" rating from accuracy, for fun feedback */
export function accuracyToRating(acc) { if (acc == null) return null; return Math.round(Math.max(100, Math.min(3200, 3200 / (1 + Math.exp(-(acc - 82) / 7.5)) + 200)) / 50) * 50; }

// ---------- classification ----------
// Our own look for move labels: standard annotation symbols (!!, !, !?, ?!, ?, ??, □) and this app's colour set.
export const CLASS = {
  brilliant: { label: 'Brilliant', icon: '!!', color: '#a35cf0', desc: 'A strong sacrifice that works.' },
  great: { label: 'Great', icon: '!', color: '#3b7cf0', desc: 'The only good move here.' },
  best: { label: 'Best', icon: '◆', color: '#14a37f', desc: 'The engine\'s top choice.' },
  excellent: { label: 'Excellent', icon: '◇', color: '#3fb58f', desc: 'Almost as good as the best move.' },
  good: { label: 'Good', icon: '○', color: '#7d9c8f', desc: 'A solid move.' },
  book: { label: 'Book', icon: '≡', color: '#7c8aa5', desc: 'A known opening move.' },
  forced: { label: 'Forced', icon: '□', color: '#8e959b', desc: 'The only legal move.' },
  inaccuracy: { label: 'Inaccuracy', icon: '?!', color: '#d9a21b', desc: 'A slightly weaker move.' },
  mistake: { label: 'Mistake', icon: '?', color: '#ef7b2d', desc: 'A move that gives away part of your advantage.' },
  miss: { label: 'Miss', icon: '⊘', color: '#e0567f', desc: 'Missed a chance to punish your opponent.' },
  blunder: { label: 'Blunder', icon: '??', color: '#d42f3c', desc: 'A serious error.' },
};
export const CLASS_ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];

/**
 * classify a played move.
 * bestBefore: engine lines for the position before (side-relative to mover), playedAfterCp: mover-relative cp after the move,
 * fenBefore, uci, prevClass (opponent's previous move class), isBook
 */
export function classify({ fenBefore, uci, lines, playedCp, prevClass, isBook }) {
  const c = new Chess(fenBefore); const legal = c.moves().length;
  if (legal === 1) return 'forced';
  if (isBook) return 'book';
  const best = lines[0]; if (!best) return 'good';
  const bestCp = lineCp(best);
  const wb = winPct(bestCp), wa = winPct(playedCp); const drop = wb - wa;
  const isBest = best.pv[0] === uci || drop <= 0.5;
  if (isBest) {
    const second = lines[1];
    if (sacrifice(fenBefore, uci) && wa >= 45 && wb < 97 && drop <= 2) return 'brilliant';
    if (second && wb - winPct(lineCp(second)) >= 18 && wb >= 40 && wb <= 97 && (prevClass === 'mistake' || prevClass === 'blunder' || prevClass === 'inaccuracy' || wb - winPct(lineCp(second)) >= 25)) return 'great';
    return 'best';
  }
  if ((prevClass === 'blunder' || prevClass === 'mistake') && drop >= 10 && wb >= 65) return 'miss';
  if (drop < 2) return 'excellent';
  if (drop < 5) return 'good';
  if (drop < 10) return 'inaccuracy';
  if (drop < 20) return 'mistake';
  return 'blunder';
}

// ---------- tactical heuristics ----------
export function sqOf(uci) { return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }; }
export function tryMove(chess, uci) { try { return chess.move(sqOf(uci)); } catch { return null; } }
export function uciToSan(fen, uci) { const c = new Chess(fen); const m = tryMove(c, uci); return m ? m.san : uci; }
export function pvToSan(fen, pv, max = 10) { const c = new Chess(fen); const out = []; for (const u of pv.slice(0, max)) { const m = tryMove(c, u); if (!m) break; out.push(m.san); } return out; }

/** cheapest attacker value of `color` on `sq`, or null */
function minAttacker(chess, sq, color) { const a = chess.attackers(sq, color); if (!a.length) return null; return Math.min(...a.map(s => VAL[chess.get(s).type] || 100)); }
/** is the piece on sq (belonging to its owner) en prise: attacked and undefended, or attacked by something cheaper */
export function enPrise(chess, sq) {
  const p = chess.get(sq); if (!p || p.type === 'k') return false;
  const opp = p.color === 'w' ? 'b' : 'w';
  const att = minAttacker(chess, sq, opp); if (att == null) return false;
  const def = chess.attackers(sq, p.color).length;
  return !def || att < VAL[p.type];
}
/** did the move give up material that the opponent can grab (piece moved to/left en prise, worth ≥ 2 more than captured) */
export function sacrifice(fen, uci) {
  const c = new Chess(fen); const m = tryMove(c, uci); if (!m) return false;
  const gained = m.captured ? VAL[m.captured] : 0;
  const moved = c.get(m.to);
  if (moved && moved.type !== 'p' && moved.type !== 'k' && enPrise(c, m.to) && VAL[moved.type] - gained >= 2) return true;
  return false;
}

/**
 * Explain a candidate move in plain words. Returns array of short reasons.
 * line: engine line for this move (side-relative), bestLine: top engine line.
 */
export function explainMove(fen, uci, line, bestLine) {
  const c = new Chess(fen); const me = c.turn(); const opp = me === 'w' ? 'b' : 'w';
  const before = new Chess(fen);
  const m = tryMove(c, uci); if (!m) return [];
  const R = [];
  const cpv = line ? lineCp(line) : null, bestCp = bestLine ? lineCp(bestLine) : null;
  if (c.isCheckmate()) return ['Checkmate!'];
  if (line?.mate > 0) R.push(`Forces mate in ${line.mate}`);
  if (line?.mate < 0) R.push(`Allows a forced mate in ${-line.mate}`);
  if (bestLine?.mate > 0 && !(line?.mate > 0)) R.push(`Misses a forced mate in ${bestLine.mate}`);
  if (m.flags.includes('k') || m.flags.includes('q')) R.push('Castles to safety and connects the rooks');
  if (m.promotion) R.push(`Promotes to a ${NAME[m.promotion]}`);
  if (m.captured) {
    const wasHanging = enPrise(before, m.to) || !before.attackers(m.to, opp).length;
    R.push(wasHanging ? `Wins the undefended ${NAME[m.captured]} on ${m.to}` : `Captures the ${NAME[m.captured]} on ${m.to}`);
  }
  if (c.inCheck() && !line?.mate) R.push('Gives check');
  // forks / threats created by the moved piece
  const targets = [];
  const pieceHere = c.get(m.to);
  if (pieceHere) {
    // squares attacked by the moved piece: use a copy with the turn flipped to enumerate its captures
    const t = new Chess(c.fen().replace(/ [wb] /, ` ${me} `).replace(/ [a-h][36] /, ' - '));
    try {
      const caps = t.moves({ square: m.to, verbose: true }).filter(x => x.captured);
      for (const x of caps) if (x.captured === 'k' || VAL[x.captured] > VAL[pieceHere.type] || !c.attackers(x.to, opp).length) targets.push(x);
    } catch {}
    if (c.inCheck()) targets.push({ captured: 'k', to: '' });
    const uniq = [...new Map(targets.map(x => [x.captured === 'k' ? 'k' : x.to, x])).values()].sort((a, b) => (b.captured === 'k') - (a.captured === 'k') || VAL[b.captured] - VAL[a.captured]);
    if (uniq.length >= 2) R.push(`Forks ${uniq.map(x => 'the ' + NAME[x.captured]).slice(0, 3).join(' and ')}`);
    else if (uniq.length === 1 && uniq[0].captured !== 'k' && !m.captured) R.push(`Attacks the ${NAME[uniq[0].captured]} on ${uniq[0].to}`);
  }
  // hanging pieces after the move
  if (pieceHere && pieceHere.type !== 'k' && enPrise(c, m.to) && !(line?.mate > 0)) {
    const gain = m.captured ? VAL[m.captured] : 0;
    if (VAL[pieceHere.type] - gain >= 2) R.push((cpv != null && bestCp != null && cpv >= bestCp - 50) ? `Sacrifices the ${NAME[pieceHere.type]} for a strong follow-up` : `Leaves the ${NAME[pieceHere.type]} on ${m.to} hanging`);
  }
  for (const row of c.board()) for (const p of row) {
    if (!p || p.color !== me || p.type === 'k' || p.square === m.to) continue;
    if (enPrise(c, p.square) && !enPrise(before, p.square)) R.push(`Leaves the ${NAME[p.type]} on ${p.square} undefended`);
  }
  // rescue: a piece of mine was en prise before and is no longer
  for (const row of before.board()) for (const p of row) {
    if (!p || p.color !== me || p.type === 'k') continue;
    if (enPrise(before, p.square) && VAL[p.type] >= 3) {
      if (p.square === m.from && !enPrise(c, m.to)) R.push(`Saves the attacked ${NAME[p.type]}`);
      else if (p.square !== m.from && c.get(p.square)?.type === p.type && !enPrise(c, p.square)) R.push(`Defends the ${NAME[p.type]} on ${p.square}`);
      else if (p.square !== m.from && enPrise(c, p.square) && !m.captured) R.push(`Ignores the threat to your ${NAME[p.type]} on ${p.square}`);
    }
  }
  // opponent's best reply from the PV
  if (line && line.pv.length > 1 && !(line.mate > 0)) {
    const r = tryMove(c, line.pv[1]);
    if (r && r.captured && VAL[r.captured] >= 3 && cpv != null && bestCp != null && bestCp - cpv >= 150) R.push(`Opponent can reply ${r.san}, winning your ${NAME[r.captured]}`);
    else if (r && cpv != null && bestCp != null && bestCp - cpv >= 200 && !R.length) R.push(`After ${r.san} your position gets much worse`);
  }
  // opening principles
  const ply = (+fen.split(' ')[5] - 1) * 2 + (me === 'b' ? 1 : 0);
  if (ply < 20) {
    const backRank = me === 'w' ? '1' : '8';
    if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === backRank) R.push(`Develops the ${NAME[m.piece]}`);
    if (m.piece === 'p' && ['d4', 'e4', 'd5', 'e5', 'c4', 'c5'].includes(m.to)) R.push('Fights for the center');
    if (m.piece === 'q' && ply < 10 && !m.captured) R.push('Brings the queen out early (it can be chased)');
    if (m.piece === 'k' && !m.flags.includes('k') && !m.flags.includes('q') && /[KQkq]/.test(fen.split(' ')[2]) && fen.split(' ')[2].split('').some(ch => (me === 'w') === (ch === ch.toUpperCase()))) R.push('Moves the king and gives up castling');
    if ((m.piece === 'r') && ply < 14 && !m.captured) R.push('Moves a rook before castling');
  }
  if (m.piece === 'p' && !m.captured && !R.length) {
    if ((me === 'w' && +m.to[1] >= 6) || (me === 'b' && +m.to[1] <= 3)) R.push('Pushes the pawn toward promotion');
  }
  if (!R.length) {
    if (cpv != null && bestCp != null) {
      const d = winPct(bestCp) - winPct(cpv);
      R.push(d < 2 ? 'Keeps the position under control' : d < 8 ? 'Playable, but a bit passive' : 'Lets your advantage slip');
    } else R.push('Improves the position');
  }
  return [...new Set(R)].slice(0, 3);
}

// ---------- openings ----------
let OPEN = null;
export async function loadOpenings() {
  if (OPEN) return OPEN;
  try { const m = await import('./data/openings.js'); OPEN = m.OPENINGS.map(o => ({ ...o, list: o.moves.trim().split(/\s+/) })).sort((a, b) => b.list.length - a.list.length); }
  catch { OPEN = []; }
  return OPEN;
}
/** longest named opening matching the SAN history; returns {eco,name,idea,length} */
export function openingFor(sans) {
  if (!OPEN) return null;
  for (const o of OPEN) { if (o.list.length <= sans.length && o.list.every((s, i) => s === sans[i])) return o; }
  return null;
}
export function isBookMove(sans, idx) { // is sans[idx] still inside some named line
  if (!OPEN) return false;
  const pre = sans.slice(0, idx + 1);
  return OPEN.some(o => o.list.length >= pre.length && pre.every((s, i) => o.list[i] === s));
}
export function phaseOf(fen) {
  const b = fen.split(' ')[0]; const minors = (b.match(/[nbrqNBRQ]/g) || []).length; const ply = (+fen.split(' ')[5] - 1) * 2;
  if (ply < 20 && minors >= 12) return 'Opening'; if (minors <= 6) return 'Endgame'; return 'Middlegame';
}

// ---------- position summary ("what's going on here?") ----------
const PNAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
export function positionSummary(fen) {
  const c = new Chess(fen); const out = []; const side = { w: 'White', b: 'Black' };
  const pcs = { w: [], b: [] }; for (const row of c.board()) for (const p of row) if (p) pcs[p.color].push(p);
  const mat = col => pcs[col].reduce((a, p) => a + VAL[p.type], 0);
  const d = mat('w') - mat('b');
  if (d === 0) out.push({ icon: '⚖️', text: 'Material is equal.' });
  else { const up = d > 0 ? 'w' : 'b'; const n = Math.abs(d); out.push({ icon: '⚖️', text: `${side[up]} is up ${n === 1 ? 'a pawn' : n === 3 ? 'a minor piece (or 3 pawns)' : n === 5 ? 'the exchange plus a pawn / a rook' : n + ' points of material'} (+${n}).` }); }
  // loose pieces
  for (const col of ['w', 'b']) {
    const loose = pcs[col].filter(p => p.type !== 'k' && enPrise(c, p.square));
    if (loose.length) out.push({ icon: '⚠️', text: `${side[col]}'s ${loose.map(p => PNAME[p.type] + ' on ' + p.square).join(', ')} ${loose.length > 1 ? 'are' : 'is'} loose (attacked and not safely defended).`, concept: 'hanging' });
  }
  if (c.inCheck()) out.push({ icon: '👑', text: `${side[c.turn()]} is in check and must deal with it first.` });
  // king safety
  const ply = (+fen.split(' ')[5] - 1) * 2;
  const queens = pcs.w.some(p => p.type === 'q') || pcs.b.some(p => p.type === 'q');
  for (const col of ['w', 'b']) {
    const k = pcs[col].find(p => p.type === 'k'); if (!k) continue;
    const home = col === 'w' ? '1' : '8';
    if (queens && ply >= 16 && k.square[1] === home && 'def'.includes(k.square[0])) out.push({ icon: '🏰', text: `${side[col]}'s king is still in the center — castling would make it safer.`, concept: 'king' });
    else if (k.square[1] === home && 'gcb'.includes(k.square[0])) {
      const shield = ['f', 'g', 'h', 'a', 'b', 'c'].filter(f => (k.square[0] === 'g' ? 'fgh' : 'abc').includes(f));
      const pawnRank = col === 'w' ? ['2', '3'] : ['7', '6'];
      const missing = shield.filter(f => !pcs[col].some(p => p.type === 'p' && p.square[0] === f && pawnRank.includes(p.square[1])));
      if (missing.length >= 2 && queens) out.push({ icon: '🏰', text: `${side[col]}'s king shelter has holes (${missing.join(', ')}-file pawns moved or gone).`, concept: 'king' });
    }
  }
  // development (opening)
  if (ply < 24) for (const col of ['w', 'b']) {
    const home = col === 'w' ? '1' : '8';
    const undeveloped = pcs[col].filter(p => (p.type === 'n' || p.type === 'b') && p.square[1] === home).length;
    if (undeveloped >= 2) out.push({ icon: '🐴', text: `${side[col]} still has ${undeveloped} minor pieces at home — developing them is a priority.`, concept: 'development' });
  }
  // pawn structure
  for (const col of ['w', 'b']) {
    const pawns = pcs[col].filter(p => p.type === 'p'); const files = pawns.map(p => p.square[0]);
    const doubled = [...new Set(files.filter((f, i) => files.indexOf(f) !== i))];
    const isolated = [...new Set(files)].filter(f => { const i = 'abcdefgh'.indexOf(f); return !files.includes('abcdefgh'[i - 1]) && !files.includes('abcdefgh'[i + 1]); });
    const opp = pcs[col === 'w' ? 'b' : 'w'].filter(p => p.type === 'p');
    const passed = pawns.filter(p => { const f = 'abcdefgh'.indexOf(p.square[0]), r = +p.square[1]; return !opp.some(o => Math.abs('abcdefgh'.indexOf(o.square[0]) - f) <= 1 && (col === 'w' ? +o.square[1] > r : +o.square[1] < r)); });
    if (passed.length) out.push({ icon: '🏃', text: `${side[col]} has a passed pawn on ${passed.map(p => p.square).join(', ')} — no enemy pawn can stop it.`, concept: 'passed' });
    if (doubled.length) out.push({ icon: '🧱', text: `${side[col]} has doubled pawns on the ${doubled.join(', ')}-file.`, concept: 'structure' });
    if (isolated.length && ply > 10) out.push({ icon: '🏝️', text: `${side[col]} has an isolated pawn on the ${isolated.join(', ')}-file.`, concept: 'structure' });
  }
  // forcing moves available
  const mv = c.moves({ verbose: true }); const checks = mv.filter(m => m.san.includes('+') || m.san.includes('#')).length, caps = mv.filter(m => m.captured).length;
  out.push({ icon: '🔎', text: `${side[c.turn()]} to move: ${mv.length} legal moves, ${checks} check${checks === 1 ? '' : 's'} and ${caps} capture${caps === 1 ? '' : 's'}. Always look at forcing moves first.`, concept: 'calculation' });
  return out;
}

// ---------- concepts: link explanations to lessons and puzzle themes ----------
export const CONCEPTS = {
  mate: { label: 'Checkmate patterns', theme: 'mateIn2', match: /mate/i, lesson: /mate|checkmate/i, tip: 'When the enemy king has few escape squares, look for checks that take the rest away.' },
  fork: { label: 'Forks', theme: 'fork', match: /fork/i, lesson: /fork/i, tip: 'A fork attacks two things at once — the opponent can only save one.' },
  hanging: { label: 'Loose pieces', theme: 'hangingPiece', match: /undefended|hanging|loose|winning your|wins the/i, lesson: /blunder|hanging|loose|calculation|check/i, tip: 'Before every move ask: what is attacked, and what is undefended? Loose pieces drop off.' },
  sacrifice: { label: 'Sacrifices', theme: 'sacrifice', match: /sacrific/i, lesson: /sacrific|deflect|decoy/i, tip: 'Giving material is fine when you get more back — check the follow-up carefully.' },
  promotion: { label: 'Pawn promotion', theme: 'promotion', match: /promot/i, lesson: /promot|pawn/i, tip: 'Passed pawns must be pushed — and blockaded when they are the opponent\'s.' },
  development: { label: 'Development', theme: null, match: /develop|queen out early|rook before castling/i, lesson: /develop|opening principles|principle/i, tip: 'In the opening: knights and bishops out, castle, connect rooks — then attack.' },
  center: { label: 'Center control', theme: null, match: /center/i, lesson: /center/i, tip: 'Pieces in the center control more squares and reach both wings quickly.' },
  king: { label: 'King safety', theme: null, match: /castl|king/i, lesson: /castl|king safety|attack/i, tip: 'An unsafe king makes every tactic stronger — castle early and keep the pawn shield.' },
  threat: { label: 'Threats', theme: null, match: /threat|ignores|attacks the/i, lesson: /threat|calculation|candidate/i, tip: 'After each opponent move ask: what does it threaten?' },
  passed: { label: 'Passed pawns', theme: 'endgame', match: /passed/i, lesson: /passed|outside|endgame/i, tip: 'A passed pawn is a long-term trump; in endgames it often decides the game.' },
  structure: { label: 'Pawn structure', theme: null, match: /isolated|doubled/i, lesson: /structure|pawn/i, tip: 'Pawn weaknesses are permanent; pieces can move, pawns can\'t go back.' },
  calculation: { label: 'Calculation', theme: null, match: /calcul/i, lesson: /calculat|candidate|checks/i, tip: 'Checks, captures, threats — in that order.' },
};
export function conceptOf(reasons = []) {
  const text = reasons.join(' ');
  for (const k of ['mate', 'fork', 'sacrifice', 'promotion', 'hanging', 'threat', 'king', 'development', 'center']) if (CONCEPTS[k].match.test(text)) return k;
  return null;
}
