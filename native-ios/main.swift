// Chess for iPhone/iPad — native shell. Serves the same web app as the Mac version from the bundle
// over a custom scheme, persists data, proxies chess.com API requests, and stores AI keys in the Keychain.
// Native UCI engines are Mac-only; on iOS the built-in Stockfish 19 (WASM) does all the work.
import UIKit
import WebKit
import SafariServices
import Security
import UniformTypeIdentifiers
import CryptoKit
import UserNotifications

// App Store edition: built with `-D STORE` (./build.sh store, ./build-ios.sh store). It leaves out everything
// App Review doesn't allow: self-updating, links to other app stores, add-on engine programs, page-reading sync.
#if STORE
let storeEdition = true
#else
let storeEdition = false
#endif

let resDir = Bundle.main.resourceURL!.appendingPathComponent("web")
let supportDir: URL = {
    let u = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Chess")
    try? FileManager.default.createDirectory(at: u, withIntermediateDirectories: true)
    return u
}()
let storeURL = supportDir.appendingPathComponent("store.json")

// MARK: - auto-update. iOS can't reinstall its own (sideloaded) app, so updates download just the changed
// web files from this app's GitHub release into Application Support and serve them over the bundled ones.
// If a release needs a newer native shell (nativeAPI), the app says so and links to the new IPA instead.
let releaseRepo = "A-Hackers-Guide/Chess-for-Mac"
let appVersion = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0"
let nativeAPI = 1
let updRoot: URL = { let u = supportDir.appendingPathComponent("webupdates"); try? FileManager.default.createDirectory(at: u, withIntermediateDirectories: true); return u }()
func versionNewer(_ a: String, than b: String) -> Bool {
    let pa = a.split(separator: ".").map { Int($0) ?? 0 }, pb = b.split(separator: ".").map { Int($0) ?? 0 }
    for i in 0..<max(pa.count, pb.count) { let x = i < pa.count ? pa[i] : 0, y = i < pb.count ? pb[i] : 0; if x != y { return x > y } }
    return false
}
func readJSON(_ u: URL) -> [String: Any]? { (try? Data(contentsOf: u)).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } }
func sha256(_ d: Data) -> String { SHA256.hash(data: d).map { String(format: "%02x", $0) }.joined() }
func safeRel(_ p: String) -> Bool { !p.isEmpty && !p.hasPrefix("/") && !p.split(separator: "/").contains("..") }

/// The update folder in use for this run (nil = bundled files only). Chosen at launch or on "restart now".
struct LiveWeb { let dir: URL; let version: String; let files: [String: String]; let deleted: Set<String> }
var liveWeb: LiveWeb? = nil
func loadLiveWeb() {
    if storeEdition { return }   // App Store: content only changes through App Store updates
    let fm = FileManager.default
    var keep: String? = nil
    if let a = readJSON(updRoot.appendingPathComponent("active.json")), let name = a["dir"] as? String, let v = a["version"] as? String,
       versionNewer(v, than: appVersion), safeRel(name), let m = readJSON(updRoot.appendingPathComponent(name).appendingPathComponent("manifest.json")) {
        liveWeb = LiveWeb(dir: updRoot.appendingPathComponent(name), version: v, files: m["files"] as? [String: String] ?? [:], deleted: Set(m["deleted"] as? [String] ?? []))
        keep = name
    } else { liveWeb = nil; try? fm.removeItem(at: updRoot.appendingPathComponent("active.json")) }
    for n in (try? fm.contentsOfDirectory(atPath: updRoot.path)) ?? [] where n != keep && n != "active.json" { try? fm.removeItem(at: updRoot.appendingPathComponent(n)) }
}
let bundledManifest: [String: String] = (readJSON(Bundle.main.resourceURL!.appendingPathComponent("web-manifest.json"))?["files"] as? [String: String]) ?? [:]

