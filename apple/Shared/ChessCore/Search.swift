// ChessCore — search: iterative deepening, aspiration windows, PVS, transposition table,
// null-move pruning, LMR, killer/counter/history heuristics, quiescence with MVV-LVA + SEE.

import Foundation

public struct SearchLimits: Sendable {
    public var depth: Int?
    /// Hard time limit in milliseconds.
    public var movetimeMs: Int?
    public var nodes: Int?
    /// Optional soft limit: no new iteration is started after this many milliseconds.
    public var softMovetimeMs: Int?

    public init(depth: Int? = nil, movetimeMs: Int? = nil, nodes: Int? = nil) {
        self.depth = depth
        self.movetimeMs = movetimeMs
        self.nodes = nodes
    }
}

public struct SearchLine: Sendable {
    public var depth: Int
    public var scoreCP: Int?
    /// Mate distance in moves; positive = side to move mates.
    public var mate: Int?
    public var pv: [Move]
    public var nodes: Int
    public var seldepth: Int
    public var timeMs: Int

    public var nps: Int { timeMs > 0 ? nodes * 1000 / timeMs : nodes * 1000 }

    public init(depth: Int, scoreCP: Int?, mate: Int?, pv: [Move], nodes: Int, seldepth: Int = 0, timeMs: Int = 0) {
        self.depth = depth
        self.scoreCP = scoreCP
        self.mate = mate
        self.pv = pv
        self.nodes = nodes
        self.seldepth = seldepth
        self.timeMs = timeMs
    }
}

let MATE = 32000
let MATE_BOUND = 31000
let INF = 32500
let MAX_PLY = 128
private let KEY_CAP = 512
let seeVal: [Int] = [100, 320, 330, 500, 900, 20000]

struct TTEntry {
    var key: UInt32 = 0
    var move: UInt16 = 0
    var score: Int16 = 0
    var eval: Int16 = 0
    var depth: Int8 = 0
    var flags: UInt8 = 0 // bound in bits 0-1, generation in bits 2-7
}
private let BOUND_UPPER: UInt8 = 1
private let BOUND_LOWER: UInt8 = 2
private let BOUND_EXACT: UInt8 = 3

private struct RootMove {
    var move: IMove
    var score: Int
    var prevScore: Int
    var pv: [IMove]
    var seldepth: Int
}

extension Position {
    /// Static exchange evaluation of a move on its target square (centipawns, from the mover's view).
    func see(_ m: IMove) -> Int {
        let from = mFrom(m), to = mTo(m), flag = mFlag(m)
        if flag == flagCastle { return 0 }
        var occ = occupied
        var captured = 0
        if flag == flagEP {
            captured = 100
            occ ^= bit(stm == 0 ? to - 8 : to + 8)
        } else {
            let c = code(to)
            if c != 0 { captured = seeVal[(c & 7) - 1] }
        }
        var attVal = seeVal[(code(from) & 7) - 1]
        if flag >= 1 && flag <= 4 {
            captured += seeVal[flag] - 100
            attVal = seeVal[flag]
        }
        let bq = pcs(2) | pcs(4), rq = pcs(3) | pcs(4)
        return withUnsafeTemporaryAllocation(of: Int.self, capacity: 40) { g -> Int in
            let gain = g.baseAddress!
            var d = 0
            gain[0] = captured
            var fromBB = bit(from)
            var attackers = attackersTo(to, occ)
            var side = stm
            repeat {
                d += 1
                gain[d] = attVal - gain[d - 1]
                if max(-gain[d - 1], gain[d]) < 0 { break }
                attackers &= ~fromBB
                occ &= ~fromBB
                attackers |= ((bishopAttacks(to, occ) & bq) | (rookAttacks(to, occ) & rq))
                attackers &= occ
                side ^= 1
                let mine = attackers & col(side)
                fromBB = 0
                if mine != 0 {
                    for k in 0..<6 {
                        let b = mine & pcs(k)
                        if b != 0 {
                            if k == 5 && attackers & col(side ^ 1) != 0 { break }
                            fromBB = b & (0 &- b)
                            attVal = seeVal[k]
                            break
                        }
                    }
                }
            } while fromBB != 0 && d < 38
            while d > 1 {
                d -= 1
                gain[d - 1] = -max(-gain[d - 1], gain[d])
            }
            return gain[0]
        }
    }
}

