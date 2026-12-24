// Generated course libraries:
//  • Pattern Library: one lesson per tactical/endgame theme for each level, built from real Lichess puzzles (CC0)
//  • Opening Library: a guided walkthrough + memory drill for every named opening in data/openings.js
import { Chess } from '../vendor/chess.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const THEME_INFO = {
  fork: ['Forks', 'One piece attacks two (or more) things at once. The opponent can only save one. Knights are the classic forkers, but queens, pawns and even kings fork too. Look for squares where your piece would hit two undefended pieces, or the king and a piece.'],
  pin: ['Pins', 'A piece can\'t move because a more valuable piece (often the king) stands behind it on the same line. Pinned pieces are weak: attack them again, or use the fact that they can\'t really defend.'],
  skewer: ['Skewers', 'Like a pin in reverse: you attack a valuable piece, it has to move, and the piece behind it falls. Rooks, bishops and queens skewer along lines.'],
  discoveredAttack: ['Discovered attacks', 'Move one piece out of the way to uncover an attack by the piece behind it. The piece that moves can make its own threat at the same time — two threats in one move.'],
  doubleCheck: ['Double check', 'Two pieces give check at once. The king MUST move — blocking or capturing can\'t stop both. Double checks are often the start of a mating net.'],
  hangingPiece: ['Hanging pieces', 'A piece that is attacked and not defended is "hanging". Before every move, ask: what did my opponent just leave undefended, and what did I leave undefended?'],
  trappedPiece: ['Trapped pieces', 'A piece with no safe squares can be won. Bishops and knights that wander deep into enemy territory are common victims.'],
  sacrifice: ['Sacrifices', 'Give up material on purpose to get something bigger: a mating attack, a winning endgame or more material back. Calculate the forcing moves first.'],
  deflection: ['Deflection', 'Force a defender away from the square or piece it guards — usually with a capture or check it must answer — then take what it was protecting.'],
  attraction: ['Attraction (decoy)', 'Lure an enemy piece (often the king) to a bad square with a sacrifice, then strike with a fork, mate or skewer.'],
  capturingDefender: ['Remove the defender', 'If one piece holds the enemy position together, capture it (even at a cost) and what it defended collapses.'],
  clearance: ['Clearance', 'Get your own piece out of the way — often with tempo — so another piece can use that square or line.'],
  interference: ['Interference', 'Put a piece between an enemy piece and what it defends, cutting the line of defence.'],
  intermezzo: ['In-between moves (zwischenzug)', 'Before the "obvious" recapture, play a stronger forcing move first — a check, capture or threat that changes the position in your favour.'],
  xRayAttack: ['X-ray attacks', 'A piece attacks or defends "through" another piece on the same line. When the front piece moves or is taken, the x-ray comes alive.'],
  quietMove: ['Quiet moves', 'Not every winning move is a check or capture. Sometimes a calm move sets up an unstoppable threat. When forcing moves fail, look for the quiet killer.'],
  defensiveMove: ['Defensive moves', 'The only move that holds: find the defence that stops every threat. Ask what your opponent wants to do and stop it first.'],
  zugzwang: ['Zugzwang', 'Your opponent would be fine if they could pass — but they must move, and every move makes things worse. Common in king-and-pawn endgames.'],
  advancedPawn: ['Advanced pawns', 'A pawn on the 6th or 7th rank is a monster. Find the way to promote it — or to use the threat of promotion to win something else.'],
  promotion: ['Promotion', 'Push the pawn to the last rank and make a queen (or something else). Clear the path, deflect the blocker, or promote with check.'],
  underPromotion: ['Under-promotion', 'Sometimes a knight, rook or bishop is better than a queen: to give check, avoid stalemate, or win with a fork.'],
  enPassant: ['En passant', 'The special pawn capture: right after an enemy pawn jumps two squares past yours, you may capture it as if it had moved one.'],
  castling: ['Castling', 'Castling can be the strongest move — to bring the rook into an attack or to get the king out of danger.'],
  exposedKing: ['Attacking an exposed king', 'When the king has few defenders and open lines around it, bring pieces with checks and threats before it can hide.'],
  kingsideAttack: ['Kingside attack', 'Pieces and pawns storm the castled king. Count attackers vs defenders near the king, then break open lines.'],
  queensideAttack: ['Queenside attack', 'Attacking the king (or weaknesses) on the queenside, often after the opponent castles long.'],
  attackingF2F7: ['Attacking f2 / f7', 'The f-pawn next to the king is only defended by the king at the start. Many early tactics hit f2/f7.'],
  mate: ['Checkmate', 'Find the forced checkmate. Checks first, then captures, then threats — and make sure every escape square is covered.'],
  mateIn1: ['Mate in 1', 'One move ends the game. Check every check: which one leaves the king with no escape, no block and no capture?'],
  mateIn2: ['Mate in 2', 'A forcing first move, then mate. Usually a check or a quiet move that cuts off escape squares.'],
  mateIn3: ['Mate in 3', 'Three moves to mate: forcing moves, sacrifices to open the king, and a final blow.'],
  mateIn4: ['Mate in 4', 'Longer mating combinations: keep checking and keep the king boxed in.'],
  mateIn5: ['Mate in 5+', 'Long forced mates: calculate step by step, always looking at the opponent\'s best replies.'],
  backRankMate: ['Back-rank mate', 'The king is stuck behind its own pawns, and a rook or queen mates on the back rank. Give your king "luft" — and punish opponents who don\'t.'],
  smotheredMate: ['Smothered mate', 'The king is surrounded by its own pieces and a knight delivers mate. Often after a queen sacrifice forces a piece to block.'],
  anastasiaMate: ['Anastasia\'s mate', 'A knight and rook (or queen) mate the king on the edge, with its own pawn blocking an escape.'],
  arabianMate: ['Arabian mate', 'Rook and knight team up in the corner: the knight guards the rook and covers the escape square.'],
  bodenMate: ['Boden\'s mate', 'Two bishops on crossing diagonals mate a king (usually castled long) that is blocked by its own pieces.'],
  doubleBishopMate: ['Two-bishop mate', 'Two bishops on adjacent diagonals cover every escape square.'],
  dovetailMate: ['Dovetail mate', 'A queen mates the king diagonally next to it, with the king\'s own pieces blocking the two escape squares behind.'],
  hookMate: ['Hook mate', 'Rook, knight and pawn combine: the rook mates, protected by the knight, which is protected by a pawn.'],
  killBoxMate: ['Kill-box mate', 'A rook next to the king, protected by the queen on a diagonal, boxes the king in.'],
  vukovicMate: ['Vuković mate', 'Rook and knight mate with the rook directly next to the king and the knight guarding it.'],
  cornerMate: ['Corner mate', 'The king is trapped in the corner by a rook or queen while a knight or bishop delivers mate.'],
  triangleMate: ['Triangle mate', 'Queen and rook form a triangle around the king for mate.'],
  balestraMate: ['Balestra mate', 'Bishop mates from afar while the queen covers the escape squares.'],
  blindSwineMate: ['Blind-swine mate', 'Two rooks on the 7th rank mate the king in the corner.'],
  morphysMate: ['Morphy\'s mate', 'A bishop mates the king in the corner while a rook cuts off the escape file.'],
  operaMate: ['Opera mate', 'A rook mates on the back rank, protected by a bishop — named after Morphy\'s famous Opera Game.'],
  pillsburysMate: ['Pillsbury\'s mate', 'Rook and bishop: the rook mates on the open file while the bishop seals the long diagonal.'],
  swallowstailMate: ['Swallow\'s-tail mate', 'The queen mates head-on while the king\'s own pieces block the diagonal escape squares.'],
  epauletteMate: ['Epaulette mate', 'The king is flanked by its own pieces ("epaulettes") and a queen mates from the front.'],
  pawnEndgame: ['Pawn endgames', 'Kings and pawns only. Opposition, the square of the pawn, outside passed pawns and counting tempi decide everything.'],
  rookEndgame: ['Rook endgames', 'The most common endgame. Active rooks, rooks behind passed pawns, and cutting off the enemy king are the key ideas.'],
  bishopEndgame: ['Bishop endgames', 'Good vs bad bishops, opposite-coloured bishops (often drawn) and creating a passed pawn on the side the bishop can\'t control.'],
  knightEndgame: ['Knight endgames', 'Knights are slow: they struggle against passed pawns on the edge. Calculation is very concrete.'],
  queenEndgame: ['Queen endgames', 'Perpetual check is everywhere. Keep your king safe and look for checks that win material or force a queen trade.'],
  queenRookEndgame: ['Queen + rook endgames', 'Heavy pieces together: mating attacks and back-rank threats are common.'],
  endgame: ['Endgame tactics', 'Few pieces left, so every move counts. Promotion threats, king activity and precise calculation win.'],
  middlegame: ['Middlegame tactics', 'Pieces everywhere: look for loose pieces, overloaded defenders and king weaknesses.'],
  opening: ['Opening tactics', 'Early traps and tricks — punish undeveloped pieces, an uncastled king and greedy moves.'],
  crushing: ['Finish the job', 'You\'re winning big: find the cleanest way to turn the advantage into a won game.'],
  advantage: ['Gain an advantage', 'Find the move that gives you a clear edge — usually winning material or a big positional plus.'],
  equality: ['Save the game', 'You\'re in trouble: find the move that gets you back to equality.'],
};
const SKIP = new Set(['short', 'long', 'veryLong', 'oneMove', 'master', 'masterVsMaster', 'superGM', 'mateIn3+', 'playerGames']);
export const LEVELS = [
  { id: 'beginner', title: 'Beginner', lo: 400, hi: 900, icon: '🌱' },
  { id: 'improver', title: 'Improver', lo: 1000, hi: 1300, icon: '🍀' },
  { id: 'club', title: 'Club player', lo: 1400, hi: 1700, icon: '🌲' },
  { id: 'advanced', title: 'Advanced', lo: 1800, hi: 2100, icon: '🛡️' },
  { id: 'expert', title: 'Expert', lo: 2200, hi: 2600, icon: '🏹' },
  { id: 'master', title: 'Master', lo: 2700, hi: 3100, icon: '🏔️' },
];
const nice = t => THEME_INFO[t]?.[0] || (t[0].toUpperCase() + t.slice(1)).replace(/([a-z])([A-Z0-9])/g, '$1 $2');

