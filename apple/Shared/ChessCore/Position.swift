// ChessCore — Position: bitboard board representation, move generation, FEN, SAN.

import Foundation

// Internal move encoding (UInt16): from | to << 6 | flag << 12.
// flag 0 = normal, 1...4 = promotion to knight/bishop/rook/queen (equal to PieceKind raw value),
// 5 = en passant, 6 = castling.
typealias IMove = UInt16
let flagEP = 5
let flagCastle = 6

@inline(__always) func mkMove(_ from: Int, _ to: Int, _ flag: Int = 0) -> IMove {
    IMove(truncatingIfNeeded: from | (to << 6) | (flag << 12))
}
@inline(__always) func mFrom(_ m: IMove) -> Int { Int(m & 63) }
@inline(__always) func mTo(_ m: IMove) -> Int { Int((m >> 6) & 63) }
@inline(__always) func mFlag(_ m: IMove) -> Int { Int(m >> 12) }
@inline(__always) func mPromo(_ m: IMove) -> Int { let f = Int(m >> 12); return (f >= 1 && f <= 4) ? f : 0 }

func publicMove(_ m: IMove) -> Move {
    let p = mPromo(m)
    return Move(from: mFrom(m), to: mTo(m), promotion: p != 0 ? PieceKind(rawValue: p) : nil)
}

public struct Position: Hashable, Sendable {
    typealias BB8 = (UInt64, UInt64, UInt64, UInt64, UInt64, UInt64, UInt64, UInt64)

    /// 0...5 piece kinds (both colours), 6 white pieces, 7 black pieces.
    var bbs: BB8 = (0, 0, 0, 0, 0, 0, 0, 0)
    /// Mailbox, one byte per square: 0 empty, else kind + 1 + side * 8.
    var mbox: BB8 = (0, 0, 0, 0, 0, 0, 0, 0)
    var stm: Int = 0
    /// 1 = K, 2 = Q, 4 = k, 8 = q
    var castling: Int = 0
    /// En-passant target square, only set when a pawn of the side to move could capture there; else -1.
    var epSq: Int = -1
    var hmc: Int = 0
    var fmn: Int = 1
    var key: UInt64 = 0

    // MARK: - Public API

    public static let startFEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
    public static var start: Position { Position(fen: startFEN)! }

    init() {}

    public subscript(_ sq: Square) -> Piece? {
        guard sq >= 0 && sq < 64 else { return nil }
        let c = code(sq)
        if c == 0 { return nil }
        return Piece(PieceKind(rawValue: (c & 7) - 1)!, (c >> 3) == 0 ? .white : .black)
    }

    public var sideToMove: Side {
        get { stm == 0 ? .white : .black }
        set {
            let s = newValue.rawValue
            if s != stm {
                if epSq >= 0 { key ^= tbl.zEp[epSq & 7]; epSq = -1 }
                stm = s
                key ^= tbl.zSide
            }
        }
    }

    public var halfmoveClock: Int {
        get { hmc }
        set { hmc = max(0, newValue) }
    }

    public var fullmoveNumber: Int {
        get { fmn }
        set { fmn = max(1, newValue) }
    }

    public var zobrist: UInt64 { key }

    /// Castling rights as a FEN field ("KQkq", "-").
    public var castlingRights: String {
        var s = ""
        if castling & 1 != 0 { s += "K" }
        if castling & 2 != 0 { s += "Q" }
        if castling & 4 != 0 { s += "k" }
        if castling & 8 != 0 { s += "q" }
        return s.isEmpty ? "-" : s
    }

    /// En-passant target square, if an en-passant capture is pseudo-legally available.
    public var enPassantSquare: Square? { epSq >= 0 ? epSq : nil }

    public var legalMoves: [Move] {
        withUnsafeTemporaryAllocation(of: IMove.self, capacity: 256) { buf -> [Move] in
            let p = buf.baseAddress!
            let n = legalInternal(p)
            var out: [Move] = []
            out.reserveCapacity(n)
            for i in 0..<n { out.append(publicMove(p[i])) }
            return out
        }
    }

    public func legalMoves(from: Square) -> [Move] {
        legalMoves.filter { $0.from == from }
    }

    public func isLegal(_ m: Move) -> Bool { internalMove(m) != nil }

    /// Plays a legal move. Illegal moves are ignored.
    public mutating func play(_ m: Move) {
        if let im = internalMove(m) { make(im) }
    }