public final class Engine: @unchecked Sendable {
    private var tt: UnsafeMutablePointer<TTEntry>
    private var ttMask: UInt64
    private var ttCount: Int
    private var ttGen: UInt8 = 0
    private let hist: UnsafeMutablePointer<Int32>       // [side*4096 + from*64 + to]
    private let killers: UnsafeMutablePointer<IMove>    // [ply*2]
    private let counters: UnsafeMutablePointer<IMove>   // [pieceCode*64 + to]
    private let moveBuf: UnsafeMutablePointer<IMove>    // [ply*256]
    private let scoreBuf: UnsafeMutablePointer<Int32>
    private let pvTable: UnsafeMutablePointer<IMove>    // [ply*MAX_PLY + i]
    private let pvLen: UnsafeMutablePointer<Int>
    private let keyStack: UnsafeMutablePointer<UInt64>
    private let evalStack: UnsafeMutablePointer<Int>
    private let prevMoves: UnsafeMutablePointer<IMove>
    private let nullPly: UnsafeMutablePointer<Int>
    private let quietBuf: UnsafeMutablePointer<IMove>   // [ply*64]

    private var keyBase = 0
    private var nodes = 0
    private var seldepth = 0
    private var startNs: UInt64 = 0
    private var hardNs: UInt64 = 0
    private var nodeLimit = 0
    private var aborted = false
    private var canAbort = false
    private var rootMoves: [RootMove] = []

    private let stopLock = NSLock()
    private var stopFlag = false
    private let searchLock = NSLock()

    public init(hashMB: Int = 16) {
        (tt, ttCount) = Engine.allocTT(hashMB)
        ttMask = UInt64(ttCount - 1)
        func alloc<T>(_ n: Int, _ v: T) -> UnsafeMutablePointer<T> {
            let p = UnsafeMutablePointer<T>.allocate(capacity: n)
            p.initialize(repeating: v, count: n)
            return p
        }
        hist = alloc(2 * 4096, 0)
        killers = alloc(MAX_PLY * 2 + 8, 0)
        counters = alloc(16 * 64, 0)
        moveBuf = alloc((MAX_PLY + 2) * 256, 0)
        scoreBuf = alloc((MAX_PLY + 2) * 256, 0)
        pvTable = alloc((MAX_PLY + 2) * MAX_PLY, 0)
        pvLen = alloc(MAX_PLY + 2, 0)
        keyStack = alloc(KEY_CAP + MAX_PLY + 8, 0)
        evalStack = alloc(MAX_PLY + 4, 0)
        prevMoves = alloc(MAX_PLY + 4, 0)
        nullPly = alloc(MAX_PLY + 4, 0)
        quietBuf = alloc((MAX_PLY + 2) * 64, 0)
    }

    deinit {
        tt.deallocate()
        hist.deallocate(); killers.deallocate(); counters.deallocate()
        moveBuf.deallocate(); scoreBuf.deallocate(); pvTable.deallocate(); pvLen.deallocate()
        keyStack.deallocate(); evalStack.deallocate(); prevMoves.deallocate(); nullPly.deallocate()
        quietBuf.deallocate()
    }

    private static func allocTT(_ mb: Int) -> (UnsafeMutablePointer<TTEntry>, Int) {
        let bytes = max(1, min(mb, 4096)) * 1024 * 1024
        var count = 1
        while count * 2 * MemoryLayout<TTEntry>.stride <= bytes { count *= 2 }
        let p = UnsafeMutablePointer<TTEntry>.allocate(capacity: count)
        p.initialize(repeating: TTEntry(), count: count)
        return (p, count)
    }

    /// Resizes (and clears) the transposition table. Do not call during a search.
    public func setHashSize(mb: Int) {
        searchLock.lock(); defer { searchLock.unlock() }
        tt.deallocate()
        (tt, ttCount) = Engine.allocTT(mb)
        ttMask = UInt64(ttCount - 1)
    }

    /// Thread-safe; makes a running search return as soon as possible with the best result so far.
    public func stop() {
        stopLock.lock(); stopFlag = true; stopLock.unlock()
    }

    func clearStop() {
        stopLock.lock(); stopFlag = false; stopLock.unlock()
    }

    private func stopRequested() -> Bool {
        stopLock.lock(); defer { stopLock.unlock() }
        return stopFlag
    }

    /// Clears hash and history tables.
    public func newGame() {
        searchLock.lock(); defer { searchLock.unlock() }
        clearTables()
    }

    private func clearTables() {
        tt.update(repeating: TTEntry(), count: ttCount)
        hist.update(repeating: 0, count: 2 * 4096)
        killers.update(repeating: 0, count: MAX_PLY * 2 + 8)
        counters.update(repeating: 0, count: 16 * 64)
        ttGen = 0
    }

    /// Static evaluation in centipawns from the side to move's point of view.
    public func evaluate(_ pos: Position) -> Int { pos.evaluate() }

    // MARK: - Perft

    public static func perft(_ pos: Position, depth: Int) -> Int {
        if depth <= 0 { return 1 }
        let buf = UnsafeMutablePointer<IMove>.allocate(capacity: 256 * depth)
        defer { buf.deallocate() }
        return perftRec(pos, depth, buf)
    }