final class WebUpdater {
    static let shared = WebUpdater()
    weak var vc: ChessVC?
    var state = "idle", latest: String?, notes = "", pending: LiveWeb?, lastCheck = Date.distantPast
    var autoOn: Bool { store.data["autoUpdate"] != "false" }
    var current: String { liveWeb?.version ?? appVersion }
    func info() -> [String: Any] { ["type": "update", "platform": "ios", "current": current, "app": appVersion, "latest": latest ?? NSNull(), "state": state, "auto": autoOn, "notes": notes, "installable": true] }
    func push() { DispatchQueue.main.async { self.vc?.sendToApp(self.info()) } }
    func check(manual: Bool) {
        if storeEdition { return }
        if ["checking", "downloading", "ready"].contains(state) { return push() }
        lastCheck = Date(); state = "checking"; if manual { push() }
        Task {
            do {
                var req = URLRequest(url: URL(string: "https://api.github.com/repos/\(releaseRepo)/releases/latest")!, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
                req.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept"); req.setValue("ChessApp-Updater", forHTTPHeaderField: "User-Agent")
                let (d, r) = try await URLSession.shared.data(for: req)
                guard (r as? HTTPURLResponse)?.statusCode == 200, let rel = try JSONSerialization.jsonObject(with: d) as? [String: Any], let tag = rel["tag_name"] as? String else { throw URLError(.badServerResponse) }
                let v = tag.hasPrefix("v") ? String(tag.dropFirst()) : tag
                latest = v; notes = rel["body"] as? String ?? ""
                guard versionNewer(v, than: current) else { state = "none"; return push() }
                guard let assets = rel["assets"] as? [[String: Any]], let a = assets.first(where: { $0["name"] as? String == "web-manifest.json" }),
                      let s = a["browser_download_url"] as? String, let mu = URL(string: s), mu.host == "github.com" else { state = "app-needed"; return push() }
                let (md, mr) = try await URLSession.shared.data(from: mu)
                guard (mr as? HTTPURLResponse)?.statusCode == 200, let m = try JSONSerialization.jsonObject(with: md) as? [String: Any],
                      let files = m["files"] as? [String: String], (m["version"] as? String) == v else { throw URLError(.badServerResponse) }
                if (m["nativeAPI"] as? Int ?? 99) > nativeAPI { state = "app-needed"; return push() }
                state = "downloading"; push()
                try await apply(version: v, tag: tag, files: files)
                state = "ready"; push()
            } catch { state = manual || state == "downloading" ? "error" : "idle"; push() }
        }
    }
    private func apply(version: String, tag: String, files: [String: String]) async throws {
        let fm = FileManager.default
        let name = "v" + version, stage = updRoot.appendingPathComponent(name + ".part"), final = updRoot.appendingPathComponent(name)
        try? fm.removeItem(at: stage); try fm.createDirectory(at: stage, withIntermediateDirectories: true)
        let need = files.filter { safeRel($0.key) && bundledManifest[$0.key] != $0.value }
        var toFetch: [(String, String)] = []
        for (p, h) in need {
            let dst = stage.appendingPathComponent(p)
            try fm.createDirectory(at: dst.deletingLastPathComponent(), withIntermediateDirectories: true)
            if let lw = liveWeb, lw.files[p] == h, let d = try? Data(contentsOf: lw.dir.appendingPathComponent(p)), sha256(d) == h { try d.write(to: dst) } else { toFetch.append((p, h)) }
        }
        var i = 0
        while i < toFetch.count {
            let batch = Array(toFetch[i..<min(i + 6, toFetch.count)]); i += 6
            try await withThrowingTaskGroup(of: Void.self) { g in
                for (p, h) in batch { g.addTask {
                    let enc = p.split(separator: "/").map { String($0).addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? String($0) }.joined(separator: "/")
                    guard let u = URL(string: "https://raw.githubusercontent.com/\(releaseRepo)/\(tag)/web/\(enc)") else { throw URLError(.badURL) }
                    let (d, r) = try await URLSession.shared.data(from: u)
                    guard (r as? HTTPURLResponse)?.statusCode == 200, sha256(d) == h else { throw URLError(.cannotDecodeContentData) }
                    try d.write(to: stage.appendingPathComponent(p))
                } }
                try await g.waitForAll()
            }
        }
        let deleted = bundledManifest.keys.filter { files[$0] == nil }
        let man = try JSONSerialization.data(withJSONObject: ["version": version, "files": need, "deleted": deleted])
        try man.write(to: stage.appendingPathComponent("manifest.json"))
        try? fm.removeItem(at: final); try fm.moveItem(at: stage, to: final)
        try JSONSerialization.data(withJSONObject: ["dir": name, "version": version]).write(to: updRoot.appendingPathComponent("active.json"), options: .atomic)
        pending = LiveWeb(dir: final, version: version, files: need, deleted: Set(deleted))
    }
    func restart() {
        guard let p = pending else { return }
        liveWeb = p; pending = nil; state = "none"
        DispatchQueue.main.async { self.vc?.web.reload() }
    }
}

// MARK: - bundle file server
final class SchemeHandler: NSObject, WKURLSchemeHandler {
    static let mime: [String: String] = ["html": "text/html", "js": "text/javascript", "mjs": "text/javascript", "css": "text/css", "wasm": "application/wasm",
                                         "svg": "image/svg+xml", "png": "image/png", "json": "application/json", "map": "application/json"]
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        var path = url.path; if path.isEmpty || path == "/" { path = "/index.html" }
        let rel = String(path.dropFirst())
        var file = resDir.appendingPathComponent(rel).standardizedFileURL
        if let lw = liveWeb, safeRel(rel) {
            if lw.files[rel] != nil { file = lw.dir.appendingPathComponent(rel).standardizedFileURL }
            else if lw.deleted.contains(rel) { file = resDir.appendingPathComponent("__deleted__") }
        }
        let okRoot = file.path.hasPrefix(resDir.standardizedFileURL.path) || file.path.hasPrefix(updRoot.standardizedFileURL.path)
        guard okRoot, let data = try? Data(contentsOf: file) else {
            task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: [:])!); task.didFinish(); return
        }
        let type = SchemeHandler.mime[file.pathExtension.lowercased()] ?? "application/octet-stream"
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": type, "Content-Length": "\(data.count)", "Cache-Control": "no-cache"])!)
        task.didReceive(data); task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

