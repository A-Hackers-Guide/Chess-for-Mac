// SharePlay: play a friend over FaceTime / Messages. The web board stays in charge of the game; this only carries moves.
// Colours: every participant sends a random number when joining; the higher number plays White.
import Foundation
#if canImport(GroupActivities)
import GroupActivities

struct ChessGameActivity: GroupActivity {
    static let activityIdentifier = "com.ahackersguide.chess.game"
    var metadata: GroupActivityMetadata {
        var m = GroupActivityMetadata(); m.title = "Chess game"; m.subtitle = "Play a friend move by move"; m.type = .generic
        return m
    }
}

enum SPMessage: Codable {
    case hello(nonce: UInt64)
    case move(uci: String, fen: String, san: String)
    case newGame(fen: String, whiteNonce: UInt64)
    case event(kind: String)          // resign, drawOffer, drawAccept
}

final class SharePlayService: BridgeService, @unchecked Sendable {
    static let shared = SharePlayService()
    private weak var host: WebHost?
    private var session: GroupSession<ChessGameActivity>?
    private var messenger: GroupSessionMessenger?
    private var tasks: [Task<Void, Never>] = []
    private let myNonce = UInt64.random(in: 1...UInt64.max)
    private var peerNonce: UInt64?
    var features: [String: Bool] { ["shareplay": true] }

    func attach(_ host: WebHost) {
        self.host = host
        Task { @MainActor in for await s in ChessGameActivity.sessions() { self.join(s) } }
    }
    private func send(_ msg: [String: Any]) { DispatchQueue.main.async { self.host?.sendToApp(msg) } }
    private var myColor: String { guard let p = peerNonce else { return "w" }; return myNonce > p ? "w" : "b" }

    @MainActor private func join(_ s: GroupSession<ChessGameActivity>) {
        leave()
        session = s
        let m = GroupSessionMessenger(session: s); messenger = m
        tasks.append(Task { [weak self] in
            for await (msg, _) in m.messages(of: SPMessage.self) { self?.receive(msg) }
        })
        tasks.append(Task { [weak self] in
            for await state in s.$state.values {
                guard let self else { return }
                switch state {
                case .joined: self.send(["type": "shareplay", "state": "waiting", "color": self.myColor, "peers": s.activeParticipants.count])
                    try? await m.send(SPMessage.hello(nonce: self.myNonce))
                case .invalidated: self.send(["type": "shareplay", "state": "ended"]); self.leave()
                default: break
                }
            }
        })
        tasks.append(Task { [weak self] in
            for await people in s.$activeParticipants.values {
                guard let self else { return }
                if people.count > 1 { try? await m.send(SPMessage.hello(nonce: self.myNonce)) }
            }
        })
        s.join()
    }
    private func receive(_ msg: SPMessage) {
        switch msg {
        case .hello(let n):
            let first = peerNonce == nil
            peerNonce = n
            if first { send(["type": "shareplay", "state": "joined", "color": myColor, "peers": session?.activeParticipants.count ?? 2]) }
        case .move(let uci, let fen, _): send(["type": "shareplayMove", "uci": uci, "fen": fen])
        case .newGame(let fen, let whiteNonce): send(["type": "shareplayNew", "fen": fen, "color": whiteNonce == myNonce ? "w" : "b"])
        case .event(let kind): send(["type": "shareplayEvent", "kind": kind])
        }
    }
    private func leave() {
        tasks.forEach { $0.cancel() }; tasks = []
        messenger = nil; session?.leave(); session = nil; peerNonce = nil
    }

    func handle(_ cmd: String, _ m: [String: Any], _ id: Int) -> Bool {
        switch cmd {
        case "shareplayStart":
            Task {
                do {
                    let ok = try await ChessGameActivity().activate()
                    self.host?.reply(id, true, ok)
                } catch { self.host?.reply(id, false, "SharePlay isn't available. Start a FaceTime call first.") }
            }
            return true
        case "shareplayMove":
            let msg = SPMessage.move(uci: m["uci"] as? String ?? "", fen: m["fen"] as? String ?? "", san: m["san"] as? String ?? "")
            Task { try? await self.messenger?.send(msg); self.host?.reply(id, true, self.messenger != nil) }
            return true
        case "shareplayNew":
            // `color` is the colour the OTHER player gets (default: swap colours for the rematch).
            let peer = peerNonce ?? 0
            let otherGets = m["color"] as? String ?? (myColor == "w" ? "w" : "b")
            let msg = SPMessage.newGame(fen: m["fen"] as? String ?? "startpos", whiteNonce: otherGets == "w" ? peer : myNonce)
            Task {
                try? await self.messenger?.send(msg)
                if case .newGame(let fen, let wn) = msg { self.send(["type": "shareplayNew", "fen": fen, "color": wn == self.myNonce ? "w" : "b"]) }
                self.host?.reply(id, true, true)
            }
            return true
        case "shareplayEvent":
            let kind = m["kind"] as? String ?? ""
            guard ["resign", "drawOffer", "drawAccept", "drawDecline"].contains(kind) else { host?.reply(id, false, "Unknown event"); return true }
            Task { try? await self.messenger?.send(SPMessage.event(kind: kind)); self.host?.reply(id, true, self.messenger != nil) }
            return true
        case "shareplayLeave":
            Task { @MainActor in self.leave(); self.host?.reply(id, true, true) }
            return true
        case "shareplayStatus":
            host?.reply(id, true, ["available": true, "active": session != nil, "color": myColor]); return true
        default: return false
        }
    }
}
#endif
