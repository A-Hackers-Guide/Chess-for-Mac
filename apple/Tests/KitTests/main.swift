// Tests for the native apps' shared kit: move validation, PGN import and puzzle solving/scoring,
// plus a check that every bundled puzzle and classic game is valid.
// Run: apple/Tests/run-kit-tests.sh
import Foundation

var failures = 0, passes = 0
func check(_ cond: Bool, _ msg: @autoclosure () -> String, line: Int = #line) {
    if cond { passes += 1 } else { failures += 1; print("  ✗ line \(line): \(msg())") }
}
func section(_ name: String) { print("== \(name)") }
func pos(_ fen: String) -> Position { guard let p = Position(fen: fen) else { fatalError("bad FEN \(fen)") }; return p }
func mv(_ uci: String) -> Move { Move(uci: uci)! }

let resources = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "apple/Shared/Resources")

// MARK: - Move validation
section("Move validation")
do {
    // A pinned knight may not leave the pin line.
    let pinned = pos("4k3/4r3/8/8/8/8/4N3/4K3 w - - 0 1")
    check(!pinned.isLegal(mv("e2c3")), "pinned knight cannot move")
    check(pinned.legalMoves(from: Sq.parse("e2")!).isEmpty, "pinned knight has no moves")
    // The king may not step into check, or stay in check.
    let k = pos("4k3/8/8/8/8/8/3r4/4K3 w - - 0 1")
    check(!k.isLegal(mv("e1d1")) && !k.isLegal(mv("e1e2")), "king cannot step onto an attacked square")
    check(k.isLegal(mv("e1d2")), "king can capture an undefended attacker")
    let inCheck = pos("4k3/8/8/8/8/8/8/R3K2r w Q - 0 1")
    check(!inCheck.isLegal(mv("a1a2")), "a move that ignores check is illegal")
    check(!inCheck.isLegal(mv("e1c1")), "cannot castle out of check")
    // Castling through an attacked square, or without the right, is illegal.
    let through = pos("3rk3/8/8/8/8/8/8/R3K2R w KQ - 0 1")
    check(!through.isLegal(mv("e1c1")) && through.isLegal(mv("e1g1")), "cannot castle through check (d1 attacked)")
    let noRight = pos("4k3/8/8/8/8/8/8/R3K2R w K - 0 1")
    check(!noRight.isLegal(mv("e1c1")) && noRight.isLegal(mv("e1g1")), "castling needs the right")
    let blocked = pos("4k3/8/8/8/8/8/8/RN2K2R w KQ - 0 1")
    check(!blocked.isLegal(mv("e1c1")), "cannot castle through a piece")
    // En passant: only right after the double step, and never if it exposes the king.
    let ep = pos("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2")
    check(ep.isLegal(mv("e5d6")), "en passant right after the double step")
    check(!pos("4k3/8/8/3pP3/8/8/8/4K3 w - - 0 2").isLegal(mv("e5d6")), "no en passant without the ep square")
    let epPin = pos("8/8/8/K2pP2r/8/8/8/4k3 w - d6 0 2")
    check(!epPin.isLegal(mv("e5d6")), "en passant that exposes the king along the rank is illegal")
    // Promotion must name a piece; moving the opponent's piece or an empty square is illegal.
    let promo = pos("8/4P3/8/8/8/8/k7/4K3 w - - 0 1")
    check(promo.isLegal(mv("e7e8q")) && promo.isLegal(mv("e7e8n")), "promotion to queen or knight")
    check(!promo.isLegal(Move(from: Sq.parse("e7")!, to: Sq.parse("e8")!, promotion: nil)), "promotion without a piece is illegal")
    check(!Position.start.isLegal(mv("e7e5")), "cannot move the opponent's piece")
    check(!Position.start.isLegal(mv("e3e4")), "cannot move from an empty square")
    check(!Position.start.isLegal(mv("e2e5")), "pawn cannot jump three squares")
    check(Position.start.legalMoves.count == 20, "20 moves at the start")
    // A rejected move leaves the game unchanged.
    var g = Game()
    check(g.play(mv("e2e4")) && !g.play(mv("e4e5")) && g.moves.count == 1, "Game.play rejects an illegal move without changing the game")
    check(!g.play(san: "Ke3") && g.play(san: "e5") && g.moves.count == 2, "Game.play(san:) validates")
    // Mate and stalemate are recognised.
    check(pos("7k/6Q1/6K1/8/8/8/8/8 b - - 0 1").isCheckmate, "checkmate detected")
    let stale = pos("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")
    check(!stale.isCheckmate && stale.legalMoves.isEmpty, "stalemate: no moves, not mate")
}

