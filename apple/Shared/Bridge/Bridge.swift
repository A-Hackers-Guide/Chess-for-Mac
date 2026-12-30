// Shared plumbing between the WebKit shells (Mac, iPhone/iPad, Vision Pro) and native add-on services.
// The shells forward every web → native command they don't handle themselves to `Bridge.handle`, and call
// `Bridge.didSave` when the web app saves a store key. Services register at launch: the built-in engine and the
// public-games import are in every build. Game Center, iCloud, SharePlay and widgets register only in the Xcode
// App Store targets, because they need entitlements.
import Foundation

/// What a WebKit shell offers the services.
protocol WebHost: AnyObject {
    func sendToApp(_ msg: [String: Any])
    func reply(_ id: Int, _ ok: Bool, _ value: Any?)
}

/// The shell's key → JSON-text store (store.json).
protocol KeyValueBacking: AnyObject {
    var data: [String: String] { get }
    func set(_ k: String, _ v: String)
}

protocol BridgeService: AnyObject {
    /// Flags merged into `window.__features` for the web app.
    var features: [String: Bool] { get }
    func attach(_ host: WebHost)
    /// Return true when the command was handled (and replied to).
    func handle(_ cmd: String, _ m: [String: Any], _ id: Int) -> Bool
    func didSave(key: String, value: String)
}
extension BridgeService {
    var features: [String: Bool] { [:] }
    func attach(_ host: WebHost) {}
    func didSave(key: String, value: String) {}
}

enum Bridge {
    static var services: [BridgeService] = [CoreEngineService.shared, PublicGamesService()]
    static weak var host: WebHost?
    static weak var backing: KeyValueBacking?

    static func register(_ s: BridgeService) { services.append(s); if let h = host { s.attach(h) } }
    static func attach(_ h: WebHost, backing b: KeyValueBacking) { host = h; backing = b; services.forEach { $0.attach(h) } }
    static func handle(_ cmd: String, _ m: [String: Any], _ id: Int) -> Bool { services.contains { $0.handle(cmd, m, id) } }
    static func didSave(key: String, value: String) { services.forEach { $0.didSave(key: key, value: value) } }

    /// Extra script for the page: feature flags plus the store-edition engine/licence switches.
    static func pageFlags() -> String {
        var f: [String: Bool] = [:]
        for s in services { f.merge(s.features) { a, b in a || b } }
        let json = (try? JSONSerialization.data(withJSONObject: f)).flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
        var js = " window.__features = \(json);"
        // Screenshots / App Review: `-demo <screen>` opens a web screen, `-demoData` fills an empty profile with sample progress.
        let args = ProcessInfo.processInfo.arguments
        if let i = args.firstIndex(of: "-demo"), i + 1 < args.count, args[i + 1].range(of: "^[a-z0-9]{1,20}$", options: .regularExpression) != nil {
            js += " window.__demoView = '\(args[i + 1])';"
        }
        if args.contains("-demoData") { js += " window.__demoData = true;" }
        #if STORE || APPSTORE
        #if STORE_GPL
        js += " window.__engine = 'stockfish';"
        #else
        // Safe default for the App Store: no third-party GPL code. The built-in Chess Core engine replaces Stockfish
        // and the GPL piece sets are hidden. Build with STORE_GPL to ship Stockfish instead (see STORE.md).
        js += " window.__engine = 'core'; window.__engineName = 'Chess Core'; window.__gplFree = true;"
        #endif
        #endif
        return js
    }
}

// MARK: - built-in engine (ChessCore) behind the same UCI messages the Mac uses for native engine programs
final class CoreEngineService: BridgeService {
    static let shared = CoreEngineService()
    static let entry: [String: Any] = ["id": "core", "name": "Chess Core", "builtin": true, "author": "A Hacker's Guide"]
    private var sessions: [String: UCIAdapter] = [:]
    private weak var host: WebHost?
    func attach(_ host: WebHost) { self.host = host }
    func owns(_ key: String) -> Bool { sessions[key] != nil }

