// Checkmate patterns: named ideas + mate-in-1 drills (any mating move counts). Validated with chess.js.
// Each base position is also shown mirrored and colour-flipped, so every pattern has several looks.
export const MATES = [
  { id: 'backrank', icon: '🧱', name: 'Back-rank mate', tip: 'The king is stuck behind its own pawns. A rook or queen on the back rank finishes it. Always leave your king a "luft" square!',
    fens: ['6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1', '1k6/ppp5/8/8/8/8/P7/K6R w - - 0 1', '3r2k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'] },
  { id: 'smothered', icon: '🐴', name: 'Smothered mate', tip: 'The king is boxed in by its own pieces, so a lone knight can give mate. Knights jump — nothing can block them.',
    fens: ['6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', 'kr6/pp6/8/1N6/8/8/8/K7 w - - 0 1', 'r5rk/6pp/8/4N3/8/8/6PP/6K1 w - - 0 1'] },
  { id: 'f7', icon: '🎯', name: 'The f7 attack', tip: 'At the start, f7 (f2 for White) is only guarded by the king. Queen + bishop hitting it can mate in four moves — the "Scholar\'s mate".',
    fens: ['r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w - - 0 1', 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w - - 0 1'] },
  { id: 'ladder', icon: '🪜', name: 'Ladder mate', tip: 'Two rooks (or rook + queen) take turns: one cuts off a rank or file, the other gives check on the edge.',
    fens: ['7k/R7/8/8/8/8/8/1R4K1 w - - 0 1', '8/8/8/k7/8/1R6/8/2R3K1 w - - 0 1', '6k1/R7/8/8/8/8/8/1R4K1 w - - 0 1'] },
  { id: 'kiss', icon: '💋', name: 'King + queen mate', tip: 'With your king helping, the queen mates on the edge — either right next to their king (protected by yours) or along the edge.',
    fens: ['4k3/8/4K3/8/8/8/8/Q7 w - - 0 1', 'k7/4Q3/1K6/8/8/8/8/8 w - - 0 1', '7k/8/6K1/8/8/8/1Q6/8 w - - 0 1'] },
  { id: 'arabian', icon: '🏜', name: 'Arabian mate', tip: 'A knight guards the corner squares while the rook gives check right next to the king. One of the oldest mates known.',
    fens: ['7k/R7/5N2/8/8/8/8/6K1 w - - 0 1', 'k7/7R/2N5/8/8/8/8/6K1 w - - 0 1'] },
  { id: 'anastasia', icon: '🌹', name: "Anastasia's mate", tip: 'A knight takes away the escape squares and a rook (or queen) checks down the edge file. The king is trapped by its own pawn.',
    fens: ['5r2/4Nppk/8/R7/8/8/8/6K1 w - - 0 1', '2r5/kppN4/8/7R/8/8/8/6K1 w - - 0 1'] },
  { id: 'bishops', icon: '✝️', name: 'Two-bishop mate', tip: 'Bishops on neighbouring diagonals form a net. One covers the escape square, the other gives check.',
    fens: ['k7/p7/8/4B3/8/8/8/5BK1 w - - 0 1'] },
  { id: 'pawnqueen', icon: '👑', name: 'Queen + pawn mate', tip: 'A pawn deep in enemy land supports the queen right in front of the king. Watch for it after a fianchetto!',
    fens: ['6k1/5p1p/5PpQ/8/8/8/8/6K1 w - - 0 1'] },
];
const exp = row => row.replace(/\d/g, d => '1'.repeat(d)), pack = row => row.replace(/1+/g, m => m.length);
export const mirrorFen = f => { const [b, ...r] = f.split(' '); return [b.split('/').map(row => pack(exp(row).split('').reverse().join(''))).join('/'), ...r].join(' '); };
export const flipFen = f => { const [b, t, ...r] = f.split(' '); return [b.split('/').reverse().map(row => row.replace(/[a-z]/gi, c => c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join('/'), t === 'w' ? 'b' : 'w', ...r].join(' '); };
export const variants = f => [f, mirrorFen(f), flipFen(f), flipFen(mirrorFen(f))];
