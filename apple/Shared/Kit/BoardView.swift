// A SwiftUI chessboard used by the native apps (TV, Watch, widgets, Vision Pro panels).
// Pieces are the Chessnut set (Apache-2.0) from Pieces.xcassets.
import SwiftUI

public struct BoardTheme: Sendable {
    public var light: Color, dark: Color, lastMove: Color, selected: Color, target: Color, check: Color
    /// Default: sage and bone (an original palette).
    public static let green = BoardTheme(light: Color(red: 0.91, green: 0.91, blue: 0.86), dark: Color(red: 0.42, green: 0.56, blue: 0.50),
                                         lastMove: Color(red: 0.96, green: 0.85, blue: 0.33).opacity(0.55), selected: Color(red: 0.98, green: 0.80, blue: 0.20).opacity(0.75),
                                         target: Color.black.opacity(0.28), check: Color.red.opacity(0.65))
    public static let ocean = BoardTheme(light: Color(red: 0.87, green: 0.91, blue: 0.95), dark: Color(red: 0.38, green: 0.52, blue: 0.68),
                                         lastMove: Color(red: 0.55, green: 0.85, blue: 0.95).opacity(0.5), selected: Color(red: 0.98, green: 0.80, blue: 0.20).opacity(0.7),
                                         target: Color.black.opacity(0.28), check: Color.red.opacity(0.65))
}

public func pieceImageName(_ p: Piece) -> String { (p.side == .white ? "w" : "b") + p.kind.letter.uppercased() }

/// Square index at visual row/column (row 0 at the top).
public func squareAt(row: Int, col: Int, flipped: Bool) -> Square { flipped ? (row * 8 + (7 - col)) : ((7 - row) * 8 + col) }

public struct PieceView: View {
    let piece: Piece
    public init(_ piece: Piece) { self.piece = piece }
    public var body: some View {
        Image(pieceImageName(piece)).resizable().interpolation(.high).aspectRatio(contentMode: .fit)
            .accessibilityLabel("\(piece.side == .white ? "White" : "Black") \(pieceName(piece.kind))")
    }
}
public func pieceName(_ k: PieceKind) -> String { ["pawn", "knight", "bishop", "rook", "queen", "king"][k.rawValue] }