    func handle(_ cmd: String, _ m: [String: Any], _ id: Int) -> Bool {
        switch cmd {
        case "uciStart":
            guard (m["engine"] as? String) == "core", let key = m["key"] as? String else { return false }
            sessions[key]?.receive("quit")
            sessions[key] = UCIAdapter { [weak self] line in
                DispatchQueue.main.async { self?.host?.sendToApp(["type": "uci", "key": key, "lines": [line]]) }
            }
            host?.reply(id, true, nil); return true
        case "uciSend":
            guard let key = m["key"] as? String, let s = sessions[key] else { return false }
            if let line = m["line"] as? String { s.receive(line) }
            host?.reply(id, true, nil); return true
        case "uciStop":
            guard let key = m["key"] as? String, let s = sessions.removeValue(forKey: key) else { return false }
            s.receive("stop"); s.receive("quit"); host?.reply(id, true, nil); return true
        default: return false
        }
    }
    func stopAll() { sessions.values.forEach { $0.receive("stop"); $0.receive("quit") }; sessions = [:] }
}

// MARK: - import finished games by public username (read-only public API; nothing else on that site is reachable)
final class PublicGamesService: BridgeService {
    private weak var host: WebHost?
    func attach(_ host: WebHost) { self.host = host }
    static func validUsername(_ u: String) -> Bool { u.range(of: "^[A-Za-z0-9_-]{2,40}$", options: .regularExpression) != nil }

    func handle(_ cmd: String, _ m: [String: Any], _ id: Int) -> Bool {
        guard cmd == "publicGames" else { return false }
        let user = (m["username"] as? String ?? "").trimmingCharacters(in: .whitespaces).lowercased()
        let months = max(1, min(m["months"] as? Int ?? 3, 24))
        guard Self.validUsername(user) else { host?.reply(id, false, "Enter a valid username"); return true }
        Task {
            do {
                let arch = try await Self.get("https://api.chess.com/pub/player/\(user)/games/archives")
                let urls = (arch["archives"] as? [String] ?? []).filter { Self.isMonthURL($0, user: user) }
                var out: [[String: Any]] = []
                for u in urls.suffix(months).reversed() {          // newest first, one request at a time (polite)
                    let mo = try await Self.get(u)
                    out.append(["month": u.split(separator: "/").suffix(2).joined(separator: "/"), "games": mo["games"] as? [Any] ?? []])
                }
                let result: [String: Any] = ["archives": urls, "months": out]
                await MainActor.run { self.host?.reply(id, true, result) }
            } catch {
                await MainActor.run { self.host?.reply(id, false, (error as? LocalizedError)?.errorDescription ?? error.localizedDescription) }
            }
        }
        return true
    }
    static func isMonthURL(_ s: String, user: String) -> Bool {
        guard let u = URL(string: s), u.scheme == "https", u.host == "api.chess.com" else { return false }
        return u.path.lowercased().range(of: "^/pub/player/\(NSRegularExpression.escapedPattern(for: user))/games/\\d{4}/\\d{2}$", options: .regularExpression) != nil
    }
    struct Failure: LocalizedError { let errorDescription: String? }
    static func get(_ s: String) async throws -> [String: Any] {
        guard let url = URL(string: s) else { throw Failure(errorDescription: "Bad address") }
        var req = URLRequest(url: url, timeoutInterval: 20)
        req.setValue("ChessTrainerApp/2.0 (public game import)", forHTTPHeaderField: "User-Agent")
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        let d: Data, r: URLResponse
        do { (d, r) = try await URLSession.shared.data(for: req) }
        catch let e as URLError where [.notConnectedToInternet, .networkConnectionLost, .dataNotAllowed, .internationalRoamingOff].contains(e.code) {
            throw Failure(errorDescription: "You're offline. Connect to the internet to import games; everything else works offline.")
        } catch let e as URLError where e.code == .timedOut || e.code == .cannotFindHost || e.code == .cannotConnectToHost {
            throw Failure(errorDescription: "The public games service didn't answer. Try again in a moment.")
        }
        let code = (r as? HTTPURLResponse)?.statusCode ?? 0
        if code == 404 { throw Failure(errorDescription: "No player with that username") }
        if code == 429 { throw Failure(errorDescription: "Too many requests. Try again in a minute.") }
        if code >= 500 { throw Failure(errorDescription: "The public games service is having trouble (error \(code)). Try again later.") }
        guard code == 200, let o = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] else { throw Failure(errorDescription: "Unexpected answer from the games service (error \(code)).") }
        return o
    }
}
