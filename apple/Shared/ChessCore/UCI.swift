// ChessCore — UCI protocol adapter over closures, so a UI can drive ChessCore like a UCI engine.

import Foundation

/// Speaks the UCI text protocol over closures, so the WebKit UI can use ChessCore exactly like a UCI engine.
public final class UCIAdapter: @unchecked Sendable {
    private let send: @Sendable (String) -> Void
    private let engine: Engine
    private let queue = DispatchQueue(label: "chesscore.uci.search", qos: .userInitiated)
    private let lock = NSLock()

    // State (guarded by `lock`)
    private var position = Position.start
    private var history: [Position] = []
    private var multiPV = 1
    private var limitStrength = false
    private var uciElo = 1500
    private var skillLevel = 20
    private var generation = 0       // id of the most recently issued `go`
    private var cancelledUpTo = 0    // all searches with id <= this should stop / finish immediately

    public init(send: @escaping @Sendable (String) -> Void) {
        self.send = send
        self.engine = Engine(hashMB: 16)
    }

    public func receive(_ line: String) {
        let tokens = line.split(whereSeparator: { $0 == " " || $0 == "\t" || $0 == "\r" || $0 == "\n" }).map(String.init)
        guard let cmd = tokens.first else { return }
        switch cmd {
        case "uci":
            send("id name Chess Core")
            send("id author A Hacker's Guide")
            send("option name Hash type spin default 16 min 1 max 1024")
            send("option name Threads type spin default 1 min 1 max 1")
            send("option name MultiPV type spin default 1 min 1 max 10")
            send("option name UCI_LimitStrength type check default false")
            send("option name UCI_Elo type spin default 1500 min 250 max 3000")
            send("option name Skill Level type spin default 20 min 0 max 20")
            send("uciok")
        case "isready":
            send("readyok")
        case "ucinewgame":
            lock.lock()
            position = .start
            history = []
            lock.unlock()
            let eng = engine
            queue.async { eng.newGame() }
        case "setoption":
            setOption(tokens)
        case "position":
            setPosition(tokens)
        case "go":
            go(tokens)
        case "stop", "ponderhit", "quit":
            lock.lock()
            cancelledUpTo = generation
            engine.stop()
            lock.unlock()
        case "d":
            lock.lock(); let f = position.fen; lock.unlock()
            send("info string fen \(f)")
        default:
            break
        }
    }

    private func setOption(_ t: [String]) {
        guard let ni = t.firstIndex(of: "name") else { return }
        let vi = t.firstIndex(of: "value")
        let name = t[(ni + 1)..<(vi ?? t.count)].joined(separator: " ").lowercased()
        let value = vi.map { t[($0 + 1)...].joined(separator: " ") } ?? ""
        lock.lock(); defer { lock.unlock() }
        switch name {
        case "hash":
            if let mb = Int(value) {
                let eng = engine
                queue.async { eng.setHashSize(mb: max(1, min(1024, mb))) }
            }
        case "multipv":
            if let v = Int(value) { multiPV = max(1, min(10, v)) }
        case "uci_limitstrength":
            limitStrength = value.lowercased() == "true"
        case "uci_elo":
            if let v = Int(value) { uciElo = max(250, min(3000, v)) }
        case "skill level":
            if let v = Int(value) { skillLevel = max(0, min(20, v)) }
        default:
            break // Threads and unknown options are ignored
        }
    }

    private func setPosition(_ t: [String]) {
        guard t.count >= 2 else { return }
        var pos: Position
        var idx: Int
        if t[1] == "startpos" {
            pos = .start
            idx = 2
        } else if t[1] == "fen" {
            var fenParts: [String] = []
            idx = 2
            while idx < t.count && t[idx] != "moves" { fenParts.append(t[idx]); idx += 1 }
            guard let p = Position(fen: fenParts.joined(separator: " ")) else { return }
            pos = p
        } else {
            return
        }
        var hist: [Position] = []
        if idx < t.count && t[idx] == "moves" {
            for u in t[(idx + 1)...] {
                guard let m = Move(uci: u) ?? pos.move(fromSAN: u), pos.isLegal(m) else { break }
                hist.append(pos)
                pos.play(m)
            }
        }
        lock.lock()
        position = pos
        history = hist
        lock.unlock()
    }

