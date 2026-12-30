// ChessCore — Game: move history, results, PGN import/export.

import Foundation

public enum GameResult: Equatable, Sendable {
    case ongoing
    case whiteWins(String)
    case blackWins(String)
    case draw(String)

    /// "1-0", "0-1", "1/2-1/2", "*"
    public var pgn: String {
        switch self {
        case .ongoing: return "*"
        case .whiteWins: return "1-0"
        case .blackWins: return "0-1"
        case .draw: return "1/2-1/2"
        }
    }

    /// e.g. "White wins by checkmate", "Draw by stalemate".
    public var text: String {
        switch self {
        case .ongoing: return "Game in progress"
        case .whiteWins(let r): return r.isEmpty ? "White wins" : "White wins by \(r)"
        case .blackWins(let r): return r.isEmpty ? "Black wins" : "Black wins by \(r)"
        case .draw(let r): return r.isEmpty ? "Draw" : "Draw by \(r)"
        }
    }

    public var isOver: Bool { self != .ongoing }
}

public struct Game: Sendable {
    public private(set) var start: Position
    public private(set) var moves: [Move] = []
    /// count = moves.count + 1
    public private(set) var positions: [Position]
    public private(set) var sans: [String] = []

    public init(start: Position = .start) {
        self.start = start
        self.positions = [start]
    }

    public var current: Position { positions[positions.count - 1] }

    /// Positions before the current one (for engine repetition detection).
    public var history: [Position] { Array(positions.dropLast()) }

    /// Plays a move; returns false (and does nothing) if it is illegal.
    @discardableResult
    public mutating func play(_ m: Move) -> Bool {
        let cur = current
        guard cur.isLegal(m) else { return false }
        let san = cur.san(m)
        var next = cur
        next.play(m)
        moves.append(m)
        sans.append(san)
        positions.append(next)
        return true
    }

    @discardableResult
    public mutating func play(san: String) -> Bool {
        guard let m = current.move(fromSAN: san) else { return false }
        return play(m)
    }

    public mutating func undo() {
        guard !moves.isEmpty else { return }
        moves.removeLast()
        sans.removeLast()
        positions.removeLast()
    }

    /// How many times the current position has occurred (same pieces, side, castling, en passant).
    public var repetitionCount: Int {
        let cur = current
        var count = 0
        // Only positions since the last irreversible move can repeat.
        let lookback = min(cur.halfmoveClock, positions.count - 1)
        var i = positions.count - 1
        while i >= positions.count - 1 - lookback {
            if positions[i].isSameSetup(cur) { count += 1 }
            i -= 1
        }
        return count
    }

    public var result: GameResult {
        let p = current
        if !p.hasLegalMove {
            if p.inCheckFast { return p.sideToMove == .white ? .blackWins("checkmate") : .whiteWins("checkmate") }
            return .draw("stalemate")
        }
        if p.isInsufficientMaterial { return .draw("insufficient material") }
        if p.halfmoveClock >= 100 { return .draw("fifty-move rule") }
        if repetitionCount >= 3 { return .draw("threefold repetition") }
        return .ongoing
    }

    // MARK: - PGN

