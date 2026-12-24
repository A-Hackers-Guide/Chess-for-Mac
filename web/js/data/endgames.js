// Endgame drills played against the engine.
// side: the side the user plays (always the side to move in fen).
// goal: 'mate' | 'win' (reach a won result) | 'draw' (hold) | 'promote'.
export const ENDGAMES = [
  {
    id: 'kq-k', title: 'Queen and king vs king', level: 'Beginner',
    fen: '8/8/8/4k3/8/8/8/4K2Q w - - 0 1', side: 'w', goal: 'mate',
    explain: 'Use the queen to shrink the king’s box a knight’s move away, push it to the edge, then bring your own king up and mate.',
    tip: 'After every queen move, check that Black still has a legal move — stalemate is the only way to spoil this.',
  },
  {
    id: 'kr-k', title: 'Rook and king vs king', level: 'Beginner',
    fen: '8/8/8/4k3/8/8/8/4K2R w - - 0 1', side: 'w', goal: 'mate',
    explain: 'The rook cuts the king off along a rank or file; your king approaches and takes the opposition, and the rook checks it back one line at a time.',
    tip: 'When the kings face each other, give a rook check. Otherwise make a waiting move with the rook.',
  },
  {
    id: 'two-rooks', title: 'The ladder mate', level: 'Beginner',
    fen: '8/8/3k4/8/8/8/8/R3K2R w - - 0 1', side: 'w', goal: 'mate',
    explain: 'Two rooks mate without the king’s help: one rook guards a rank, the other checks on the next one, and they leapfrog toward the edge.',
    tip: 'If the enemy king attacks a rook, move it to the far side of the board and continue.',
  },
  {
    id: 'two-bishops', title: 'Two bishops mate', level: 'Advanced',
    fen: '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1', side: 'w', goal: 'mate',
    explain: 'Bishops side by side form a wall the king cannot cross. Use them with your king to drive the enemy king into a corner, then mate.',
    tip: 'Keep the bishops next to each other and bring your king close — they can’t do it alone.',
  },
  {
    id: 'bishop-knight', title: 'Bishop and knight mate', level: 'Advanced',
    fen: '8/8/8/4k3/8/8/8/1N2KB2 w - - 0 1', side: 'w', goal: 'mate',
    explain: 'The hardest basic mate: you can only mate in a corner of the bishop’s colour. Drive the king to the edge, then walk it toward the right corner with the "W" knight manoeuvre.',
    tip: 'Your light-squared bishop needs a light corner: a8 or h1.',
  },
  {
    id: 'kp-k-win', title: 'King and pawn: take the opposition', level: 'Beginner',
    fen: '8/8/4k3/8/3K4/4P3/8/8 w - - 0 1', side: 'w', goal: 'promote',
    explain: 'Lead with the king, not the pawn. Taking the opposition forces the black king aside so yours can reach the key squares in front of the pawn.',
    tip: 'Start with Ke4 — kings face to face, Black to move.',
  },
  {
    id: 'kp-k-draw', title: 'King and pawn: hold the draw', level: 'Beginner',
    fen: '8/8/4k3/8/4PK2/8/8/8 b - - 0 1', side: 'b', goal: 'draw',
    explain: 'As the defender, stay in front of the pawn and keep the opposition whenever the white king comes close.',
    tip: 'When the pawn reaches the sixth rank with check, step straight back — not to the side.',
  },
  {
    id: 'key-squares', title: 'King on the sixth', level: 'Beginner',
    fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', side: 'w', goal: 'promote',
    explain: 'With your king on the sixth rank in front of a (non-rook) pawn, the win is automatic — you just have to avoid stalemate.',
    tip: 'Move the king to the side (Kd6 or Kf6) to keep the opposition, then push.',
  },
  {
    id: 'square-rule', title: 'Inside the square', level: 'Beginner',
    fen: '8/8/8/P3k3/8/8/8/7K b - - 0 1', side: 'b', goal: 'draw',
    explain: 'Your king must step into the square of the a-pawn immediately to catch it.',
    tip: 'Draw an imaginary square from a5 to d8. Step inside.',
  },
  {
    id: 'reti', title: 'Réti’s study', level: 'Advanced',
    fen: '7K/8/k1P5/7p/8/8/8/8 w - - 0 1', side: 'w', goal: 'draw',
    explain: 'The white king walks the long diagonal, combining two ideas: supporting the c-pawn and catching the h-pawn.',
    tip: 'Kg7, Kf6, Ke5 — every step keeps both threats alive.',
  },
  {
    id: 'triangulation', title: 'Triangulation', level: 'Advanced',
    fen: '8/3k4/3p4/2KP4/8/8/8/8 w - - 0 1', side: 'w', goal: 'win',
    explain: 'You want the same position with Black to move. Walk your king around a small triangle (b4–b5 / a5) to lose a tempo; Black has no spare move and must give way.',
    tip: 'The target is the d6-pawn: reach c6 or b6 with your king.',
  },
  {
    id: 'outside-passer', title: 'The outside passed pawn', level: 'Intermediate',
    fen: '8/8/1p6/p2k4/P6P/1P1K4/8/8 w - - 0 1', side: 'w', goal: 'win',
    explain: 'Your h-pawn lures the black king to the kingside; meanwhile your king marches over and eats the queenside pawns.',
    tip: 'Push the h-pawn at the right moment — when the black king has to chase it, go the other way.',
  },
  {
    id: 'breakthrough', title: 'Pawn breakthrough', level: 'Intermediate',
    fen: '7k/ppp5/8/PPP5/8/8/8/7K w - - 0 1', side: 'w', goal: 'promote',
    explain: 'Three pawns against three, kings far away: a pawn sacrifice in the middle creates a passed pawn that cannot be stopped.',
    tip: 'b6! is the key move — after either capture, push the pawn that becomes free.',
  },
  {
    id: 'lucena', title: 'Lucena position', level: 'Advanced',
    fen: '3K4/3P1k2/8/8/8/8/2r5/4R3 w - - 0 1', side: 'w', goal: 'win',
    explain: 'Build a bridge: bring your rook to the fourth rank, walk the king out, and block the rook checks by interposing.',
    tip: 'Re4! first, then Kc7, Kc6/d6 and Rd4 (or Rc4) to stop the checks.',
  },
  {
    id: 'philidor', title: 'Philidor position', level: 'Advanced',
    fen: '4k3/8/r7/3KP3/8/8/8/7R b - - 0 1', side: 'b', goal: 'draw',
    explain: 'Keep your rook on your third rank so the white king cannot advance. When the pawn arrives there, drop the rook back and check from behind.',
    tip: 'Don’t let the white king reach your sixth rank while the pawn is still behind it.',
  },
  {
    id: 'rook-vs-bishop', title: 'Rook vs bishop: hold the draw', level: 'Advanced',
    fen: '8/8/3kb3/8/8/3K4/8/7R b - - 0 1', side: 'b', goal: 'draw',
    explain: 'Rook against bishop is usually a draw. Keep your king and bishop together and head for the corner that is *not* the bishop’s colour.',
    tip: 'With a light-squared bishop, the safe corners are a1 and h8.',
  },
  {
    id: 'rook-vs-pawn', title: 'Rook vs pawn', level: 'Intermediate',
    fen: '8/8/8/4K3/8/1kp5/8/7R w - - 0 1', side: 'w', goal: 'win',
    explain: 'The rook alone cannot stop a pawn supported by its king — your king must hurry back. Every tempo counts.',
    tip: 'Ke4 first. Don’t give checks that drive the black king toward its pawn.',
  },
  {
    id: 'queen-vs-pawn', title: 'Queen vs pawn on the seventh', level: 'Intermediate',
    fen: '8/6K1/8/8/8/8/1pk5/7Q w - - 0 1', side: 'w', goal: 'win',
    explain: 'Use checks and pins to force the black king in front of its pawn. Each time it blocks the pawn, your king gains one step.',
    tip: 'Against a b- (or d-, e-, g-) pawn this always works. Against a rook or bishop pawn, stalemate tricks may save Black.',
  },
  {
    id: 'rook-pawn-corner', title: 'Rook pawn: the corner fortress', level: 'Beginner',
    fen: '7k/8/6KP/8/8/8/8/8 b - - 0 1', side: 'b', goal: 'draw',
    explain: 'Against a rook pawn the defender only needs to reach the corner in front of it. The attacking king can never drive you out without giving stalemate.',
    tip: 'Shuttle between h8 and g8 — and if the pawn reaches h7, stay on h8 or g8 so White runs out of useful moves.',
  },

  {
    id: 'kp3-opp', title: 'Outflanking', level: 'Intermediate',
    fen: '8/2k5/2p5/2P5/3K4/8/8/8 w - - 0 1', side: 'w', goal: 'win',
    explain: 'Black is tied to the c6-pawn. Use the opposition and outflank the black king to reach d6 or b6.',
    tip: 'Go around: Ke5, Kf6, Ke6 — then the d6 square is yours.',
  },
];
