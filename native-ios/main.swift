// Chess for iPhone/iPad — native shell. Serves the same web app as the Mac version from the bundle
// over a custom scheme, persists data, proxies chess.com API requests, and stores AI keys in the Keychain.
// Native UCI engines are Mac-only; on iOS the built-in Stockfish 19 (WASM) does all the work.
import UIKit
import WebKit
import SafariServices
import Security
import UniformTypeIdentifiers

let resDir = Bundle.main.resourceURL!.appendingPathComponent("web")
let supportDir: URL = {
    let u = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Chess")
    try? FileManager.default.createDirectory(at: u, withIntermediateDirectories: true)
    return u
}()
let storeURL = supportDir.appendingPathComponent("store.json")

// MARK: - bundle file server
final class SchemeHandler: NSObject, WKURLSchemeHandler {
    static let mime: [String: String] = ["html": "text/html", "js": "text/javascript", "mjs": "text/javascript", "css": "text/css", "wasm": "application/wasm",
                                         "svg": "image/svg+xml", "png": "image/png", "json": "application/json", "map": "application/json"]
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        var path = url.path; if path.isEmpty || path == "/" { path = "/index.html" }
        let file = resDir.appendingPathComponent(String(path.dropFirst())).standardizedFileURL
        guard file.path.hasPrefix(resDir.standardizedFileURL.path), let data = try? Data(contentsOf: file) else {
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
        return "window.__nativeStore = {\(parts.joined(separator: ","))}; window.__platform = 'ios';"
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
            let style: UIImpactFeedbackGenerator.FeedbackStyle = (m["style"] as? String) == "heavy" ? .heavy : (m["style"] as? String) == "light" ? .light : .medium
            UIImpactFeedbackGenerator(style: style).impactOccurred(); reply(id, true, nil)
        case "platform": reply(id, true, ["os": "ios", "idiom": UIDevice.current.userInterfaceIdiom == .pad ? "pad" : "phone"])
        default: reply(id, false, "Not available on iPhone/iPad")
        }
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

// MARK: - app
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool { true }
    func application(_ application: UIApplication, configurationForConnecting s: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let c = UISceneConfiguration(name: "Default", sessionRole: s.role); c.delegateClass = SceneDelegate.self; return c
    }
    func applicationWillTerminate(_ application: UIApplication) { store.flush() }
}
final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let ws = scene as? UIWindowScene else { return }
        let w = UIWindow(windowScene: ws); w.rootViewController = ChessVC(); w.makeKeyAndVisible(); window = w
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
