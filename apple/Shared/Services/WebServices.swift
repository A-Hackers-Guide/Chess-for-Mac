// Native services for the WebKit app (iPhone, iPad, Mac, Vision Pro), registered by the App Store targets:
//  • progress snapshot → widgets, Watch/TV (iCloud), Game Center
//  • iCloud key-value sync of the web app's progress keys (last writer wins, per key)
//  • Game Center panels
import Foundation
#if canImport(WidgetKit)
import WidgetKit
#endif

enum AppServices {
    /// Call once at launch from an App Store target.
    static func registerAll() {
        _ = IntentRouter.launched   // starts the launch clock
        Bridge.register(ProgressBridge.shared)
        Bridge.register(CloudSyncService.shared)
        Bridge.register(GameCenterBridge())
        #if canImport(GroupActivities) && !os(watchOS)
        Bridge.register(SharePlayService.shared)
        #endif
        GameCenter.shared.authenticate()
        NSUbiquitousKeyValueStore.default.synchronize()
    }
}

final class ProgressBridge: BridgeService {
    static let shared = ProgressBridge()
    private weak var host: WebHost?
    private var lastSentDates: Set<String> = []
    var features: [String: Bool] { ["icloud": true, "widgets": true] }
    func attach(_ host: WebHost) {
        self.host = host
        NotificationCenter.default.addObserver(forName: NSUbiquitousKeyValueStore.didChangeExternallyNotification, object: nil, queue: .main) { [weak self] _ in self?.pushDates() }
    }
    func handle(_ cmd: String, _ m: [String: Any], _ id: Int) -> Bool {
        guard cmd == "progress" else { return false }
        // Screenshot mode (-demoData): sample progress must never reach the user's iCloud, widgets or Game Center.
        if ProcessInfo.processInfo.arguments.contains("-demoData") { host?.reply(id, true, nil); return true }
        var body = m; body.removeValue(forKey: "cmd"); body.removeValue(forKey: "id")
        if let snapObj = body["snap"] as? [String: Any] { body = snapObj }
        if let d = try? JSONSerialization.data(withJSONObject: body), let snap = try? JSONDecoder().decode(ProgressSnapshot.self, from: d) {
            SharedProgress.save(snap)
            SharedProgress.addSolved(snap.dailySolvedDates ?? [])
            lastSentDates = Set(snap.dailySolvedDates ?? [])
            GameCenter.shared.apply(snap)
            #if canImport(WidgetKit)
            if #available(iOS 14, macOS 11, visionOS 26, *) { WidgetCenter.shared.reloadAllTimelines() }
            #endif
            pushDates()
        }
        host?.reply(id, true, nil)
        return true
    }
    /// Tell the page about daily-puzzle days solved on other devices (Watch, TV…).
    func pushDates() {
        let recent = SharedProgress.solvedDates().filter { $0 >= DailyPuzzle.key(Date().addingTimeInterval(-60 * 86400)) }
        let missing = recent.subtracting(lastSentDates)
        guard !missing.isEmpty else { return }
        lastSentDates.formUnion(missing)
        host?.sendToApp(["type": "dailySync", "dates": missing.sorted()])
    }
}

/// Mirrors the web app's SYNC_KEYS (web/js/sync.js) to iCloud key-value storage.
final class CloudSyncService: BridgeService {
    static let shared = CloudSyncService()
    private weak var host: WebHost?
    private var keys: Set<String> = []
    private let kvs = NSUbiquitousKeyValueStore.default
    private let maxValue = 200_000
    var features: [String: Bool] { ["icloud": true] }
    private func remoteKey(_ k: String) -> String { "store." + k }
    private func tsKey(_ k: String) -> String { "store.ts." + k }
    private func localTS(_ k: String) -> Double { UserDefaults.standard.double(forKey: "sync.ts." + k) }
    private func setLocalTS(_ k: String, _ t: Double) { UserDefaults.standard.set(t, forKey: "sync.ts." + k) }

    func attach(_ host: WebHost) {
        self.host = host
        NotificationCenter.default.addObserver(forName: NSUbiquitousKeyValueStore.didChangeExternallyNotification, object: kvs, queue: .main) { [weak self] n in
            let changed = (n.userInfo?[NSUbiquitousKeyValueStoreChangedKeysKey] as? [String]) ?? []
            self?.pull(changed.filter { $0.hasPrefix("store.") && !$0.hasPrefix("store.ts.") }.map { String($0.dropFirst(6)) })
        }
    }
    func handle(_ cmd: String, _ m: [String: Any], _ id: Int) -> Bool {
        guard cmd == "syncKeys" else { return false }
        keys = Set((m["keys"] as? [String]) ?? [])
        kvs.synchronize()
        // First contact: per key, the newer side wins.
        var pullKeys: [String] = []
        for k in keys {
            let rts = kvs.double(forKey: tsKey(k)), lts = localTS(k)
            let local = Bridge.backing?.data[k]
            if kvs.string(forKey: remoteKey(k)) != nil && (local == nil || rts > lts) { pullKeys.append(k) }
            else if let v = local, lts >= rts { push(k, v, ts: lts > 0 ? lts : Date().timeIntervalSince1970) }
        }
        pull(pullKeys)
        host?.reply(id, true, ["keys": keys.count, "pulled": pullKeys.count])
        return true
    }
    func didSave(key: String, value: String) {
        guard keys.contains(key) else { return }
        let now = Date().timeIntervalSince1970
        setLocalTS(key, now); push(key, value, ts: now)
    }
    private func push(_ k: String, _ v: String, ts: Double) {
        guard v.utf8.count <= maxValue, kvs.string(forKey: remoteKey(k)) != v else { return }
        kvs.set(v, forKey: remoteKey(k)); kvs.set(ts, forKey: tsKey(k))
    }
    private func pull(_ list: [String]) {
        var values: [String: Any] = [:]
        for k in list where keys.isEmpty || keys.contains(k) {
            guard let v = kvs.string(forKey: remoteKey(k)), Bridge.backing?.data[k] != v else { continue }
            Bridge.backing?.set(k, v); setLocalTS(k, kvs.double(forKey: tsKey(k)))
            if let obj = try? JSONSerialization.jsonObject(with: Data(v.utf8), options: .fragmentsAllowed) { values[k] = obj }
        }
        if !values.isEmpty { host?.sendToApp(["type": "storeSync", "values": values]) }
    }
}

final class GameCenterBridge: BridgeService {
    private weak var host: WebHost?
    var features: [String: Bool] { ["gamecenter": true] }
    func attach(_ host: WebHost) { self.host = host }
    func handle(_ cmd: String, _ m: [String: Any], _ id: Int) -> Bool {
        switch cmd {
        case "gcShow":
            let w = m["what"] as? String
            GameCenter.shared.show(w == "leaderboards" ? .leaderboards : w == "achievements" ? .achievements : .dashboard)
            host?.reply(id, true, true); return true
        case "gcStatus":
            host?.reply(id, true, ["available": true, "authenticated": GameCenter.shared.authenticated, "name": GameCenter.shared.playerName.map { $0 as Any } ?? NSNull()]); return true
        default: return false
        }
    }
}