    private func go(_ t: [String]) {
        var depth: Int? = nil, movetime: Int? = nil, nodes: Int? = nil
        var wtime: Int? = nil, btime: Int? = nil, winc = 0, binc = 0, movestogo: Int? = nil
        var infinite = false
        var searchMoves: [Move] = []
        var i = 1
        let keywords: Set<String> = ["depth", "movetime", "nodes", "infinite", "wtime", "btime", "winc", "binc",
                                     "movestogo", "searchmoves", "ponder", "mate"]
        func intAt(_ j: Int) -> Int? { j < t.count ? Int(t[j]) : nil }
        while i < t.count {
            switch t[i] {
            case "depth": depth = intAt(i + 1); i += 2
            case "movetime": movetime = intAt(i + 1); i += 2
            case "nodes": nodes = intAt(i + 1); i += 2
            case "wtime": wtime = intAt(i + 1); i += 2
            case "btime": btime = intAt(i + 1); i += 2
            case "winc": winc = intAt(i + 1) ?? 0; i += 2
            case "binc": binc = intAt(i + 1) ?? 0; i += 2
            case "movestogo": movestogo = intAt(i + 1); i += 2
            case "mate": if let m = intAt(i + 1) { depth = max(1, m * 2 + 1) }; i += 2
            case "infinite", "ponder": infinite = true; i += 1
            case "searchmoves":
                i += 1
                while i < t.count && !keywords.contains(t[i]) {
                    if let m = Move(uci: t[i]) { searchMoves.append(m) }
                    i += 1
                }
            default: i += 1
            }
        }

        lock.lock()
        // A new `go` stops any running search first.
        cancelledUpTo = generation
        engine.stop()
        generation += 1
        let myGen = generation
        let pos = position
        let hist = history
        let mpv = multiPV
        var targetElo = 3200
        if limitStrength { targetElo = uciElo }
        if skillLevel < 20 { targetElo = min(targetElo, 250 + skillLevel * 135) }
        let elo = targetElo
        lock.unlock()

        var limits = SearchLimits(depth: depth, movetimeMs: movetime, nodes: nodes)
        let myTime = pos.sideToMove == .white ? wtime : btime
        let myInc = pos.sideToMove == .white ? winc : binc
        if movetime == nil && !infinite, let tm = myTime {
            let overhead = 30
            let avail = max(1, tm - overhead)
            let mtg = movestogo.map { max(1, min($0, 50)) } ?? 30
            var soft = avail / (mtg + 1) + myInc * 3 / 4
            var hard = min(avail / 2, soft * 4)
            soft = max(1, min(soft, avail / 2))
            hard = max(soft, max(1, hard))
            limits.movetimeMs = hard
            limits.softMovetimeMs = soft
        }
        let strengthTime = limits.movetimeMs ?? 1000
        let searchLimits = limits
        let rootMoves = searchMoves
        let isInfinite = infinite
        let eng = engine
        let sendFn = send

        queue.async { [weak self] in
            guard let self = self else { return }
            self.lock.lock()
            let cancelled = myGen <= self.cancelledUpTo
            if !cancelled { eng.clearStop() }
            self.lock.unlock()

            let onInfo: (SearchLine, Int) -> Void = { line, k in sendFn(UCIAdapter.infoLine(line, k)) }
            var best: Move? = nil
            var ponder: Move? = nil
            if cancelled {
                // Superseded before it started: answer quickly with a shallow search.
                let lines = eng.searchKeepingStop(pos, history: hist, limits: SearchLimits(depth: 1), multiPV: 1, searchMoves: nil, onInfo: nil)
                best = lines.first?.pv.first ?? pos.legalMoves.first
            } else if elo < 2900 {
                let r = eng.strengthSearch(pos, history: hist, elo: elo, movetimeMs: strengthTime, seed: nil, onInfo: nil)
                for (k, l) in r.lines.enumerated() { onInfo(l, k + 1) }
                best = r.move
            } else {
                let lines = eng.searchKeepingStop(pos, history: hist, limits: searchLimits, multiPV: mpv,
                                                  searchMoves: rootMoves.isEmpty ? nil : rootMoves, onInfo: onInfo)
                best = lines.first?.pv.first
                if let pv = lines.first?.pv, pv.count >= 2 { ponder = pv[1] }
                if best == nil { best = pos.legalMoves.first }
            }
            if isInfinite && !cancelled {
                // UCI: in infinite/ponder mode the bestmove is only sent after "stop".
                while true {
                    self.lock.lock()
                    let done = myGen <= self.cancelledUpTo
                    self.lock.unlock()
                    if done { break }
                    usleep(5000)
                }
            }
            if let b = best {
                sendFn("bestmove \(b.uci)" + (ponder.map { " ponder \($0.uci)" } ?? ""))
            } else {
                sendFn("bestmove (none)")
            }
        }
    }

    static func infoLine(_ l: SearchLine, _ k: Int) -> String {
        var s = "info depth \(l.depth) seldepth \(max(l.seldepth, l.depth)) multipv \(k) "
        if let m = l.mate { s += "score mate \(m)" } else { s += "score cp \(l.scoreCP ?? 0)" }
        s += " nodes \(l.nodes) nps \(l.nps) time \(l.timeMs)"
        if !l.pv.isEmpty { s += " pv " + l.pv.map { $0.uci }.joined(separator: " ") }
        return s
    }
}
