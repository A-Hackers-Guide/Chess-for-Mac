// Built-in "chess but new" variants. Each has a short explanation card.
const STD = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
const CENTER = ['d4', 'e4', 'd5', 'e5'];

export const BUILTINS = [
  { id: 'standard', name: 'Standard chess', icon: '♟', w: 8, h: 8, setup: STD, rules: {}, tag: 'Classic',
    desc: 'Normal chess — handy for playing the variant bot or testing your own ideas.' },
  { id: 'chess960', name: 'Chess960', icon: '🎲', w: 8, h: 8, setup: STD, is960: true, rules: {}, tag: 'Popular',
    desc: 'The back pieces are shuffled randomly every game (bishops on opposite colours, king between the rooks). Opening theory goes out the window — you have to think from move 1. Castling still puts the king on c/g and the rook on d/f.' },
  { id: 'koth', name: 'King of the Hill', icon: '⛰️', w: 8, h: 8, setup: STD, rules: { zone: CENTER, zoneName: 'reached the hill' }, tag: 'Popular',
    desc: 'Normal chess, plus a new way to win: get your king onto one of the four centre squares (d4, e4, d5, e5). Checkmate still wins too.' },
  { id: 'threecheck', name: 'Three-check', icon: '✔️', w: 8, h: 8, setup: STD, rules: { checks: 3 }, tag: 'Popular',
    desc: 'Give check three times and you win. Every check counts, so king safety matters even more than usual.' },
  { id: 'atomic', name: 'Atomic', icon: '💥', w: 8, h: 8, setup: STD, rules: { atomic: true }, tag: 'Wild',
    desc: 'Every capture causes an explosion: the capturing piece, the captured piece and every non-pawn piece next to it are destroyed. Blow up the enemy king to win. Kings can\'t capture, and kings standing next to each other can\'t be checked.' },
  { id: 'crazyhouse', name: 'Crazyhouse', icon: '🎒', w: 8, h: 8, setup: STD, rules: { drops: true }, tag: 'Wild',
    desc: 'Pieces you capture join your army: instead of moving, you can drop one onto any empty square (pawns not on the first or last rank). Promoted pieces turn back into pawns when captured.' },
  { id: 'antichess', name: 'Antichess', icon: '🙃', w: 8, h: 8, setup: STD, rules: { win: 'antichess', forcedCapture: true, castling: false, promoteTo: ['Q', 'R', 'B', 'N', 'K'], stalemate: 'win' }, tag: 'Wild',
    desc: 'Lose all your pieces to win! Captures are compulsory, the king is just a normal piece (no check), and pawns can promote to a king. If you have no moves, you win.' },
  { id: 'horde', name: 'Horde', icon: '🐜', w: 8, h: 8, setup: 'rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP', rules: {}, tag: 'Wild',
    desc: 'White has 36 pawns and no king; Black has a normal army. Black wins by capturing every white piece, White wins by checkmating the black king. White pawns on the first rank can also move two squares.' },
  { id: 'racing', name: 'Racing Kings', icon: '🏁', w: 8, h: 8, setup: '8/8/8/8/8/8/krbnNBRK/qrbnNBRQ', rules: { zone: ['a8', 'b8', 'c8', 'd8', 'e8', 'f8', 'g8', 'h8'], zoneName: 'won the race', zoneDrawChance: true, noGivingCheck: true, castling: false }, tag: 'Wild',
    desc: 'First king to the 8th rank wins. Giving check is not allowed at all. If White gets there first but Black can reach it on the very next move, it\'s a draw.' },
  { id: 'capablanca', name: 'Capablanca chess', icon: '👑', w: 10, h: 8, setup: 'rnabqkbcnr/pppppppppp/10/10/10/10/PPPPPPPPPP/RNABQKBCNR', rules: { promoteTo: ['Q', 'C', 'A', 'R', 'B', 'N'] }, tag: 'Big board',
    desc: 'A 10×8 board with two new pieces: the Archbishop 🧙 (bishop + knight) and the Chancellor 🛡️ (rook + knight). Castling moves the king three squares.' },
  { id: 'amazon', name: 'Amazon chess', icon: '👸', w: 8, h: 8, setup: 'rnbmkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBMKBNR', rules: { promoteTo: ['M', 'R', 'B', 'N'] }, tag: 'Fairy',
    desc: 'The queen is replaced by the Amazon 👸, which moves like a queen AND a knight. The most powerful piece in chess — and it can deliver checkmate on its own.' },
  { id: 'gardner', name: 'Minichess 5×5', icon: '🐣', w: 5, h: 5, setup: 'rnbqk/ppppp/5/PPPPP/RNBQK', rules: { castling: false, pawnDouble: false, enPassant: false }, tag: 'Small board',
    desc: 'Gardner\'s minichess on a tiny 5×5 board. Pawns move one square only and there is no castling. Every move matters right away — great tactics training.' },
  { id: 'losalamos', name: 'Los Alamos 6×6', icon: '⚛️', w: 6, h: 6, setup: 'rnqknr/pppppp/6/6/PPPPPP/RNQKNR', rules: { castling: false, pawnDouble: false, enPassant: false, promoteTo: ['Q', 'R', 'N'] }, tag: 'Small board',
    desc: 'The 6×6 chess the first chess computer played in 1956: no bishops, no castling, pawns move one square.' },
  { id: 'camelzebra', name: 'Zoo chess', icon: '🦓', w: 8, h: 8, setup: 'rlbqkbzr/pppppppp/8/8/8/8/PPPPPPPP/RLBQKBZR', rules: { promoteTo: ['Q', 'R', 'B', 'L', 'Z'] }, tag: 'Fairy',
    desc: 'The knights are replaced by a Camel 🐫 (jumps 1+3) and a Zebra 🦓 (jumps 2+3). Long jumpers that are easy to forget about — watch out!' },
  { id: 'grand', name: 'Big 12×12 battle', icon: '🏟️', w: 12, h: 12, setup: 'rnlabqkcmznr/pppppppppppp/12/12/12/12/12/12/12/12/PPPPPPPPPPPP/RNLABQKCMZNR', rules: { promoteTo: ['M', 'Q', 'C', 'A', 'R', 'B', 'N'] }, tag: 'Big board',
    desc: 'A huge 12×12 board with every fairy piece: Camel 🐫, Archbishop 🧙, Chancellor 🛡️, Amazon 👸 and Zebra 🦓.' },
];
export const builtinById = id => BUILTINS.find(v => v.id === id);