    private static func perftRec(_ pos: Position, _ depth: Int, _ buf: UnsafeMutablePointer<IMove>) -> Int {
        let n = pos.generate(buf, noisyOnly: false)
        let pinned = pos.pinnedMask()
        let chk = pos.inCheckFast
        var total = 0
        for i in 0..<n {
            let m = buf[i]
            if !pos.isLegal(m, pinned, chk) { continue }
            if depth == 1 {
                total += 1
            } else {
                var c = pos
                c.make(m)
                total += perftRec(c, depth - 1, buf + 256)
            }
        }
        return total
    }

    // MARK: - Public search

    /// Blocking. Call off the main thread. history = earlier positions of the game (repetition detection).
    public func search(_ pos: Position, history: [Position] = [], limits: SearchLimits, multiPV: Int = 1,
                       searchMoves: [Move]? = nil, onInfo: ((SearchLine, Int) -> Void)? = nil) -> [SearchLine] {
        searchLock.lock(); defer { searchLock.unlock() }
        clearStop()
        return run(pos, history, limits, multiPV, searchMoves, onInfo)
    }

    /// Same as `search` but does not clear a pending stop request (used by the UCI adapter).
    func searchKeepingStop(_ pos: Position, history: [Position], limits: SearchLimits, multiPV: Int,
                           searchMoves: [Move]?, onInfo: ((SearchLine, Int) -> Void)?) -> [SearchLine] {
        searchLock.lock(); defer { searchLock.unlock() }
        return run(pos, history, limits, multiPV, searchMoves, onInfo)
    }

    @inline(__always) private func nowNs() -> UInt64 { DispatchTime.now().uptimeNanoseconds }

    private func elapsedMs() -> Int { Int((nowNs() &- startNs) / 1_000_000) }

    private func run(_ pos: Position, _ history: [Position], _ limits: SearchLimits, _ multiPVIn: Int,
                     _ searchMoves: [Move]?, _ onInfo: ((SearchLine, Int) -> Void)?) -> [SearchLine] {
        startNs = nowNs()
        nodes = 0
        aborted = false
        canAbort = false
        ttGen = (ttGen &+ 1) & 63
        killers.update(repeating: 0, count: MAX_PLY * 2 + 8)
        for i in 0..<(2 * 4096) { hist[i] /= 2 }

        // Repetition keys: history (most recent last) then the root.
        var keys = history.map { $0.key }
        if let last = history.last, last.isSameSetup(pos) { keys.removeLast() }
        if keys.count > KEY_CAP { keys.removeFirst(keys.count - KEY_CAP) }
        for (i, k) in keys.enumerated() { keyStack[i] = k }
        keyBase = keys.count
        keyStack[keyBase] = pos.key
        nullPly[0] = 100_000
        prevMoves[0] = 0
        evalStack[0] = 0

        // Root moves
        var legal = withUnsafeTemporaryAllocation(of: IMove.self, capacity: 256) { buf -> [IMove] in
            let n = pos.legalInternal(buf.baseAddress!)
            return Array(UnsafeBufferPointer(start: buf.baseAddress!, count: n))
        }
        if let sm = searchMoves, !sm.isEmpty {
            let filtered = legal.filter { m in sm.contains(publicMove(m)) }
            if !filtered.isEmpty { legal = filtered }
        }
        if legal.isEmpty { return [] }
        // Initial ordering: captures by MVV-LVA, then the rest.
        let ttE = tt[Int(pos.key & ttMask)]
        let ttMove: IMove = ttE.key == UInt32(truncatingIfNeeded: pos.key >> 32) ? ttE.move : 0
        legal.sort { a, b in rootOrderScore(pos, a, ttMove) > rootOrderScore(pos, b, ttMove) }
        rootMoves = legal.map { RootMove(move: $0, score: -INF, prevScore: -INF, pv: [$0], seldepth: 0) }

        let multiPV = max(1, min(multiPVIn, rootMoves.count))
        hardNs = 0
        if let mt = limits.movetimeMs { hardNs = startNs &+ UInt64(max(1, mt)) * 1_000_000 }
        nodeLimit = max(0, limits.nodes ?? 0)
        let softMs = limits.softMovetimeMs
        let maxDepth = max(1, min(limits.depth ?? (MAX_PLY - 8), MAX_PLY - 8))

        var completed: [SearchLine] = []
        for depth in 1...maxDepth {
            canAbort = depth > 1
            for pvIdx in 0..<multiPV {
                seldepth = 0
                var delta = 18
                var alpha = -INF, beta = INF
                let prev = rootMoves[pvIdx].prevScore
                if depth >= 5 && abs(prev) < MATE_BOUND {
                    alpha = max(prev - delta, -INF)
                    beta = min(prev + delta, INF)
                }
                while true {
                    let s = searchRoot(pos, depth, alpha, beta, pvIdx)
                    if aborted { break }
                    if s <= alpha {
                        beta = (alpha + beta) / 2
                        alpha = max(s - delta, -INF)
                    } else if s >= beta {
                        beta = min(s + delta, INF)
                    } else {
                        break
                    }
                    delta += delta / 2 + 5
                    if delta > 1500 { alpha = -INF; beta = INF }
                }
                if aborted { break }
            }
            if aborted { break }
            for i in rootMoves.indices { rootMoves[i].prevScore = rootMoves[i].score }

            let ms = elapsedMs()
            var lines: [SearchLine] = []
            for k in 0..<multiPV {
                let rm = rootMoves[k]
                var line = SearchLine(depth: depth, scoreCP: nil, mate: nil, pv: rm.pv.map(publicMove), nodes: nodes,
                                      seldepth: max(rm.seldepth, depth), timeMs: ms)
                let s = rm.score
                if s >= MATE_BOUND { line.mate = (MATE - s + 1) / 2 } else if s <= -MATE_BOUND { line.mate = -((MATE + s) / 2) } else { line.scoreCP = s }
                lines.append(line)
            }
            completed = lines
            if let cb = onInfo { for (k, l) in lines.enumerated() { cb(l, k + 1) } }

            // Stop conditions
            if nodeLimit > 0 && nodes >= nodeLimit { break }
            if hardNs > 0 && nowNs() >= hardNs { break }
            if stopRequested() && depth > 1 { break }
            if let soft = softMs {
                if ms >= soft { break }
                if rootMoves.count == 1 && depth >= 6 { break }
            }
            let best = rootMoves[0].score
            if limits.depth == nil && abs(best) >= MATE_BOUND && depth >= (MATE - abs(best)) + 6 && multiPV == 1 { break }
        }
        return completed
    }