    public func after(_ m: Move) -> Position {
        var p = self
        p.play(m)
        return p
    }

    public var inCheck: Bool { inCheckFast }

    public var isCheckmate: Bool { inCheckFast && !hasLegalMove }

    public var isStalemate: Bool { !inCheckFast && !hasLegalMove }

    /// Neither side can mate: K v K, K+minor v K, or only same-coloured bishops besides kings.
    public var isInsufficientMaterial: Bool {
        if (pcs(0) | pcs(3) | pcs(4)) != 0 { return false }
        let minors = pcs(1) | pcs(2)
        if popcount(minors) <= 1 { return true }
        if pcs(1) == 0 {
            let b = pcs(2)
            return (b & darkSquares) == 0 || (b & ~darkSquares) == 0
        }
        return false
    }

    public func isCapture(_ m: Move) -> Bool {
        guard m.to >= 0 && m.to < 64 && m.from >= 0 && m.from < 64 else { return false }
        let c = code(m.to)
        if c != 0 && (c >> 3) != stm { return true }
        let mover = code(m.from)
        return mover != 0 && (mover & 7) == 1 && m.to == epSq && (m.from & 7) != (m.to & 7)
    }

    public func kingSquare(_ side: Side) -> Square {
        let k = pcs(5) & col(side.rawValue)
        return k == 0 ? -1 : lsb(k)
    }

    /// All pieces on the board, keyed by square.
    public var pieces: [(square: Square, piece: Piece)] {
        var out: [(square: Square, piece: Piece)] = []
        for sq in 0..<64 { if let p = self[sq] { out.append((sq, p)) } }
        return out
    }

    public static func == (a: Position, b: Position) -> Bool {
        a.key == b.key && a.sameBoard(b) && a.hmc == b.hmc && a.fmn == b.fmn
    }

    public func hash(into hasher: inout Hasher) {
        hasher.combine(key)
        hasher.combine(hmc)
        hasher.combine(fmn)
    }

    /// True if both positions are the same for repetition purposes (pieces, side, castling, en passant).
    public func isSameSetup(_ o: Position) -> Bool { key == o.key && sameBoard(o) }

    func sameBoard(_ o: Position) -> Bool {
        bbs.0 == o.bbs.0 && bbs.1 == o.bbs.1 && bbs.2 == o.bbs.2 && bbs.3 == o.bbs.3 &&
            bbs.4 == o.bbs.4 && bbs.5 == o.bbs.5 && bbs.6 == o.bbs.6 && bbs.7 == o.bbs.7 &&
            stm == o.stm && castling == o.castling && epSq == o.epSq
    }

    // MARK: - Low-level access

    @inline(__always) func pcs(_ k: Int) -> UInt64 {
        withUnsafeBytes(of: bbs) { $0.load(fromByteOffset: k &<< 3, as: UInt64.self) }
    }
    @inline(__always) func col(_ s: Int) -> UInt64 { s == 0 ? bbs.6 : bbs.7 }
    @inline(__always) var occupied: UInt64 { bbs.6 | bbs.7 }
    @inline(__always) func code(_ sq: Int) -> Int {
        withUnsafeBytes(of: mbox) { Int($0[sq]) }
    }
    @inline(__always) func kingSq(_ s: Int) -> Int { lsb(pcs(5) & col(s)) }

    @inline(__always) mutating func xorBB(_ i: Int, _ b: UInt64) {
        withUnsafeMutableBytes(of: &bbs) { p in
            let v = p.load(fromByteOffset: i &<< 3, as: UInt64.self)
            p.storeBytes(of: v ^ b, toByteOffset: i &<< 3, as: UInt64.self)
        }
    }
    @inline(__always) mutating func setCode(_ sq: Int, _ c: Int) {
        withUnsafeMutableBytes(of: &mbox) { $0[sq] = UInt8(truncatingIfNeeded: c) }
    }

