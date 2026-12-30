// ChessCore — static evaluation.
// Tapered middlegame/endgame evaluation using the public-domain PeSTO piece-square tables
// (Ronald Friederich), plus mobility, pawn structure, king safety, bishop pair and rook files.

import Foundation

// PeSTO material values: pawn, knight, bishop, rook, queen, king.
let pestoMGValue = [82, 337, 365, 477, 1025, 0]
let pestoEGValue = [94, 281, 297, 512, 936, 0]
let phaseInc = [0, 1, 1, 2, 4, 0]

// Tables are listed from rank 8 (index 0 = a8) to rank 1 (index 63 = h1), from White's point of view.
let pestoMG: [[Int]] = [
    [ // pawn
        0, 0, 0, 0, 0, 0, 0, 0,
        98, 134, 61, 95, 68, 126, 34, -11,
        -6, 7, 26, 31, 65, 56, 25, -20,
        -14, 13, 6, 21, 23, 12, 17, -23,
        -27, -2, -5, 12, 17, 6, 10, -25,
        -26, -4, -4, -10, 3, 3, 33, -12,
        -35, -1, -20, -23, -15, 24, 38, -22,
        0, 0, 0, 0, 0, 0, 0, 0,
    ],
    [ // knight
        -167, -89, -34, -49, 61, -97, -15, -107,
        -73, -41, 72, 36, 23, 62, 7, -17,
        -47, 60, 37, 65, 84, 129, 73, 44,
        -9, 17, 19, 53, 37, 69, 18, 22,
        -13, 4, 16, 13, 28, 19, 21, -8,
        -23, -9, 12, 10, 19, 17, 25, -16,
        -29, -53, -12, -3, -1, 18, -14, -19,
        -105, -21, -58, -33, -17, -28, -19, -23,
    ],
    [ // bishop
        -29, 4, -82, -37, -25, -42, 7, -8,
        -26, 16, -18, -13, 30, 59, 18, -47,
        -16, 37, 43, 40, 35, 50, 37, -2,
        -4, 5, 19, 50, 37, 37, 7, -2,
        -6, 13, 13, 26, 34, 12, 10, 4,
        0, 15, 15, 15, 14, 27, 18, 10,
        4, 15, 16, 0, 7, 21, 33, 1,
        -33, -3, -14, -21, -13, -12, -39, -21,
    ],
    [ // rook
        32, 42, 32, 51, 63, 9, 31, 43,
        27, 32, 58, 62, 80, 67, 26, 44,
        -5, 19, 26, 36, 17, 45, 61, 16,
        -24, -11, 7, 26, 24, 35, -8, -20,
        -36, -26, -12, -1, 9, -7, 6, -23,
        -45, -25, -16, -17, 3, 0, -5, -33,
        -44, -16, -20, -9, -1, 11, -6, -71,
        -19, -13, 1, 17, 16, 7, -37, -26,
    ],
    [ // queen
        -28, 0, 29, 12, 59, 44, 43, 45,
        -24, -39, -5, 1, -16, 57, 28, 54,
        -13, -17, 7, 8, 29, 56, 47, 57,
        -27, -27, -16, -16, -1, 17, -2, 1,
        -9, -26, -9, -10, -2, -4, 3, -3,
        -14, 2, -11, -2, -5, 2, 14, 5,
        -35, -8, 11, 2, 8, 15, -3, 1,
        -1, -18, -9, 10, -15, -25, -31, -50,
    ],
    [ // king
        -65, 23, 16, -15, -56, -34, 2, 13,
        29, -1, -20, -7, -8, -4, -38, -29,
        -9, 24, 2, -16, -20, 6, 22, -22,
        -17, -20, -12, -27, -30, -25, -14, -36,
        -49, -1, -27, -39, -46, -44, -33, -51,
        -14, -14, -22, -46, -44, -30, -15, -27,
        1, 7, -8, -64, -43, -16, 9, 8,
        -15, 36, 12, -54, 8, -28, 24, 14,
    ],
]