// MARK: - PGN import
section("PGN import")
do {
    check(Game.parsePGN("") == nil, "empty text is rejected")
    check(Game.parsePGN("hello, this is not a game") == nil, "random text is rejected")
    check(Game.parsePGN("1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxe8") == nil, "a game with an illegal move is rejected")
    let crlf = "[White \"A\"]\r\n[Black \"B\"]\r\n\r\n1. e4 e5 2. Nf3 *\r\n"
    check(Game.parsePGN(crlf)?.game.moves.count == 3, "Windows line endings")
    let bom = "\u{FEFF}[Event \"x\"]\n\n1. d4 d5 *"
    check(Game.parsePGN(bom)?.game.moves.count == 2, "byte-order mark at the start")
    check(Game.parsePGN("1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. 0-0 Nf6 5. d3 0-0 *")?.game.moves.count == 10, "castling written with zeros")
    let promo = Game.parsePGN("[SetUp \"1\"]\n[FEN \"8/4P3/8/8/8/8/k7/4K3 w - - 0 1\"]\n\n1. e8=Q Kb2 2. Qe2+ *")
    check(promo?.game.moves.count == 3 && promo?.game.current[Sq.parse("e2")!]?.kind == .queen, "promotion e8=Q")
    let promoNoEq = Game.parsePGN("[SetUp \"1\"]\n[FEN \"8/4P3/8/8/8/8/k7/4K3 w - - 0 1\"]\n\n1. e8Q *")
    check(promoNoEq?.game.moves.count == 1, "promotion without '=' (e8Q)")
    let nags = Game.parsePGN("1. e4! e5? 2. Nf3!! Nc6?? 3. Bb5!? a6?! $6 *")
    check(nags?.game.moves.count == 6, "move annotations ! ? and NAGs")
    let nested = Game.parsePGN("1. e4 (1. d4 d5 (1... Nf6 2. c4 {deep} (2. Nf3))) 1... c5 {Sicilian} 2. Nf3 *")
    check(nested?.game.moves.map(\.uci) == ["e2e4", "c7c5", "g1f3"], "nested variations are skipped")
    let dots = Game.parsePGN("1.e4 e5 2.Nf3 Nc6 3...a6 *")
    check(dots == nil || dots?.game.moves.count == 5, "compact move numbers (1.e4) parse or reject cleanly")
    check(Game.parsePGN("1. e4 e5 2. Nf3 Nc6 3.Bb5 a6 *")?.game.moves.count == 6, "move number with no space (3.Bb5)")
    let resign = Game.parsePGN("[Result \"0-1\"]\n\n1. f3 e5 2. g4 Qh4# 0-1")
    check(resign?.game.result == .blackWins("checkmate"), "fool's mate ends in mate")
    let headersOnly = Game.parsePGN("[Event \"Empty\"]\n[Result \"*\"]\n\n*")
    check(headersOnly == nil || headersOnly?.game.moves.isEmpty == true, "headers with no moves parse to an empty game (or are rejected)")
    // Two games in one file: the first one is imported.
    let two = Game.parsePGN("[White \"One\"]\n\n1. e4 *\n\n[White \"Two\"]\n\n1. d4 d5 *")
    check(two?.headers["White"] == "One" && two?.game.moves.count == 1, "first of several games")
}