    @inline(__always) mutating func addPiece(_ sq: Int, _ kind: Int, _ side: Int) {
        let b = bit(sq)
        xorBB(kind, b); xorBB(6 &+ side, b)
        setCode(sq, kind &+ 1 &+ side &* 8)
        key ^= tbl.zPiece[(side &* 6 &+ kind) &* 64 &+ sq]
    }
    @inline(__always) mutating func removePiece(_ sq: Int, _ kind: Int, _ side: Int) {
        let b = bit(sq)
        xorBB(kind, b); xorBB(6 &+ side, b)
        setCode(sq, 0)
        key ^= tbl.zPiece[(side &* 6 &+ kind) &* 64 &+ sq]
    }
    @inline(__always) mutating func movePiece(_ from: Int, _ to: Int, _ kind: Int, _ side: Int) {
        let b = bit(from) | bit(to)
        xorBB(kind, b); xorBB(6 &+ side, b)
        setCode(to, code(from)); setCode(from, 0)
        key ^= tbl.zPiece[(side &* 6 &+ kind) &* 64 &+ from] ^ tbl.zPiece[(side &* 6 &+ kind) &* 64 &+ to]
    }

    // MARK: - Attacks

    @inline(__always) func attackersTo(_ sq: Int, _ occ: UInt64) -> UInt64 {
        (tbl.pawnAtt[sq] & pcs(0) & bbs.7) |
            (tbl.pawnAtt[64 &+ sq] & pcs(0) & bbs.6) |
            (tbl.knight[sq] & pcs(1)) |
            (tbl.king[sq] & pcs(5)) |
            (bishopAttacks(sq, occ) & (pcs(2) | pcs(4))) |
            (rookAttacks(sq, occ) & (pcs(3) | pcs(4)))
    }

    @inline(__always) func isAttacked(_ sq: Int, by side: Int, _ occ: UInt64) -> Bool {
        let them = col(side)
        if tbl.pawnAtt[(side ^ 1) &* 64 &+ sq] & pcs(0) & them != 0 { return true }
        if tbl.knight[sq] & pcs(1) & them != 0 { return true }
        if tbl.king[sq] & pcs(5) & them != 0 { return true }
        let bq = (pcs(2) | pcs(4)) & them
        if bq != 0 && bishopAttacks(sq, occ) & bq != 0 { return true }
        let rq = (pcs(3) | pcs(4)) & them
        if rq != 0 && rookAttacks(sq, occ) & rq != 0 { return true }
        return false
    }

    @inline(__always) var inCheckFast: Bool {
        isAttacked(kingSq(stm), by: stm ^ 1, occupied)
    }

    /// Pieces of the side to move that are pinned to their own king.
    func pinnedMask() -> UInt64 {
        let us = stm, them = us ^ 1
        let ksq = kingSq(us)
        let occ = occupied
        let snipers = ((rookAttacks(ksq, 0) & (pcs(3) | pcs(4))) | (bishopAttacks(ksq, 0) & (pcs(2) | pcs(4)))) & col(them)
        var pinned: UInt64 = 0
        var s = snipers
        while s != 0 {
            let sq = lsb(s); s &= s &- 1
            let b = tbl.between[ksq &* 64 &+ sq] & occ
            if b != 0 && b & (b &- 1) == 0 && b & col(us) != 0 { pinned |= b }
        }
        return pinned
    }

    /// Checks a pseudo-legal move for legality (king not left in check).
    @inline(__always) func isLegal(_ m: IMove, _ pinned: UInt64, _ inCheck: Bool) -> Bool {
        let from = mFrom(m), to = mTo(m), flag = mFlag(m)
        let us = stm
        if flag == flagCastle { return true } // generator checked everything
        let ksq = kingSq(us)
        if from == ksq {
            return !isAttacked(to, by: us ^ 1, occupied ^ bit(from))
        }
        if flag == flagEP || inCheck {
            var c = self
            c.make(m)
            return !c.isAttacked(ksq, by: us ^ 1, c.occupied)
        }
        return pinned & bit(from) == 0 || tbl.line[from &* 64 &+ to] & bit(ksq) != 0
    }

    // MARK: - Make move