    private func rootOrderScore(_ pos: Position, _ m: IMove, _ ttMove: IMove) -> Int {
        if m == ttMove { return 1_000_000 }
        let victim = pos.code(mTo(m))
        var s = 0
        if victim != 0 { s += 10_000 + seeVal[(victim & 7) - 1] * 10 - (pos.code(mFrom(m)) & 7) }
        if mPromo(m) == 4 { s += 9_000 }
        return s
    }

    private func searchRoot(_ pos: Position, _ depth: Int, _ alphaIn: Int, _ beta: Int, _ pvIdx: Int) -> Int {
        var alpha = alphaIn
        var best = -INF
        for i in pvIdx..<rootMoves.count { rootMoves[i].score = -INF }
        for i in pvIdx..<rootMoves.count {
            let m = rootMoves[i].move
            var child = pos
            child.make(m)
            prevMoves[1] = m
            nullPly[1] = nullPly[0] + 1
            seldepth = 0
            var score: Int
            if i == pvIdx {
                score = -negamax(child, depth - 1, -beta, -alpha, 1, false, true)
            } else {
                score = -negamax(child, depth - 1, -alpha - 1, -alpha, 1, true, true)
                if !aborted && score > alpha && score < beta {
                    score = -negamax(child, depth - 1, -beta, -alpha, 1, false, true)
                }
            }
            if aborted { break }
            if i == pvIdx || score > alpha {
                rootMoves[i].score = score
                var pv: [IMove] = [m]
                let len = pvLen[1]
                if len > 0 { for j in 0..<len { pv.append(pvTable[MAX_PLY + j]) } }
                rootMoves[i].pv = pv
                rootMoves[i].seldepth = seldepth
                if score > best { best = score }
                if score > alpha {
                    alpha = score
                    if score >= beta { break }
                }
            }
        }
        if !aborted {
            // Stable sort of the searched range by score (descending).
            let range = Array(rootMoves[pvIdx...])
            let sorted = range.enumerated().sorted { a, b in
                a.element.score != b.element.score ? a.element.score > b.element.score : a.offset < b.offset
            }.map { $0.element }
            rootMoves.replaceSubrange(pvIdx..., with: sorted)
        }
        return best
    }

    @inline(__always) private func checkLimits() {
        if !canAbort { return }
        if nodeLimit > 0 && nodes >= nodeLimit { aborted = true; return }
        if hardNs > 0 && nowNs() >= hardNs { aborted = true; return }
        if stopRequested() { aborted = true }
    }

    @inline(__always) private func isRepetition(_ pos: Position, _ ply: Int) -> Bool {
        let idx = keyBase + ply
        let limit = min(pos.hmc, nullPly[ply], idx)
        var back = 4
        while back <= limit {
            if keyStack[idx - back] == pos.key { return true }
            back += 2
        }
        return false
    }

    @inline(__always) private func scoreToTT(_ s: Int, _ ply: Int) -> Int {
        if s >= MATE_BOUND { return s + ply }
        if s <= -MATE_BOUND { return s - ply }
        return s
    }

