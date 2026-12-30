// ChessCore — original chess rules library and engine in pure Swift.
// Basic value types: squares, sides, pieces, moves.

import Foundation

/// 0...63, a1 = 0, b1 = 1, h1 = 7, a8 = 56, h8 = 63
public typealias Square = Int

public enum Sq {
    private static let fileLetters: [Character] = ["a", "b", "c", "d", "e", "f", "g", "h"]

    /// "e4" for 28. Returns "-" for an invalid square.
    public static func name(_ s: Square) -> String {
        guard s >= 0 && s < 64 else { return "-" }
        return String(fileLetters[s & 7]) + String(s >> 3 + 1)
    }

    /// Parses "e4" (case-insensitive) into a square index.
    public static func parse(_ s: String) -> Square? {
        let u = Array(s.lowercased().utf8)
        guard u.count == 2 else { return nil }
        let f = Int(u[0]) - 97, r = Int(u[1]) - 49
        guard f >= 0 && f < 8 && r >= 0 && r < 8 else { return nil }
        return r * 8 + f
    }

    public static func file(_ s: Square) -> Int { s & 7 }
    public static func rank(_ s: Square) -> Int { s >> 3 }
    /// Square from file 0...7 and rank 0...7.
    public static func make(file: Int, rank: Int) -> Square { rank * 8 + file }
}

public enum Side: Int, Codable, Sendable, CaseIterable {
    case white, black
    public var opposite: Side { self == .white ? .black : .white }
}

public enum PieceKind: Int, CaseIterable, Codable, Sendable {
    case pawn, knight, bishop, rook, queen, king

    /// "P", "N", "B", "R", "Q", "K"
    public var letter: String {
        switch self {
        case .pawn: return "P"
        case .knight: return "N"
        case .bishop: return "B"
        case .rook: return "R"
        case .queen: return "Q"
        case .king: return "K"
        }
    }

    /// Parses a piece letter (either case).
    public init?(letter: Character) {
        switch letter {
        case "P", "p": self = .pawn
        case "N", "n": self = .knight
        case "B", "b": self = .bishop
        case "R", "r": self = .rook
        case "Q", "q": self = .queen
        case "K", "k": self = .king
        default: return nil
        }
    }
}

public struct Piece: Hashable, Codable, Sendable {
    public let kind: PieceKind
    public let side: Side

    public init(_ kind: PieceKind, _ side: Side) {
        self.kind = kind
        self.side = side
    }

    /// Parses a FEN piece character ("K" = white king, "q" = black queen).
    public init?(fenChar c: Character) {
        guard let k = PieceKind(letter: c) else { return nil }
        self.kind = k
        self.side = c.isUppercase ? .white : .black
    }

    public var fenChar: Character {
        let l = Character(kind.letter)
        return side == .white ? l : Character(l.lowercased())
    }

    public var symbol: String {
        switch (side, kind) {
        case (.white, .king): return "♔"
        case (.white, .queen): return "♕"
        case (.white, .rook): return "♖"
        case (.white, .bishop): return "♗"
        case (.white, .knight): return "♘"
        case (.white, .pawn): return "♙"
        case (.black, .king): return "♚"
        case (.black, .queen): return "♛"
        case (.black, .rook): return "♜"
        case (.black, .bishop): return "♝"
        case (.black, .knight): return "♞"
        case (.black, .pawn): return "♟"
        }
    }
}

public struct Move: Hashable, Codable, Sendable, CustomStringConvertible {
    public let from: Square
    public let to: Square
    public let promotion: PieceKind?

    public init(from: Square, to: Square, promotion: PieceKind? = nil) {
        self.from = from
        self.to = to
        self.promotion = promotion
    }

    /// Parses UCI long algebraic notation: "e2e4", "e7e8q".
    public init?(uci: String) {
        let s = uci.trimmingCharacters(in: .whitespaces)
        guard s.count == 4 || s.count == 5 else { return nil }
        let chars = Array(s)
        guard let f = Sq.parse(String(chars[0...1])), let t = Sq.parse(String(chars[2...3])) else { return nil }
        var promo: PieceKind? = nil
        if chars.count == 5 {
            guard let k = PieceKind(letter: chars[4]), k != .pawn, k != .king else { return nil }
            promo = k
        }
        self.init(from: f, to: t, promotion: promo)
    }

    public var uci: String {
        var s = Sq.name(from) + Sq.name(to)
        if let p = promotion { s += p.letter.lowercased() }
        return s
    }

    public var description: String { uci }
}