    /// Parses the first game in a PGN text. Skips comments {}, ; comments, variations (), NAGs $n,
    /// move numbers and results; honours [FEN] / [SetUp]. Returns nil on an illegal or unreadable move.
    public static func parsePGN(_ text: String) -> (headers: [String: String], game: Game)? {
        var headers: [String: String] = [:]
        var tokens: [String] = []
        // "\r\n" is one Character in Swift, so normalise Windows/old-Mac line endings first.
        let chars = Array(text.replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\r", with: "\n"))
        let n = chars.count
        var i = 0
        var inMoves = false
        var finished = false

        func isSpace(_ c: Character) -> Bool { c == " " || c == "\t" || c == "\n" || c == "\r" || c == "\u{FEFF}" || c == "\u{00A0}" }

        func skipBrace() {
            // at "{"
            i += 1
            while i < n && chars[i] != "}" { i += 1 }
            i += 1
        }
        func skipLine() {
            while i < n && chars[i] != "\n" { i += 1 }
        }

        while i < n && !finished {
            let c = chars[i]
            if isSpace(c) { i += 1; continue }
            if c == "%" && (i == 0 || chars[i - 1] == "\n") { skipLine(); continue }
            if c == "[" {
                if inMoves { break } // next game begins
                // [Key "Value"]
                i += 1
                var key = ""
                while i < n && isSpace(chars[i]) { i += 1 }
                while i < n && !isSpace(chars[i]) && chars[i] != "\"" && chars[i] != "]" { key.append(chars[i]); i += 1 }
                while i < n && chars[i] != "\"" && chars[i] != "]" { i += 1 }
                var value = ""
                if i < n && chars[i] == "\"" {
                    i += 1
                    while i < n && chars[i] != "\"" {
                        if chars[i] == "\\" && i + 1 < n { i += 1 }
                        value.append(chars[i]); i += 1
                    }
                    i += 1
                }
                while i < n && chars[i] != "]" && chars[i] != "\n" { i += 1 }
                if i < n && chars[i] == "]" { i += 1 }
                if !key.isEmpty { headers[key] = value }
                continue
            }
            if c == "{" { skipBrace(); continue }
            if c == ";" { skipLine(); continue }
            if c == "(" {
                var depth = 0
                while i < n {
                    let d = chars[i]
                    if d == "{" { skipBrace(); continue }
                    if d == ";" { skipLine(); continue }
                    if d == "(" { depth += 1 } else if d == ")" { depth -= 1; if depth == 0 { i += 1; break } }
                    i += 1
                }
                continue
            }
            if c == ")" { i += 1; continue }
            if c == "$" {
                i += 1
                while i < n, chars[i].isNumber { i += 1 }
                continue
            }
            // Read a token
            var tok = ""
            while i < n && !isSpace(chars[i]) && !"{}();[$".contains(chars[i]) { tok.append(chars[i]); i += 1 }
            if tok.isEmpty { i += 1; continue }
            if ["1-0", "0-1", "1/2-1/2", "½-½", "*"].contains(tok) {
                if inMoves || !tokens.isEmpty { finished = true }
                inMoves = true
                continue
            }
            // Strip a leading move number: "12.", "12...", "12.e4"
            var t = Substring(tok)
            if let f = t.first, f.isNumber {
                var j = t.startIndex
                while j < t.endIndex && t[j].isNumber { j = t.index(after: j) }
                if j < t.endIndex && t[j] == "." {
                    while j < t.endIndex && t[j] == "." { j = t.index(after: j) }
                    t = t[j...]
                } else if j == t.endIndex {
                    inMoves = true
                    continue // bare number
                }
            }
            while t.first == "." { t = t.dropFirst() }
            inMoves = true
            if t.isEmpty { continue }
            let s = String(t)
            if s == "--" || s == "Z0" { return nil } // null moves are not supported
            if ["!", "?", "!!", "??", "!?", "?!", "+-", "-+", "=", "+/-", "-/+", "+=", "=+", "N", "\u{221E}"].contains(s) { continue }
            tokens.append(s)
        }

        var startPos = Position.start
        if let fen = headers["FEN"], headers["SetUp"] != "0" {
            guard let p = Position(fen: fen) else { return nil }
            startPos = p
        }
        if headers.isEmpty && tokens.isEmpty { return nil }
        var game = Game(start: startPos)
        for t in tokens {
            if !game.play(san: t) { return nil }
        }
        return (headers, game)
    }

    /// Exports the game as PGN. Seven-tag-roster headers are filled with "?" when missing.
    public func pgn(headers: [String: String] = [:]) -> String {
        var h = headers
        let res = h["Result"] ?? result.pgn
        h["Result"] = res
        let roster = ["Event", "Site", "Date", "Round", "White", "Black", "Result"]
        let defaults = ["Event": "?", "Site": "?", "Date": "????.??.??", "Round": "?", "White": "?", "Black": "?"]
        for (k, v) in defaults where h[k] == nil { h[k] = v }
        if start.fen != Position.startFEN {
            h["SetUp"] = "1"
            h["FEN"] = start.fen
        }
        func esc(_ s: String) -> String { s.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"") }
        var out = ""
        for k in roster { out += "[\(k) \"\(esc(h[k] ?? "?"))\"]\n" }
        for k in h.keys.sorted() where !roster.contains(k) { out += "[\(k) \"\(esc(h[k]!))\"]\n" }
        out += "\n"

        var words: [String] = []
        var moveNo = start.fullmoveNumber
        var white = start.sideToMove == .white
        for (idx, s) in sans.enumerated() {
            if white {
                words.append("\(moveNo). \(s)")
            } else {
                if idx == 0 { words.append("\(moveNo)... \(s)") } else { words.append(s) }
                moveNo += 1
            }
            white.toggle()
        }
        words.append(res)
        var line = ""
        for w in words {
            if !line.isEmpty && line.count + 1 + w.count > 79 {
                out += line + "\n"
                line = w
            } else {
                line += line.isEmpty ? w : " " + w
            }
        }
        out += line + "\n"
        return out
    }
}