const bandCache = {};
const band = b => bandCache[b] || (bandCache[b] = fetch(`data/lichess/b${b}.json`).then(r => r.json()).catch(() => []));
function exerciseFrom(row, i, n, theme) {
  const [id, fen, mv, rating] = row; const moves = mv.split(' ');
  const c = new Chess(fen); try { c.move({ from: moves[0].slice(0, 2), to: moves[0].slice(2, 4), promotion: moves[0][4] }); } catch { return null; }
  const side = c.turn() === 'w' ? 'White' : 'Black';
  return { type: 'exercise', fen: c.fen(), prompt: `${nice(theme)} ${i + 1}/${n} · ${side} to move (rated ${rating}).`, solution: moves.slice(1), hint: (THEME_INFO[theme]?.[1]?.split('. ')[0] ?? 'Look at every check and capture first') + '.',
    explain: `That's the ${nice(theme).toLowerCase()} idea. Press 🎓 Explain to compare it with the other moves.`, source: 'lichess:' + id };
}
function patternLesson(level, theme, ix) {
  return { id: `${level.id}-${theme}`, title: nice(theme), generated: true,
    async load() {
      const rows = [];
      for (let b = level.lo; b <= level.hi; b += 100) if (ix.bands[b]) rows.push(...(await band(b)).filter(r => r[4].split(' ').includes(theme)));
      // spread across the level's rating range, easiest first
      rows.sort((a, b) => a[3] - b[3]); const N = Math.min(8, rows.length); const pick = []; for (let i = 0; i < N; i++) pick.push(rows[Math.floor(i * rows.length / N)]);
      const info = THEME_INFO[theme]?.[1] || 'Solve these positions from real games — each one shows this idea.';
      this.steps = [{ type: 'text', title: nice(theme), md: `${info}\n\nYou'll solve **${N} real positions** at ${level.title.toLowerCase()} level (${level.lo}–${level.hi}+). Take your time: checks, captures, threats.`, fen: pick[0] ? new Chess(pick[0][1]).fen() : START },
        ...pick.map((r, i) => exerciseFrom(r, i, N, theme)).filter(Boolean)];
    } };
}

