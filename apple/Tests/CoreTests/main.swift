// ChessCore test runner. Build + run with apple/Tests/run-core-tests.sh

import Foundation

nonisolated(unsafe) var failures = 0
nonisolated(unsafe) var checks = 0

func check(_ cond: Bool, _ msg: @autoclosure () -> String, file: String = #file, line: Int = #line) {
    checks += 1
    if !cond {
        failures += 1
        print("  FAIL (line \(line)): \(msg())")
    }
}

func now() -> Double { Double(DispatchTime.now().uptimeNanoseconds) / 1e9 }

func section(_ name: String) { print("\n== \(name)") }

// MARK: - Perft

section("Perft")
let perftCases: [(String, String, Int, Int)] = [
    ("start", Position.startFEN, 5, 4_865_609),
    ("kiwipete", "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", 4, 4_085_603),
    ("pos3", "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", 5, 674_624),
    ("pos4", "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", 4, 422_333),
    ("pos5", "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", 4, 2_103_487),
]
var perftNodes = 0
var perftTime = 0.0
for (name, fen, depth, expected) in perftCases {
    guard let p = Position(fen: fen) else { check(false, "bad FEN \(fen)"); continue }
    let t0 = now()
    let n = Engine.perft(p, depth: depth)
    let dt = now() - t0
    perftNodes += n
    perftTime += dt
    check(n == expected, "perft \(name) d\(depth) = \(n), expected \(expected)")
    print(String(format: "  %-9@ depth %d: %10d %@  %.2fs  %.1f Mnps", name as NSString, depth, n, (n == expected ? "ok" : "WRONG") as NSString, dt, Double(n) / dt / 1e6))
}
print(String(format: "  perft total: %d nodes in %.2fs = %.1f M nodes/s", perftNodes, perftTime, Double(perftNodes) / perftTime / 1e6))
// Shallow perft sanity (catches errors at small depths too)
do {
    let p = Position.start
    check(Engine.perft(p, depth: 1) == 20 && Engine.perft(p, depth: 2) == 400 && Engine.perft(p, depth: 3) == 8902, "start perft 1-3")
    let k = Position(fen: "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1")!
    check(Engine.perft(k, depth: 1) == 48 && Engine.perft(k, depth: 2) == 2039 && Engine.perft(k, depth: 3) == 97862, "kiwipete perft 1-3")
}

// MARK: - FEN