// MARK: - Puzzle solving and scoring
section("Puzzles")
do {
    // Back-rank mate in one. Setup ...a6, then Rd8# (Re8# also mates, and must be accepted).
    let p = Puzzle(id: "t1", fen: "6k1/p4ppp/8/8/8/8/4RPPP/3R2K1 b - - 0 1", moves: ["a7a6", "d1d8"], rating: 900, themes: ["mateIn1", "backRankMate"])
    var run = PuzzleRun(p)
    check(run.puzzle.playerSide == .white, "player side is the side to move after the setup move")
    check(run.lastMove == mv("a7a6"), "setup move is shown as the last move")
    check(run.hint == mv("d1d8"), "hint is the next solution move")
    check(run.play(mv("g2g3")) == .wrong && run.mistakes == 1 && !run.solved, "a wrong move counts a mistake")
    check(run.play(mv("a1a2")) == .illegal && run.mistakes == 1, "an illegal move is not a mistake")
    check(run.play(mv("d1d8")) == .solved && run.solved && run.hint == nil, "the solution solves it")
    check(run.play(mv("d8d7")) == .solved, "moves after solving are ignored")
    var alt = PuzzleRun(p)
    check(alt.play(mv("e2e8")) == .solved, "another mating move is accepted instead of the listed one")

    // Two moves: Rd8+ Rxd8 (played for the player) Rxd8#.
    let two = Puzzle(id: "t2", fen: "r5k1/p4ppp/8/8/8/8/3R1PPP/3R2K1 b - - 0 1", moves: ["a7a6", "d2d8", "a8d8", "d1d8"], rating: 1200, themes: [])
    var r2 = PuzzleRun(two)
    if case .correct(let reply) = r2.play(mv("d2d8")) { check(reply == mv("a8d8"), "reply returned") } else { check(false, "first move should be correct") }
    check(r2.lastMove == mv("a8d8") && r2.position.sideToMove == .white && !r2.solved, "reply applied, puzzle continues")
    check(r2.play(mv("d1d8")) == .solved && r2.mistakes == 0, "second move solves it with no mistakes")

    // Promotion: the player's plain pawn move is completed with the expected piece.
    let promo = Puzzle(id: "t3", fen: "k7/4P3/K7/8/8/8/8/8 b - - 0 1", moves: ["a8b8", "e7e8q"], rating: 800, themes: ["promotion"])
    var r3 = PuzzleRun(promo)
    check(r3.play(Move(from: Sq.parse("e7")!, to: Sq.parse("e8")!, promotion: nil)) == .solved, "promotion without a chosen piece")

    // Rating: equal ratings move by k/2; beating a harder puzzle gains more; result stays in 100...3200.
    check(PuzzleRating.update(1500, puzzle: 1500, won: true) == 1512 && PuzzleRating.update(1500, puzzle: 1500, won: false) == 1488, "equal ratings ±12")
    check(PuzzleRating.update(1500, puzzle: 1900, won: true) > PuzzleRating.update(1500, puzzle: 1100, won: true), "harder puzzle gains more")
    check(PuzzleRating.update(1500, puzzle: 1100, won: false) < PuzzleRating.update(1500, puzzle: 1900, won: false), "easier puzzle costs more")
    check(PuzzleRating.update(100, puzzle: 2500, won: false) == 100 && PuzzleRating.update(3200, puzzle: 600, won: true) == 3200, "clamped to 100...3200")

    // Daily rule: 2026-01-01 is day 0 everywhere; the index wraps.
    var utc = Calendar(identifier: .gregorian); utc.timeZone = TimeZone(identifier: "UTC")!
    let jan1 = utc.date(from: DateComponents(year: 2026, month: 1, day: 1, hour: 12))!
    check(DailyPuzzle.dayNumber(jan1, calendar: utc) == 0, "day 0 is 2026-01-01")
    check(DailyPuzzle.dayNumber(jan1.addingTimeInterval(86400 * 400), calendar: utc) == 400, "day 400")
    check(DailyPuzzle.dayNumber(jan1.addingTimeInterval(-86400), calendar: utc) == -1, "the day before is -1")
}

// MARK: - Bundled data
section("Bundled data")
for name in ["daily", "quick", "tv-puzzles"] {
    guard let d = try? Data(contentsOf: resources.appendingPathComponent("\(name).json")),
          let list = try? JSONDecoder().decode([Puzzle].self, from: d) else { check(false, "load \(name).json"); continue }
    var bad = 0, unsolvable = 0
    for p in list {
        guard let start = Position(fen: p.fen), let setup = p.setupMove, start.isLegal(setup), !p.solution.isEmpty else { bad += 1; continue }
        var run = PuzzleRun(p)
        var outcome: PuzzleRun.Outcome = .wrong
        for _ in 0..<p.solution.count { guard let h = run.hint else { break }; outcome = run.play(h); if outcome == .solved || outcome == .illegal || outcome == .wrong { break } }
        if outcome != .solved { unsolvable += 1 }
    }
    check(!list.isEmpty && bad == 0 && unsolvable == 0, "\(name).json: \(list.count) puzzles, \(bad) bad, \(unsolvable) not solvable by their own solution")
    check(Set(list.map(\.id)).count == list.count, "\(name).json ids are unique")
}
if let d = try? Data(contentsOf: resources.appendingPathComponent("classics.json")), let games = try? JSONDecoder().decode([ClassicGame].self, from: d) {
    for c in games { check(Game.parsePGN(c.pgn) != nil, "classic \(c.id) parses") }
    check(games.count >= 10, "\(games.count) classic games")
} else { check(false, "load classics.json") }

print("\n\(passes) passed, \(failures) failed")
exit(failures == 0 ? 0 : 1)