// ---------- openings ----------
const CENTER = new Set(['d4', 'e4', 'd5', 'e5', 'c4', 'c5', 'f4', 'f5']);
const PN = { n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king', p: 'pawn' };
function why(c, m) {
  if (m.flags.includes('k') || m.flags.includes('q')) return 'castles: the king goes to safety and the rook joins the game.';
  if (m.san.includes('#')) return 'checkmate!';
  if (m.captured) return `captures the ${PN[m.captured]}${m.san.includes('+') ? ' with check' : ''}.`;
  if (m.san.includes('+')) return 'gives check, forcing a reaction.';
  if (m.piece === 'p') { if (CENTER.has(m.to)) return `claims the centre (${m.to}) and opens lines for the pieces.`; if (['g3', 'g6', 'b3', 'b6'].includes(m.to)) return 'prepares a fianchetto: the bishop will go to the long diagonal.'; if (['h3', 'h6', 'a3', 'a6'].includes(m.to)) return 'a useful waiting move that takes squares away from enemy pieces.'; return 'supports the centre and gains space.'; }
  if ((m.piece === 'n' || m.piece === 'b') && (m.from[1] === '1' || m.from[1] === '8')) return `develops the ${PN[m.piece]} towards the centre${m.piece === 'b' && /[bg][45]/.test(m.to) ? ', pinning or pressuring an enemy piece' : ''}.`;
  if (m.piece === 'q') return 'brings the queen into play — active, but watch out for attacks on her.';
  if (m.piece === 'r') return 'puts the rook on a more useful file.';
  return 'improves the piece.';
}
function openingLesson(o) {
  return { id: 'op-' + o.eco + '-' + o.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), title: o.name, generated: true, eco: o.eco, orient: o.side === 'b' ? 'black' : 'white',
    load() {
      const sans = o.moves.trim().split(/\s+/); const c = new Chess(); const vm = [];
      for (const s of sans) { try { vm.push(c.move(s)); } catch { break; } }
      const steps = [{ type: 'text', title: `${o.name} (${o.eco})`, md: `**Main line:** ${vm.map((m, i) => (i % 2 ? '' : `${i / 2 + 1}. `) + m.san).join(' ')}\n\nWe'll go through it move by move, then you'll play it from memory.`, fen: START }];
      const w = new Chess();
      for (let i = 0; i < vm.length; i++) { const m = w.move(vm[i].san); const num = i % 2 ? `${Math.floor(i / 2) + 1}…` : `${i / 2 + 1}.`;
        steps.push({ type: 'text', title: `${num} ${m.san}`, md: `**${num} ${m.san}** — ${m.color === 'w' ? 'White' : 'Black'} ${why(w, m)}`, fen: w.fen(), arrows: [[m.from, m.to]] }); }
      // memory drill for the side the line belongs to
      const side = o.side || 'w'; const startPly = side === 'w' ? 0 : 1; const d = new Chess(); if (startPly) d.move(vm[0].san);
      let sol = vm.slice(startPly).map(m => m.from + m.to + (m.promotion || '')); if (sol.length % 2 === 0) sol = sol.slice(0, -1);
      if (sol.length) steps.push({ type: 'exercise', fen: d.fen(), prompt: `Now play the ${o.name} from memory as ${side === 'w' ? 'White' : 'Black'}.`, solution: sol, hint: `The next move of the main line: ${vm[startPly].san}…`, explain: 'You know the line! Try it in a real game, or explore it further in the Openings tab.' });
      this.steps = steps;
    } };
}
const ECO = [['A', 'Flank openings (A)', '🦅'], ['B', 'Semi-open games (B)', '🐉'], ['C', 'Open games & French (C)', '⚔️'], ['D', 'Closed games (D)', '🏰'], ['E', 'Indian defences (E)', '🐘']];