    mutating func make(_ m: IMove) {
        let from = mFrom(m), to = mTo(m), flag = mFlag(m)
        let us = stm, them = us ^ 1
        let mover = code(from)
        let kind = (mover & 7) &- 1
        let captured = code(to)
        key ^= tbl.zCastle[castling]
        if epSq >= 0 { key ^= tbl.zEp[epSq & 7]; epSq = -1 }
        hmc &+= 1
        if flag == flagCastle {
            movePiece(from, to, 5, us)
            if to > from { movePiece(from &+ 3, from &+ 1, 3, us) } else { movePiece(from &- 4, from &- 1, 3, us) }
        } else {
            if flag == flagEP {
                removePiece(us == 0 ? to &- 8 : to &+ 8, 0, them)
                hmc = 0
            } else if captured != 0 {
                removePiece(to, (captured & 7) &- 1, them)
                hmc = 0
            }
            if kind == 0 {
                hmc = 0
                if flag >= 1 && flag <= 4 {
                    removePiece(from, 0, us)
                    addPiece(to, flag, us)
                } else {
                    movePiece(from, to, 0, us)
                    if (to ^ from) == 16 {
                        let e = (from &+ to) >> 1
                        if tbl.pawnAtt[us &* 64 &+ e] & pcs(0) & col(them) != 0 {
                            epSq = e
                            key ^= tbl.zEp[e & 7]
                        }
                    }
                }
            } else {
                movePiece(from, to, kind, us)
            }
        }
        castling &= Int(tbl.castleMask[from] & tbl.castleMask[to])
        key ^= tbl.zCastle[castling]
        if us == 1 { fmn &+= 1 }
        stm = them
        key ^= tbl.zSide
    }

    mutating func makeNull() {
        if epSq >= 0 { key ^= tbl.zEp[epSq & 7]; epSq = -1 }
        hmc &+= 1
        if stm == 1 { fmn &+= 1 }
        stm ^= 1
        key ^= tbl.zSide
    }

    // MARK: - Move generation

    /// Generates pseudo-legal moves. noisyOnly: captures, en passant and queen promotions only.
    func generate(_ list: UnsafeMutablePointer<IMove>, noisyOnly: Bool) -> Int {
        var n = 0
        let us = stm, them = us ^ 1
        let own = col(us), enemy = col(them), occ = own | enemy, empty = ~occ
        let targets = noisyOnly ? enemy : ~own

        @inline(__always) func emit(_ from: Int, _ bb: UInt64) {
            var b = bb
            while b != 0 {
                list[n] = mkMove(from, lsb(b)); n &+= 1
                b &= b &- 1
            }
        }
        @inline(__always) func emitPromos(_ from: Int, _ to: Int) {
            list[n] = mkMove(from, to, 4); n &+= 1
            if !noisyOnly {
                list[n] = mkMove(from, to, 1); n &+= 1
                list[n] = mkMove(from, to, 3); n &+= 1
                list[n] = mkMove(from, to, 2); n &+= 1
            }
        }

        // Pawns
        let pawns = pcs(0) & own
        let promoRank = us == 0 ? rank8 : rank1
        let push1: UInt64, push2: UInt64, capL: UInt64, capR: UInt64
        let up: Int, dL: Int, dR: Int
        if us == 0 {
            push1 = (pawns << 8) & empty
            push2 = ((push1 & rank3) << 8) & empty
            capL = ((pawns & ~fileA) << 7) & enemy
            capR = ((pawns & ~fileH) << 9) & enemy
            up = 8; dL = 7; dR = 9
        } else {
            push1 = (pawns >> 8) & empty
            push2 = ((push1 & rank6) >> 8) & empty
            capL = ((pawns & ~fileA) >> 9) & enemy
            capR = ((pawns & ~fileH) >> 7) & enemy
            up = -8; dL = -9; dR = -7
        }
        var b = capL & promoRank
        while b != 0 { let t = lsb(b); b &= b &- 1; emitPromos(t &- dL, t) }
        b = capR & promoRank
        while b != 0 { let t = lsb(b); b &= b &- 1; emitPromos(t &- dR, t) }
        b = push1 & promoRank
        while b != 0 { let t = lsb(b); b &= b &- 1; emitPromos(t &- up, t) }
        b = capL & ~promoRank
        while b != 0 { let t = lsb(b); b &= b &- 1; list[n] = mkMove(t &- dL, t); n &+= 1 }
        b = capR & ~promoRank
        while b != 0 { let t = lsb(b); b &= b &- 1; list[n] = mkMove(t &- dR, t); n &+= 1 }
        if !noisyOnly {
            b = push1 & ~promoRank
            while b != 0 { let t = lsb(b); b &= b &- 1; list[n] = mkMove(t &- up, t); n &+= 1 }
            b = push2
            while b != 0 { let t = lsb(b); b &= b &- 1; list[n] = mkMove(t &- 2 &* up, t); n &+= 1 }
        }
        if epSq >= 0 {
            var a = tbl.pawnAtt[them &* 64 &+ epSq] & pawns
            while a != 0 { let f = lsb(a); a &= a &- 1; list[n] = mkMove(f, epSq, flagEP); n &+= 1 }
        }

        // Pieces
        var p = pcs(1) & own
        while p != 0 { let f = lsb(p); p &= p &- 1; emit(f, tbl.knight[f] & targets) }
        p = pcs(2) & own
        while p != 0 { let f = lsb(p); p &= p &- 1; emit(f, bishopAttacks(f, occ) & targets) }
        p = pcs(3) & own
        while p != 0 { let f = lsb(p); p &= p &- 1; emit(f, rookAttacks(f, occ) & targets) }
        p = pcs(4) & own
        while p != 0 { let f = lsb(p); p &= p &- 1; emit(f, queenAttacks(f, occ) & targets) }
        let ksq = kingSq(us)
        emit(ksq, tbl.king[ksq] & targets)

        // Castling
        if !noisyOnly {
            let rights = us == 0 ? castling & 3 : castling & 12
            if rights != 0 && !isAttacked(ksq, by: them, occ) {
                let base = us == 0 ? 0 : 56
                let kRight = us == 0 ? 1 : 4, qRight = us == 0 ? 2 : 8
                if rights & kRight != 0 && occ & (UInt64(0x60) << UInt64(base)) == 0 &&
                    !isAttacked(base + 5, by: them, occ) && !isAttacked(base + 6, by: them, occ) {
                    list[n] = mkMove(base + 4, base + 6, flagCastle); n &+= 1
                }
                if rights & qRight != 0 && occ & (UInt64(0x0E) << UInt64(base)) == 0 &&
                    !isAttacked(base + 3, by: them, occ) && !isAttacked(base + 2, by: them, occ) {
                    list[n] = mkMove(base + 4, base + 2, flagCastle); n &+= 1
                }
            }
        }
        return n
    }

