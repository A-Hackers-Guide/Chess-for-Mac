// Learning content: courses → lessons → steps.
// Step types:
//   { type:'text', title?, md, fen?, arrows?, highlights? }
//   { type:'exercise', fen, prompt, solution:[uci,...], hint, explain }
//     solution alternates user move / scripted reply / user move ... (odd length).
// Every exercise is checked by tools/verify-content.mjs (legal, engine-best and unique).

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const COURSES = [
  // =====================================================================
  {
    id: 'foundations',
    title: 'Chess Foundations',
    level: 'Beginner',
    icon: '♟️',
    blurb: 'How every piece moves, the special rules, and what check, checkmate and stalemate really mean.',
    lessons: [
      {
        id: 'meet-the-pieces',
        title: 'Meet the pieces',
        steps: [
          {
            type: 'text', title: 'The board',
            md: 'A chessboard has 64 squares in 8 **files** (columns a–h) and 8 **ranks** (rows 1–8). Every square has a name made of its file and rank, like **e4**.\nWhite always starts on ranks 1 and 2, and the bottom-right square from White’s side is light ("light on the right").\nThe four squares in the middle — d4, e4, d5 and e5 — are the **center**. Pieces placed there control the most of the board.',
            fen: START, highlights: ['d4', 'e4', 'd5', 'e5'],
          },
          {
            type: 'text', title: 'Rook and bishop',
            md: 'The **rook** moves any number of squares along a rank or a file. The **bishop** moves any number of squares diagonally, so it stays on one colour for the whole game.\nNeither piece can jump: anything standing in the way stops it. Both capture by landing on an enemy piece.',
            fen: '4k3/8/8/8/3R4/8/5B2/4K3 w - - 0 1',
            arrows: [['d4', 'd8'], ['d4', 'a4'], ['d4', 'h4'], ['d4', 'd1'], ['f2', 'a7'], ['f2', 'h4']],
          },
          {
            type: 'text', title: 'Queen and knight',
            md: 'The **queen** combines the rook and the bishop: any distance, straight or diagonal. She is the strongest piece.\nThe **knight** moves in an "L": two squares one way and one square to the side. It is the only piece that can jump over others, and it always lands on a square of the opposite colour.',
            fen: '4k3/8/8/8/3N4/8/8/4K3 w - - 0 1',
            highlights: ['c6', 'e6', 'f5', 'f3', 'e2', 'c2', 'b3', 'b5'],
          },
          {
            type: 'text', title: 'What the pieces are worth',
            md: 'A rough guide for trades: **pawn = 1**, **knight = 3**, **bishop = 3**, **rook = 5**, **queen = 9**. The king is priceless — lose it and you lose the game.\nUse these numbers to decide whether a capture is a good deal. Winning a rook for a knight ("the exchange") is a gain of about 2 points.',
          },
          {
            type: 'exercise', fen: '4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1',
            prompt: 'The black queen has wandered next to your knight. Capture it.',
            solution: ['c3d5'], hint: 'Knights move in an L-shape: two squares, then one to the side.',
            explain: 'Nc3xd5 takes the queen. Always check which enemy pieces your knights can reach — their jumps are easy to overlook.',
          },
          {
            type: 'exercise', fen: '4k3/8/8/1r6/8/8/4BP2/4K3 w - - 0 1',
            prompt: 'Use your bishop to win the rook.',
            solution: ['e2b5'], hint: 'Follow the diagonals from e2.',
            explain: 'Bxb5+ captures the rook with check. With bishop and pawn against a lone king, White is winning.',
          },
          {
            type: 'exercise', fen: '4k3/8/8/8/4r3/8/8/4Q1K1 w - - 0 1',
            prompt: 'The rook is attacking your queen. What is the best answer?',
            solution: ['e1e4'], hint: 'Moving away is not the only way to deal with an attack.',
            explain: 'Qxe4+ simply removes the attacker, and it even comes with check. Before retreating, always ask: can I capture the piece that attacks me?',
          },
        ],
      },
      {
        id: 'king-and-pawns',
        title: 'The king and the pawns',
        steps: [
          {
            type: 'text', title: 'The king',
            md: 'The **king** moves one square in any direction. It may never move onto a square attacked by the enemy.\nIn the opening and middlegame the king hides; in the endgame, when the queens are gone, it becomes a strong fighting piece.',
            fen: '8/8/8/3k4/8/8/8/4K3 w - - 0 1', highlights: ['c4', 'c5', 'c6', 'd4', 'd6', 'e4', 'e5', 'e6'],
          },
          {
            type: 'text', title: 'Pawns',
            md: 'A **pawn** moves straight forward one square — or two squares on its very first move. It never moves backward.\nPawns **capture diagonally**, one square forward. A pawn blocked by a piece directly in front of it cannot move at all.',
            fen: '4k3/8/8/3p4/4P3/8/2P5/4K3 w - - 0 1', arrows: [['c2', 'c4'], ['e4', 'd5']],
          },
          {
            type: 'exercise', fen: '4k3/8/8/8/8/8/P4n1P/4K3 w - - 0 1',
            prompt: 'The black knight has come too close. Can your king deal with it?',
            solution: ['e1f2'], hint: 'The king captures like it moves: one square in any direction.',
            explain: 'Kxf2 wins the knight because nothing defends it. With two extra pawns White wins easily.',
          },
          {
            type: 'exercise', fen: '4k3/8/2n1b3/8/2PP4/8/8/4K3 w - - 0 1',
            prompt: 'Win a piece with a pawn move.',
            solution: ['d4d5'], hint: 'A pawn on d5 would attack two squares at once.',
            explain: 'd5! attacks the knight on c6 and the bishop on e6 at the same time — a pawn fork. The c4-pawn protects d5, so Black will lose a piece.',
          },
          {
            type: 'exercise', fen: '8/4P3/3k4/8/8/8/8/4K3 w - - 0 1',
            prompt: 'The black king is about to capture your pawn. Save it!',
            solution: ['e7e8q'], hint: 'A pawn that reaches the last rank changes into another piece.',
            explain: 'e8=Q promotes to a queen just in time. King and queen against king is an easy win.',
          },
        ],
      },
      {
        id: 'special-moves',
        title: 'Castling, en passant and promotion',
        steps: [
          {
            type: 'text', title: 'Castling',
            md: 'Castling moves the king two squares toward a rook, and the rook jumps to the square the king passed over. It is the only move where two pieces move at once.\nYou may castle only if: neither the king nor that rook has moved, the squares between them are empty, the king is **not in check**, and it does not pass through or land on an attacked square.',
            fen: 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', arrows: [['e1', 'g1'], ['h1', 'f1'], ['e1', 'c1'], ['a1', 'd1']],
          },
          {
            type: 'text', title: 'En passant',
            md: 'When a pawn moves two squares and lands right beside an enemy pawn, that enemy pawn may capture it **as if it had moved only one square**.\nThis capture is called *en passant* ("in passing") and is allowed **only on the very next move**. Here Black has just played d7–d5, so White may play exd6.',
            fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', arrows: [['e5', 'd6']], highlights: ['d5'],
          },
          {
            type: 'text', title: 'Promotion',
            md: 'A pawn that reaches the far rank must be **promoted** to a queen, rook, bishop or knight of the same colour. Almost always you choose a queen.\nSometimes a knight is better ("underpromotion"), because a knight can give check or fork from squares a queen cannot.',
          },
          {
            type: 'exercise', fen: '3rkr2/5ppp/8/2NpP3/8/8/5PPP/4R1K1 w - d6 0 1',
            prompt: 'Black just played …d7–d5. Find the move that ends the game.',
            solution: ['e5d6'], hint: 'Capturing en passant also opens the e-file.',
            explain: 'exd6 en passant uncovers the rook on e1, giving check. The new pawn on d6 covers e7, the knight covers d7, and Black’s own rooks block d8 and f8 — checkmate!',
          },
          {
            type: 'exercise', fen: '8/1q1P4/4k3/8/8/8/6PP/K7 w - - 0 1',
            prompt: 'Promote your pawn — but choose the right piece!',
            solution: ['d7d8n'], hint: 'Which piece on d8 would attack both the king and the queen?',
            explain: 'd8=N+ forks the king on e6 and the queen on b7. After the king moves, Nxb7 leaves White a knight and two pawns up. A new queen would simply be traded.',
          },
        ],
      },
      {
        id: 'check-mate-stalemate',
        title: 'Check, checkmate and stalemate',
        steps: [
          {
            type: 'text', title: 'Check',
            md: 'A king that is attacked is **in check**. You must get out of check immediately, in one of three ways:\n**1.** move the king to a safe square,\n**2.** capture the checking piece, or\n**3.** block the line between the checker and the king (impossible against a knight or a pawn).',
          },
          {
            type: 'text', title: 'Checkmate and stalemate',
            md: '**Checkmate** is check with no way out — the game is over and the side giving mate wins.\n**Stalemate** is the opposite trap: the side to move is **not** in check but has no legal move. Stalemate is a **draw**, even if one side has a huge material advantage.\nWhen you are winning, always look at your opponent’s possible moves before you play yours.',
            fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', highlights: ['h8'],
          },
          {
            type: 'exercise', fen: '4k3/ppp3pp/3N4/8/8/8/PP5P/4K3 b - - 0 1',
            prompt: 'You are in check from the knight. Choose the best way out.',
            solution: ['c7d6'], hint: 'Of the three ways to escape check, one also wins material.',
            explain: 'cxd6 captures the checking knight. Moving the king would also be legal, but capturing wins a whole piece.',
          },
          {
            type: 'exercise', fen: 'k7/2K5/8/8/8/8/7Q/8 w - - 0 1',
            prompt: 'Checkmate in one move.',
            solution: ['h2a2'], hint: 'Your king already guards b7 and b8.',
            explain: 'Qa2# checks along the a-file. The king covers b7 and b8, the queen covers a7 — no escape.',
          },
          {
            type: 'exercise', fen: '7k/8/6K1/8/8/8/5Q2/8 w - - 0 1',
            prompt: 'Checkmate in one — and beware of stalemate!',
            solution: ['f2f8'], hint: 'Qf7 would leave Black with no legal move but not in check. Look for a check instead.',
            explain: 'Qf8# attacks the king along the back rank, while your king covers g7 and h7. The tempting Qf7?? is stalemate and throws away the win.',
          },
        ],
      },
    ],
  },

  // =====================================================================
  {
    id: 'mating-patterns',
    title: 'Checkmate Patterns',
    level: 'Beginner',
    icon: '👑',
    blurb: 'Recognise the classic mating nets — back rank, smothered, Arabian, Anastasia, Boden and more — so you can spot them in a flash.',
    lessons: [
      {
        id: 'back-rank',
        title: 'The back-rank mate',
        steps: [
          {
            type: 'text', title: 'A king behind its own pawns',
            md: 'After castling, the three pawns in front of the king are a shield — but they can become a prison. If a rook or queen reaches the back rank and nothing can block or capture it, it is **mate**.\nThe cure is simple: when the position calms down, give your king an escape square ("luft") with a move like h3 or g3.',
            fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', arrows: [['a1', 'a8']],
          },
          {
            type: 'exercise', fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
            prompt: 'Deliver the back-rank mate.', solution: ['a1a8'], hint: 'Which rank can the black king not leave?',
            explain: 'Ra8# — the pawns on f7, g7 and h7 take every escape square from their own king.',
          },
          {
            type: 'exercise', fen: '3r2k1/5ppp/8/8/8/8/5PPP/3RR1K1 w - - 0 1',
            prompt: 'Only one black rook guards the back rank. Mate in one.', solution: ['d1d8'], hint: 'Capture the defender — and look at what your second rook does.',
            explain: 'Rxd8# removes the only defender with check. Nothing can capture the rook on d8, and the king is boxed in by its own pawns.',
          },
        ],
      },
      {
        id: 'heavy-piece-mates',
        title: 'Mating with queen and rooks',
        steps: [
          {
            type: 'text', title: 'The ladder (lawnmower)',
            md: 'Two rooks (or queen and rook) can mate a lone king without any help. One rook cuts off a rank, the other gives check on the next rank — then they leapfrog, rank by rank, until the king reaches the edge.',
            fen: '8/8/8/3k4/R7/8/8/1R4K1 w - - 0 1', arrows: [['b1', 'b5'], ['a4', 'a6']],
          },
          {
            type: 'text', title: 'Queen or rook with the king',
            md: 'With a single queen or rook you need your king’s help. Push the enemy king to the edge, bring your king close (often directly opposite), then mate on the edge.\nThe queen can also mate right next to the enemy king if your own king protects her — the "kiss of death".',
          },
          {
            type: 'exercise', fen: '7k/R7/8/8/8/8/8/1R4K1 w - - 0 1',
            prompt: 'Finish the ladder: mate in one.', solution: ['b1b8'], hint: 'The rook on a7 already controls the seventh rank.',
            explain: 'Rb8# — the a7-rook covers the seventh rank and the b8-rook gives check on the eighth.',
          },
          {
            type: 'exercise', fen: '6k1/8/6K1/8/8/8/8/1Q6 w - - 0 1',
            prompt: 'Queen and king: mate in one.', solution: ['b1b8'], hint: 'Your king already covers f7, g7 and h7.',
            explain: 'Qb8# checks along the back rank. The white king takes away all the squares on the seventh rank.',
          },
          {
            type: 'exercise', fen: '7k/8/6K1/8/8/8/8/R7 w - - 0 1',
            prompt: 'Rook and king: mate in one.', solution: ['a1a8'], hint: 'The kings are almost face to face.',
            explain: 'Ra8# — the king on g6 guards g7 and h7, and the rook controls the whole eighth rank.',
          },
        ],
      },
      {
        id: 'smothered',
        title: 'Smothered mate',
        steps: [
          {
            type: 'text', title: 'Suffocated by its own pieces',
            md: 'A **smothered mate** is delivered by a knight against a king that is completely surrounded by its own pieces. Because a knight check cannot be blocked, the king is lost.\nThe classic version ends with a queen sacrifice on g8 that forces a rook to smother its own king.',
            fen: '6rk/6pp/8/4N3/8/8/8/6K1 w - - 0 1', arrows: [['e5', 'f7']],
          },
          {
            type: 'exercise', fen: '6rk/6pp/8/4N3/8/8/5PPP/6K1 w - - 0 1',
            prompt: 'Mate in one.', solution: ['e5f7'], hint: 'Which piece can check a king that is boxed in on every side?',
            explain: 'Nf7# — the rook, the g- and h-pawns trap their own king and a knight check can never be blocked.',
          },
          {
            type: 'exercise', fen: '4r2k/pp4pp/1q5N/8/2Q5/8/6PP/7K w - - 0 1',
            prompt: 'Mate in two — the famous smothered-mate finish.', solution: ['c4g8', 'e8g8', 'h6f7'], hint: 'Give up your queen on a square where only the rook can capture.',
            explain: 'Qg8+! can only be taken by the rook (the knight protects g8 from the king). Rxg8 fills the last empty square, and Nf7# smothers the king.',
          },
        ],
      },
      {
        id: 'arabian-anastasia',
        title: 'Arabian and Anastasia’s mates',
        steps: [
          {
            type: 'text', title: 'Knight and rook teamwork',
            md: '**Arabian mate:** a knight protects a rook that checks a cornered king along the edge, and the knight also covers the escape square.\n**Anastasia’s mate:** a knight on e7 (or e2) controls g8 and g6 while a rook or queen checks on the h-file. The king is trapped by its own g-pawn.',
            fen: '7k/7R/5N2/8/8/8/8/6K1 b - - 0 1', highlights: ['h7', 'f6', 'g8'],
          },
          {
            type: 'exercise', fen: 'r6k/pp1R4/5N2/8/8/8/5PPP/6K1 w - - 0 1',
            prompt: 'Arabian mate in one.', solution: ['d7h7'], hint: 'The knight on f6 protects one important square on the seventh rank.',
            explain: 'Rh7# — the knight guards the rook and g8, the rook covers g7.',
          },
          {
            type: 'exercise', fen: 'q4r1k/pp2N1pp/8/7Q/8/3R4/5PPP/6K1 w - - 0 1',
            prompt: 'Mate in two. Your knight already sits on the perfect square.', solution: ['h5h7', 'h8h7', 'd3h3'], hint: 'Open the h-file by force — even at the cost of your queen.',
            explain: 'Qxh7+! Kxh7 drags the king onto the h-file, then Rh3# is Anastasia’s mate: the knight covers g8 and g6, and the g7-pawn blocks the last square.',
          },
        ],
      },
      {
        id: 'bishop-mates',
        title: 'Boden’s mate and Légal’s mate',
        steps: [
          {
            type: 'text', title: 'Criss-crossing bishops',
            md: '**Boden’s mate** uses two bishops on crossing diagonals against a king that has castled queenside. It is often prepared by a queen sacrifice on c6 or c3 that opens the diagonal.',
            fen: '2kr4/p2n4/2p5/8/5B2/8/4BPPP/6K1 w - - 0 1', arrows: [['e2', 'a6'], ['f4', 'b8']],
          },
          {
            type: 'exercise', fen: '2kr4/p2n4/2p5/8/5B2/8/4BPPP/6K1 w - - 0 1',
            prompt: 'Boden’s mate in one.', solution: ['e2a6'], hint: 'One bishop already covers b8 and c7.',
            explain: 'Ba6# — the f4-bishop controls b8 and c7, the a6-bishop checks and covers b7, and Black’s own rook and knight block d8 and d7.',
          },
          {
            type: 'exercise', fen: '2kr4/pp1n4/2n5/8/5B2/5Q2/4BPPP/6K1 w - - 0 1',
            prompt: 'Mate in two with a queen sacrifice.', solution: ['f3c6', 'b7c6', 'e2a6'], hint: 'Open the a6–c8 diagonal by removing the b7-pawn.',
            explain: 'Qxc6+! bxc6 pulls the b-pawn away and Ba6# is a textbook Boden’s mate.',
          },
          {
            type: 'text', title: 'Légal’s mate',
            md: 'In **Légal’s mate** White ignores a pin on the f3-knight, lets the queen be taken, and mates with the minor pieces. It punishes an opponent who grabs material while their king is still in the center.\nIt arose after 1.e4 e5 2.Nf3 d6 3.Bc4 Bg4 4.Nc3 g6? 5.Nxe5! Bxd1?',
          },
          {
            type: 'exercise', fen: 'rn1qkbnr/ppp2p1p/3p2p1/4N3/2B1P3/2N5/PPPP1PPP/R1BbK2R w KQkq - 0 6',
            prompt: 'Black has just taken your queen. Mate in two.', solution: ['c4f7', 'e8e7', 'c3d5'], hint: 'Start with a check on the weakest square in Black’s camp.',
            explain: 'Bxf7+ Ke7 (forced) and Nd5# — three minor pieces mate the king that stayed in the center.',
          },
        ],
      },
      {
        id: 'scholars-mate',
        title: 'Scholar’s mate: attack and defense',
        steps: [
          {
            type: 'text', title: 'The f7 target',
            md: 'At the start f7 (f2 for White) is defended only by the king. **Scholar’s mate** aims the queen and the bishop at f7: 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6?? 4.Qxf7#.\nThe defense is easy once you see it: block the bishop’s diagonal, cover f7, or attack the queen with ...g6 after defending e5.',
            fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', arrows: [['h5', 'f7'], ['c4', 'f7']],
          },
          {
            type: 'exercise', fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
            prompt: 'Black attacked your queen but forgot about f7. Punish it.', solution: ['h5f7'], hint: 'Queen and bishop are both aiming at the same square.',
            explain: 'Qxf7# — the bishop protects the queen, and the king cannot escape.',
          },
          {
            type: 'text', title: 'Turning the tables',
            md: 'An early queen sortie is easy to parry — and then the queen becomes a target. After 1.e4 e5 2.Qh5 Nc6 3.Bc4 g6 4.Qf3 Nf6 White keeps hunting f7 with 5.Qb3, but Black has a strong counter.',
          },
          {
            type: 'exercise', fen: 'r1bqkb1r/pppp1p1p/2n2np1/4p3/2B1P3/1Q6/PPPP1PPP/RNB1K1NR b KQkq - 3 5',
            prompt: 'White’s queen keeps chasing f7. Find Black’s strongest reply.', solution: ['c6d4'], hint: 'Hit the queen and look at the c2-square.',
            explain: '...Nd4! attacks the queen and threatens ...Nxc2+, forking king and rook. White must lose time again while Black develops — the early queen backfired.',
          },
        ],
      },
    ],
  },

  // =====================================================================
  {
    id: 'tactics',
    title: 'Tactics Toolbox',
    level: 'Intermediate',
    icon: '⚔️',
    blurb: 'Forks, pins, skewers, discoveries, deflections and more — the short combinations that decide most games.',
    lessons: [
      {
        id: 'forks',
        title: 'Forks',
        steps: [
          {
            type: 'text', title: 'One move, two targets',
            md: 'A **fork** attacks two or more enemy pieces at once. Your opponent can usually save only one of them.\nKnights are the best forkers because their attacks are hard to see, but every piece — even the king or a pawn — can fork. The best forks include a **check**, so the opponent has no time to rescue the other piece.',
            fen: '2q3k1/5ppp/8/3N4/8/8/5PPP/6K1 w - - 0 1', highlights: ['e7', 'c8', 'g8'],
          },
          {
            type: 'exercise', fen: '2q3k1/5ppp/8/3N4/8/8/5PPP/6K1 w - - 0 1',
            prompt: 'Win the queen with a knight fork.', solution: ['d5e7'], hint: 'Find a square that attacks both g8 and c8.',
            explain: 'Ne7+ forks king and queen. After the king moves, Nxc8 wins the queen for nothing.',
          },
          {
            type: 'exercise', fen: 'r5k1/6pp/8/8/8/8/5PPP/3Q2K1 w - - 0 1',
            prompt: 'The rook on a8 is loose. Win it.', solution: ['d1d5'], hint: 'A queen check on the right diagonal can hit two things.',
            explain: 'Qd5+ checks the king and attacks the rook on a8 at the same time. After the king steps aside, Qxa8+ collects the rook.',
          },
        ],
      },
      {
        id: 'pins-skewers',
        title: 'Pins and skewers',
        steps: [
          {
            type: 'text', title: 'Pins',
            md: 'A **pin** attacks a piece that cannot (or should not) move because a more valuable piece stands behind it. If the piece behind is the king, the pin is **absolute** — the pinned piece is not allowed to move at all.\nPinned pieces are poor defenders. Attack them again, ideally with a pawn.',
            fen: '4k3/pp3ppp/2n5/1B6/P2P4/8/1P3PPP/6K1 w - - 0 1', arrows: [['b5', 'e8']],
          },
          {
            type: 'exercise', fen: '4k3/pp3ppp/2n5/1B6/P2P4/8/1P3PPP/6K1 w - - 0 1',
            prompt: 'The knight is pinned to the king. Exploit it.', solution: ['d4d5'], hint: 'A pinned piece cannot run away from a pawn attack.',
            explain: 'd5! attacks the pinned knight with a pawn. It cannot move, and Black loses a piece.',
          },
          {
            type: 'exercise', fen: '6k1/6pp/8/3q4/8/1P6/4BPPP/6K1 w - - 0 1',
            prompt: 'Create a pin that wins the queen.', solution: ['e2c4'], hint: 'Line the queen up with the king on g8.',
            explain: 'Bc4! pins the queen against the king. Black can only give the queen for the bishop with ...Qxc4, since the b3-pawn recaptures.',
          },
          {
            type: 'text', title: 'Skewers',
            md: 'A **skewer** is a pin in reverse: you attack a valuable piece, it moves away, and you capture the piece that was standing behind it. Skewers along a rank or file with a rook, or along a diagonal with a bishop, are common in endgames.',
          },
          {
            type: 'exercise', fen: '8/8/8/8/r3k3/8/6P1/6KR w - - 0 1',
            prompt: 'King and rook stand on the same rank. Win the rook.', solution: ['h1h4'], hint: 'Check along the fourth rank.',
            explain: 'Rh4+ skewers the king and the rook. The king must step off the rank and Rxa4 wins a whole rook.',
          },
        ],
      },
      {
        id: 'discovered',
        title: 'Discovered attacks and double check',
        steps: [
          {
            type: 'text', title: 'Unmasking a battery',
            md: 'When one of your pieces moves out of the way of another, the piece behind it suddenly attacks — a **discovered attack**. The moving piece is free to make a second threat.\nIf the uncovered piece gives check, it is a **discovered check**. If the moving piece also gives check, it is a **double check**: the only defense is to move the king.',
            fen: '1q2k3/p4ppp/8/4N3/8/8/5PPP/4R1K1 w - - 0 1', arrows: [['e1', 'e8'], ['e5', 'c6']],
          },
          {
            type: 'exercise', fen: '1q2k3/p4ppp/8/4N3/8/8/5PPP/4R1K1 w - - 0 1',
            prompt: 'Move the knight with discovered check — and win the queen.', solution: ['e5c6'], hint: 'The knight should land on a square that attacks b8.',
            explain: 'Nc6+ uncovers the rook’s check on the e-file and attacks the queen on b8. Black must deal with the check, and the queen falls.',
          },
          {
            type: 'exercise', fen: '3qkb2/ppp2ppp/8/8/4N3/8/5PPP/4R1K1 w - - 0 1',
            prompt: 'Mate in one with a double check.', solution: ['e4f6'], hint: 'Find a knight move that checks the king while opening the e-file.',
            explain: 'Nf6# is double check: the rook checks on the e-file and the knight checks from f6. The king cannot move to d7 (knight) or e7 (rook), and its own pieces block the rest.',
          },
        ],
      },
      {
        id: 'deflection-decoy',
        title: 'Deflection and decoy',
        steps: [
          {
            type: 'text', title: 'Overworked guards',
            md: '**Deflection** lures a defender away from the square or piece it protects. **Decoy** does the opposite: it drags an enemy piece (often the king) onto a square where it can be hit by a fork, pin or mate.\nBoth usually start with a sacrifice that the opponent cannot refuse.',
          },
          {
            type: 'exercise', fen: '2r3k1/5ppp/8/8/8/8/1q1R1PPP/3Q2K1 w - - 0 1',
            prompt: 'Mate in two by deflecting the back-rank guard.', solution: ['d2d8', 'c8d8', 'd1d8'], hint: 'The rook on c8 is the only piece guarding the eighth rank.',
            explain: 'Rd8+! Rxd8 is forced, and Qxd8# finishes — the c8-rook was deflected from its job.',
          },
          {
            type: 'exercise', fen: 'rn4k1/ppq3pp/8/6N1/8/8/PP4PP/R4RK1 w - - 0 1',
            prompt: 'Decoy the king into a knight fork.', solution: ['f1f8', 'g8f8', 'g5e6', 'f8e7', 'e6c7'], hint: 'Which square would let the knight hit both the king and the queen on c7?',
            explain: 'Rf8+! Kxf8 decoys the king to f8, then Ne6+ forks king and queen. After Nxc7 White has won the queen for a rook.',
          },
        ],
      },
      {
        id: 'removing-defender',
        title: 'Removing the defender and overloading',
        steps: [
          {
            type: 'text', title: 'Who guards what?',
            md: 'Before you attack, ask which enemy piece holds the position together. **Removing the defender** captures or chases that piece away.\nA piece is **overloaded** when it has two jobs at once — defending two pieces or two squares. Attack one job and the other collapses.',
            fen: '5rk1/pp3ppp/1q3n2/6B1/7Q/3B4/PPP2PPP/6K1 w - - 0 1', arrows: [['d3', 'h7'], ['h4', 'h7']], highlights: ['f6'],
          },
          {
            type: 'exercise', fen: '5rk1/pp3ppp/1q3n2/6B1/7Q/3B4/PPP2PPP/6K1 w - - 0 1',
            prompt: 'Only the knight on f6 stops mate on h7. Remove it.', solution: ['g5f6'], hint: 'Capture the guard.',
            explain: 'Bxf6! After ...gxf6 or ...Qxf6, Qxh7# follows. Black has to give up material to avoid mate.',
          },
          {
            type: 'exercise', fen: '4r1k1/3q1ppp/8/8/Q7/8/5PPP/4R1K1 w - - 0 1',
            prompt: 'Black’s queen guards both e8 and d7. Mate in two.', solution: ['e1e8', 'd7e8', 'a4e8'], hint: 'Start with the capture on e8.',
            explain: 'Rxe8+ Qxe8 and Qxe8#. The queen could not defend the back rank and stay protected at the same time.',
          },
        ],
      },
      {
        id: 'zwischenzug-xray',
        title: 'Zwischenzug and X-ray',
        steps: [
          {
            type: 'text', title: 'The in-between move',
            md: 'A **zwischenzug** ("in-between move") is an unexpected move — usually a check or a big threat — played before the obvious recapture. It can turn a fair trade into a winning one.\nAn **X-ray** is an attack or defense *through* another piece: a rook behind another rook on the same file still supports the square in front.',
          },
          {
            type: 'exercise', fen: '3r2k1/4qppp/8/8/8/8/3R1PPP/3R2K1 w - - 0 1',
            prompt: 'Your doubled rooks X-ray the d-file. Strike!', solution: ['d2d8'], hint: 'Capture on d8 — the second rook backs up the first.',
            explain: 'Rxd8+! Now ...Qxd8 Rxd8# is mate, because the d1-rook supports d8 through its partner. Black has to give up the queen with ...Qf8, and Rxf8+ leaves White a rook up.',
          },
          {
            type: 'exercise', fen: 'r1bqkb1r/pppn1ppp/5n2/3N2B1/3P4/8/PP2PPPP/R2QKBNR b KQkq - 0 6',
            prompt: 'White just grabbed a pawn with 6.Nxd5. Punish it.', solution: ['f6d5', 'g5d8', 'f8b4'], hint: 'Take the knight even though your queen hangs. What check comes next?',
            explain: '...Nxd5! 7.Bxd8 Bb4+! — the zwischenzug. White must give the queen back with 8.Qd2 Bxd2+ 9.Kxd2 Kxd8, and Black is a piece up. This is the Elephant Trap.',
          },
        ],
      },
    ],
  },

  // =====================================================================
  {
    id: 'opening-principles',
    title: 'Opening Principles',
    level: 'Beginner',
    icon: '📖',
    blurb: 'Control the center, develop quickly, castle early — and learn the traps that punish anyone who forgets.',
    lessons: [
      {
        id: 'center-development',
        title: 'Center and development',
        steps: [
          {
            type: 'text', title: 'Three golden rules',
            md: '**1. Fight for the center.** Pawns on e4/d4 (or e5/d5) give your pieces room and cramp your opponent.\n**2. Develop your pieces.** Knights and bishops first, aiming at the center. Try to move each piece once before moving any piece twice.\n**3. Get your king safe.** Castle early and connect your rooks.',
            fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 6 5', highlights: ['e4', 'e5', 'd4', 'd5'],
          },
          {
            type: 'text', title: 'Tempo',
            md: 'Every move in the opening is precious. A **tempo** is a unit of time — one move. Developing with a threat gains a tempo; moving the same piece back and forth loses one.\nCopying your opponent or grabbing pawns while your pieces are asleep often leads to disaster, as the next positions show.',
          },
          {
            type: 'exercise', fen: 'rnbqkb1r/pppp1ppp/5n2/4N3/8/8/PPPPQPPP/RNB1KB1R w KQkq - 2 5',
            prompt: 'Petrov Defense: 3...Nxe4? 4.Qe2 Nf6?? Win the queen.', solution: ['e5c6', 'f8e7', 'c6d8'], hint: 'Your queen and the black king share the e-file.',
            explain: 'Nc6+ is a discovered check from the queen on e2 that also attacks the black queen. After the block, Nxd8 wins it.',
          },
          {
            type: 'exercise', fen: 'r1bqkbnr/2p2ppp/p2p4/1p6/3QP3/1B6/PPP2PPP/RNB1K2R b KQkq - 0 8',
            prompt: 'White recaptured on d4 with the queen. Trap the bishop on b3!', solution: ['c7c5'], hint: 'Threaten ...c4 with the pawns.',
            explain: '...c5! followed by ...c4 shuts the bishop in (the Noah’s Ark Trap). The queen had to move, and Black wins a piece.',
          },
        ],
      },
      {
        id: 'king-safety',
        title: 'King safety',
        steps: [
          {
            type: 'text', title: 'Don’t loosen your king',
            md: 'The pawns in front of your king are its armour. Moving the f-pawn early is especially risky because it opens the e1–h4 (or e8–h5) diagonal.\nAn uncastled king in an open center is a target. Every check against it costs you time.',
            fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2', arrows: [['d8', 'h4']],
          },
          {
            type: 'exercise', fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2',
            prompt: 'White has played 1.f3 and 2.g4. Show why that was terrible.', solution: ['d8h4'], hint: 'Look at the diagonal leading to e1.',
            explain: 'Qh4# — the Fool’s Mate, the shortest checkmate possible.',
          },
          {
            type: 'exercise', fen: 'r1b1k2r/ppppqppp/2n5/4n3/1PP2B2/5N2/1P1NPPPP/R2QKB1R b KQkq - 0 8',
            prompt: 'Budapest Gambit: White just took your bishop with 8.axb4??. Mate in one.', solution: ['e5d3'], hint: 'The king on e1 has no room — the e2-pawn and d2-knight block it.',
            explain: '...Nd3# (the Kieninger Trap). The e2-pawn is pinned by the queen on e7 and cannot capture the knight.',
          },
          {
            type: 'exercise', fen: 'rnbqk1nr/ppp2ppp/8/4P3/1BP5/8/PP2KpPP/RN1Q1BNR b kq - 1 7',
            prompt: 'Albin Countergambit: White’s king has walked to e2. Find the crushing blow.', solution: ['f2g1n'], hint: 'Promote with check — but not to a queen.',
            explain: '...fxg1=N+! (the Lasker Trap). A new queen could be captured, but the knight gives check, and after Ke1 Qh4+ Black wins material and keeps the attack.',
          },
        ],
      },
      {
        id: 'early-queen',
        title: 'The queen comes out too early',
        steps: [
          {
            type: 'text', title: 'A target, not an attacker',
            md: 'Bringing the queen out early lets your opponent develop with tempo by attacking her. Worse, a queen on e2 or e7 can block your own pieces and king.\nWatch how each early queen move below is punished.',
          },
          {
            type: 'exercise', fen: 'r1bqkb1r/pp1npppp/2p2n2/8/3PN3/8/PPP1QPPP/R1B1KBNR w KQkq - 3 6',
            prompt: 'Caro-Kann: Black played 5...Ngf6?? Mate in one.', solution: ['e4d6'], hint: 'Black’s e7-pawn is pinned against the king.',
            explain: 'Nd6# — a smothered mate on move six. The e7-pawn cannot capture because the queen on e2 pins it.',
          },
          {
            type: 'exercise', fen: 'r1b1kb1r/ppqp1ppp/2n1p3/8/2B1P1n1/2N2N1P/PP2QPP1/R1B2RK1 b kq - 0 9',
            prompt: 'Smith-Morra Gambit: White kicked your knight with 9.h3. Ignore it!', solution: ['c6d4'], hint: 'The queen on e2 and the h2-square are both targets.',
            explain: '...Nd4! (the Siberian Trap) hits the queen. If 10.Nxd4 Qh2#; if 10.hxg4 Nxe2+. Black wins the queen.',
          },
          {
            type: 'exercise', fen: 'r1b1kbnr/pppp1ppp/2n5/4P3/8/2B2N2/PqP1PPPP/RN1QKB1R b KQkq - 1 6',
            prompt: 'Englund Gambit: White just played 6.Bc3, attacking your queen. Find the winning reply.', solution: ['f8b4'], hint: 'Pin the bishop to the white queen.',
            explain: '...Bb4! pins the c3-bishop. After 7.Qd2 Bxc3 8.Qxc3 Qc1# the queen mates; the best White can do is give up the rook on a1.',
          },
        ],
      },
      {
        id: 'open-game-traps',
        title: 'Traps in the open games',
        steps: [
          {
            type: 'text', title: 'Greedy captures',
            md: 'Many traps work because one side grabs a pawn or a piece without asking "what does my opponent want?". Before every capture in the opening, check whether it opens lines toward your own king.',
          },
          {
            type: 'exercise', fen: 'r1bqkbnr/pppp1ppp/8/4N3/2BnP3/8/PPPP1PPP/RNBQK2R b KQkq - 0 4',
            prompt: 'White grabbed e5 with 4.Nxe5?. Punish it.', solution: ['d8g5'], hint: 'Attack two things at once with your queen.',
            explain: '...Qg5! (the Blackburne Shilling Trap) hits the knight on e5 and the g2-pawn. Greedy 5.Nxf7?? Qxg2 6.Rf1 Qxe4+ 7.Be2 Nf3# ends in mate.',
          },
          {
            type: 'exercise', fen: 'r1bqkb1r/pppp1pp1/2n5/1B2p2p/4P1P1/5N2/PPPP1PP1/RNBQ1RK1 b kq - 0 6',
            prompt: 'White took the bait on g4. Open the h-file!', solution: ['h5g4'], hint: 'Recapture toward the white king.',
            explain: '...hxg4 (the Fishing Pole Trap). The knight on f3 is attacked and the h-file is open for the rook and queen: ...Qh4 is coming with a mating attack.',
          },
        ],
      },
    ],
  },

  // =====================================================================
  {
    id: 'middlegame-strategy',
    title: 'Middlegame Strategy',
    level: 'Intermediate',
    icon: '🧠',
    blurb: 'Good and bad bishops, outposts, open files, pawn structures, weak squares and prophylaxis — how to make a plan.',
    lessons: [
      {
        id: 'activity-open-files',
        title: 'Piece activity and open files',
        steps: [
          {
            type: 'text', title: 'Active pieces win',
            md: 'Count not only material but **activity**: how many squares do your pieces control, and do they work together? A rook stuck behind its own pawns is worth less than a rook on an open file.\nAn **open file** has no pawns on it; a **half-open file** has only enemy pawns. Put your rooks there, double them, and look for an entry square.',
          },
          {
            type: 'text', title: 'The seventh rank',
            md: 'A rook on the seventh rank (the second rank for Black) attacks pawns from the side and traps the enemy king on the back rank. Two rooks on the seventh — "pigs on the seventh" — are often decisive.',
            fen: '6k1/2RR2pp/8/8/8/8/6PP/6K1 w - - 0 1', arrows: [['d7', 'g7']],
          },
          {
            type: 'exercise', fen: 'r4rk1/2RR2pp/8/8/8/7P/5PP1/6K1 w - - 0 1',
            prompt: 'Your rooks own the seventh rank. Mate in three.', solution: ['d7g7', 'g8h8', 'g7h7', 'h8g8', 'c7g7'], hint: 'Start with a capture that gives check, and keep checking along the seventh.',
            explain: 'Rxg7+ Kh8 Rxh7+ Kg8 Rcg7# — the two rooks sweep the seventh rank and the black rooks never get into play.',
          },
          {
            type: 'text', title: 'The king is a piece too',
            md: 'In the endgame the king becomes an attacker. Centralise it early — a king on the fifth rank can decide a game on its own.',
          },
          {
            type: 'exercise', fen: '1k6/p7/2p5/2P5/8/2K5/P7/8 w - - 0 1',
            prompt: 'Activate your king. Only one move wins.', solution: ['c3d4'], hint: 'The c6-pawn can be attacked from d6. Which route gets there with tempo?',
            explain: 'Kd4! heads for e5 and d6. The black king cannot protect c6 from both sides, and White keeps the a-pawn move in reserve. Slower routes allow Black to set up a defense.',
          },
        ],
      },
      {
        id: 'outposts-weak-squares',
        title: 'Outposts and weak squares',
        steps: [
          {
            type: 'text', title: 'Holes and outposts',
            md: 'A **weak square** (or hole) is one that can no longer be defended by a pawn. If you can plant a piece there, protected by your own pawn, it becomes an **outpost**.\nKnights love outposts: from d6 or e6 a knight can fork, block, and paralyse the enemy position.',
            fen: 'r1b1k3/pq3ppp/4p3/4P3/4N3/8/PP3PPP/3Q2K1 w - - 0 1', highlights: ['d6', 'f6'],
          },
          {
            type: 'exercise', fen: 'r1b1k3/pq3ppp/4p3/4P3/4N3/8/PP3PPP/3Q2K1 w - - 0 1',
            prompt: 'd6 is a hole in Black’s camp. Use it!', solution: ['e4d6'], hint: 'No black pawn can ever attack d6.',
            explain: 'Nd6+ lands on the outpost with check, forking the king and the queen on b7. The e5-pawn protects the knight.',
          },
          {
            type: 'text', title: 'Colour complexes',
            md: 'When a pawn moves forward, the squares it used to guard become weak forever. After ...g6, the f6 and h6 squares are holes; if the dark-squared bishop is gone too, the whole dark complex around the king is vulnerable.',
          },
          {
            type: 'exercise', fen: 'r4rk1/pp1q1p1p/4p1p1/3N4/8/8/PPQ2PPP/3R2K1 w - - 0 1',
            prompt: 'Black’s ...g6 left a hole on f6. Exploit it.', solution: ['d5f6'], hint: 'A knight on f6 would check the king — and what else?',
            explain: 'Nf6+ jumps into the hole with check and forks the queen on d7. No black pawn can ever chase a knight from f6.',
          },
        ],
      },
      {
        id: 'pawn-structure',
        title: 'Pawn structure and bishops',
        steps: [
          {
            type: 'text', title: 'Isolated, doubled, backward',
            md: '**Isolated pawn:** no friendly pawns on the neighbouring files. It needs piece protection, and the square in front of it is a perfect blockade post.\n**Doubled pawns:** two pawns on the same file. They are clumsy and hard to turn into a passed pawn.\n**Backward pawn:** cannot advance safely and cannot be protected by a pawn. It is a fixed target on a half-open file.',
            fen: '4k3/pp3ppp/8/3p4/8/2P5/P1P2PPP/4K3 w - - 0 1', highlights: ['d5', 'c3', 'c2'],
          },
          {
            type: 'text', title: 'Good and bad bishops',
            md: 'A bishop is **bad** when its own pawns are fixed on its colour — it bites on granite. It is **good** when its pawns stand on the opposite colour and its diagonals are open.\nRule of thumb: put your pawns on the colour opposite your remaining bishop, and try to fix the enemy pawns on the colour of *your* bishop.',
            fen: '4k3/8/1p1p4/pPpPp1b1/P1P1P3/8/4B3/4K3 w - - 0 1',
          },
          {
            type: 'text', title: 'Pawn majorities',
            md: 'A **majority** (more pawns than the opponent on one wing) can be turned into a passed pawn. Push the pawn that has no opponent in front of it first, and use sacrifices to break through when the enemy king is far away.',
          },
          {
            type: 'exercise', fen: '8/ppp5/8/PPP3k1/8/8/8/7K w - - 0 1',
            prompt: 'Three pawns against three — but White to move creates a passed pawn by force.', solution: ['b5b6'], hint: 'Sacrifice the middle pawn.',
            explain: 'b6! If ...cxb6 then a6! bxa6 c6 and the c-pawn runs; if ...axb6 then c6! bxc6 a6. The black king is too far away. Any slow move lets the black king eat the pawns.',
          },
          {
            type: 'exercise', fen: '7k/8/8/8/ppp3K1/8/PPP5/8 b - - 0 1',
            prompt: 'Now you are Black. Break through!', solution: ['b4b3'], hint: 'The same idea works in reverse.',
            explain: '...b3! and after either capture the remaining pawns create an unstoppable passer: ...axb3 c3! or ...cxb3 a3!. The white king is just too far.',
          },
        ],
      },
      {
        id: 'passed-pawns-prophylaxis',
        title: 'Passed pawns and prophylaxis',
        steps: [
          {
            type: 'text', title: 'Pawns must be pushed',
            md: 'A **passed pawn** has no enemy pawns in front of it or on the neighbouring files. Its lust to expand grows with each step.\nSupport it with your rook **from behind**, blockade the enemy passer with a piece **in front**, and remember that an **outside passed pawn** (far from the other pawns) is a deadly decoy in the endgame.',
          },
          {
            type: 'exercise', fen: '8/5pk1/6p1/7p/8/4R3/p3PPPP/6K1 w - - 0 1',
            prompt: 'Before anything else, deal with Black’s passed pawn.', solution: ['e3a3'], hint: 'Your rook must reach the a-file or the first rank.',
            explain: 'Ra3! catches the pawn from the side and covers a1. Your own e2-pawn blocks Re1, so this is the only move — anything else lets ...a1=Q.',
          },
          {
            type: 'text', title: 'Prophylaxis',
            md: '**Prophylaxis** means preventing your opponent’s plan before it happens. Before choosing your move, ask: *"If it were my opponent’s turn, what would they play?"*\nOften the strongest move is a quiet one that takes away the opponent’s best idea — luft for your king, a blockade, or covering an invasion square. Even better if the defensive move also creates a threat.',
          },
          {
            type: 'exercise', fen: 'r5k1/5ppp/8/8/6n1/2N3Pq/PP1Q1P1P/4R1K1 w - - 0 1',
            prompt: 'Black threatens ...Qxh2#. Find the defense that also fights back.', solution: ['f2f3'], hint: 'Attack the knight that supports the mate.',
            explain: 'f3! kicks the g4-knight. Once it retreats, ...Qxh2 is no longer mate and White consolidates with Re2 or Qf2, keeping an extra edge. Passive defenses leave Black’s pieces in place.',
          },
          {
            type: 'text', title: 'Making a plan',
            md: 'A good plan comes from the position: find the **weaknesses** (yours and theirs), decide which **piece** is worst placed and improve it, and choose the **pawn break** that opens lines where you are stronger.\nPlay where you have more space or more pieces; keep the position closed where you are weaker.',
          },
        ],
      },
    ],
  },

  // =====================================================================
  {
    id: 'endgame-essentials',
    title: 'Endgame Essentials',
    level: 'Intermediate',
    icon: '🏁',
    blurb: 'King and pawn endings, opposition, the square rule, triangulation, and the rook endgames every player must know.',
    lessons: [
      {
        id: 'king-pawn-basics',
        title: 'King and pawn against king',
        steps: [
          {
            type: 'text', title: 'The king leads',
            md: 'With king and pawn against king, put **your king in front of the pawn**, not behind it. The pawn will follow once the king has cleared the way.\nThe defender tries to stand directly in front of the pawn: if he can keep that blockade, the game is drawn.',
          },
          {
            type: 'text', title: 'The opposition',
            md: 'Two kings standing face to face with one square between them are **in opposition**. The side that does *not* have to move "has the opposition" — the other king must give way.\nIn king-and-pawn endings, taking the opposition is how the attacker breaks through and how the defender holds.',
            fen: '8/8/4k3/8/4K3/4P3/8/8 b - - 0 1', highlights: ['e4', 'e6'],
          },
          {
            type: 'exercise', fen: '8/8/4k3/8/3K4/4P3/8/8 w - - 0 1',
            prompt: 'Win this ending. Only one move does it.', solution: ['d4e4'], hint: 'Take the opposition.',
            explain: 'Ke4! takes the opposition: Black must give way and the white king reaches d5 or f5 in front of the pawn. Pushing the pawn first, or any other king move, lets Black hold.',
          },
          {
            type: 'exercise', fen: '8/8/4k3/8/4PK2/8/8/8 b - - 0 1',
            prompt: 'Defend as Black — one move holds the draw.', solution: ['e6f6'], hint: 'Stand opposite the white king.',
            explain: '...Kf6! takes the opposition. White cannot advance the king, and pushing the pawn only leads to a blocked, drawn position.',
          },
        ],
      },
      {
        id: 'square-and-races',
        title: 'The square rule and pawn races',
        steps: [
          {
            type: 'text', title: 'The square of the pawn',
            md: 'Draw a square from the pawn to its promotion rank. If the defending king can step **inside the square** on its move, it catches the pawn; if not, the pawn promotes.\nThis saves you from counting moves one by one.',
            fen: '8/8/8/P7/4k3/8/8/7K b - - 0 1', highlights: ['a5', 'a8', 'd8', 'd5'],
          },
          {
            type: 'exercise', fen: '8/8/8/P7/4k3/8/8/7K b - - 0 1',
            prompt: 'Catch the a-pawn.', solution: ['e4d5'], hint: 'Which move puts your king inside the square a5–a8–d8–d5?',
            explain: '...Kd5! steps into the square and the king catches the pawn in time. Every other move is one tempo too slow.',
          },
          {
            type: 'text', title: 'The Réti idea',
            md: 'A king moving diagonally can chase two goals at once. In Réti’s famous study the white king seems hopelessly far from Black’s pawn — yet by walking down the diagonal it threatens to support its own pawn and to enter the square of the enemy pawn.',
            fen: '7K/8/k1P5/7p/8/8/8/8 w - - 0 1', arrows: [['h8', 'g7'], ['g7', 'f6'], ['f6', 'e5']],
          },
          {
            type: 'exercise', fen: '7K/8/k1P5/7p/8/8/8/8 w - - 0 1',
            prompt: 'White to move and draw!', solution: ['h8g7'], hint: 'Head for the center along the diagonal.',
            explain: 'Kg7! If ...h4, Kf6 and Ke5 enter the square; if ...Kb6, Kf6 and the king catches the h-pawn too. Two threats with one king walk.',
          },
        ],
      },
      {
        id: 'triangulation-outside',
        title: 'Triangulation and the outside passed pawn',
        steps: [
          {
            type: 'text', title: 'Losing a move on purpose',
            md: 'Sometimes you reach the right position with the wrong side to move. **Triangulation** fixes that: your king walks around a small triangle in three moves while the enemy king, with fewer squares available, can only shuttle back and forth. The same position returns — with your opponent to move.',
          },
          {
            type: 'text', title: 'The outside passer',
            md: 'An **outside passed pawn** lures the enemy king to one side of the board. While it is busy stopping the pawn, your king eats the pawns on the other side.',
            fen: '8/8/1p6/p2k4/P6P/1P1K4/8/8 w - - 0 1', highlights: ['h4'],
          },
          {
            type: 'text', title: 'Outflanking',
            md: 'When the defending king holds the opposition in front, the attacker can **outflank**: step diagonally to the side so the defender must choose between guarding the pawn and blocking the king. Spare pawn moves (like a2–a3) are precious reserve tempi for exactly these situations.',
          },
          {
            type: 'exercise', fen: '8/p2k4/2p5/2P5/4K3/8/P7/8 w - - 0 1',
            prompt: 'The c6-pawn is Black’s weakness. Find the only winning king move.', solution: ['e4f5'], hint: 'Go around the black king, not straight at it.',
            explain: 'Kf5! outflanks: after ...Ke7 Ke5 Kd7 Kf6 the white king reaches e7 or d6 and the c6-pawn falls. Ke5? at once allows ...Ke7, holding the opposition.',
          },
          {
            type: 'exercise', fen: '8/p1k5/2p5/2P5/8/3K4/P7/8 w - - 0 1',
            prompt: 'Another outflanking puzzle. Which king move wins?', solution: ['d3e4'], hint: 'Head for the side where the black king is not.',
            explain: 'Ke4! heads for e5 and d6. Black cannot cover both b6 and d6, so the c6-pawn is lost and the a-pawn decides. Kd4? or Kc4? let Black take the opposition.',
          },
        ],
      },
      {
        id: 'rook-endgames',
        title: 'Rook endgames: Lucena and Philidor',
        steps: [
          {
            type: 'text', title: 'Lucena: building a bridge',
            md: 'In the **Lucena position** the attacker’s king is in front of its pawn on the seventh rank, and the enemy king is cut off by a file. The winning method is to **build a bridge**: bring the rook to the fourth rank, step out with the king, and block the side checks with the rook.',
            fen: '3K4/3P1k2/8/8/8/8/2r5/4R3 w - - 0 1', arrows: [['e1', 'e4']],
          },
          {
            type: 'text', title: 'Philidor: the third-rank defense',
            md: 'In the **Philidor position** the defender’s king stands in front of the pawn. Keep your rook on your third rank so the enemy king cannot advance. As soon as the pawn steps onto that rank, drop the rook to the back and give checks from behind — the king has no shelter.',
            fen: '4k3/8/r7/3KP3/8/8/8/7R b - - 0 1', arrows: [['a6', 'a1']],
          },
          {
            type: 'exercise', fen: '4k3/R7/4K3/4P3/8/8/8/7r b - - 0 1',
            prompt: 'Black to move. The white king has reached the sixth rank — find the only drawing move.', solution: ['h1h6'], hint: 'Check, and keep your rook on the rank that stops the king.',
            explain: '...Rh6+! drives the king back and puts the rook on the defensive rank. After Kd5 Rb6 Black is back in the Philidor setup. Passive moves lose.',
          },
          {
            type: 'exercise', fen: '7R/8/8/8/4p3/4k3/r7/4K3 w - - 0 1',
            prompt: 'Now you defend with White. The black king has reached your third rank — find the only drawing move.', solution: ['h8h3'], hint: 'The same idea as before, from the other side of the board.',
            explain: 'Rh3+! pushes the king back and occupies the defensive rank. After ...Kd4 Rb3 White has the Philidor setup again and the draw is secure.',
          },
        ],
      },
    ],
  },

  // =====================================================================
  {
    id: 'calculation',
    title: 'Calculation & Thinking',
    level: 'Advanced',
    icon: '🔍',
    blurb: 'A practical thinking process: checks, captures and threats, candidate moves, the blunder check and calculating forcing lines to the end.',
    lessons: [
      {
        id: 'cct',
        title: 'Checks, captures, threats',
        steps: [
          {
            type: 'text', title: 'Look at forcing moves first',
            md: 'Forcing moves limit your opponent’s answers, which makes them easy to calculate. In every position scan them in this order:\n**1. Checks** — every one, even the ones that look silly.\n**2. Captures** — including those that seem to lose material.\n**3. Threats** — moves that attack something or threaten mate.\nDo it for your opponent too: their checks, captures and threats are what you must defend against.',
          },
          {
            type: 'exercise', fen: 'rnb1kb1r/pp2pppp/5n2/2P1q1N1/1Pp5/2N1PP2/P5PP/R1BQKB1R w KQkq - 1 10',
            prompt: 'Your queen is attacked by nothing, but Black’s queen on e5 is loose. Start with a check!', solution: ['d1d8', 'e8d8', 'g5f7', 'd8e8', 'f7e5'], hint: 'A queen sacrifice on d8 drags the king onto a forking square.',
            explain: 'Qd8+! Kxd8 Nxf7+ forks king and queen, and Nxe5 wins the queen back with a knight to spare. A check that looks "silly" was the key.',
          },
          {
            type: 'exercise', fen: '4rrk1/pp3pp1/1q6/8/8/7R/PPB2PPP/3Q2K1 w - - 0 1',
            prompt: 'You are a pawn down, but every white piece aims at the black king. Find the first move of a forced mate.', solution: ['c2h7'], hint: 'Check with the bishop, then use the rook behind it.',
            explain: 'Bh7+! Kh8 Bg6+ (discovered check from the rook) Kg8 Rh8+! Kxh8 Qh5+ Kg8 Qh7#. Every move is a check, so Black never gets time to use the queen.',
          },
        ],
      },
      {
        id: 'candidate-moves',
        title: 'Candidate moves',
        steps: [
          {
            type: 'text', title: 'Make a short list',
            md: 'Before calculating deeply, list 2–4 **candidate moves**: the forcing moves you found plus the moves that fit the plan. Then calculate each one, one at a time, instead of jumping between lines.\nWhen two candidates look equal, choose the one that keeps more options or gives your opponent fewer good replies.',
          },
          {
            type: 'exercise', fen: '1kr4r/pp4pp/8/8/1n6/8/PP3QPP/1K4NR b - - 0 1',
            prompt: 'Black to move. Compare ...Nd3 with a rook sacrifice first. Which wins the queen?', solution: ['c8c1', 'b1c1', 'b4d3', 'c1d2', 'd3f2'], hint: 'Bring the king to a square where a knight check also hits f2.',
            explain: '...Rc1+! Kxc1 Nd3+ forks king and queen, and ...Nxf2 wins the queen for a rook. Playing ...Nd3 at once lets the queen simply move away.',
          },
          {
            type: 'exercise', fen: '1k6/ppp5/4r3/8/q7/8/PP1n2PP/K1R4Q b - - 0 1',
            prompt: 'Black to move and mate in two.', solution: ['a4a2', 'a1a2', 'e6a6'], hint: 'Open the a-file by force; your knight already covers the escape squares.',
            explain: '...Qxa2+! Kxa2 Ra6# — Anastasia’s mate in a new setting. The knight on d2 covers b1 and b3, and the b2-pawn blocks the last square.',
          },
        ],
      },
      {
        id: 'blunder-check',
        title: 'The blunder check',
        steps: [
          {
            type: 'text', title: 'Before you touch a piece',
            md: 'Most games are lost by a single oversight, not by deep strategy. Before you play your move, picture the board **after** it and ask:\n• Is anything left undefended?\n• What new checks, captures or threats does it allow?\n• Did I remove a defender from an important square?\nThis takes ten seconds and saves countless points.',
          },
          {
            type: 'exercise', fen: '3r2k1/pb2qppp/8/8/8/1Q5P/P4PP1/3R2K1 w - - 0 1',
            prompt: 'The bishop on b7 is hanging — but Qxb7?? loses. Win your piece back safely.', solution: ['d1d8', 'e7d8', 'b3b7'], hint: 'What does ...Rxd1+ do after Qxb7? Remove that possibility first.',
            explain: 'Rxd8+! Qxd8 and only now Qxb7. The direct Qxb7?? lets ...Rxd1+ win a rook, because the queen was the rook’s only defender.',
          },
          {
            type: 'exercise', fen: '1k5r/ppp5/8/8/1n6/qP3N2/P1P1Q1PP/1K1R4 w - - 0 1',
            prompt: 'Black threatens ...Qxa2#. Find the defense that hits back.', solution: ['c2c3'], hint: 'Attack the knight that supports the mate.',
            explain: 'c3! kicks the b4-knight. Once it retreats, ...Qxa2 is no longer mate and White can cover a2 with the queen. Passive defenses leave Black’s pieces in place.',
          },
        ],
      },
      {
        id: 'forcing-lines',
        title: 'Calculating to the end',
        steps: [
          {
            type: 'text', title: 'See the final position',
            md: 'When a line is fully forcing, calculate it **until the position is quiet** — mate, a clear material gain, or no more checks and captures. Then stop and evaluate the final position, not the one in the middle.\nTip: name the moves to yourself in order ("I go here, he must go there") and picture the board after each one.',
          },
          {
            type: 'exercise', fen: '7k/6pp/8/2q5/8/1Q5n/PP4PP/4R2K b - - 0 1',
            prompt: 'Black to move and mate in two.', solution: ['c5g1', 'e1g1', 'h3f2'], hint: 'Force a white rook onto g1, then use the knight.',
            explain: '...Qg1+! Rxg1 Nf2# — a smothered mate with colours reversed.',
          },
          {
            type: 'exercise', fen: '1k6/pppb4/2q5/2b5/8/5N2/4N1PP/4RK2 b - - 0 1',
            prompt: 'Black to move and mate in two.', solution: ['c6f3', 'g2f3', 'd7h3'], hint: 'Remove the pawn that blocks one of your bishops.',
            explain: '...Qxf3+! gxf3 Bh3# — a Boden-style mate: the c5-bishop covers f2 and g1, the h3-bishop checks and covers g2, and White’s own rook and knight block e1 and e2.',
          },
        ],
      },
    ],
  },

  // =====================================================================
  {
    id: 'practical-play',
    title: 'Time Management & Practical Play',
    level: 'Intermediate',
    icon: '⏱️',
    blurb: 'Using your clock wisely, handling time trouble, and making good decisions under pressure.',
    lessons: [
      {
        id: 'clock-budget',
        title: 'Budgeting your clock',
        steps: [
          {
            type: 'text', title: 'Spend time where it matters',
            md: 'Your clock is a resource like your pieces. Play known opening moves quickly, then invest time at the **critical moments**: when the position changes character, when there are captures to calculate, or when you are about to commit to a plan.\nA simple budget: aim to reach move 20 with at least half your time left.',
          },
          {
            type: 'text', title: 'Avoid the two time traps',
            md: '**Perfectionism:** looking for the absolute best move in a quiet position. If two moves are both good, pick one and move on.\n**Autopilot:** moving fast in a sharp position. When there are checks and captures in the air, slow down.\nWith an **increment**, a few seconds are added every move — use them for a quick blunder check.',
          },
          {
            type: 'exercise', fen: '1k6/ppp5/8/8/8/8/5PPP/3R2K1 w - - 0 1',
            prompt: 'Quick: you have five seconds. Finish the game.', solution: ['d1d8'], hint: 'Back rank.',
            explain: 'Rd8#. Spotting simple patterns instantly is what saves time for the hard moments.',
          },
          {
            type: 'exercise', fen: '4k3/8/8/3q4/4P3/8/8/4K3 w - - 0 1',
            prompt: 'Quick: what is the obvious move?', solution: ['e4d5'], hint: 'Pawns capture diagonally.',
            explain: 'exd5 wins the queen. Fast moves are fine when they are obviously right — this is where you bank time.',
          },
        ],
      },
      {
        id: 'time-trouble',
        title: 'Handling time trouble',
        steps: [
          {
            type: 'text', title: 'When the flag hangs',
            md: 'In time trouble, simplify your decision making: keep your king safe, keep pieces protected, and prefer moves you can calculate to the end.\nIf your opponent is short of time, keep the position complicated — but never make a bad move just to "play fast".',
          },
          {
            type: 'exercise', fen: 'r3k3/8/8/1N6/8/8/6P1/4K3 w - - 0 1',
            prompt: 'Seconds left. Find the forcing move that wins material.', solution: ['b5c7'], hint: 'Checks first — one of them hits two pieces.',
            explain: 'Nc7+ forks king and rook. In time trouble, checks and captures are the moves you can trust.',
          },
          {
            type: 'exercise', fen: 'k7/8/1K6/8/8/8/2Q5/8 w - - 0 1',
            prompt: 'Your opponent is about to flag, but don’t rush into stalemate. Mate in one.', solution: ['c2c8'], hint: 'Make sure it is check!',
            explain: 'Qc8#. The hasty Qc7?? or Qb2?? would be stalemate — always ask whether the move gives check before you play it.',
          },
        ],
      },
      {
        id: 'practical-decisions',
        title: 'Practical decisions',
        steps: [
          {
            type: 'text', title: 'Winning won positions',
            md: 'When you are clearly ahead: trade pieces (not pawns), remove your opponent’s counterplay, and don’t hurry. When you are worse: keep pieces on, create complications and ask your opponent difficult questions.',
          },
          {
            type: 'exercise', fen: '4q1k1/8/8/4R3/8/8/8/4K3 b - - 0 1',
            prompt: 'Black to move. The rook attacks your queen — what is the cleanest answer?', solution: ['e8e5'], hint: 'Capture the attacker.',
            explain: '...Qxe5+ wins the rook with check and leaves a trivially won queen ending. When a simple win is available, take it.',
          },
          {
            type: 'exercise', fen: '3k4/8/8/4pp2/8/3B1N2/8/3K4 b - - 0 1',
            prompt: 'Black to move. Two pawns against two pieces — but one push changes everything.', solution: ['e5e4'], hint: 'A pawn on e4 attacks two squares.',
            explain: '...e4! forks the bishop and the knight. Practical play means looking for such resources even in "lost" positions.',
          },
        ],
      },
      {
        id: 'tournament-mindset',
        title: 'Tournament mindset',
        steps: [
          {
            type: 'text', title: 'One game at a time',
            md: 'Forget the result of the last game and the standings. Eat and drink something during long games, and get up and walk when it is your opponent’s move.\nIf you blunder, take a deep breath: many games are saved by the player who keeps fighting.',
          },
          {
            type: 'text', title: 'Between games',
            md: 'After each game, look at the critical moments **before** you use an engine. Write down what you thought during the game; compare it with the truth afterwards. That is how practical skill grows.',
          },
          {
            type: 'exercise', fen: '3r2k1/5ppp/8/8/8/8/PPP5/1K6 b - - 0 1',
            prompt: 'Black to move. Stay alert even in quiet positions — finish it.', solution: ['d8d1'], hint: 'The white king is boxed in by its own pawns.',
            explain: '...Rd1# — a back-rank mate on the queenside.',
          },
          {
            type: 'exercise', fen: '4k3/6p1/8/8/1n6/8/8/R3K3 b - - 0 1',
            prompt: 'Black to move. Find the trick.', solution: ['b4c2'], hint: 'A knight check can hit a rook at the same time.',
            explain: '...Nc2+ forks the king and the rook on a1, winning the rook.',
          },
        ],
      },
    ],
  },
];