/// Static board: position plus optional highlights. `coordinates` draws file/rank letters on the edge squares.
public struct BoardView: View {
    public var position: Position
    public var flipped = false
    public var lastMove: Move? = nil
    public var selected: Square? = nil
    public var targets: Set<Square> = []
    public var focus: Square? = nil
    public var theme: BoardTheme = .green
    public var coordinates = true
    public init(position: Position, flipped: Bool = false, lastMove: Move? = nil, selected: Square? = nil, targets: Set<Square> = [], focus: Square? = nil, theme: BoardTheme = .green, coordinates: Bool = true) {
        self.position = position; self.flipped = flipped; self.lastMove = lastMove; self.selected = selected; self.targets = targets; self.focus = focus; self.theme = theme; self.coordinates = coordinates
    }
    public var body: some View {
        GeometryReader { g in
            let s = min(g.size.width, g.size.height) / 8
            VStack(spacing: 0) {
                ForEach(0..<8, id: \.self) { row in
                    HStack(spacing: 0) {
                        ForEach(0..<8, id: \.self) { col in
                            SquareCell(position: position, sq: squareAt(row: row, col: col, flipped: flipped), size: s, lastMove: lastMove, selected: selected,
                                       isTarget: targets.contains(squareAt(row: row, col: col, flipped: flipped)), focused: focus == squareAt(row: row, col: col, flipped: flipped),
                                       theme: theme, rankLabel: coordinates && col == 0, fileLabel: coordinates && row == 7)
                        }
                    }
                }
            }
            .frame(width: s * 8, height: s * 8)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .aspectRatio(1, contentMode: .fit)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Chessboard. \(position.sideToMove == .white ? "White" : "Black") to move\(position.inCheck ? ", in check" : "").")
        .accessibilityValue(positionSummary(position))
    }
}

public struct SquareCell: View {
    let position: Position; let sq: Square; let size: CGFloat
    var lastMove: Move?; var selected: Square?; var isTarget: Bool; var focused: Bool
    var theme: BoardTheme; var rankLabel: Bool; var fileLabel: Bool
    public init(position: Position, sq: Square, size: CGFloat, lastMove: Move? = nil, selected: Square? = nil, isTarget: Bool = false, focused: Bool = false,
                theme: BoardTheme = .green, rankLabel: Bool = false, fileLabel: Bool = false) {
        self.position = position; self.sq = sq; self.size = size; self.lastMove = lastMove; self.selected = selected; self.isTarget = isTarget; self.focused = focused
        self.theme = theme; self.rankLabel = rankLabel; self.fileLabel = fileLabel
    }
    public var body: some View {
        let isLight = (Sq.file(sq) + Sq.rank(sq)) % 2 == 1
        let piece = position[sq]
        ZStack {
            Rectangle().fill(isLight ? theme.light : theme.dark)
            if let m = lastMove, m.from == sq || m.to == sq { Rectangle().fill(theme.lastMove) }
            if selected == sq { Rectangle().fill(theme.selected) }
            if let p = piece, p.kind == .king, p.side == position.sideToMove, position.inCheck {
                RadialGradient(colors: [theme.check, .clear], center: .center, startRadius: 0, endRadius: size * 0.6)
            }
            if let p = piece { PieceView(p).padding(size * 0.04) }
            if isTarget {
                if piece != nil { Circle().strokeBorder(theme.target, lineWidth: size * 0.08).padding(size * 0.02) }
                else { Circle().fill(theme.target).frame(width: size * 0.3, height: size * 0.3) }
            }
            if focused { Rectangle().strokeBorder(Color.white, lineWidth: max(2, size * 0.07)).shadow(color: .black.opacity(0.6), radius: 4) }
            if rankLabel || fileLabel {
                let c = isLight ? theme.dark : theme.light
                ZStack(alignment: .topLeading) {
                    Color.clear
                    if rankLabel { Text("\(Sq.rank(sq) + 1)").font(.system(size: size * 0.18, weight: .bold)).foregroundStyle(c).padding(size * 0.04) }
                }
                ZStack(alignment: .bottomTrailing) {
                    Color.clear
                    if fileLabel { Text(String(Sq.name(sq).prefix(1))).font(.system(size: size * 0.18, weight: .bold)).foregroundStyle(c).padding(size * 0.04) }
                }
            }
        }
        .frame(width: size, height: size)
    }
}

/// Spoken / readable description of a square for VoiceOver.
public func squareDescription(_ pos: Position, _ sq: Square) -> String {
    if let p = pos[sq] { return "\(Sq.name(sq)), \(p.side == .white ? "white" : "black") \(pieceName(p.kind))" }
    return "\(Sq.name(sq)), empty"
}

/// Piece list for VoiceOver, e.g. "White: king g1, rook f1, pawns f2, g2, h2. Black: king g8, queen d8."
public func positionSummary(_ pos: Position) -> String {
    [Side.white, Side.black].map { side -> String in
        let order: [PieceKind] = [.king, .queen, .rook, .bishop, .knight, .pawn]
        let parts = order.compactMap { k -> String? in
            let sqs = (0..<64).filter { pos[$0]?.side == side && pos[$0]?.kind == k }.map { Sq.name($0) }
            guard !sqs.isEmpty else { return nil }
            return "\(pieceName(k))\(sqs.count > 1 ? "s" : "") \(sqs.joined(separator: ", "))"
        }
        return "\(side == .white ? "White" : "Black"): \(parts.joined(separator: "; "))."
    }.joined(separator: " ")
}

/// SAN read aloud: "Nxf3+" → "Knight takes f3, check".
public func spokenMove(_ san: String) -> String {
    if san.hasPrefix("O-O-O") { return "Castle queenside" + (san.hasSuffix("#") ? ", checkmate" : san.hasSuffix("+") ? ", check" : "") }
    if san.hasPrefix("O-O") { return "Castle kingside" + (san.hasSuffix("#") ? ", checkmate" : san.hasSuffix("+") ? ", check" : "") }
    let names: [Character: String] = ["K": "King", "Q": "Queen", "R": "Rook", "B": "Bishop", "N": "Knight"]
    var out: [String] = [], body = san
    var suffix = ""
    if body.hasSuffix("#") { suffix = ", checkmate"; body.removeLast() } else if body.hasSuffix("+") { suffix = ", check"; body.removeLast() }
    var promo = ""
    if let eq = body.firstIndex(of: "=") { let p = body[body.index(after: eq)...]; promo = " promotes to \(names[p.first ?? "Q"]?.lowercased() ?? "queen")"; body = String(body[..<eq]) }
    if let f = body.first, let n = names[f] { out.append(n); body.removeFirst() } else { out.append("Pawn") }
    if let x = body.firstIndex(of: "x") {
        let from = body[..<x]; if !from.isEmpty { out.append("from \(from)") }
        out.append("takes \(body[body.index(after: x)...])")
    } else if body.count > 2 { out.append("from \(body.dropLast(2)) to \(body.suffix(2))") }
    else { out.append(body) }
    return out.joined(separator: " ") + promo + suffix
}