section("FEN")
let fens = [
    Position.startFEN,
    "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
    "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1",
    "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8",
    "rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3",
    "4k3/8/8/8/8/8/8/4K2R b K - 12 40",
]
for f in fens {
    let p = Position(fen: f)
    check(p != nil, "parse \(f)")
    check(p?.fen == f, "round trip \(f) -> \(p?.fen ?? "nil")")
    if let p = p { check(Position(fen: p.fen) == p, "equality after round trip \(f)") }
}
check(Position(fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1")?.fen == "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
      "non-capturable en passant square is dropped")
check(Position(fen: "8/8/8/8/8/8/8/8 w - - 0 1") == nil, "reject no kings")
check(Position(fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN w KQkq - 0 1") == nil, "reject short rank")
check(Position(fen: "4k3/8/8/8/8/8/8/R3K2R") != nil, "FEN without clocks")
check(Position.start.zobrist == Position(fen: Position.startFEN)!.zobrist, "zobrist stable")
do {
    var p = Position.start
    for u in ["g1f3", "g8f6", "f3g1", "f6g8"] { p.play(Move(uci: u)!) }
    check(p.zobrist == Position.start.zobrist, "zobrist after transposition back to start")
    check(p.isSameSetup(.start) && p != .start, "same setup, different clocks")
}
check(Sq.name(0) == "a1" && Sq.name(63) == "h8" && Sq.parse("e4") == 28 && Sq.file(28) == 4 && Sq.rank(28) == 3, "Sq helpers")
check(Move(uci: "e7e8q") == Move(from: 52, to: 60, promotion: .queen) && Move(uci: "e7e8q")!.uci == "e7e8q", "Move uci")
check(Piece(.knight, .black).fenChar == "n" && Piece(.king, .white).symbol == "♔", "Piece chars")

// MARK: - SAN round trip on random positions

section("SAN")
var rng = SplitMix64(seed: 12345)
var sanChecked = 0
var sanPositions = 0
let sanT0 = now()
for _ in 0..<60 {
    var p = Position.start
    for _ in 0..<120 {
        let moves = p.legalMoves
        if moves.isEmpty || p.halfmoveClock >= 100 { break }
        sanPositions += 1
        for m in moves {
            let s = p.san(m)
            let back = p.move(fromSAN: s)
            if back != m { check(false, "SAN round trip \(m.uci) -> \(s) -> \(back?.uci ?? "nil") in \(p.fen)") }
            sanChecked += 1
        }
        // bias towards captures/promotions to reach interesting positions
        let caps = moves.filter { p.isCapture($0) || $0.promotion != nil }
        let pickFrom = (!caps.isEmpty && rng.next() % 3 == 0) ? caps : moves
        p.play(pickFrom[Int(rng.next() % UInt64(pickFrom.count))])
    }
}
print(String(format: "  %d moves in %d positions round-tripped in %.2fs", sanChecked, sanPositions, now() - sanT0))
do {
    let p = Position(fen: "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1")!
    check(p.san(Move(uci: "e1g1")!) == "O-O", "O-O")
    check(p.san(Move(uci: "e1c1")!) == "O-O-O", "O-O-O")
    check(p.move(fromSAN: "0-0") == Move(uci: "e1g1"), "0-0 parse")
    check(p.move(fromSAN: "O-O-O+") == Move(uci: "e1c1"), "O-O-O parse")
    check(p.san(Move(uci: "e5f7")!) == "Nxf7", "Nxf7")
    check(p.san(Move(uci: "c3b5")!) == "Nb5", "Nb5 (other knight cannot reach)")
    check(p.move(fromSAN: "Nxf7!?") == Move(uci: "e5f7"), "annotation tolerant")
    check(p.move(fromSAN: "Ne5f7") == Move(uci: "e5f7"), "over-disambiguated")
    check(p.move(fromSAN: "e5f7") == Move(uci: "e5f7"), "UCI as SAN")
    let q = Position(fen: "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8")!
    check(q.san(Move(uci: "d7c8q")!) == "dxc8=Q", "capture promotion SAN")
    check(q.move(fromSAN: "dxc8=N") == Move(uci: "d7c8n"), "underpromotion parse")
    check(q.move(fromSAN: "dxc8Q") == Move(uci: "d7c8q"), "promotion without =")
    let r = Position(fen: "4k3/8/8/8/8/8/4K3/R6R w - - 0 1")!
    check(r.san(Move(uci: "a1d1")!) == "Rad1", "file disambiguation")
    let r2 = Position(fen: "4k3/8/8/R7/8/8/8/R3K3 w - - 0 1")!
    check(r2.san(Move(uci: "a1a3")!) == "R1a3", "rank disambiguation")
    let ep = Position(fen: "rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3")!
    check(ep.san(Move(uci: "e5f6")!) == "exf6", "en passant SAN")
    check(ep.isCapture(Move(uci: "e5f6")!), "en passant is capture")
    let m1 = Position(fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1")!
    check(m1.san(Move(uci: "d1d8")!) == "Rd8#", "mate suffix")
}

// MARK: - PGN

section("PGN")
let pgnText = """
[Event "Test \\"quoted\\""]
[Site "Here"]
[White "Alice"]
[Black "Bob"]
[Result "1-0"]

1. e4 {best by test} e5 2. Nf3 (2. f4 exf4 {gambit} (2... d5 3. exd5)) 2... Nc6 $1 3. Bb5 a6?! 4. Ba4 Nf6
5. O-O Be7 ; a line comment
6. Re1 b5 7.Bb3 d6 8. c3 O-O $14 9. h3 1-0

[Event "Second game"]
1. d4 d5 *
"""
if let parsed = Game.parsePGN(pgnText) {
    check(parsed.headers["White"] == "Alice" && parsed.headers["Event"] == "Test \"quoted\"", "headers \(parsed.headers)")
    check(parsed.game.moves.count == 17, "17 plies, got \(parsed.game.moves.count)")
    check(parsed.game.current.fen == "r1bq1rk1/2p1bppp/p1np1n2/1p2p3/4P3/1BP2N1P/PP1P1PP1/RNBQR1K1 b - - 0 9", "final FEN \(parsed.game.current.fen)")
    let out = parsed.game.pgn(headers: parsed.headers)
    if let again = Game.parsePGN(out) {
        check(again.game.moves == parsed.game.moves, "PGN export round trip")
        check(again.headers["Event"] == "Test \"quoted\"", "escaped header round trip")
    } else {
        check(false, "re-parse exported PGN:\n\(out)")
    }
} else {
    check(false, "parse PGN")
}
do {
    let fenPGN = """
    [SetUp "1"]
    [FEN "4k3/8/8/8/8/8/4P3/4K3 b - - 0 30"]

    30... Kd7 31. e4 Kc6 *
    """
    let g = Game.parsePGN(fenPGN)
    check(g?.game.moves.count == 3, "PGN with FEN start")
    let out = g?.game.pgn() ?? ""
    check(out.contains("30... Kd7 31. e4 Kc6"), "black-to-move numbering: \(out)")
    check(Game.parsePGN("1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#")?.game.result == .whiteWins("checkmate"), "headerless PGN, scholar's mate")
    check(Game.parsePGN("1. e4 e5 2. Ke3") == nil, "illegal move rejected")
}

// MARK: - Game results

section("Results")
do {
    var g = Game()
    for s in ["f3", "e5", "g4", "Qh4#"] { check(g.play(san: s), "play \(s)") }
    check(g.result == .blackWins("checkmate"), "fool's mate: \(g.result)")
    check(g.result.pgn == "0-1" && g.result.text == "Black wins by checkmate", "result text")
    check(g.sans.last == "Qh4#", "san recorded")
    g.undo()
    check(g.result == .ongoing && g.moves.count == 3 && g.positions.count == 4, "undo")
    check(!g.play(Move(uci: "e1e3")!), "illegal move refused")

    let stale = Game(start: Position(fen: "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")!)
    check(stale.result == .draw("stalemate"), "stalemate: \(stale.result)")
    check(stale.current.isStalemate && !stale.current.isCheckmate, "stalemate flags")
    let insuff = Game(start: Position(fen: "8/8/8/4k3/8/8/8/4K1N1 w - - 0 1")!)
    check(insuff.result == .draw("insufficient material"), "insufficient: \(insuff.result)")
    check(Position(fen: "8/8/3b4/4k3/8/8/8/4KB2 w - - 0 1")!.isInsufficientMaterial == false, "opposite bishops: sufficient")
    check(Position(fen: "8/8/4b3/4k3/8/8/8/4KB2 w - - 0 1")!.isInsufficientMaterial == true, "same-colour bishops: insufficient")
    let fifty = Game(start: Position(fen: "8/8/8/4k3/8/8/1R6/4K3 w - - 100 80")!)
    check(fifty.result == .draw("fifty-move rule"), "50-move: \(fifty.result)")
    var rep = Game()
    for s in ["Nf3", "Nf6", "Ng1", "Ng8", "Nf3", "Nf6", "Ng1"] { rep.play(san: s) }
    check(rep.result == .ongoing, "twofold is not a draw")
    rep.play(san: "Ng8")
    check(rep.result == .draw("threefold repetition"), "threefold: \(rep.result)")
}

// MARK: - Engine tactics

section("Engine")
let engine = Engine(hashMB: 16)
do {
    let p = Position(fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1")!
    let lines = engine.search(p, limits: SearchLimits(depth: 4))
    check(lines.first?.pv.first == Move(uci: "d1d8") && lines.first?.mate == 1, "mate in 1: \(lines.first?.pv.first?.uci ?? "-") mate \(String(describing: lines.first?.mate))")
    let s = Position(fen: "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4")!
    let l2 = engine.search(s, limits: SearchLimits(depth: 3))
    check(l2.first?.pv.first == Move(uci: "h5f7") && l2.first?.mate == 1, "scholar mate in 1")
    let m2 = Position(fen: "7k/8/8/8/8/8/1R6/R3K3 w - - 0 1")!
    let l3 = engine.search(m2, limits: SearchLimits(depth: 6))
    check(l3.first?.mate == 2 && ["a1a7", "b2b7"].contains(l3.first?.pv.first?.uci ?? ""), "mate in 2 (rook ladder): \(l3.first?.pv.map { $0.uci } ?? []) mate \(String(describing: l3.first?.mate))")
    let m2b = Position(fen: "r2qkb1r/pp2nppp/3p4/2pNN1B1/2BnP3/3P4/PPP2PPP/R2bK2R w KQkq - 1 0")!
    let l4 = engine.search(m2b, limits: SearchLimits(depth: 6))
    check(l4.first?.mate == 2 && l4.first?.pv.first == Move(uci: "d5f6"), "mate in 2 (Nf6+): \(l4.first?.pv.map { $0.uci } ?? []) mate \(String(describing: l4.first?.mate))")
    // Being mated: the only legal move (Kg1) allows Qg2#
    let losing = Position(fen: "8/8/8/8/8/5k2/4q3/7K w - - 0 1")!
    let l5 = engine.search(losing, limits: SearchLimits(depth: 4))
    check(l5.first?.mate == -1, "side to move gets mated in 1: \(String(describing: l5.first?.mate))")
    // Wins material: queen hanging to the bishop
    let hang = Position(fen: "rnb1kbnr/pppp1ppp/8/4p1q1/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 3")!
    check(engine.search(hang, limits: SearchLimits(depth: 5)).first?.pv.first == Move(uci: "c1g5"), "captures hanging queen")
    // Stalemate/draw awareness: no legal moves -> empty result
    check(engine.search(Position(fen: "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")!, limits: SearchLimits(depth: 3)).isEmpty, "no moves -> []")
    // multiPV and searchMoves
    let mp = engine.search(.start, limits: SearchLimits(depth: 6), multiPV: 3)
    check(mp.count == 3 && Set(mp.map { $0.pv[0] }).count == 3, "multiPV 3 distinct lines")
    let sm = engine.search(.start, limits: SearchLimits(depth: 5), searchMoves: [Move(uci: "a2a3")!])
    check(sm.first?.pv.first == Move(uci: "a2a3"), "searchMoves restricts root")
    // Repetition: with history the engine sees a draw by repetition
    let ev = engine.evaluate(.start)
    check(abs(ev) < 60, "start eval near 0: \(ev)")
    // Eval symmetry
    let sym = Position(fen: "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4")!
    let mir = Position(fen: "rnbqk2r/pppp1ppp/5n2/2b1p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R b KQkq - 4 4")!
    check(engine.evaluate(sym) == engine.evaluate(mir), "eval colour symmetry \(engine.evaluate(sym)) vs \(engine.evaluate(mir))")
    // stop() from another thread
    let stopEngine = Engine(hashMB: 8)
    let t0 = now()
    DispatchQueue.global().asyncAfter(deadline: .now() + 0.2) { stopEngine.stop() }
    let infLines = stopEngine.search(.start, limits: SearchLimits())
    let stopDt = now() - t0
    check(!infLines.isEmpty && stopDt < 0.6, String(format: "stop() returns promptly (%.3fs)", stopDt))
    // Node limit
    let nl = engine.search(.start, limits: SearchLimits(nodes: 50_000))
    check(!nl.isEmpty && nl.last!.nodes < 200_000, "node limit")
}

// MARK: - Depth in 1 s

section("Speed")
let middlegames = [
    ("middlegame", "r2q1rk1/pp2bppp/2n1bn2/3p4/3P4/2NBPN2/PP3PPP/R1BQ1RK1 w - - 0 10"),
    ("kiwipete", "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1"),
    ("start", Position.startFEN),
]
for (name, fen) in middlegames {
    let e = Engine(hashMB: 16)
    let p = Position(fen: fen)!
    let t0 = now()
    let lines = e.search(p, limits: SearchLimits(movetimeMs: 1000))
    let dt = now() - t0
    if let l = lines.first {
        let sc = l.mate.map { "mate \($0)" } ?? "cp \(l.scoreCP ?? 0)"
        print(String(format: "  %-10@ depth %2d (seldepth %2d) in 1s, %8d nodes by %4dms, %.0f knps, %@, pv %@", name as NSString, l.depth, l.seldepth, l.nodes,
                     l.timeMs, Double(l.nodes) / Double(max(1, l.timeMs)), sc as NSString, l.pv.prefix(6).map { $0.uci }.joined(separator: " ") as NSString))
        if name == "middlegame" { check(l.depth >= 10, "depth >= 10 in 1s from middlegame (got \(l.depth))") }
    }
    check(dt < 1.5, String(format: "movetime 1000 respected (%.2fs)", dt))
}

// MARK: - Strength-limited play

section("Elo")
for elo in [400, 1200, 2000] {
    let e = Engine(hashMB: 8)
    var p = Position.start
    var ok = true
    let t0 = now()
    for ply in 0..<12 {
        guard let m = e.bestMove(p, elo: elo, movetimeMs: 150, seed: UInt64(ply + elo)) else { ok = false; break }
        if !p.isLegal(m) { ok = false; break }
        p.play(m)
    }
    check(ok, "elo \(elo) plays 12 legal moves")
    // Determinism with seed
    let a = Engine(hashMB: 8).bestMove(.start, elo: elo, movetimeMs: 150, seed: 99)
    let b = Engine(hashMB: 8).bestMove(.start, elo: elo, movetimeMs: 150, seed: 99)
    check(a == b, "elo \(elo) deterministic with seed: \(a?.uci ?? "-") vs \(b?.uci ?? "-")")
    print(String(format: "  elo %4d: 12 moves in %.2fs, final %@", elo, now() - t0, p.fen as NSString))
}
do {
    // Low Elo still finds mate in 1 most of the time and never returns nil when moves exist.
    let p = Position(fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1")!
    var found = 0
    for s in 0..<20 { if engine.bestMove(p, elo: 2000, movetimeMs: 100, seed: UInt64(s)) == Move(uci: "d1d8") { found += 1 } }
    check(found >= 18, "elo 2000 finds mate in 1 (\(found)/20)")
    let sem = DispatchSemaphore(value: 0)
    final class Box: @unchecked Sendable { var m: Move? }
    let box = Box()
    let asyncEngine = Engine(hashMB: 4)
    Task.detached {
        box.m = await asyncEngine.bestMove(.start, elo: 1500, movetimeMs: 100)
        sem.signal()
    }
    _ = sem.wait(timeout: .now() + 5)
    check(box.m.map { Position.start.isLegal($0) } ?? false, "async bestMove")
}

// MARK: - UCI

section("UCI")
final class Collector: @unchecked Sendable {
    private let lock = NSLock()
    private var lines: [String] = []
    func add(_ s: String) { lock.lock(); lines.append(s); lock.unlock() }
    var all: [String] { lock.lock(); defer { lock.unlock() }; return lines }
    func clear() { lock.lock(); lines.removeAll(); lock.unlock() }
    func wait(for prefix: String, timeout: Double) -> String? {
        let end = now() + timeout
        while now() < end {
            if let l = all.first(where: { $0.hasPrefix(prefix) }) { return l }
            usleep(2000)
        }
        return nil
    }
}
do {
    let out = Collector()
    let uci = UCIAdapter(send: { out.add($0) })
    uci.receive("uci")
    check(out.all.contains("id name Chess Core") && out.all.contains("id author A Hacker's Guide"), "uci id")
    check(out.all.last == "uciok", "uciok")
    uci.receive("isready")
    check(out.all.last == "readyok", "readyok")
    out.clear()
    uci.receive("ucinewgame")
    uci.receive("position startpos moves e2e4 e7e5 g1f3")
    let t0 = now()
    uci.receive("go movetime 200")
    let bm = out.wait(for: "bestmove", timeout: 3)
    let dt = now() - t0
    check(bm != nil, "bestmove after go movetime 200")
    if let bm = bm {
        let parts = bm.split(separator: " ")
        var p = Position.start
        for u in ["e2e4", "e7e5", "g1f3"] { p.play(Move(uci: u)!) }
        check(parts.count >= 2 && Move(uci: String(parts[1])).map { p.isLegal($0) } == true, "bestmove legal: \(bm)")
        print(String(format: "  go movetime 200 -> %@ after %.3fs", bm as NSString, dt))
    }
    check(dt < 1.0, String(format: "movetime 200 honoured (%.3fs)", dt))
    check(out.all.contains { $0.hasPrefix("info depth") && $0.contains(" pv ") && $0.contains(" score ") && $0.contains(" nps ") }, "info lines")

    // isready during search, stop promptness, multipv
    out.clear()
    uci.receive("setoption name MultiPV value 2")
    uci.receive("position fen r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1")
    uci.receive("go infinite")
    usleep(300_000)
    uci.receive("isready")
    check(out.all.contains("readyok"), "readyok while searching")
    check(!out.all.contains { $0.hasPrefix("bestmove") }, "no bestmove before stop in infinite mode")
    check(out.all.contains { $0.contains("multipv 2") }, "multipv 2 info lines")
    let ts = now()
    uci.receive("stop")
    let bm2 = out.wait(for: "bestmove", timeout: 2)
    let stopDt = now() - ts
    check(bm2 != nil && stopDt < 0.5, String(format: "stop -> bestmove promptly (%.3fs) %@", stopDt, (bm2 ?? "none") as NSString))
    uci.receive("setoption name MultiPV value 1")

    // New go while one is running stops the old one; both produce a bestmove.
    out.clear()
    uci.receive("position startpos")
    uci.receive("go infinite")
    usleep(100_000)
    uci.receive("go movetime 100")
    let end = now() + 3
    while now() < end && out.all.filter({ $0.hasPrefix("bestmove") }).count < 2 { usleep(2000) }
    check(out.all.filter { $0.hasPrefix("bestmove") }.count == 2, "second go stops first; two bestmoves")

    // Clock-based go
    out.clear()
    uci.receive("position startpos moves d2d4")
    let tc = now()
    uci.receive("go wtime 10000 btime 10000 winc 100 binc 100")
    check(out.wait(for: "bestmove", timeout: 3) != nil, "go wtime/btime")
    print(String(format: "  go wtime 10000 btime 10000 -> %.3fs", now() - tc))

    // Strength-limited
    out.clear()
    uci.receive("setoption name UCI_LimitStrength value true")
    uci.receive("setoption name UCI_Elo value 1200")
    uci.receive("position startpos")
    uci.receive("go movetime 200")
    if let l = out.wait(for: "bestmove", timeout: 3), let m = Move(uci: String(l.split(separator: " ")[1])) {
        check(Position.start.isLegal(m), "limited-strength bestmove legal")
    } else {
        check(false, "limited-strength bestmove")
    }
    uci.receive("setoption name UCI_LimitStrength value false")

    // Mated position -> bestmove (none)
    out.clear()
    uci.receive("position fen 7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")
    uci.receive("go depth 5")
    check(out.wait(for: "bestmove", timeout: 2) == "bestmove (none)", "bestmove (none)")
    // go depth
    out.clear()
    uci.receive("position startpos")
    uci.receive("go depth 6")
    check(out.wait(for: "bestmove", timeout: 5) != nil && out.all.contains { $0.hasPrefix("info depth 6 ") }, "go depth 6")
    uci.receive("quit")
}

print("\n\(checks - failures)/\(checks) checks passed")
if failures > 0 {
    print("\(failures) FAILURE(S)")
    exit(1)
}
print("ALL TESTS PASSED")
