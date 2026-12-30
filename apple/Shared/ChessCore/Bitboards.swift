// ChessCore — bitboard helpers and precomputed tables (attacks, rays, Zobrist keys, eval tables).
// Sliding attacks use the classical ray approach: for each direction take the
// precomputed ray, find the first blocker with a bit scan, and cut the ray there.

import Foundation

let fileA: UInt64 = 0x0101_0101_0101_0101
let fileH: UInt64 = 0x8080_8080_8080_8080
let rank1: UInt64 = 0x0000_0000_0000_00FF
let rank3: UInt64 = 0x0000_0000_00FF_0000
let rank6: UInt64 = 0x0000_FF00_0000_0000
let rank8: UInt64 = 0xFF00_0000_0000_0000
let darkSquares: UInt64 = 0xAA55_AA55_AA55_AA55

@inline(__always) func bit(_ sq: Int) -> UInt64 { UInt64(1) &<< UInt64(truncatingIfNeeded: sq) }
@inline(__always) func lsb(_ b: UInt64) -> Int { b.trailingZeroBitCount }
@inline(__always) func msb(_ b: UInt64) -> Int { 63 &- b.leadingZeroBitCount }
@inline(__always) func popcount(_ b: UInt64) -> Int { b.nonzeroBitCount }

/// Deterministic 64-bit generator (SplitMix64).
struct SplitMix64 {
    var state: UInt64
    init(seed: UInt64) { state = seed }
    mutating func next() -> UInt64 {
        state &+= 0x9E37_79B9_7F4A_7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return z ^ (z >> 31)
    }
    /// Uniform double in [0, 1).
    mutating func nextDouble() -> Double { Double(next() >> 11) / Double(1 << 53) }
}

/// Directions: 0 N, 1 E, 2 NE, 3 NW (increasing square index), 4 S, 5 W, 6 SW, 7 SE (decreasing).
let dirDeltas: [(Int, Int)] = [(0, 1), (1, 0), (1, 1), (-1, 1), (0, -1), (-1, 0), (-1, -1), (1, -1)]

final class Tables: @unchecked Sendable {
    let knight: UnsafeMutablePointer<UInt64>      // [sq]
    let king: UnsafeMutablePointer<UInt64>        // [sq]
    let pawnAtt: UnsafeMutablePointer<UInt64>     // [side*64 + sq] squares attacked by a pawn of `side` on sq
    let rays: UnsafeMutablePointer<UInt64>        // [dir*64 + sq]
    let between: UnsafeMutablePointer<UInt64>     // [a*64 + b] squares strictly between, 0 if not aligned
    let line: UnsafeMutablePointer<UInt64>        // [a*64 + b] full line through a and b, 0 if not aligned
    let passedMask: UnsafeMutablePointer<UInt64>  // [side*64 + sq] squares in front on same + adjacent files
    let frontSpan: UnsafeMutablePointer<UInt64>   // [side*64 + sq] squares in front on same file
    let adjFiles: UnsafeMutablePointer<UInt64>    // [file]
    let fileMask: UnsafeMutablePointer<UInt64>    // [file]
    let zPiece: UnsafeMutablePointer<UInt64>      // [(side*6 + kind)*64 + sq]
    let zCastle: UnsafeMutablePointer<UInt64>     // [16]
    let zEp: UnsafeMutablePointer<UInt64>         // [8]
    let zSide: UInt64
    let mgPST: UnsafeMutablePointer<Int32>        // [(side*6 + kind)*64 + sq], material included
    let egPST: UnsafeMutablePointer<Int32>
    let lmr: UnsafeMutablePointer<Int8>           // [depth*64 + moveNumber]
    let castleMask: UnsafeMutablePointer<UInt8>   // [sq] castling rights kept when a piece leaves/arrives at sq