    @inline(__always) private func scoreFromTT(_ s: Int, _ ply: Int) -> Int {
        if s >= MATE_BOUND { return s - ply }
        if s <= -MATE_BOUND { return s + ply }
        return s
    }

    @inline(__always) private func ttStore(_ key: UInt64, _ depth: Int, _ score: Int, _ bound: UInt8, _ move: IMove, _ eval: Int, _ ply: Int) {
        let idx = Int(key & ttMask)
        let k32 = UInt32(truncatingIfNeeded: key >> 32)
        let e = tt[idx]
        if e.key != k32 || depth + 2 >= Int(e.depth) || bound == BOUND_EXACT || (e.flags >> 2) != ttGen {
            let mv = (move == 0 && e.key == k32) ? e.move : move
            tt[idx] = TTEntry(key: k32, move: mv, score: Int16(scoreToTT(score, ply)),
                              eval: Int16(max(-32000, min(32000, eval))), depth: Int8(max(-1, min(120, depth))),
                              flags: bound | (ttGen << 2))
        }
    }

    @inline(__always) private func pick(_ list: UnsafeMutablePointer<IMove>, _ sc: UnsafeMutablePointer<Int32>, _ i: Int, _ n: Int) {
        var best = i
        var bs = sc[i]
        var j = i + 1
        while j < n {
            if sc[j] > bs { best = j; bs = sc[j] }
            j += 1
        }
        if best != i {
            let tm = list[i]; list[i] = list[best]; list[best] = tm
            let ts = sc[i]; sc[i] = sc[best]; sc[best] = ts
        }
    }

    @inline(__always) private func noisyScore(_ pos: Position, _ m: IMove) -> Int32 {
        let to = mTo(m), flag = mFlag(m)
        let victim = pos.code(to)
        let vVal = victim != 0 ? seeVal[(victim & 7) - 1] : (flag == flagEP ? 100 : 0)
        let attacker = (pos.code(mFrom(m)) & 7) - 1
        var mvv = vVal * 10 - attacker
        if flag == 4 { mvv += 8000 }
        let good = (vVal >= seeVal[attacker] && flag != 4) || pos.see(m) >= 0
        return Int32(good ? 20_000_000 + mvv : -5_000_000 + mvv)
    }

    private func scoreMoves(_ pos: Position, _ list: UnsafeMutablePointer<IMove>, _ sc: UnsafeMutablePointer<Int32>,
                            _ n: Int, _ ttMove: IMove, _ ply: Int) {
        let k1 = killers[ply * 2], k2 = killers[ply * 2 + 1]
        let prev = prevMoves[ply]
        let cm: IMove = prev != 0 ? counters[pos.code(mTo(prev)) * 64 + mTo(prev)] : 0
        let hbase = pos.stm * 4096
        for i in 0..<n {
            let m = list[i]
            if m == ttMove { sc[i] = 30_000_000; continue }
            let flag = mFlag(m)
            if pos.code(mTo(m)) != 0 || flag == flagEP || flag == 4 {
                sc[i] = noisyScore(pos, m)
            } else if flag >= 1 && flag <= 3 {
                sc[i] = Int32(-9_000_000 + flag)
            } else if m == k1 {
                sc[i] = 15_000_000
            } else if m == k2 {
                sc[i] = 14_000_000
            } else if m == cm {
                sc[i] = 13_000_000
            } else {
                sc[i] = hist[hbase + Int(m & 4095)]
            }
        }
    }

    @inline(__always) private func updateHistory(_ side: Int, _ m: IMove, _ bonus: Int) {
        let idx = side * 4096 + Int(m & 4095)
        let h = Int(hist[idx])
        let b = max(-16000, min(16000, bonus))
        hist[idx] = Int32(h + b - h * abs(b) / 16384)
    }

    // MARK: - Main search