// MARK: - persistent store
final class Store {
    var data: [String: String] = [:]
    init() { if let d = try? Data(contentsOf: storeURL), let obj = try? JSONSerialization.jsonObject(with: d) as? [String: String] { data = obj } }
    var timer: Timer?
    func set(_ k: String, _ v: String) { data[k] = v; timer?.invalidate(); timer = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: false) { _ in self.flush() } }
    func flush() { if let d = try? JSONSerialization.data(withJSONObject: data) { try? d.write(to: storeURL, options: .atomic) } }
    func seedScript() -> String {
        let parts = data.compactMap { (k, v) -> String? in
            guard let kd = try? JSONSerialization.data(withJSONObject: [k]), let ks = String(data: kd, encoding: .utf8) else { return nil }
            return "\(ks.dropFirst().dropLast()): \(v)"
        }
        return "window.__nativeStore = {\(parts.joined(separator: ","))}; window.__platform = 'ios';" + (storeEdition ? " window.__store = true;" : "")
    }
}
let store = Store()

// MARK: - main view controller
final class ChessVC: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate, UIDocumentPickerDelegate {
    var web: WKWebView!
    var pendingOpen: Int?
    override func loadView() {
        let cfg = WKWebViewConfiguration()
        cfg.setURLSchemeHandler(SchemeHandler(), forURLScheme: "chessapp")
        cfg.userContentController.add(self, name: "native")
        cfg.userContentController.addUserScript(WKUserScript(source: store.seedScript(), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        cfg.userContentController.add(self, name: "log")
        cfg.userContentController.addUserScript(WKUserScript(source: "window.addEventListener('error', e => webkit.messageHandlers.log.postMessage('ERR ' + e.message + ' @' + (e.filename||'') + ':' + e.lineno)); window.addEventListener('unhandledrejection', e => webkit.messageHandlers.log.postMessage('REJ ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        cfg.allowsInlineMediaPlayback = true
        cfg.mediaTypesRequiringUserActionForPlayback = []
        web = WKWebView(frame: .zero, configuration: cfg)
        web.navigationDelegate = self; web.uiDelegate = self
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.isOpaque = false; web.backgroundColor = UIColor(red: 0.19, green: 0.18, blue: 0.17, alpha: 1)
        if #available(iOS 16.4, *) { web.isInspectable = true }
        view = web
        web.load(URLRequest(url: URL(string: "chessapp://app/index.html")!))
    }
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    func sendToApp(_ msg: [String: Any]) {
        guard let d = try? JSONSerialization.data(withJSONObject: msg), let s = String(data: d, encoding: .utf8) else { return }
        DispatchQueue.main.async { self.web.evaluateJavaScript("window.__fromNative && window.__fromNative(\(s))") }
    }
    func reply(_ id: Int, _ ok: Bool, _ value: Any?) {
        let payload: String
        if let v = value, let d = try? JSONSerialization.data(withJSONObject: [v]), let s = String(data: d, encoding: .utf8) { payload = String(s.dropFirst().dropLast()) } else { payload = "null" }
        DispatchQueue.main.async { self.web.evaluateJavaScript("window.__nativeReply(\(id), \(ok), \(payload))") }
    }

    func userContentController(_ uc: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "log" { NSLog("[web] %@", String(describing: message.body)); return }
        guard let m = message.body as? [String: Any], let cmd = m["cmd"] as? String else { return }
        let id = m["id"] as? Int ?? 0
        switch cmd {
        case "fetch":
            guard let s = m["url"] as? String, let url = URL(string: s), url.host == "api.chess.com", url.scheme == "https" else { return reply(id, false, "Blocked URL") }
            var req = URLRequest(url: url, timeoutInterval: 20); req.setValue("ChessForMac/1.0 (personal training app)", forHTTPHeaderField: "User-Agent"); req.setValue("application/json", forHTTPHeaderField: "Accept")
            URLSession.shared.dataTask(with: req) { data, resp, err in
                if let err = err { return self.reply(id, false, err.localizedDescription) }
                let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
                if code == 404 { return self.reply(id, false, "Not found") }
                if code >= 400 { return self.reply(id, false, "HTTP \(code)") }
                self.reply(id, true, String(data: data ?? Data(), encoding: .utf8) ?? "")
            }.resume()
        case "storeSave":
            if let k = m["key"] as? String, let v = m["value"] as? String { store.set(k, v) }; reply(id, true, nil)
        case "saveFile", "saveData":
            // share sheet: save to Files, AirDrop, Messages…
            let name = m["name"] as? String ?? "game.pgn"
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(name)
            if let t = m["text"] as? String { try? t.write(to: url, atomically: true, encoding: .utf8) }
            else if let b = m["base64"] as? String, let d = Data(base64Encoded: b.components(separatedBy: ",").last ?? b) { try? d.write(to: url) }
            let av = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            av.popoverPresentationController?.sourceView = view; av.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
            av.completionWithItemsHandler = { _, done, _, _ in self.reply(id, true, done ? name : nil) }
            present(av, animated: true)
        case "openURL":
            // only this project's own pages (privacy policy, source code)
            if let u = URL(string: m["url"] as? String ?? ""), u.scheme == "https", u.host == "github.com", u.path.hasPrefix("/\(releaseRepo)") { present(SFSafariViewController(url: u), animated: true); reply(id, true, nil) } else { reply(id, false, "Link not allowed") }
        case "shareText":
            // plain-text share menu: Messages, Notes, Mail, ChatGPT/Claude/Gemini apps, Copy…
            let text = m["text"] as? String ?? ""
            let av = UIActivityViewController(activityItems: [text], applicationActivities: nil)
            av.popoverPresentationController?.sourceView = view; av.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
            av.completionWithItemsHandler = { _, done, _, _ in self.reply(id, true, done) }
            present(av, animated: true)
        case "copy": UIPasteboard.general.string = m["text"] as? String ?? ""; reply(id, true, nil)
        case "paste": reply(id, true, UIPasteboard.general.string ?? "")
        case "openSite":
            let site = (m["site"] as? String) == "chesskid" ? "https://www.chesskid.com" : "https://www.chess.com"
            let allowed = ["chess.com", "chesskid.com"]
            var url = URL(string: site)!
            if let s = m["url"] as? String, let u = URL(string: s), let h = u.host, allowed.contains(where: { h == $0 || h.hasSuffix("." + $0) }) { url = u }
            let sf = SFSafariViewController(url: url); present(sf, animated: true); reply(id, true, nil)
        case "openFile":
            pendingOpen = id
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.plainText, .data, .text], asCopy: true)
            picker.delegate = self; present(picker, animated: true)
        case "aiKeySet":
            guard let pv = m["provider"] as? String, AIHub.providers.keys.contains(pv) else { return reply(id, false, "Unknown provider") }
            AIHub.setKey(pv, (m["key"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)); reply(id, true, nil)
        case "aiKeyStatus": reply(id, true, Dictionary(uniqueKeysWithValues: AIHub.providers.keys.map { ($0, AIHub.getKey($0) != nil) }))
        case "aiRequest":
            guard let pv = m["provider"] as? String, let body = m["body"] as? [String: Any] else { return reply(id, false, "Bad request") }
            AIHub.send(pv, path: m["path"] as? String ?? "", body: body) { ok, v in self.reply(id, ok, v) }
        case "uciList": reply(id, true, [])          // no native engines on iOS
        case "haptic":
            switch m["style"] as? String ?? "" {
            case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
            case "error": UINotificationFeedbackGenerator().notificationOccurred(.error)
            case "warning": UINotificationFeedbackGenerator().notificationOccurred(.warning)
            case "selection": UISelectionFeedbackGenerator().selectionChanged()
            case "heavy": UIImpactFeedbackGenerator(style: .heavy).impactOccurred()
            case "light": UIImpactFeedbackGenerator(style: .light).impactOccurred()
            case "soft": UIImpactFeedbackGenerator(style: .soft).impactOccurred()
            case "rigid": UIImpactFeedbackGenerator(style: .rigid).impactOccurred()
            default: UIImpactFeedbackGenerator(style: .medium).impactOccurred()
            }
            reply(id, true, nil)
        case "notifyAuth":
            UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { ok, _ in self.reply(id, true, ok) }
        case "notifySchedule":
            let items = (m["items"] as? [[String: Any]]) ?? []
            let nc = UNUserNotificationCenter.current()
            nc.getPendingNotificationRequests { pending in
                nc.removePendingNotificationRequests(withIdentifiers: pending.map { $0.identifier }.filter { $0.hasPrefix("chess.") })
                for it in items.prefix(40) {
                    guard let nid = it["id"] as? String, let at = it["at"] as? Double, let title = it["title"] as? String else { continue }
                    let when = Date(timeIntervalSince1970: at / 1000); guard when > Date() else { continue }
                    let content = UNMutableNotificationContent(); content.title = title; content.body = it["body"] as? String ?? ""; content.sound = .default
                    content.userInfo = ["view": it["view"] as? String ?? "home", "mode": it["mode"] as? String ?? ""]
                    let comps = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: when)
                    nc.add(UNNotificationRequest(identifier: "chess." + nid, content: content, trigger: UNCalendarNotificationTrigger(dateMatching: comps, repeats: false)))
                }
                self.reply(id, true, items.count)
            }
        case "badge":
            if #available(iOS 16.0, *) { UNUserNotificationCenter.current().setBadgeCount(m["count"] as? Int ?? 0) }; reply(id, true, nil)
        case "updateInfo": reply(id, true, WebUpdater.shared.info())
        case "updateCheck": WebUpdater.shared.check(manual: true); reply(id, true, nil)
        case "updateRestart": reply(id, true, nil); WebUpdater.shared.restart()
        case "openRelease", "installApp": reply(id, true, installApp())
        case "platform": reply(id, true, ["os": "ios", "idiom": UIDevice.current.userInterfaceIdiom == .pad ? "pad" : "phone"])
        default: reply(id, false, "Not available on iPhone/iPad")
        }
    }
    /// New IPA: SideHub installs it straight from the release; AltStore/SideStore get the Chess source
    /// (they then update it themselves); otherwise the GitHub release page opens.
    func installApp() -> String {
        #if STORE
        if let u = URL(string: "itms-apps://apps.apple.com/app/") { UIApplication.shared.open(u) }   // App Store updates the app
        return "appstore"
        #else
        let ipa = "https://github.com/\(releaseRepo)/releases/latest/download/Chess.ipa"
        let source = "https://raw.githubusercontent.com/\(releaseRepo)/main/altstore.json"
        let enc = { (s: String) in s.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? s }
        let options: [(String, String)] = [("sidehub", "sidehub://install?url=\(enc(ipa))"), ("sidestore", "sidestore://source?url=\(enc(source))"), ("altstore", "altstore://source?url=\(enc(source))")]
        for (name, link) in options { if let u = URL(string: link), let probe = URL(string: name + "://"), UIApplication.shared.canOpenURL(probe) { UIApplication.shared.open(u); return name } }
        present(SFSafariViewController(url: URL(string: "https://github.com/\(releaseRepo)/releases/latest")!), animated: true)
        return "github"
        #endif
    }
    func documentPicker(_ c: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let id = pendingOpen else { return }; pendingOpen = nil
        let u = urls.first; let text = u.flatMap { try? String(contentsOf: $0, encoding: .utf8) }
        reply(id, true, text.map { ["name": u!.lastPathComponent, "text": $0] })
    }
    func documentPickerWasCancelled(_ c: UIDocumentPickerViewController) { if let id = pendingOpen { reply(id, true, nil); pendingOpen = nil } }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let u = action.request.url, u.scheme == "http" || u.scheme == "https", action.navigationType == .linkActivated {
            present(SFSafariViewController(url: u), animated: true); return decisionHandler(.cancel)
        }
        decisionHandler(.allow)
    }
    func webView(_ webView: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let u = a.request.url, u.scheme?.hasPrefix("http") == true { present(SFSafariViewController(url: u), animated: true) }
        return nil
    }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert); a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() }); present(a, animated: true)
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) }); a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) }); present(a, animated: true)
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { NSLog("[web] loaded %@", webView.url?.absoluteString ?? "") }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { NSLog("[web] fail %@", error.localizedDescription) }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
}