export async function generatedCourses() {
  const out = [];
  let ix = null; try { ix = await (await fetch('data/lichess/index.json')).json(); } catch {}
  if (ix?.bandThemes) for (const lv of LEVELS) {
    const counts = {}; for (let b = lv.lo; b <= lv.hi; b += 100) for (const [t, n] of Object.entries(ix.bandThemes[b] || {})) counts[t] = (counts[t] || 0) + n;
    const themes = Object.entries(counts).filter(([t, n]) => !SKIP.has(t) && n >= 30).sort((a, b) => b[1] - a[1]).map(([t]) => t);
    if (themes.length) out.push({ id: 'patterns-' + lv.id, title: `Pattern Library · ${lv.title}`, level: lv.title, icon: lv.icon, generated: true, blurb: `${themes.length} themes, each with real positions rated ${lv.lo}–${lv.hi + 99}: forks, pins, mates, endgames and more.`, lessons: themes.map(t => patternLesson(lv, t, ix)) });
  }
  try {
    const { OPENINGS } = await import('./openings.js');
    for (const [L, title, icon] of ECO) { const list = OPENINGS.filter(o => o.eco?.[0] === L && o.moves.trim().split(/\s+/).length >= 2);
      if (list.length) out.push({ id: 'openings-' + L, title: `Opening Library · ${title}`, level: 'All levels', icon, generated: true, blurb: `${list.length} openings, each explained move by move with a memory drill.`, lessons: list.map(openingLesson) }); }
  } catch {}
  return out;
}