    private func negamax(_ pos: Position, _ depthIn: Int, _ alphaIn: Int, _ betaIn: Int, _ ply: Int,
                         _ cutNode: Bool, _ nullAllowed: Bool) -> Int {
        var alpha = alphaIn
        var beta = betaIn
        let isPV = beta - alpha > 1
        pvLen[ply] = 0
        let inCheck = pos.inCheckFast
        var depth = depthIn
        if inCheck { depth += 1 }
        if depth <= 0 { return qsearch(pos, alpha, beta, ply) }

        nodes &+= 1
        if nodes & 1023 == 0 { checkLimits() }
        if aborted { return 0 }
        if ply > seldepth { seldepth = ply }
        keyStack[keyBase + ply] = pos.key

        // Draws and mate-distance pruning
        if pos.hmc >= 100 {
            if !inCheck || pos.hasLegalMove { return 0 }
            return -MATE + ply
        }
        if isRepetition(pos, ply) || pos.isInsufficientMaterial { return 0 }
        if ply >= MAX_PLY - 2 { return inCheck ? 0 : pos.evaluate() }
        alpha = max(alpha, -MATE + ply)
        beta = min(beta, MATE - ply - 1)
        if alpha >= beta { return alpha }

        // Transposition table
        let ttIdx = Int(pos.key & ttMask)
        let te = tt[ttIdx]
        let ttHit = te.key == UInt32(truncatingIfNeeded: pos.key >> 32)
        var ttMove: IMove = 0
        var ttScore = 0
        if ttHit {
            ttMove = te.move
            ttScore = scoreFromTT(Int(te.score), ply)
            let bound = te.flags & 3
            if !isPV && Int(te.depth) >= depth {
                if bound == BOUND_EXACT || (bound == BOUND_LOWER && ttScore >= beta) || (bound == BOUND_UPPER && ttScore <= alpha) {
                    return ttScore
                }
            }
        }

        // Static evaluation
        var staticEval: Int
        if inCheck {
            staticEval = -INF
        } else {
            staticEval = ttHit ? Int(te.eval) : pos.evaluate()
            if ttHit {
                let bound = te.flags & 3
                if (bound == BOUND_LOWER && ttScore > staticEval) || (bound == BOUND_UPPER && ttScore < staticEval) || bound == BOUND_EXACT {
                    if abs(ttScore) < MATE_BOUND { staticEval = ttScore }
                }
            }
        }
        evalStack[ply] = staticEval
        let improving = !inCheck && ply >= 2 && staticEval > evalStack[ply - 2]

        if !isPV && !inCheck {
            // Reverse futility pruning
            if depth <= 7 && abs(beta) < MATE_BOUND && staticEval - (improving ? 70 : 95) * depth >= beta {
                return staticEval
            }
            // Razoring
            if depth <= 2 && staticEval + 280 * depth < alpha {
                let v = qsearch(pos, alpha, alpha + 1, ply)
                if v <= alpha { return v }
            }
            // Null-move pruning
            if nullAllowed && depth >= 3 && staticEval >= beta && beta > -MATE_BOUND && pos.hasNonPawnMaterial(pos.stm) {
                let r = 3 + depth / 4 + min((staticEval - beta) / 200, 3)
                var child = pos
                child.makeNull()
                prevMoves[ply + 1] = 0
                nullPly[ply + 1] = 0
                let v = -negamax(child, depth - 1 - r, -beta, -beta + 1, ply + 1, !cutNode, false)
                if aborted { return 0 }
                if v >= beta {
                    return v >= MATE_BOUND ? beta : v
                }
            }
        }

        // Internal iterative reduction
        if depth >= 4 && ttMove == 0 && (isPV || cutNode) { depth -= 1 }

        let list = moveBuf + ply * 256
        let sc = scoreBuf + ply * 256
        let n = pos.generate(list, noisyOnly: false)
        scoreMoves(pos, list, sc, n, ttMove, ply)
        let pinned = pos.pinnedMask()
        let quiets = quietBuf + ply * 64
        var nQuiets = 0
        var best = -INF
        var bestMove: IMove = 0
        var legalCount = 0
        var quietCount = 0
        let origAlpha = alpha
        let us = pos.stm
        let k1 = killers[ply * 2], k2 = killers[ply * 2 + 1]
        let lmpLimit = improving ? 3 + depth * depth : (3 + depth * depth) / 2

        for i in 0..<n {
            pick(list, sc, i, n)
            let m = list[i]
            if !pos.isLegal(m, pinned, inCheck) { continue }
            legalCount += 1
            let flag = mFlag(m)
            let isCap = pos.code(mTo(m)) != 0 || flag == flagEP
            let isPromo = flag >= 1 && flag <= 4
            let quiet = !isCap && !isPromo

            var child = pos
            child.make(m)
            let givesCheck = child.inCheckFast

            if ply > 0 && !inCheck && best > -MATE_BOUND && !givesCheck {
                if quiet {
                    if depth <= 7 && quietCount >= lmpLimit { continue }
                    if depth <= 6 && staticEval + 110 + 95 * depth <= alpha { continue }
                    if depth <= 3 && Int(sc[i]) < -1200 * depth && m != k1 && m != k2 { continue }
                } else if depth <= 6 && sc[i] < 0 && pos.see(m) < -90 * depth {
                    continue
                }
            }
            if quiet {
                quietCount += 1
                if nQuiets < 64 { quiets[nQuiets] = m; nQuiets += 1 }
            }

            prevMoves[ply + 1] = m
            nullPly[ply + 1] = nullPly[ply] + 1
            let newDepth = depth - 1
            var score: Int
            if legalCount == 1 {
                score = -negamax(child, newDepth, -beta, -alpha, ply + 1, isPV ? false : !cutNode, true)
            } else {
                var r = 0
                if depth >= 3 && legalCount > (isPV ? 3 : 2) && (quiet || sc[i] < 0) {
                    r = Int(tbl.lmr[min(depth, 63) * 64 + min(legalCount, 63)])
                    if isPV { r -= 1 }
                    if !improving { r += 1 }
                    if cutNode { r += 1 }
                    if givesCheck { r -= 1 }
                    if m == k1 || m == k2 { r -= 1 }
                    if quiet { r -= Int(sc[i]) / 6000 }
                    r = max(0, min(r, newDepth - 1))
                }
                score = -negamax(child, newDepth - r, -alpha - 1, -alpha, ply + 1, true, true)
                if !aborted && score > alpha && r > 0 {
                    score = -negamax(child, newDepth, -alpha - 1, -alpha, ply + 1, !cutNode, true)
                }
                if !aborted && isPV && score > alpha && score < beta {
                    score = -negamax(child, newDepth, -beta, -alpha, ply + 1, false, true)
                }
            }
            if aborted { return 0 }

            if score > best {
                best = score
                bestMove = m
                if score > alpha {
                    alpha = score
                    if isPV {
                        let base = ply * MAX_PLY
                        pvTable[base] = m
                        let cl = pvLen[ply + 1]
                        let cbase = (ply + 1) * MAX_PLY
                        var j = 0
                        while j < cl && j + 1 < MAX_PLY { pvTable[base + 1 + j] = pvTable[cbase + j]; j += 1 }
                        pvLen[ply] = j + 1
                    }
                    if score >= beta {
                        if quiet {
                            if killers[ply * 2] != m {
                                killers[ply * 2 + 1] = killers[ply * 2]
                                killers[ply * 2] = m
                            }
                            let prev = prevMoves[ply]
                            if prev != 0 { counters[pos.code(mTo(prev)) * 64 + mTo(prev)] = m }
                            let bonus = min(depth * depth * 8 + 16, 1600)
                            updateHistory(us, m, bonus)
                            for q in 0..<nQuiets where quiets[q] != m { updateHistory(us, quiets[q], -bonus) }
                        }
                        break
                    }
                }
            }
        }

        if legalCount == 0 { return inCheck ? -MATE + ply : 0 }

        let bound: UInt8 = best >= beta ? BOUND_LOWER : (best > origAlpha ? BOUND_EXACT : BOUND_UPPER)
        ttStore(pos.key, depth, best, bound, bestMove, inCheck ? 0 : staticEval, ply)
        return best
    }