let pestoEG: [[Int]] = [
    [ // pawn
        0, 0, 0, 0, 0, 0, 0, 0,
        178, 173, 158, 134, 147, 132, 165, 187,
        94, 100, 85, 67, 56, 53, 82, 84,
        32, 24, 13, 5, -2, 4, 17, 17,
        13, 9, -3, -7, -7, -8, 3, -1,
        4, 7, -6, 1, 0, -5, -1, -8,
        13, 8, 8, 10, 13, 0, 2, -7,
        0, 0, 0, 0, 0, 0, 0, 0,
    ],
    [ // knight
        -58, -38, -13, -28, -31, -27, -63, -99,
        -25, -8, -25, -2, -9, -25, -24, -52,
        -24, -20, 10, 9, -1, -9, -19, -41,
        -17, 3, 22, 22, 22, 11, 8, -18,
        -18, -6, 16, 25, 16, 17, 4, -18,
        -23, -3, -1, 15, 10, -3, -20, -22,
        -42, -20, -10, -5, -2, -20, -23, -44,
        -29, -51, -23, -15, -22, -18, -50, -64,
    ],
    [ // bishop
        -14, -21, -11, -8, -7, -9, -17, -24,
        -8, -4, 7, -12, -3, -13, -4, -14,
        2, -8, 0, -1, -2, 6, 0, 4,
        -3, 9, 12, 9, 14, 10, 3, 2,
        -6, 3, 13, 19, 7, 10, -3, -9,
        -12, -3, 8, 10, 13, 3, -7, -15,
        -14, -18, -7, -1, 4, -9, -15, -27,
        -23, -9, -23, -5, -9, -16, -5, -17,
    ],
    [ // rook
        13, 10, 18, 15, 12, 12, 8, 5,
        11, 13, 13, 11, -3, 3, 8, 3,
        7, 7, 7, 5, 4, -3, -5, -3,
        4, 3, 13, 1, 2, 1, -1, 2,
        3, 5, 8, 4, -5, -6, -8, -11,
        -4, 0, -5, -1, -7, -12, -8, -16,
        -6, -6, 0, 2, -9, -9, -11, -3,
        -9, 2, 3, -1, -5, -13, 4, -20,
    ],
    [ // queen
        -9, 22, 22, 27, 27, 19, 10, 20,
        -17, 20, 32, 41, 58, 25, 30, 0,
        -20, 6, 9, 49, 47, 35, 19, 9,
        3, 22, 24, 45, 57, 40, 57, 36,
        -18, 28, 19, 47, 31, 34, 39, 23,
        -16, -27, 15, 6, 9, 17, 10, 5,
        -22, -23, -30, -16, -16, -23, -36, -32,
        -33, -28, -22, -43, -5, -32, -20, -41,
    ],
    [ // king
        -74, -35, -18, -18, -11, 15, 4, -17,
        -12, 17, 14, 17, 17, 38, 23, 11,
        10, 17, 23, 15, 20, 45, 44, 13,
        -8, 22, 24, 27, 26, 33, 26, 3,
        -18, -4, 21, 24, 27, 23, 9, -11,
        -19, -3, 11, 21, 23, 16, 7, -9,
        -27, -11, 4, 13, 14, 4, -5, -17,
        -53, -34, -21, -11, -28, -14, -24, -43,
    ],
]

// Passed pawn bonus by relative rank (0 = own back rank).
private let passedMG: [Int] = [0, 2, 5, 12, 25, 45, 70, 0]
private let passedEG: [Int] = [0, 10, 15, 30, 55, 95, 145, 0]
// King attack weight per attacking piece kind.
private let attackWeight: [Int] = [0, 2, 2, 3, 5, 0]