    /// Writes the legal moves into `list` and returns their count.
    func legalInternal(_ list: UnsafeMutablePointer<IMove>) -> Int {
        let n = generate(list, noisyOnly: false)
        let pinned = pinnedMask()
        let chk = inCheckFast
        var k = 0
        for i in 0..<n where isLegal(list[i], pinned, chk) {
            list[k] = list[i]; k += 1
        }
        return k
    }

    var hasLegalMove: Bool {
        withUnsafeTemporaryAllocation(of: IMove.self, capacity: 256) { buf in
            let p = buf.baseAddress!
            let n = generate(p, noisyOnly: false)
            let pinned = pinnedMask()
            let chk = inCheckFast
            for i in 0..<n where isLegal(p[i], pinned, chk) { return true }
            return false
        }
    }

    /// Finds the internal (flagged) legal move matching a public move.
    func internalMove(_ m: Move) -> IMove? {
        guard m.from >= 0 && m.from < 64 && m.to >= 0 && m.to < 64 else { return nil }
        let promo = m.promotion?.rawValue ?? 0
        return withUnsafeTemporaryAllocation(of: IMove.self, capacity: 256) { buf -> IMove? in
            let p = buf.baseAddress!
            let n = legalInternal(p)
            for i in 0..<n {
                let im = p[i]
                if mFrom(im) == m.from && mTo(im) == m.to && mPromo(im) == promo { return im }
            }
            return nil
        }
    }

    func hasNonPawnMaterial(_ side: Int) -> Bool {
        (pcs(1) | pcs(2) | pcs(3) | pcs(4)) & col(side) != 0
    }

    // MARK: - FEN