// MARK: - notifications: banners while open; a tap opens the matching screen
final class NotifyDelegate: NSObject, UNUserNotificationCenterDelegate {
    static let shared = NotifyDelegate()
    func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification, withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) { done([.banner, .sound]) }
    func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
        let info = r.notification.request.content.userInfo; let view = info["view"] as? String ?? "home", mode = info["mode"] as? String ?? ""
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { WebUpdater.shared.vc?.sendToApp(["type": "navigate", "view": view, "params": mode.isEmpty ? [:] : ["mode": mode]]) }
        done()
    }
}

// MARK: - app
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool { loadLiveWeb(); UNUserNotificationCenter.current().delegate = NotifyDelegate.shared; return true }
    func application(_ application: UIApplication, configurationForConnecting s: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let c = UISceneConfiguration(name: "Default", sessionRole: s.role); c.delegateClass = SceneDelegate.self; return c
    }
    func applicationWillTerminate(_ application: UIApplication) { store.flush() }
}
final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let ws = scene as? UIWindowScene else { return }
        let vc = ChessVC(); WebUpdater.shared.vc = vc
        let w = UIWindow(windowScene: ws); w.rootViewController = vc; w.makeKeyAndVisible(); window = w
        if let item = options.shortcutItem { DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { self.runShortcut(item) } }
        DispatchQueue.main.asyncAfter(deadline: .now() + 5) { if WebUpdater.shared.autoOn { WebUpdater.shared.check(manual: false) } }
    }
    // Home Screen quick actions (long-press the app icon)
    func windowScene(_ ws: UIWindowScene, performActionFor item: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) { runShortcut(item); completionHandler(true) }
    func runShortcut(_ item: UIApplicationShortcutItem) {
        let map: [String: [String: Any]] = ["daily": ["view": "puzzles", "params": ["mode": "daily"]], "play": ["view": "play", "params": [:]], "rush": ["view": "puzzles", "params": ["mode": "rush", "list": 180]]]
        guard var msg = map[item.type] else { return }; msg["type"] = "navigate"; WebUpdater.shared.vc?.sendToApp(msg)
    }
    func sceneWillEnterForeground(_ scene: UIScene) {
        let u = WebUpdater.shared
        if u.autoOn && Date().timeIntervalSince(u.lastCheck) > 3 * 3600 { u.check(manual: false) }
    }
    func sceneDidEnterBackground(_ scene: UIScene) { store.flush() }
}