    init() {
        func alloc<T>(_ n: Int, _ v: T) -> UnsafeMutablePointer<T> {
            let p = UnsafeMutablePointer<T>.allocate(capacity: n)
            p.initialize(repeating: v, count: n)
            return p
        }
        knight = alloc(64, 0); king = alloc(64, 0); pawnAtt = alloc(128, 0)
        rays = alloc(512, 0); between = alloc(4096, 0); line = alloc(4096, 0)
        passedMask = alloc(128, 0); frontSpan = alloc(128, 0)
        adjFiles = alloc(8, 0); fileMask = alloc(8, 0)
        zPiece = alloc(768, 0); zCastle = alloc(16, 0); zEp = alloc(8, 0)
        mgPST = alloc(768, 0); egPST = alloc(768, 0)
        lmr = alloc(64 * 64, 0)
        castleMask = alloc(64, 15)

        func onBoard(_ f: Int, _ r: Int) -> Bool { f >= 0 && f < 8 && r >= 0 && r < 8 }

        for sq in 0..<64 {
            let f = sq & 7, r = sq >> 3
            var n: UInt64 = 0
            for (df, dr) in [(1, 2), (2, 1), (2, -1), (1, -2), (-1, -2), (-2, -1), (-2, 1), (-1, 2)] where onBoard(f + df, r + dr) {
                n |= bit((r + dr) * 8 + f + df)
            }
            knight[sq] = n
            var k: UInt64 = 0
            for df in -1...1 { for dr in -1...1 where (df != 0 || dr != 0) && onBoard(f + df, r + dr) { k |= bit((r + dr) * 8 + f + df) } }
            king[sq] = k
            var wp: UInt64 = 0, bp: UInt64 = 0
            for df in [-1, 1] {
                if onBoard(f + df, r + 1) { wp |= bit((r + 1) * 8 + f + df) }
                if onBoard(f + df, r - 1) { bp |= bit((r - 1) * 8 + f + df) }
            }
            pawnAtt[sq] = wp
            pawnAtt[64 + sq] = bp
            for d in 0..<8 {
                let (df, dr) = dirDeltas[d]
                var ray: UInt64 = 0
                var cf = f + df, cr = r + dr
                while onBoard(cf, cr) {
                    let t = cr * 8 + cf
                    between[sq * 64 + t] = ray
                    ray |= bit(t)
                    cf += df; cr += dr
                }
                rays[d * 64 + sq] = ray
            }
        }
        for a in 0..<64 {
            for d in 0..<8 {
                let opp = (d + 4) & 7
                let full = rays[d * 64 + a] | rays[opp * 64 + a] | bit(a)
                var b = rays[d * 64 + a]
                while b != 0 {
                    let t = lsb(b); b &= b &- 1
                    line[a * 64 + t] = full
                }
            }
        }
        for f in 0..<8 {
            fileMask[f] = fileA << UInt64(f)
            var adj: UInt64 = 0
            if f > 0 { adj |= fileA << UInt64(f - 1) }
            if f < 7 { adj |= fileA << UInt64(f + 1) }
            adjFiles[f] = adj
        }
        for sq in 0..<64 {
            let f = sq & 7, r = sq >> 3
            var wSpan: UInt64 = 0, bSpan: UInt64 = 0
            for rr in 0..<8 {
                if rr > r { wSpan |= bit(rr * 8 + f) }
                if rr < r { bSpan |= bit(rr * 8 + f) }
            }
            frontSpan[sq] = wSpan
            frontSpan[64 + sq] = bSpan
            var wPass = wSpan, bPass = bSpan
            for df in [-1, 1] where f + df >= 0 && f + df < 8 {
                for rr in 0..<8 {
                    if rr > r { wPass |= bit(rr * 8 + f + df) }
                    if rr < r { bPass |= bit(rr * 8 + f + df) }
                }
            }
            passedMask[sq] = wPass
            passedMask[64 + sq] = bPass
        }

        var rng = SplitMix64(seed: 0x4348_4553_5343_4F52) // fixed seed: keys are stable across runs
        for i in 0..<768 { zPiece[i] = rng.next() }
        // Castling key is the XOR of one key per right, so rights can be combined freely.
        var rightKeys: [UInt64] = []
        for _ in 0..<4 { rightKeys.append(rng.next()) }
        for c in 0..<16 {
            var z: UInt64 = 0
            for i in 0..<4 where c & (1 << i) != 0 { z ^= rightKeys[i] }
            zCastle[c] = z
        }
        for i in 0..<8 { zEp[i] = rng.next() }
        zSide = rng.next()

        // castling rights: 1 = K, 2 = Q, 4 = k, 8 = q
        castleMask[0] = 15 & ~2
        castleMask[7] = 15 & ~1
        castleMask[4] = 15 & ~3
        castleMask[56] = 15 & ~8
        castleMask[63] = 15 & ~4
        castleMask[60] = 15 & ~12

        // PeSTO tables are written rank 8 first (index 0 = a8). For white at square s (a1 = 0) use s ^ 56.
        for kind in 0..<6 {
            for sq in 0..<64 {
                let wIdx = sq ^ 56, bIdx = sq
                mgPST[kind * 64 + sq] = Int32(pestoMGValue[kind] + pestoMG[kind][wIdx])
                egPST[kind * 64 + sq] = Int32(pestoEGValue[kind] + pestoEG[kind][wIdx])
                mgPST[(6 + kind) * 64 + sq] = Int32(pestoMGValue[kind] + pestoMG[kind][bIdx])
                egPST[(6 + kind) * 64 + sq] = Int32(pestoEGValue[kind] + pestoEG[kind][bIdx])
            }
        }

        for d in 1..<64 {
            for m in 1..<64 {
                let v = 0.8 + log(Double(d)) * log(Double(m)) / 2.4
                lmr[d * 64 + m] = Int8(max(0, min(40, Int(v))))
            }
        }
    }
}

let tbl = Tables()

@inline(__always) func posRay(_ d: Int, _ sq: Int, _ occ: UInt64) -> UInt64 {
    let r = tbl.rays[d &* 64 &+ sq]
    let b = r & occ
    if b == 0 { return r }
    return r ^ tbl.rays[d &* 64 &+ lsb(b)]
}

@inline(__always) func negRay(_ d: Int, _ sq: Int, _ occ: UInt64) -> UInt64 {
    let r = tbl.rays[d &* 64 &+ sq]
    let b = r & occ
    if b == 0 { return r }
    return r ^ tbl.rays[d &* 64 &+ msb(b)]
}

@inline(__always) func rookAttacks(_ sq: Int, _ occ: UInt64) -> UInt64 {
    posRay(0, sq, occ) | posRay(1, sq, occ) | negRay(4, sq, occ) | negRay(5, sq, occ)
}

@inline(__always) func bishopAttacks(_ sq: Int, _ occ: UInt64) -> UInt64 {
    posRay(2, sq, occ) | posRay(3, sq, occ) | negRay(6, sq, occ) | negRay(7, sq, occ)
}

@inline(__always) func queenAttacks(_ sq: Int, _ occ: UInt64) -> UInt64 {
    rookAttacks(sq, occ) | bishopAttacks(sq, occ)
}