    public init?(fen: String) {
        let parts = fen.split(whereSeparator: { $0 == " " || $0 == "\t" || $0 == "\n" || $0 == "\r" }).map(String.init)
        guard parts.count >= 1 else { return nil }
        let rows = parts[0].split(separator: "/", omittingEmptySubsequences: false)
        guard rows.count == 8 else { return nil }
        var pos = Position()
        for (i, row) in rows.enumerated() {
            let r = 7 - i
            var f = 0
            for c in row {
                if let d = c.wholeNumberValue, d >= 1 && d <= 8 {
                    f += d
                } else if let pc = Piece(fenChar: c) {
                    guard f < 8 else { return nil }
                    pos.addPiece(r * 8 + f, pc.kind.rawValue, pc.side.rawValue)
                    f += 1
                } else {
                    return nil
                }
                if f > 8 { return nil }
            }
            guard f == 8 else { return nil }
        }
        // Exactly one king each; no pawns on the back ranks.
        guard popcount(pos.pcs(5) & pos.bbs.6) == 1, popcount(pos.pcs(5) & pos.bbs.7) == 1 else { return nil }
        guard pos.pcs(0) & (rank1 | rank8) == 0 else { return nil }

        let stmField = parts.count > 1 ? parts[1].lowercased() : "w"
        switch stmField {
        case "w": pos.stm = 0
        case "b": pos.stm = 1; pos.key ^= tbl.zSide
        default: return nil
        }

        var rights = 0
        if parts.count > 2 && parts[2] != "-" {
            for c in parts[2] {
                switch c {
                case "K": rights |= 1
                case "Q": rights |= 2
                case "k": rights |= 4
                case "q": rights |= 8
                default: return nil
                }
            }
        }
        // Drop rights that do not match the actual king/rook placement.
        if pos.code(4) != 6 { rights &= ~3 }
        if pos.code(7) != 4 { rights &= ~1 }
        if pos.code(0) != 4 { rights &= ~2 }
        if pos.code(60) != 14 { rights &= ~12 }
        if pos.code(63) != 12 { rights &= ~4 }
        if pos.code(56) != 12 { rights &= ~8 }
        pos.castling = rights
        pos.key ^= tbl.zCastle[rights]

        if parts.count > 3 && parts[3] != "-" {
            guard let e = Sq.parse(parts[3]) else { return nil }
            // Keep only if consistent and a capture is pseudo-possible.
            let us = pos.stm, them = us ^ 1
            let okRank = us == 0 ? (e >> 3) == 5 : (e >> 3) == 2
            let pawnSq = us == 0 ? e - 8 : e + 8
            if okRank && pos.code(e) == 0 && pos.code(pawnSq) == 1 + them * 8 &&
                tbl.pawnAtt[them * 64 + e] & pos.pcs(0) & pos.col(us) != 0 {
                pos.epSq = e
                pos.key ^= tbl.zEp[e & 7]
            }
        }
        if parts.count > 4 {
            guard let h = Int(parts[4]), h >= 0 else { return nil }
            pos.hmc = h
        }
        if parts.count > 5 {
            guard let fm = Int(parts[5]) else { return nil }
            pos.fmn = max(1, fm)
        }
        // The side not to move must not be in check.
        if pos.isAttacked(pos.kingSq(pos.stm ^ 1), by: pos.stm, pos.occupied) { return nil }
        self = pos
    }

    public var fen: String {
        var s = ""
        for r in stride(from: 7, through: 0, by: -1) {
            var empty = 0
            for f in 0..<8 {
                if let p = self[r * 8 + f] {
                    if empty > 0 { s += String(empty); empty = 0 }
                    s.append(p.fenChar)
                } else {
                    empty += 1
                }
            }
            if empty > 0 { s += String(empty) }
            if r > 0 { s += "/" }
        }
        s += stm == 0 ? " w " : " b "
        s += castlingRights
        s += " " + (epSq >= 0 ? Sq.name(epSq) : "-")
        s += " \(hmc) \(fmn)"
        return s
    }

    // MARK: - SAN

    public func san(_ m: Move) -> String {
        withUnsafeTemporaryAllocation(of: IMove.self, capacity: 256) { buf -> String in
            let list = buf.baseAddress!
            let n = legalInternal(list)
            var im: IMove? = nil
            let promo = m.promotion?.rawValue ?? 0
            for i in 0..<n where mFrom(list[i]) == m.from && mTo(list[i]) == m.to && mPromo(list[i]) == promo {
                im = list[i]
            }
            guard let mv = im else { return m.uci }
            let from = mFrom(mv), to = mTo(mv), flag = mFlag(mv)
            let kind = (code(from) & 7) - 1
            var s = ""
            if flag == flagCastle {
                s = to > from ? "O-O" : "O-O-O"
            } else {
                let cap = flag == flagEP || code(to) != 0
                if kind == 0 {
                    if cap { s += String(Sq.name(from).first!) + "x" }
                    s += Sq.name(to)
                    if flag >= 1 && flag <= 4 { s += "=" + PieceKind(rawValue: flag)!.letter }
                } else {
                    s += PieceKind(rawValue: kind)!.letter
                    if kind != 5 {
                        var ambiguous = false, sameFile = false, sameRank = false
                        for i in 0..<n {
                            let o = list[i]
                            let of = mFrom(o)
                            if of != from && mTo(o) == to && (code(of) & 7) - 1 == kind {
                                ambiguous = true
                                if of & 7 == from & 7 { sameFile = true }
                                if of >> 3 == from >> 3 { sameRank = true }
                            }
                        }
                        if ambiguous {
                            let nm = Sq.name(from)
                            if !sameFile { s += String(nm.first!) } else if !sameRank { s += String(nm.last!) } else { s += nm }
                        }
                    }
                    if cap { s += "x" }
                    s += Sq.name(to)
                }
            }
            var child = self
            child.make(mv)
            if child.inCheckFast { s += child.hasLegalMove ? "+" : "#" }
            return s
        }
    }