// MARK: - AI providers: keys in the Keychain, requests only to each provider's own API host
enum AIHub {
    static let providers: [String: String] = [
        "anthropic": "https://api.anthropic.com/v1/messages",
        "openai": "https://api.openai.com/v1/chat/completions",
        "gemini": "https://generativelanguage.googleapis.com/v1beta/models/",
        "openrouter": "https://openrouter.ai/api/v1/chat/completions",
        "ollama": "http://127.0.0.1:11434/v1/chat/completions"]
    static let service = "Chess for Mac AI keys"
    static func query(_ p: String) -> [String: Any] { [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: p] }
    static func setKey(_ p: String, _ key: String) {
        SecItemDelete(query(p) as CFDictionary)
        guard !key.isEmpty else { return }
        var q = query(p); q[kSecValueData as String] = Data(key.utf8); q[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlocked
        SecItemAdd(q as CFDictionary, nil)
    }
    static func getKey(_ p: String) -> String? {
        var q = query(p); q[kSecReturnData as String] = true; q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?; guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }
    static func send(_ p: String, path: String, body: [String: Any], done: @escaping (Bool, Any?) -> Void) {
        guard var base = providers[p] else { return done(false, "Unknown provider") }
        if p == "gemini" {
            guard path.range(of: "^[A-Za-z0-9._-]+$", options: .regularExpression) != nil else { return done(false, "Bad model name") }
            base += path + ":generateContent"
        }
        guard let url = URL(string: base), let data = try? JSONSerialization.data(withJSONObject: body) else { return done(false, "Bad request") }
        let key = getKey(p)
        if p != "ollama" && key == nil { return done(false, "No API key saved for this AI") }
        var req = URLRequest(url: url, timeoutInterval: 60); req.httpMethod = "POST"; req.httpBody = data
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        switch p {
        case "anthropic": req.setValue(key, forHTTPHeaderField: "x-api-key"); req.setValue("2026-10-21", forHTTPHeaderField: "anthropic-version")
        case "gemini": req.setValue(key, forHTTPHeaderField: "x-goog-api-key")
        case "ollama": break
        default: req.setValue("Bearer " + (key ?? ""), forHTTPHeaderField: "Authorization")
        }
        URLSession.shared.dataTask(with: req) { d, resp, err in
            if let err = err { return done(false, err.localizedDescription) }
            done(true, ["status": (resp as? HTTPURLResponse)?.statusCode ?? 0, "text": String(data: d ?? Data(), encoding: .utf8) ?? ""])
        }.resume()
    }
}

UIApplicationMain(CommandLine.argc, CommandLine.unsafeArgv, nil, NSStringFromClass(AppDelegate.self))
