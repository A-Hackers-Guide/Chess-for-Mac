// Puzzle data and logic shared by the native apps (TV, Watch, widgets, Vision 3D board).
// Puzzles are from the Lichess puzzle database (CC0). The first move in `moves` is the opponent's setup move;
// the player then has to find every other move (the opponent's replies are played automatically).
import Foundation

public struct Puzzle: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let fen: String
    public let moves: [String]
    public let rating: Int
    public let themes: [String]

    /// Position the player solves from (after the setup move).
    public var startPosition: Position {
        var p = Position(fen: fen) ?? .start
        if let first = moves.first.flatMap(Move.init(uci:)), p.isLegal(first) { p.play(first) }
        return p
    }
    public var setupMove: Move? { moves.first.flatMap(Move.init(uci:)) }
    public var solution: [Move] { moves.dropFirst().compactMap(Move.init(uci:)) }
    public var playerSide: Side { startPosition.sideToMove }
    public var playerMoveCount: Int { (moves.count) / 2 }
    public var themeText: String {
        let nice: [String: String] = ["mateIn1": "Mate in 1", "mateIn2": "Mate in 2", "mateIn3": "Mate in 3", "fork": "Fork", "pin": "Pin",
            "skewer": "Skewer", "hangingPiece": "Hanging piece", "discoveredAttack": "Discovered attack", "sacrifice": "Sacrifice",
            "endgame": "Endgame", "backRankMate": "Back-rank mate", "promotion": "Promotion", "deflection": "Deflection", "attraction": "Attraction",
            "trappedPiece": "Trapped piece", "doubleCheck": "Double check", "quietMove": "Quiet move", "zugzwang": "Zugzwang", "advancedPawn": "Advanced pawn"]
        return themes.compactMap { nice[$0] }.prefix(2).joined(separator: " · ")
    }
}

public enum PuzzleBank {
    private static var cache: [String: [Puzzle]] = [:]
    private static let lock = NSLock()
    /// name: "daily", "quick" or "tv-puzzles" (bundled JSON resources).
    public static func load(_ name: String, bundle: Bundle = .main) -> [Puzzle] {
        lock.lock(); defer { lock.unlock() }
        if let c = cache[name] { return c }
        guard let url = bundle.url(forResource: name, withExtension: "json"), let d = try? Data(contentsOf: url),
              let list = try? JSONDecoder().decode([Puzzle].self, from: d) else { return [] }
        cache[name] = list
        return list
    }
    /// A puzzle near `rating`, avoiding ids in `seen`.
    public static func pick(from list: [Puzzle], near rating: Int, seen: Set<String> = []) -> Puzzle? {
        guard !list.isEmpty else { return nil }
        for spread in [75, 150, 300, 600, 3000] {
            let c = list.filter { abs($0.rating - rating) <= spread && !seen.contains($0.id) }
            if let p = c.randomElement() { return p }
        }
        return list.randomElement()
    }
}

/// The daily puzzle: the same one on every device and in the web app (web/data/daily.json uses the same list and rule).
public enum DailyPuzzle {
    /// Whole days from 2026-01-01 to the local calendar date of `date`.
    public static func dayNumber(_ date: Date = Date(), calendar: Calendar = .current) -> Int {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        var utc = Calendar(identifier: .gregorian); utc.timeZone = TimeZone(identifier: "UTC")!
        let d = utc.date(from: DateComponents(year: c.year, month: c.month, day: c.day))!
        let epoch = utc.date(from: DateComponents(year: 2026, month: 1, day: 1))!
        return Int((d.timeIntervalSince(epoch) / 86400).rounded(.down))
    }
    public static func puzzle(for date: Date = Date(), bundle: Bundle = .main) -> Puzzle? {
        let list = PuzzleBank.load("daily", bundle: bundle)
        guard !list.isEmpty else { return nil }
        let n = dayNumber(date)
        return list[((n % list.count) + list.count) % list.count]
    }
    public static func key(_ date: Date = Date()) -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }
}

/// Step-by-step solving. Any move that gives checkmate is accepted even if it isn't the listed one.
public struct PuzzleRun: Sendable {
    public let puzzle: Puzzle
    public private(set) var position: Position
    public private(set) var step = 0           // index into puzzle.solution
    public private(set) var mistakes = 0
    public private(set) var lastMove: Move?
    public var solved: Bool { step >= puzzle.solution.count }

    public init(_ p: Puzzle) { puzzle = p; position = p.startPosition; lastMove = p.setupMove }

    public enum Outcome: Equatable, Sendable { case correct(reply: Move?), solved, wrong, illegal }

    /// Try the player's move. On a correct move the opponent's reply (if any) is played too.
    public mutating func play(_ m: Move) -> Outcome {
        guard !solved else { return .solved }
        var mv = m
        // auto-queen if the player didn't choose, but respect the expected promotion
        if mv.promotion == nil, position[mv.from]?.kind == .pawn, Sq.rank(mv.to) == 0 || Sq.rank(mv.to) == 7 {
            let want = puzzle.solution[step]
            mv = Move(from: mv.from, to: mv.to, promotion: (want.from == mv.from && want.to == mv.to) ? (want.promotion ?? .queen) : .queen)
        }
        guard position.isLegal(mv) else { return .illegal }
        let expected = puzzle.solution[step]
        let after = position.after(mv)
        if mv == expected || after.isCheckmate {
            position = after; lastMove = mv; step += 1
            if after.isCheckmate { step = puzzle.solution.count }
            if solved { return .solved }
            let reply = puzzle.solution[step]
            if position.isLegal(reply) { position.play(reply); lastMove = reply }
            step += 1
            return solved ? .solved : .correct(reply: reply)
        }
        mistakes += 1
        return .wrong
    }
    /// The next move the player should find.
    public var hint: Move? { solved ? nil : puzzle.solution[step] }
}

/// Simple Elo-style rating for native puzzle play (TV, Watch).
public enum PuzzleRating {
    public static func update(_ rating: Int, puzzle: Int, won: Bool, k: Double = 24) -> Int {
        let exp = 1 / (1 + pow(10, Double(puzzle - rating) / 400))
        return max(100, min(3200, Int((Double(rating) + k * ((won ? 1 : 0) - exp)).rounded())))
    }
}