    /// Tolerant SAN parser: "Nf3", "exd5", "e8=Q+", "e8Q", "O-O", "0-0", "Ng1f3", "e2e4", annotations like "!?".
    public func move(fromSAN raw: String) -> Move? {
        var s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        while let last = s.last, "+#!?".contains(last) { s.removeLast() }
        if s.hasSuffix("e.p.") { s.removeLast(4) }
        if s.hasSuffix("ep") && s.count > 4 { s.removeLast(2) }
        s = s.trimmingCharacters(in: .whitespaces)
        guard !s.isEmpty else { return nil }
        let legal = legalMoves
        let castle = s.uppercased().replacingOccurrences(of: "0", with: "O").replacingOccurrences(of: "-", with: "")
        if castle == "OO" || castle == "OOO" {
            let ks = kingSquare(sideToMove)
            return legal.first { $0.from == ks && abs($0.to - $0.from) == 2 && (castle == "OO" ? $0.to > $0.from : $0.to < $0.from) }
        }
        if let u = Move(uci: s.lowercased()) {
            if legal.contains(u) { return u }
            if u.promotion == nil, s.count == 4 {
                // pawn reaching the last rank without a piece letter: assume queen
                let q = Move(from: u.from, to: u.to, promotion: .queen)
                if legal.contains(q) { return q }
            }
        }
        var chars = Array(s)
        var promo: PieceKind? = nil
        if let eq = chars.lastIndex(of: "=") {
            guard eq + 1 < chars.count, let k = PieceKind(letter: chars[eq + 1]) else { return nil }
            promo = k
            chars = Array(chars[..<eq])
        } else if chars.count >= 3, let last = chars.last, "QRBNqrbn".contains(last), chars[chars.count - 2].isNumber {
            promo = PieceKind(letter: last)
            chars.removeLast()
        } else if chars.count >= 5, chars.last == ")", chars[chars.count - 3] == "(", let k = PieceKind(letter: chars[chars.count - 2]) {
            promo = k
            chars.removeLast(3)
        }
        chars.removeAll { $0 == "x" || $0 == "X" || $0 == ":" || $0 == "-" }
        guard chars.count >= 2, let dest = Sq.parse(String(chars.suffix(2))) else { return nil }
        let prefix = Array(chars.dropLast(2))

        func candidates(kind: PieceKind, rest: [Character]) -> [Move]? {
            var ff: Int? = nil, fr: Int? = nil
            for c in rest {
                if let a = c.asciiValue, a >= 97 && a <= 104 {
                    ff = Int(a) - 97
                } else if let d = c.wholeNumberValue, d >= 1 && d <= 8 {
                    fr = d - 1
                } else {
                    return nil
                }
            }
            let matches = legal.filter { m in
                guard let p = self[m.from], p.kind == kind, m.to == dest else { return false }
                if let ff = ff, m.from & 7 != ff { return false }
                if let fr = fr, m.from >> 3 != fr { return false }
                return true
            }
            if let promo = promo { return matches.filter { $0.promotion == promo } }
            let plain = matches.filter { $0.promotion == nil }
            if !plain.isEmpty { return plain }
            return matches.filter { $0.promotion == .queen }
        }

        var results: [Move] = []
        if let f = prefix.first, "NBRQK".contains(f) {
            results = candidates(kind: PieceKind(letter: f)!, rest: Array(prefix.dropFirst())) ?? []
        } else if let f = prefix.first, "nrqk".contains(f) {
            results = candidates(kind: PieceKind(letter: f)!, rest: Array(prefix.dropFirst())) ?? []
        } else {
            results = candidates(kind: .pawn, rest: prefix) ?? []
            if results.isEmpty, let f = prefix.first, f == "b" {
                results = candidates(kind: .bishop, rest: Array(prefix.dropFirst())) ?? []
            }
        }
        return results.count == 1 ? results[0] : nil
    }
}