    private func qsearch(_ pos: Position, _ alphaIn: Int, _ beta: Int, _ ply: Int) -> Int {
        nodes &+= 1
        if nodes & 1023 == 0 { checkLimits() }
        if aborted { return 0 }
        if ply > seldepth { seldepth = ply }
        pvLen[ply] = 0
        let inCheck = pos.inCheckFast
        if ply >= MAX_PLY - 2 { return inCheck ? 0 : pos.evaluate() }
        var alpha = alphaIn

        let te = tt[Int(pos.key & ttMask)]
        let ttHit = te.key == UInt32(truncatingIfNeeded: pos.key >> 32)
        var ttMove: IMove = 0
        if ttHit {
            ttMove = te.move
            let s = scoreFromTT(Int(te.score), ply)
            let bound = te.flags & 3
            if bound == BOUND_EXACT || (bound == BOUND_LOWER && s >= beta) || (bound == BOUND_UPPER && s <= alpha) {
                return s
            }
        }

        var best: Int
        var standPat = -INF
        if inCheck {
            best = -INF
        } else {
            standPat = ttHit ? Int(te.eval) : pos.evaluate()
            best = standPat
            if best >= beta { return best }
            if best > alpha { alpha = best }
        }

        let list = moveBuf + ply * 256
        let sc = scoreBuf + ply * 256
        let n = pos.generate(list, noisyOnly: !inCheck)
        if inCheck {
            scoreMoves(pos, list, sc, n, ttMove, ply)
        } else {
            for i in 0..<n { sc[i] = list[i] == ttMove ? 30_000_000 : noisyScore(pos, list[i]) }
        }
        let pinned = pos.pinnedMask()
        var legalCount = 0
        var bestMove: IMove = 0
        let origAlpha = alpha

        for i in 0..<n {
            pick(list, sc, i, n)
            let m = list[i]
            if !pos.isLegal(m, pinned, inCheck) { continue }
            legalCount += 1
            if !inCheck {
                let flag = mFlag(m)
                if flag != 4 {
                    let victim = pos.code(mTo(m))
                    let gain = victim != 0 ? seeVal[(victim & 7) - 1] : 100
                    if standPat + gain + 200 <= alpha { continue }
                }
                if sc[i] < 0 { continue } // losing capture by SEE
            }
            var child = pos
            child.make(m)
            prevMoves[ply + 1] = m
            let score = -qsearch(child, -beta, -alpha, ply + 1)
            if aborted { return 0 }
            if score > best {
                best = score
                bestMove = m
                if score > alpha {
                    alpha = score
                    if score >= beta { break }
                }
            }
        }
        if inCheck && legalCount == 0 { return -MATE + ply }

        let bound: UInt8 = best >= beta ? BOUND_LOWER : (best > origAlpha ? BOUND_EXACT : BOUND_UPPER)
        ttStore(pos.key, 0, best, bound, bestMove, inCheck ? 0 : standPat, ply)
        return best
    }