extension Position {
    /// Static evaluation in centipawns from the side to move's point of view.
    func evaluate() -> Int {
        var mg = 0, eg = 0, phase = 0
        let occ = occupied
        let pawns = pcs(0)
        let wp = pawns & bbs.6, bp = pawns & bbs.7
        let wPawnAtt = ((wp & ~fileA) << 7) | ((wp & ~fileH) << 9)
        let bPawnAtt = ((bp & ~fileA) >> 9) | ((bp & ~fileH) >> 7)
        let queens = pcs(4)
        var npm = (0, 0)        // non-pawn material in units (N=B=3, R=5, Q=9)

        for side in 0..<2 {
            let sign = side == 0 ? 1 : -1
            let own = col(side)
            let ownPawns = side == 0 ? wp : bp
            let enemyPawns = side == 0 ? bp : wp
            let mobArea = ~own & ~(side == 0 ? bPawnAtt : wPawnAtt)
            let enemyKing = kingSq(side ^ 1)
            let zone = tbl.king[enemyKing] | bit(enemyKing)
            var sMG = 0, sEG = 0
            var units = 0, attackers = 0
            var material = 0

            // Piece-square tables, mobility, king attacks
            for kind in 0..<6 {
                var b = pcs(kind) & own
                let tableBase = (side * 6 + kind) * 64
                while b != 0 {
                    let sq = lsb(b); b &= b &- 1
                    sMG += Int(tbl.mgPST[tableBase + sq])
                    sEG += Int(tbl.egPST[tableBase + sq])
                    phase += phaseInc[kind]
                    var att: UInt64 = 0
                    switch kind {
                    case 1:
                        material += 3
                        att = tbl.knight[sq]
                        let mob = popcount(att & mobArea)
                        sMG += (mob - 4) * 4; sEG += (mob - 4) * 4
                    case 2:
                        material += 3
                        att = bishopAttacks(sq, occ ^ (queens & own))
                        let mob = popcount(att & mobArea)
                        sMG += (mob - 6) * 5; sEG += (mob - 6) * 5
                    case 3:
                        material += 5
                        att = rookAttacks(sq, occ ^ ((pcs(3) | queens) & own))
                        let mob = popcount(att & mobArea)
                        sMG += (mob - 7) * 2; sEG += (mob - 7) * 4
                        let f = tbl.fileMask[sq & 7]
                        if f & ownPawns == 0 {
                            if f & enemyPawns == 0 { sMG += 25; sEG += 10 } else { sMG += 12; sEG += 6 }
                        }
                    case 4:
                        material += 9
                        att = queenAttacks(sq, occ)
                        let mob = popcount(att & mobArea)
                        sMG += (mob - 13); sEG += (mob - 13) * 2
                    default:
                        break
                    }
                    if att & zone != 0 {
                        attackers += 1
                        units += attackWeight[kind] + popcount(att & zone) / 2
                    }
                }
            }
            if side == 0 { npm.0 = material } else { npm.1 = material }
            if attackers >= 2 {
                let hasQueen = queens & own != 0
                var bonus = units * units * 2
                if !hasQueen { bonus /= 2 }
                sMG += min(bonus, 450)
            }

            // Bishop pair
            if popcount(pcs(2) & own) >= 2 { sMG += 30; sEG += 50 }

            // Pawn structure
            var pb = ownPawns
            while pb != 0 {
                let sq = lsb(pb); pb &= pb &- 1
                let f = sq & 7
                let rel = side == 0 ? sq >> 3 : 7 - (sq >> 3)
                if tbl.adjFiles[f] & ownPawns == 0 { sMG -= 10; sEG -= 14 }
                if tbl.frontSpan[side * 64 + sq] & ownPawns != 0 {
                    sMG -= 8; sEG -= 18 // doubled (the rear pawn is penalised)
                } else if tbl.passedMask[side * 64 + sq] & enemyPawns == 0 {
                    sMG += passedMG[rel]; sEG += passedEG[rel]
                    // blocked passer is worth less
                    let stop = side == 0 ? sq + 8 : sq - 8
                    if stop >= 0 && stop < 64 && occ & bit(stop) != 0 { sEG -= passedEG[rel] / 3 }
                    // king proximity in the endgame
                    let ourK = kingSq(side), theirK = enemyKing
                    let dOur = max(abs((ourK & 7) - f), abs((ourK >> 3) - (stop >> 3)))
                    let dTheir = max(abs((theirK & 7) - f), abs((theirK >> 3) - (stop >> 3)))
                    sEG += (dTheir - dOur) * rel
                }
            }

            // King shelter (middlegame only)
            let ksq = kingSq(side)
            let kRel = side == 0 ? ksq >> 3 : 7 - (ksq >> 3)
            if kRel <= 1 {
                let kf = ksq & 7
                for f in max(0, kf - 1)...min(7, kf + 1) {
                    let filePawns = ownPawns & tbl.fileMask[f]
                    if filePawns == 0 {
                        sMG -= 22
                        if enemyPawns & tbl.fileMask[f] == 0 { sMG -= 12 }
                    } else {
                        let nearest = side == 0 ? lsb(filePawns) : msb(filePawns)
                        let dist = abs((nearest >> 3) - (ksq >> 3))
                        if dist >= 3 { sMG -= 12 } else if dist == 2 { sMG -= 5 }
                    }
                }
            }

            mg += sign * sMG
            eg += sign * sEG
        }

        let ph = min(phase, 24)
        var score = (mg * ph + eg * (24 - ph)) / 24

        // Drawish material: the stronger side has no pawns and too little extra material.
        if score > 0 && wp == 0 {
            let d = npm.0 - npm.1
            if d <= 3 { score /= 8 } else if npm.0 == 6 && popcount(pcs(1) & bbs.6) == 2 && npm.1 == 0 { score /= 16 }
        } else if score < 0 && bp == 0 {
            let d = npm.1 - npm.0
            if d <= 3 { score /= 8 } else if npm.1 == 6 && popcount(pcs(1) & bbs.7) == 2 && npm.0 == 0 { score /= 16 }
        }

        score = stm == 0 ? score : -score
        return score + 12 // tempo
    }
}