    // MARK: - Strength-limited play

    /// Plays at roughly this Elo (250...3000+). Lower levels: shallower search, eval noise, occasional
    /// deliberate weaker moves (never an illegal move). Deterministic only if a seed is given.
    public func bestMove(_ pos: Position, history: [Position] = [], elo: Int, movetimeMs: Int = 1000, seed: UInt64? = nil) -> Move? {
        searchLock.lock()
        clearStop()
        searchLock.unlock()
        return strengthSearch(pos, history: history, elo: elo, movetimeMs: movetimeMs, seed: seed, onInfo: nil).move
    }

    /// Runs on a background thread.
    public func bestMove(_ pos: Position, history: [Position] = [], elo: Int, movetimeMs: Int = 1000) async -> Move? {
        await withCheckedContinuation { (cont: CheckedContinuation<Move?, Never>) in
            DispatchQueue.global(qos: .userInitiated).async {
                cont.resume(returning: self.bestMove(pos, history: history, elo: elo, movetimeMs: movetimeMs, seed: nil))
            }
        }
    }

    private static func interp(_ x: Int, _ pts: [(Int, Double)]) -> Double {
        if x <= pts[0].0 { return pts[0].1 }
        for i in 1..<pts.count where x <= pts[i].0 {
            let (x0, y0) = pts[i - 1], (x1, y1) = pts[i]
            return y0 + (y1 - y0) * Double(x - x0) / Double(x1 - x0)
        }
        return pts[pts.count - 1].1
    }

    /// Strength-limited search. Does not clear a pending stop request.
    func strengthSearch(_ pos: Position, history: [Position], elo: Int, movetimeMs: Int, seed: UInt64?,
                        onInfo: ((SearchLine, Int) -> Void)?) -> (move: Move?, lines: [SearchLine]) {
        let legal = pos.legalMoves
        guard !legal.isEmpty else { return (nil, []) }
        let e = max(250, min(3200, elo))
        var rng = SplitMix64(seed: seed ?? UInt64.random(in: 0...UInt64.max))
        let mt = max(1, movetimeMs)
        if seed != nil { newGame() }

        if e >= 2900 {
            var lim = SearchLimits(movetimeMs: mt)
            if seed != nil { lim = SearchLimits(movetimeMs: mt * 5, nodes: max(20_000, mt * 600)) }
            let lines = searchKeepingStop(pos, history: history, limits: lim, multiPV: 1, searchMoves: nil, onInfo: onInfo)
            return (lines.first?.pv.first ?? legal[0], lines)
        }

        let depth = Int(Engine.interp(e, [(250, 1), (700, 1), (1000, 2), (1300, 3), (1600, 4), (1900, 5), (2200, 7), (2500, 9), (2750, 12), (2900, 16)]).rounded())
        let temp = Engine.interp(e, [(250, 320), (800, 170), (1200, 100), (1600, 55), (2000, 28), (2400, 12), (2900, 4)])
        let blunder = Engine.interp(e, [(250, 0.30), (600, 0.18), (1000, 0.09), (1400, 0.04), (1800, 0.015), (2100, 0)])
        let mpv = min(legal.count, e < 2400 ? 5 : 3)
        var lim = SearchLimits(depth: depth, movetimeMs: mt)
        if seed != nil { lim.movetimeMs = max(mt * 5, 2000) }
        let lines = searchKeepingStop(pos, history: history, limits: lim, multiPV: mpv, searchMoves: nil, onInfo: onInfo)
        guard !lines.isEmpty else { return (legal[Int(rng.next() % UInt64(legal.count))], []) }

        if rng.nextDouble() < blunder {
            return (legal[Int(rng.next() % UInt64(legal.count))], lines)
        }
        func value(_ l: SearchLine) -> Double {
            if let m = l.mate { return m > 0 ? Double(20000 - m * 10) : Double(-20000 - m * 10) }
            return Double(l.scoreCP ?? 0)
        }
        let cands = lines.filter { !$0.pv.isEmpty }
        let bestV = cands.map(value).max() ?? 0
        let weights = cands.map { exp((value($0) - bestV) / temp) }
        let total = weights.reduce(0, +)
        var r = rng.nextDouble() * total
        for (i, w) in weights.enumerated() {
            r -= w
            if r <= 0 { return (cands[i].pv[0], lines) }
        }
        return (cands.last?.pv.first ?? legal[0], lines)
    }
}
