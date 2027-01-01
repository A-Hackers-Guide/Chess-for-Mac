// Chess for Mac — native shell. Serves the web app from the bundle over a custom scheme and persists data.
// GitHub edition only: proxies chess.com API requests, hosts locked-down chess.com / ChessKid windows, runs add-on
// engine programs and updates itself. The App Store edition (-D STORE, apple/project.yml) compiles all of that out.
import AppKit
import WebKit
import UniformTypeIdentifiers
import ScreenCaptureKit
import AVFoundation
import ImageIO
import Security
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
/// Screenshot mode (-demoData) must never read or write the user's real progress: it gets a fresh throwaway store.
let demoMode = ProcessInfo.processInfo.arguments.contains("-demoData")
let storeURL: URL = {
    guard demoMode else { return supportDir.appendingPathComponent("store.json") }
    let u = FileManager.default.temporaryDirectory.appendingPathComponent("chess-demo-store.json")
    try? FileManager.default.removeItem(at: u)
    return u
}()
let safariUA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"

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

// MARK: - notifications: banners while open; a click opens the matching screen
final class NotifyDelegate: NSObject, UNUserNotificationCenterDelegate {
    static let shared = NotifyDelegate()
    weak var app: AppDelegate?
    func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification, withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) { done([.banner, .sound]) }
    func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
        let info = r.notification.request.content.userInfo; let view = info["view"] as? String ?? "home", mode = info["mode"] as? String ?? ""
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.app?.window.makeKeyAndOrderFront(nil); self.app?.sendToApp(["type": "navigate", "view": view, "params": mode.isEmpty ? [:] : ["mode": mode]]) }
        done()
    }
}

#if !STORE
// MARK: - auto-update from this app's GitHub releases (only github.com hosts; installs after the app quits)
let appVersion = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0"
func versionNewer(_ a: String, than b: String) -> Bool {
    let pa = a.split(separator: ".").map { Int($0) ?? 0 }, pb = b.split(separator: ".").map { Int($0) ?? 0 }
    for i in 0..<max(pa.count, pb.count) { let x = i < pa.count ? pa[i] : 0, y = i < pb.count ? pb[i] : 0; if x != y { return x > y } }
    return false
}
func latestRelease(_ done: @escaping ([String: Any]?) -> Void) {
    var req = URLRequest(url: URL(string: "https://api.github.com/repos/\(releaseRepo)/releases/latest")!, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
    req.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept"); req.setValue("ChessApp-Updater", forHTTPHeaderField: "User-Agent")
    URLSession.shared.dataTask(with: req) { d, r, _ in
        guard (r as? HTTPURLResponse)?.statusCode == 200, let d, let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { return done(nil) }
        done(j)
    }.resume()
}
func releaseAsset(_ rel: [String: Any], _ name: String) -> URL? {
    guard let assets = rel["assets"] as? [[String: Any]], let a = assets.first(where: { $0["name"] as? String == name }),
          let s = a["browser_download_url"] as? String, let u = URL(string: s), u.scheme == "https", u.host == "github.com" else { return nil }
    return u
}

final class MacUpdater {
    static let shared = MacUpdater()
    weak var app: AppDelegate?
    var state = "idle", latest: String?, notes = "", staged: URL?, lastCheck = Date.distantPast
    let dir = supportDir.appendingPathComponent("update")
    var autoOn: Bool { store.data["autoUpdate"] != "false" }
    // Dev builds (run from the repo's build folder) never replace themselves.
    var installable: Bool { let p = Bundle.main.bundleURL.path; return !p.contains("/build/") && FileManager.default.isWritableFile(atPath: Bundle.main.bundleURL.deletingLastPathComponent().path) }
    func info() -> [String: Any] { ["type": "update", "platform": "mac", "current": appVersion, "latest": latest ?? NSNull(), "state": state, "auto": autoOn, "notes": notes, "installable": installable] }
    func push() { DispatchQueue.main.async { self.app?.sendToApp(self.info()) } }
    func check(manual: Bool) {
        if storeEdition { return }   // Mac App Store delivers updates
        if ["checking", "downloading", "ready"].contains(state) { return push() }
        lastCheck = Date(); state = "checking"; if manual { push() }
        latestRelease { rel in
            guard let rel, let tag = rel["tag_name"] as? String else { self.state = "error"; return self.push() }
            let v = tag.hasPrefix("v") ? String(tag.dropFirst()) : tag
            self.latest = v; self.notes = rel["body"] as? String ?? ""
            guard versionNewer(v, than: appVersion) else { self.state = "none"; return self.push() }
            guard self.installable, let zip = releaseAsset(rel, "Chess-mac.zip") else { self.state = "available"; return self.push() }
            self.download(zip, version: v)
        }
    }
    func download(_ url: URL, version: String) {
        state = "downloading"; push()
        URLSession.shared.downloadTask(with: url) { tmp, resp, _ in
            let fail = { self.state = "error"; self.push() }
            guard let tmp, (resp as? HTTPURLResponse)?.statusCode == 200 else { return fail() }
            let fm = FileManager.default
            try? fm.removeItem(at: self.dir); try? fm.createDirectory(at: self.dir, withIntermediateDirectories: true)
            let zip = self.dir.appendingPathComponent("Chess-mac.zip"); try? fm.moveItem(at: tmp, to: zip)
            func run(_ exe: String, _ args: [String]) -> Int32 { let p = Process(); p.executableURL = URL(fileURLWithPath: exe); p.arguments = args; do { try p.run() } catch { return -1 }; p.waitUntilExit(); return p.terminationStatus }
            guard run("/usr/bin/ditto", ["-x", "-k", zip.path, self.dir.appendingPathComponent("x").path]) == 0 else { return fail() }
            let app = self.dir.appendingPathComponent("x/Chess.app")
            let plist = NSDictionary(contentsOf: app.appendingPathComponent("Contents/Info.plist"))
            guard plist?["CFBundleIdentifier"] as? String == Bundle.main.bundleIdentifier, plist?["CFBundleShortVersionString"] as? String == version,
                  run("/usr/bin/codesign", ["--verify", "--deep", app.path]) == 0 else { return fail() }
            try? fm.removeItem(at: zip)
            self.staged = app; self.state = "ready"; self.push()
        }.resume()
    }
    /// Swaps the new Chess.app in once this process has exited, then optionally reopens it.
    func install(relaunch: Bool) {
        guard let staged, state == "ready" else { return }
        let q = { (s: String) in "'" + s.replacingOccurrences(of: "'", with: "'\\''") + "'" }
        let t = Bundle.main.bundleURL.path, old = t + ".old"
        let script = "while kill -0 \(getpid()) 2>/dev/null; do sleep 0.2; done; rm -rf \(q(old)); if mv \(q(t)) \(q(old)); then if mv \(q(staged.path)) \(q(t)); then rm -rf \(q(old)); else mv \(q(old)) \(q(t)); fi; fi; " + (relaunch ? "open \(q(t))" : "")
        let p = Process(); p.executableURL = URL(fileURLWithPath: "/bin/sh"); p.arguments = ["-c", script]
        do { try p.run() } catch { return }
        state = "installing"; self.staged = nil
        if relaunch { NSApp.terminate(nil) }
    }
}

#endif
let releaseRepo = "A-Hackers-Guide/Chess-for-Mac"

// MARK: - persistent store
final class Store: KeyValueBacking {
    var data: [String: String] = [:]   // key -> JSON text
    init() { if let d = try? Data(contentsOf: storeURL), let obj = try? JSONSerialization.jsonObject(with: d) as? [String: String] { data = obj } }
    var timer: Timer?
    func set(_ k: String, _ v: String) { data[k] = v; timer?.invalidate(); timer = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: false) { _ in self.flush() } }
    func flush() { if let d = try? JSONSerialization.data(withJSONObject: data) { try? d.write(to: storeURL, options: .atomic) } }
    /** JS literal: {"key": <parsed json>, ...} */
    func seedScript() -> String {
        let parts = data.compactMap { (k, v) -> String? in
            guard let kd = try? JSONSerialization.data(withJSONObject: [k]), let ks = String(data: kd, encoding: .utf8) else { return nil }
            return "\(ks.dropFirst().dropLast()): \(v)"
        }
        return "window.__nativeStore = {\(parts.joined(separator: ","))}; window.__platform = 'mac';" + (storeEdition ? " window.__store = true;" : "") + Bridge.pageFlags()
    }
}
let store = Store()

#if !STORE
// MARK: - site windows (chess.com / ChessKid) — GitHub edition only
struct Site {
    let id: String, title: String, home: String, hosts: [String]
    static let chesscom = Site(id: "chesscom", title: "Chess.com", home: "https://www.chess.com/", hosts: ["chess.com"])
    static let chesskid = Site(id: "chesskid", title: "ChessKid", home: "https://www.chesskid.com/", hosts: ["chesskid.com"])
    // sign-in providers that must be reachable for "Continue with Google/Apple/Facebook"
    static let auth = ["accounts.google.com", "google.com", "gstatic.com", "googleapis.com", "appleid.apple.com", "apple.com", "facebook.com", "fbcdn.net", "cloudflare.com", "challenges.cloudflare.com"]
    func allows(_ host: String?) -> Bool {
        guard let h = host?.lowercased() else { return false }
        return (hosts + Site.auth).contains { h == $0 || h.hasSuffix("." + $0) }
    }
}

// Block common ad / tracker hosts inside the site windows (no ads).
let adBlockRules = """
[{"trigger":{"url-filter":".*","if-domain":["*doubleclick.net","*googlesyndication.com","*googleadservices.com","*amazon-adsystem.com","*adnxs.com","*criteo.com","*criteo.net","*pubmatic.com","*rubiconproject.com","*openx.net","*taboola.com","*outbrain.com","*moatads.com","*adsrvr.org","*casalemedia.com","*indexww.com","*sharethrough.com","*3lift.com","*teads.tv","*media.net","*yieldmo.com","*adform.net","*smartadserver.com","*bidswitch.net","*scorecardresearch.com","*quantserve.com","*hotjar.com"]},"action":{"type":"block"}},
 {"trigger":{"url-filter":"(doubleclick|googlesyndication|amazon-adsystem|adservice\\\\.google|pagead|prebid|adnxs|criteo|taboola|outbrain)"},"action":{"type":"block"}},
 {"trigger":{"url-filter":".*","if-domain":["*chess.com","*chesskid.com"]},"action":{"type":"css-display-none","selector":"[id^='google_ads'], iframe[src*='doubleclick'], iframe[id^='google_ads'], .ad-slot, .ad-container, [class*='ad-component'], [id*='ad-banner'], [class*='advertisement']"}}]
"""
var compiledAdRules: WKContentRuleList?

final class SiteWindow: NSObject, WKNavigationDelegate, WKUIDelegate, NSWindowDelegate, NSToolbarDelegate {
    let site: Site; let window: NSWindow; let web: WKWebView; weak var app: AppDelegate?
    var popups: [NSWindow] = []
    init(site: Site, app: AppDelegate) {
        self.site = site; self.app = app
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .default()
        cfg.preferences.javaScriptCanOpenWindowsAutomatically = true
        if let rules = compiledAdRules { cfg.userContentController.add(rules) }
        web = WKWebView(frame: .zero, configuration: cfg)
        web.customUserAgent = safariUA
        web.allowsBackForwardNavigationGestures = true
        web.isInspectable = true
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 860), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
        super.init()
        web.navigationDelegate = self; web.uiDelegate = self
        window.title = site.title; window.contentView = web; window.delegate = self; window.isReleasedWhenClosed = false
        window.setFrameAutosaveName("Site-" + site.id)
        let tb = NSToolbar(identifier: "tb-" + site.id); tb.delegate = self; tb.displayMode = .iconAndLabel; window.toolbar = tb; window.toolbarStyle = .unified
        if window.frame.origin == .zero { window.center() }
    }
    func open(_ url: URL?) { web.load(URLRequest(url: url ?? URL(string: site.home)!)); window.makeKeyAndOrderFront(nil) }

    // toolbar
    let items: [(String, String, String)] = [("back", "chevron.left", "Back"), ("fwd", "chevron.right", "Forward"), ("reload", "arrow.clockwise", "Reload"), ("home", "house", "Home"), ("space", "", ""), ("review", "magnifyingglass.circle.fill", "Review this game"), ("app", "square.grid.2x2", "Back to Chess app")]
    func toolbarAllowedItemIdentifiers(_ t: NSToolbar) -> [NSToolbarItem.Identifier] { items.map { $0.0 == "space" ? .flexibleSpace : NSToolbarItem.Identifier($0.0) } }
    func toolbarDefaultItemIdentifiers(_ t: NSToolbar) -> [NSToolbarItem.Identifier] { toolbarAllowedItemIdentifiers(t) }
    func toolbar(_ t: NSToolbar, itemForItemIdentifier id: NSToolbarItem.Identifier, willBeInsertedIntoToolbar: Bool) -> NSToolbarItem? {
        guard let spec = items.first(where: { $0.0 == id.rawValue }) else { return nil }
        let item = NSToolbarItem(itemIdentifier: id); item.label = spec.2; item.toolTip = spec.2
        item.image = NSImage(systemSymbolName: spec.1, accessibilityDescription: spec.2)
        item.target = self; item.action = #selector(tool(_:)); item.isBordered = true
        if spec.0 == "review" { item.title = "Review this game" }
        return item
    }
    @objc func tool(_ sender: NSToolbarItem) {
        switch sender.itemIdentifier.rawValue {
        case "back": web.goBack()
        case "fwd": web.goForward()
        case "reload": web.reload()
        case "home": web.load(URLRequest(url: URL(string: site.home)!))
        case "app": app?.window.makeKeyAndOrderFront(nil)
        case "review": review()
        default: break
        }
    }
    func review() {
        let url = web.url?.absoluteString ?? ""
        // Try to find a PGN on the page (finished-game pages / share dialogs), otherwise send the URL.
        let js = """
        (() => { const look = s => s && /\\[Event\\s|\\[White\\s|^1\\.\\s*[a-hNBRQKO]/m.test(s) && /\\d\\.\\s*\\S+/.test(s) ? s : null;
          for (const t of document.querySelectorAll('textarea, input, pre, [class*=pgn], [data-pgn]')) { const v = look(t.value || t.getAttribute('data-pgn') || t.textContent); if (v) return v; }
          const m = document.body.innerText.match(/\\[Event [\\s\\S]*?\\n\\n[\\s\\S]*?(1-0|0-1|1\\/2-1\\/2|\\*)/); return m ? m[0] : null; })()
        """
        web.evaluateJavaScript(js) { [weak self] res, _ in
            guard let self = self else { return }
            var msg: [String: Any] = ["type": "review", "site": self.site.id, "url": url]
            if let pgn = res as? String { msg["pgn"] = pgn }
            self.app?.sendToApp(msg); self.app?.window.makeKeyAndOrderFront(nil)
        }
    }

    // navigation: keep the window on the site (plus sign-in providers); everything else opens in the default browser
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if url.scheme == "about" || url.scheme == "blob" || url.scheme == "data" { return decisionHandler(.allow) }
        let isMain = action.targetFrame?.isMainFrame ?? true
        if !isMain || site.allows(url.host) { return decisionHandler(.allow) }
        if url.scheme == "http" || url.scheme == "https" || url.scheme == "mailto" { NSWorkspace.shared.open(url) }
        decisionHandler(.cancel)
    }
    // OAuth popups get their own small window that shares the session
    func webView(_ webView: WKWebView, createWebViewWith cfg: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let u = action.request.url, !site.allows(u.host), u.host != nil { NSWorkspace.shared.open(u); return nil }
        let child = WKWebView(frame: .zero, configuration: cfg); child.customUserAgent = safariUA; child.navigationDelegate = self; child.uiDelegate = self
        let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 520, height: 680), styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
        w.contentView = child; w.title = "Sign in"; w.isReleasedWhenClosed = false; w.center(); w.makeKeyAndOrderFront(nil); popups.append(w)
        return child
    }
    func webViewDidClose(_ webView: WKWebView) { popups.removeAll { w in if w.contentView === webView { w.close(); return true }; return false } }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) { let a = NSAlert(); a.messageText = message; a.runModal(); completionHandler() }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) { let a = NSAlert(); a.messageText = message; a.addButton(withTitle: "OK"); a.addButton(withTitle: "Cancel"); completionHandler(a.runModal() == .alertFirstButtonReturn) }
    func windowWillClose(_ n: Notification) { app?.sendToApp(["type": "siteClosed", "site": site.id]) }

    // ---- bot-game sync: reads YOUR computer-game archive in this signed-in window (same-origin, your own session) ----
    static let scrapeLinksJS = """
    const deadline = Date.now() + (wait || 15000);
    const grab = () => { const out = {}; for (const a of document.querySelectorAll('a[href]')) { const m = /\\/(?:game\\/)?computer\\/(\\d+)/.exec(a.getAttribute('href') || ''); if (m) { const row = a.closest('tr, li, [class*="row"], [class*="game"]'); if (!out[m[1]] || (row && row.innerText.length > out[m[1]].length)) out[m[1]] = row ? row.innerText.slice(0, 400) : (a.innerText || ''); } } return out; };
    let r = grab(); while (!Object.keys(r).length && Date.now() < deadline) { await new Promise(x => setTimeout(x, 500)); r = grab(); }
    const signedOut = !!document.querySelector('a[href$="/login"], a[href*="/login?"]') && !document.querySelector('[class*="user-tagline"], [data-user-activity-key], .home-user-info, [class*="avatar"]');
    return JSON.stringify({ links: r, url: location.href, signedOut });
    """
    static let fetchGamesJS = """
    const out = [];
    for (const id of ids) {
      let got = null, err = null;
      for (const path of ['/callback/computer/game/' + id, '/callback/game/computer/' + id]) {
        try { const r = await fetch(path, { credentials: 'include', headers: { Accept: 'application/json' } }); if (r.ok) { got = await r.json(); break; } err = 'HTTP ' + r.status; } catch (e) { err = String(e); }
      }
      out.push(got ? { id, data: got } : { id, err });
      await new Promise(x => setTimeout(x, 250));
    }
    return JSON.stringify(out);
    """
    func runAsync(_ js: String, _ args: [String: Any]) async -> String? {
        await withCheckedContinuation { (c: CheckedContinuation<String?, Never>) in
            web.callAsyncJavaScript(js, arguments: args, in: nil, in: .defaultClient) { r in
                if case .success(let v) = r { c.resume(returning: v as? String) } else { c.resume(returning: nil) }
            }
        }
    }
    func loadAndSettle(_ url: URL) async {
        web.load(URLRequest(url: url))
        try? await Task.sleep(nanoseconds: 1_200_000_000)
        for _ in 0..<30 { if !web.isLoading { break }; try? await Task.sleep(nanoseconds: 300_000_000) }
    }
    /// pages through the computer-games archive, then fetches each game's data. Returns JSON {games, signedOut, scanned}
    func syncBotGames(known: Set<String>, maxPages: Int, navigate: Bool, progress: @escaping (String) -> Void) async -> String {
        var links: [String: String] = [:]; var signedOut = false
        // 1) whatever page you are on now (works if you opened the archive yourself)
        if let j = await runAsync(SiteWindow.scrapeLinksJS, ["wait": 1500]), let d = j.data(using: .utf8), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] {
            (o["links"] as? [String: String])?.forEach { links[$0.key] = $0.value }
        }
        if navigate {
            let bases = ["https://www.chess.com/games/archive?gameOwner=my_game&gameType=computer", "https://www.chess.com/games/archive?gameType=computer"]
            baseLoop: for base in bases {
                var foundAny = false
                for page in 1...maxPages {
                    progress("Reading archive page \(page)…")
                    await loadAndSettle(URL(string: base + "&page=\(page)")!)
                    guard let j = await runAsync(SiteWindow.scrapeLinksJS, ["wait": 12000]), let d = j.data(using: .utf8), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { break }
                    if o["signedOut"] as? Bool == true { signedOut = true }
                    let l = o["links"] as? [String: String] ?? [:]
                    let before = links.count; l.forEach { links[$0.key] = $0.value }
                    if !l.isEmpty { foundAny = true }
                    if links.count == before { break }           // no new games: end of archive
                    if Set(l.keys).isSubset(of: known) { break }   // everything on this page is already imported
                }
                if foundAny { break baseLoop }
            }
        }
        let ids = links.keys.filter { !known.contains($0) }.sorted()
        var games: [Any] = []
        for chunk in stride(from: 0, to: ids.count, by: 20) {
            let part = Array(ids[chunk..<min(ids.count, chunk + 20)])
            progress("Downloading games \(chunk + 1)–\(chunk + part.count) of \(ids.count)…")
            if let j = await runAsync(SiteWindow.fetchGamesJS, ["ids": part]), let d = j.data(using: .utf8), let arr = try? JSONSerialization.jsonObject(with: d) as? [Any] { games += arr }
        }
        let rows = links.map { ["id": $0.key, "text": $0.value] }
        let out: [String: Any] = ["games": games, "rows": rows, "signedOut": signedOut, "scanned": links.count]
        return String(data: (try? JSONSerialization.data(withJSONObject: out)) ?? Data(), encoding: .utf8) ?? "{}"
    }
}

#endif

// MARK: - app
final class AppDelegate: NSObject, NSApplicationDelegate, WebHost, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    var window: NSWindow!; var web: WKWebView!
    #if !STORE
    var sites: [String: SiteWindow] = [:]
    #endif
    var audience: AudienceWindow?; var recorderBox: AnyObject?

    func applicationDidFinishLaunching(_ n: Notification) {
        #if APPSTORE
        AppServices.registerAll()   // Game Center, iCloud sync, SharePlay, Siri (Xcode App Store target only)
        #endif
        buildMenu()
        let cfg = WKWebViewConfiguration()
        if demoMode { cfg.websiteDataStore = .nonPersistent() }   // screenshot mode: nothing of the user's
        cfg.setURLSchemeHandler(SchemeHandler(), forURLScheme: "chessapp")
        cfg.userContentController.add(self, name: "native")
        cfg.userContentController.addUserScript(WKUserScript(source: store.seedScript(), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        cfg.preferences.setValue(true, forKey: "developerExtrasEnabled")
        web = WKWebView(frame: .zero, configuration: cfg); web.navigationDelegate = self; web.uiDelegate = self
        web.isInspectable = true; web.setValue(false, forKey: "drawsBackground")
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1440, height: 920), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
        window.titlebarAppearsTransparent = true; window.titleVisibility = .hidden; window.title = "Chess"
        window.backgroundColor = NSColor(red: 0.19, green: 0.18, blue: 0.17, alpha: 1); window.minSize = NSSize(width: 1000, height: 680)
        window.contentView = web; window.setFrameAutosaveName("Main"); window.isReleasedWhenClosed = false
        if window.frame.origin == .zero { window.center() }
        // Store screenshots (-demoData): an exact 16:10 window that scales cleanly to 2880 × 1800.
        if demoMode, let s = NSScreen.main?.visibleFrame {
            let w = min(1152, (s.height * 1.6).rounded(.down)), h = w / 1.6
            window.setFrame(NSRect(x: s.midX - w / 2, y: s.midY - h / 2, width: w, height: h), display: true)
        }
        web.load(URLRequest(url: URL(string: "chessapp://app/index.html")!))
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        NotifyDelegate.shared.app = self; UNUserNotificationCenter.current().delegate = NotifyDelegate.shared
        Bridge.attach(self, backing: store)
        #if !STORE
        MacUpdater.shared.app = self
        DispatchQueue.main.asyncAfter(deadline: .now() + 4) { if MacUpdater.shared.autoOn { MacUpdater.shared.check(manual: false) } }
        Timer.scheduledTimer(withTimeInterval: 6 * 3600, repeats: true) { _ in if MacUpdater.shared.autoOn { MacUpdater.shared.check(manual: false) } }
        WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "chess-adblock", encodedContentRuleList: adBlockRules) { list, err in compiledAdRules = list; if let e = err { NSLog("adblock: \(e)") } }
        #endif
    }
    func applicationShouldHandleReopen(_ s: NSApplication, hasVisibleWindows: Bool) -> Bool { window.makeKeyAndOrderFront(nil); return true }
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { false }
    func applicationWillTerminate(_ n: Notification) {
        store.flush(); CoreEngineService.shared.stopAll()
        #if !STORE
        UCIHub.shared.stopAll(); if MacUpdater.shared.state == "ready" { MacUpdater.shared.install(relaunch: false) }
        #endif
    }

    func sendToApp(_ msg: [String: Any]) {
        guard let d = try? JSONSerialization.data(withJSONObject: msg), let s = String(data: d, encoding: .utf8) else { return }
        web.evaluateJavaScript("window.__fromNative && window.__fromNative(\(s))")
    }
    func reply(_ id: Int, _ ok: Bool, _ value: Any?) {
        let payload: String
        if let v = value, let d = try? JSONSerialization.data(withJSONObject: [v]), let s = String(data: d, encoding: .utf8) { payload = String(s.dropFirst().dropLast()) } else { payload = "null" }
        DispatchQueue.main.async { self.web.evaluateJavaScript("window.__nativeReply(\(id), \(ok), \(payload))") }
    }

    func userContentController(_ uc: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let m = message.body as? [String: Any], let cmd = m["cmd"] as? String else { return }
        let id = m["id"] as? Int ?? 0
        if Bridge.handle(cmd, m, id) { return }   // built-in engine, public game import, Game Center, iCloud, SharePlay…
        switch cmd {
        #if !STORE
        case "fetch":
            guard let s = m["url"] as? String, let url = URL(string: s), let host = url.host, host == "api.chess.com", url.scheme == "https" else { return reply(id, false, "Blocked URL") }
            var req = URLRequest(url: url, timeoutInterval: 20); req.setValue("ChessForMac/1.0 (personal training app)", forHTTPHeaderField: "User-Agent"); req.setValue("application/json", forHTTPHeaderField: "Accept")
            URLSession.shared.dataTask(with: req) { data, resp, err in
                if let err = err { return self.reply(id, false, err.localizedDescription) }
                let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
                if code == 404 { return self.reply(id, false, "Not found") }
                if code >= 400 { return self.reply(id, false, "HTTP \(code)") }
                self.reply(id, true, String(data: data ?? Data(), encoding: .utf8) ?? "")
            }.resume()
        #endif
        case "storeSave":
            if let k = m["key"] as? String, let v = m["value"] as? String { store.set(k, v); Bridge.didSave(key: k, value: v) }; reply(id, true, nil)
        case "saveFile":
            let p = NSSavePanel(); p.nameFieldStringValue = m["name"] as? String ?? "game.pgn"
            p.beginSheetModal(for: window) { r in
                if r == .OK, let u = p.url { do { try (m["text"] as? String ?? "").write(to: u, atomically: true, encoding: .utf8); self.reply(id, true, u.lastPathComponent) } catch { self.reply(id, false, error.localizedDescription) } } else { self.reply(id, true, nil) }
            }
        case "openURL":
            // only this project's own pages (support, privacy policy, source code)
            if let u = URL(string: m["url"] as? String ?? ""), u.scheme == "https", (u.host == "github.com" && u.path.hasPrefix("/\(releaseRepo)")) || (u.host == "a-hackers-guide.github.io" && u.path.hasPrefix("/apps/chess/")) { NSWorkspace.shared.open(u); reply(id, true, nil) } else { reply(id, false, "Link not allowed") }
        case "shareText":
            // macOS share menu (Messages, Notes, Mail, AirDrop, Reminders…) anchored to the window's middle
            let text = m["text"] as? String ?? ""
            guard let cv = window.contentView else { reply(id, false, "no window"); break }
            let picker = NSSharingServicePicker(items: [text])
            picker.show(relativeTo: NSRect(x: cv.bounds.midX - 1, y: cv.bounds.midY, width: 2, height: 2), of: cv, preferredEdge: .minY)
            reply(id, true, true)
        case "copy":
            NSPasteboard.general.clearContents(); NSPasteboard.general.setString(m["text"] as? String ?? "", forType: .string); reply(id, true, nil)
        case "paste": reply(id, true, NSPasteboard.general.string(forType: .string) ?? "")
        #if STORE
        case "uciList": reply(id, true, [CoreEngineService.entry])
        #else
        case "openSite":
            let site = (m["site"] as? String) == "chesskid" ? Site.chesskid : Site.chesscom
            let url = (m["url"] as? String).flatMap(URL.init(string:))
            openSite(site, url); reply(id, true, nil)
        case "syncBotGames":
            let w = sites[Site.chesscom.id] ?? SiteWindow(site: .chesscom, app: self); sites[Site.chesscom.id] = w
            if !w.window.isVisible { w.open(nil) }
            let known = Set((m["known"] as? [String]) ?? []); let pages = m["maxPages"] as? Int ?? 40; let nav = m["navigate"] as? Bool ?? true
            Task { @MainActor in
                let r = await w.syncBotGames(known: known, maxPages: pages, navigate: nav) { p in self.sendToApp(["type": "botSync", "progress": p]) }
                self.reply(id, true, r)
            }
        case "aiKeySet":
            guard let pv = m["provider"] as? String, AIHub.providers.keys.contains(pv) else { return reply(id, false, "Unknown provider") }
            AIHub.setKey(pv, (m["key"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)); reply(id, true, nil)
        case "aiKeyStatus": reply(id, true, Dictionary(uniqueKeysWithValues: AIHub.providers.keys.map { ($0, AIHub.getKey($0) != nil) }))
        case "aiRequest":
            guard let pv = m["provider"] as? String, let body = m["body"] as? [String: Any] else { return reply(id, false, "Bad request") }
            AIHub.send(pv, path: m["path"] as? String ?? "", body: body) { ok, v in self.reply(id, ok, v) }
        case "uciList": reply(id, true, [CoreEngineService.entry] + UCIHub.shared.list())
        case "uciStart":
            guard let name = m["engine"] as? String, let key = m["key"] as? String else { return reply(id, false, "Missing engine") }
            do { try UCIHub.shared.start(key: key, name: name) { lines in self.sendToApp(["type": "uci", "key": key, "lines": lines]) }; reply(id, true, nil) } catch { reply(id, false, error.localizedDescription) }
        case "uciSend": if let k = m["key"] as? String, let c = m["line"] as? String { UCIHub.shared.send(k, c) }; reply(id, true, nil)
        case "uciStop": if let k = m["key"] as? String { UCIHub.shared.stop(k) }; reply(id, true, nil)
        #endif
        case "focusMain": window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true); reply(id, true, nil)
        case "audience": handleAudience(m, id)
        case "rec": handleRec(m, id)
        case "screens": reply(id, true, NSScreen.screens.enumerated().map { ["index": $0.offset, "name": $0.element.localizedName, "w": Int($0.element.frame.width), "h": Int($0.element.frame.height), "main": $0.element == NSScreen.main] })
        case "fullscreen": window.toggleFullScreen(nil); reply(id, true, nil)
        case "reveal": if let p = m["path"] as? String { NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: p)]) }; reply(id, true, nil)
        case "openPath": if let p = m["path"] as? String { NSWorkspace.shared.open(URL(fileURLWithPath: p)) }; reply(id, true, nil)
        case "openPrivacy":
            let pane = (m["pane"] as? String) == "mic" ? "Privacy_Microphone" : "Privacy_ScreenCapture"
            NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?\(pane)")!); reply(id, true, nil)
        case "saveData":
            let p = NSSavePanel(); p.nameFieldStringValue = m["name"] as? String ?? "export"
            p.beginSheetModal(for: window) { r in
                guard r == .OK, let u = p.url else { return self.reply(id, true, nil) }
                guard let b64 = m["base64"] as? String, let d = Data(base64Encoded: b64) else { return self.reply(id, false, "Bad data") }
                do { try d.write(to: u); self.reply(id, true, u.path) } catch { self.reply(id, false, error.localizedDescription) }
            }
        case "saveFolder":
            let p = NSOpenPanel(); p.canChooseDirectories = true; p.canChooseFiles = false; p.canCreateDirectories = true; p.prompt = "Save Here"
            p.beginSheetModal(for: window) { r in
                guard r == .OK, let dir = p.url else { return self.reply(id, true, nil) }
                for f in (m["files"] as? [[String: Any]]) ?? [] { if let n = f["name"] as? String, let b = f["base64"] as? String, let d = Data(base64Encoded: b) { try? d.write(to: dir.appendingPathComponent(n)) } }
                self.reply(id, true, dir.path)
            }
        case "openFile":
            let p = NSOpenPanel(); p.allowsMultipleSelection = false
            p.beginSheetModal(for: window) { r in
                guard r == .OK, let u = p.url else { return self.reply(id, true, nil) }
                self.reply(id, true, ["name": u.lastPathComponent, "text": (try? String(contentsOf: u, encoding: .utf8)) ?? ""])
            }
        case "makeGif":
            guard let src = m["path"] as? String else { return reply(id, false, "No file") }
            let dst = URL(fileURLWithPath: src).deletingPathExtension().appendingPathExtension("gif")
            let fps = m["fps"] as? Double ?? 12, width = m["width"] as? Double ?? 800
            Task { do { try await makeGif(src: URL(fileURLWithPath: src), dst: dst, fps: fps, maxWidth: CGFloat(width)); self.reply(id, true, dst.path) } catch { self.reply(id, false, error.localizedDescription) } }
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
            let n = m["count"] as? Int ?? 0; NSApp.dockTile.badgeLabel = n > 0 ? "\(n)" : nil; reply(id, true, nil)
        case "haptic":
            // Force Touch trackpads only; silent elsewhere.
            let p: NSHapticFeedbackManager.FeedbackPattern = ["heavy", "success", "error", "warning"].contains(m["style"] as? String ?? "") ? .levelChange : (m["style"] as? String) == "selection" ? .alignment : .generic
            NSHapticFeedbackManager.defaultPerformer.perform(p, performanceTime: .now); reply(id, true, nil)
        #if STORE
        case "openRelease":
            let sid = Bundle.main.object(forInfoDictionaryKey: "ChessAppStoreID") as? String ?? ""
            NSWorkspace.shared.open(URL(string: "macappstore://apps.apple.com/app/id\(sid)")!); reply(id, true, nil)
        #else
        case "updateInfo": reply(id, true, MacUpdater.shared.info())
        case "updateCheck": MacUpdater.shared.check(manual: true); reply(id, true, nil)
        case "updateRestart": reply(id, true, nil); DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { MacUpdater.shared.install(relaunch: true) }
        case "openRelease":
            NSWorkspace.shared.open(URL(string: "https://github.com/\(releaseRepo)/releases/latest")!); reply(id, true, nil)
        #endif
        default: reply(id, false, "Unknown command")
        }
    }
    #if !STORE
    func openSite(_ site: Site, _ url: URL?) {
        let w = sites[site.id] ?? SiteWindow(site: site, app: self); sites[site.id] = w
        if w.window.isVisible, url == nil { w.window.makeKeyAndOrderFront(nil) } else { w.open(url) }
        sendToApp(["type": "siteOpened", "site": site.id])
    }
    @objc func openChessCom() { openSite(.chesscom, nil) }
    @objc func openChessKid() { openSite(.chesskid, nil) }
    #endif
    @objc func showMain() { window.makeKeyAndOrderFront(nil) }
    @objc func reloadApp() { web.reload() }
    @objc func recHotkey() { sendToApp(["type": "recHotkey"]) }
    @objc func openAudienceMenu() { sendToApp(["type": "audienceMenu"]) }

    // MARK: audience window
    func handleAudience(_ m: [String: Any], _ id: Int) {
        let action = m["action"] as? String ?? ""
        if action == "close" { audience?.window.close(); audience = nil; return reply(id, true, nil) }
        if audience == nil, action != "show" || m["open"] as? Bool == true { audience = AudienceWindow(app: self) }
        guard let a = audience else { return reply(id, true, false) }
        switch action {
        case "open":
            a.configure(m); a.window.makeKeyAndOrderFront(nil)
            if let s = m["screen"] as? Int { a.moveTo(screen: s, fullscreen: m["fullscreen"] as? Bool ?? false) }
            window.makeKeyAndOrderFront(nil)
        case "show": if let st = m["state"], let d = try? JSONSerialization.data(withJSONObject: st), let js = String(data: d, encoding: .utf8) { a.show(js) }
        default: break
        }
        reply(id, true, true)
    }
    func windowNumber(for target: String) -> Int? {
        switch target {
        case "app": return window.windowNumber
        case "audience": return audience?.window.windowNumber
        #if !STORE
        case "chesscom", "chesskid": return sites[target].flatMap { $0.window.isVisible ? $0.window.windowNumber : nil }
        #endif
        default: return nil
        }
    }
    // MARK: recording
    func handleRec(_ m: [String: Any], _ id: Int) {
        guard #available(macOS 15.0, *) else { return reply(id, false, "Screen recording needs macOS 15 or newer.") }
        let rec = (recorderBox as? Recorder) ?? { let r = Recorder(app: self); recorderBox = r; return r }()
        switch m["action"] as? String ?? "" {
        case "start":
            guard let wn = windowNumber(for: m["target"] as? String ?? "app") else { return reply(id, false, "That window isn't open.") }
            var rect: CGRect? = nil
            if let r = m["rect"] as? [String: Double] { rect = CGRect(x: r["x"] ?? 0, y: r["y"] ?? 0, width: r["w"] ?? 0, height: r["h"] ?? 0) }
            rec.start(windowNumber: wn, rect: rect, mic: m["mic"] as? Bool ?? false, audio: m["audio"] as? Bool ?? true, fps: m["fps"] as? Int ?? 30, cursor: m["cursor"] as? Bool ?? true, folder: m["folder"] as? String, label: m["label"] as? String ?? "") { err in
                if let e = err { self.reply(id, false, e) } else { self.reply(id, true, true) }
            }
        case "pause": rec.pause(); reply(id, true, nil)
        case "resume": rec.resume(); reply(id, true, nil)
        case "stop": rec.stop(); reply(id, true, nil)
        case "status": reply(id, true, ["recording": rec.active, "paused": rec.paused, "seconds": rec.elapsed])
        default: reply(id, false, "Unknown")
        }
    }

    // main web view: external links open in the browser
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let u = action.request.url, u.scheme == "http" || u.scheme == "https" { NSWorkspace.shared.open(u); return decisionHandler(.cancel) }
        decisionHandler(.allow)
    }
    func webView(_ webView: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? { if let u = a.request.url { NSWorkspace.shared.open(u) }; return nil }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) { let a = NSAlert(); a.messageText = message; a.runModal(); completionHandler() }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    func buildMenu() {
        let main = NSMenu()
        func sub(_ title: String, _ items: [NSMenuItem]) { let i = NSMenuItem(); let m = NSMenu(title: title); items.forEach { m.addItem($0) }; i.submenu = m; main.addItem(i) }
        func item(_ t: String, _ a: Selector?, _ k: String = "", _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem { let i = NSMenuItem(title: t, action: a, keyEquivalent: k); i.keyEquivalentModifierMask = mods; return i }
        sub("Chess", [item("About Chess", #selector(NSApplication.orderFrontStandardAboutPanel(_:))), .separator(), item("Hide Chess", #selector(NSApplication.hide(_:)), "h"), item("Quit Chess", #selector(NSApplication.terminate(_:)), "q")])
        sub("Edit", [item("Undo", Selector(("undo:")), "z"), item("Redo", Selector(("redo:")), "z", [.command, .shift]), .separator(), item("Cut", #selector(NSText.cut(_:)), "x"), item("Copy", #selector(NSText.copy(_:)), "c"), item("Paste", #selector(NSText.paste(_:)), "v"), item("Select All", #selector(NSText.selectAll(_:)), "a")])
        sub("View", [item("Reload App", #selector(reloadApp), "r", [.command, .shift]), item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])])
        sub("Record", [item("Start / Stop Recording", #selector(recHotkey), "r", [.command, .shift]), item("Audience Window", #selector(openAudienceMenu), "a", [.command, .shift])])
        #if STORE
        sub("Window", [item("Chess", #selector(showMain), "0"), .separator(), item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), item("Close", #selector(NSWindow.performClose(_:)), "w")])
        #else
        sub("Window", [item("Chess", #selector(showMain), "0"), item("Chess.com", #selector(openChessCom), "k", [.command, .shift]), item("ChessKid", #selector(openChessKid), "j", [.command, .shift]), .separator(), item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), item("Close", #selector(NSWindow.performClose(_:)), "w")])
        #endif
        NSApp.mainMenu = main
    }
}

// MARK: - audience window (second screen / projector / stream capture)
final class AudienceWindow: NSObject, NSWindowDelegate, WKScriptMessageHandler {
    var window: NSWindow!; var web: WKWebView!; weak var app: AppDelegate?
    var ready = false; var pending: String?
    init(app: AppDelegate) {
        self.app = app; super.init()
        let cfg = WKWebViewConfiguration()
        cfg.setURLSchemeHandler(SchemeHandler(), forURLScheme: "chessapp")
        cfg.userContentController.add(self, name: "audience")
        cfg.userContentController.addUserScript(WKUserScript(source: store.seedScript(), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(frame: .zero, configuration: cfg); web.isInspectable = true
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 720), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Chess — Audience"; window.contentView = web; window.delegate = self; window.isReleasedWhenClosed = false
        window.collectionBehavior = [.fullScreenPrimary, .managed]
        window.setFrameAutosaveName("Audience"); if window.frame.origin == .zero { window.center() }
        web.load(URLRequest(url: URL(string: "chessapp://app/audience.html")!))
    }
    func configure(_ m: [String: Any]) {
        let transparent = m["transparent"] as? Bool ?? false
        window.isOpaque = !transparent; window.backgroundColor = transparent ? .clear : .black
        web.setValue(!transparent, forKey: "drawsBackground")
        if let w = m["width"] as? Double, let h = m["height"] as? Double, w > 0, h > 0 {
            window.contentAspectRatio = NSSize(width: w, height: h)
            if window.styleMask.contains(.fullScreen) == false { window.setContentSize(NSSize(width: w, height: h)) }
        } else { window.resizeIncrements = NSSize(width: 1, height: 1) }
    }
    func moveTo(screen idx: Int, fullscreen: Bool) {
        let screens = NSScreen.screens; guard idx >= 0, idx < screens.count else { return }
        let vf = screens[idx].visibleFrame; var f = window.frame
        f.size.width = min(f.width, vf.width); f.size.height = min(f.height, vf.height)
        f.origin = NSPoint(x: vf.midX - f.width / 2, y: vf.midY - f.height / 2)
        if window.styleMask.contains(.fullScreen) { window.toggleFullScreen(nil) }
        window.setFrame(f, display: true)
        if fullscreen { DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { self.window.toggleFullScreen(nil) } }
    }
    func show(_ json: String) { if ready { web.evaluateJavaScript("window.__show && window.__show(\(json))") } else { pending = json } }
    func userContentController(_ uc: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any] else { return }
        if body["type"] as? String == "ready" { ready = true; if let p = pending { pending = nil; show(p) } }
        var msg = body; msg["type"] = "audience"; msg["event"] = body["type"]; app?.sendToApp(msg)
    }
    func windowWillClose(_ n: Notification) { app?.sendToApp(["type": "audienceClosed"]); if app?.audience === self { app?.audience = nil } }
}

// MARK: - floating record bar (not part of the recording)
final class RecBar: NSObject {
    let panel: NSPanel; let time = NSTextField(labelWithString: "0:00"); let dot = NSTextField(labelWithString: "●")
    let pauseBtn = NSButton(title: "Pause", target: nil, action: nil); let stopBtn = NSButton(title: "Stop", target: nil, action: nil)
    var onPause: (() -> Void)?; var onStop: (() -> Void)?
    override init() {
        panel = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 250, height: 44), styleMask: [.nonactivatingPanel, .hudWindow, .utilityWindow, .titled], backing: .buffered, defer: false)
        super.init()
        panel.title = "Recording"; panel.level = .floating; panel.isFloatingPanel = true; panel.hidesOnDeactivate = false; panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        dot.textColor = .systemRed; dot.font = .systemFont(ofSize: 18); time.font = .monospacedDigitSystemFont(ofSize: 15, weight: .semibold)
        pauseBtn.target = self; pauseBtn.action = #selector(pauseTap); stopBtn.target = self; stopBtn.action = #selector(stopTap)
        pauseBtn.bezelStyle = .rounded; stopBtn.bezelStyle = .rounded; stopBtn.contentTintColor = .systemRed
        let st = NSStackView(views: [dot, time, pauseBtn, stopBtn]); st.orientation = .horizontal; st.spacing = 10; st.edgeInsets = NSEdgeInsets(top: 6, left: 12, bottom: 6, right: 12)
        panel.contentView = st
        if let s = NSScreen.main { panel.setFrameOrigin(NSPoint(x: s.visibleFrame.maxX - 280, y: s.visibleFrame.maxY - 80)) }
    }
    @objc func pauseTap() { onPause?() }
    @objc func stopTap() { onStop?() }
    func update(seconds: Double, paused: Bool) {
        let t = Int(seconds); time.stringValue = String(format: "%d:%02d", t / 60, t % 60)
        pauseBtn.title = paused ? "Resume" : "Pause"; dot.textColor = paused ? .systemYellow : .systemRed
    }
}

// MARK: - screen recorder (ScreenCaptureKit → MP4, pause = new segment, segments merged at the end)
@available(macOS 15.0, *)
final class Recorder: NSObject, SCStreamDelegate, SCRecordingOutputDelegate {
    weak var app: AppDelegate?
    var stream: SCStream?; var filter: SCContentFilter?; var config: SCStreamConfiguration?
    var segments: [URL] = []; var finalURL: URL?; var finishWaiters: [() -> Void] = []
    var active = false; var paused = false; var segStart: Date?; var accumulated: Double = 0
    var bar: RecBar?; var ticker: Timer?
    init(app: AppDelegate) { self.app = app }
    var elapsed: Double { accumulated + (segStart.map { Date().timeIntervalSince($0) } ?? 0) }

    func start(windowNumber: Int, rect: CGRect?, mic: Bool, audio: Bool, fps: Int, cursor: Bool, folder: String?, label: String, done: @escaping (String?) -> Void) {
        guard !active else { return done("Already recording") }
        SCShareableContent.getExcludingDesktopWindows(false, onScreenWindowsOnly: false) { content, err in
            DispatchQueue.main.async {
                guard let content = content else { return done("permission: " + (err?.localizedDescription ?? "Screen Recording is not allowed")) }
                guard let win = content.windows.first(where: { Int($0.windowID) == windowNumber }) else { return done("Couldn't find that window to record.") }
                let filter = SCContentFilter(desktopIndependentWindow: win)
                let cfg = SCStreamConfiguration(); let scale = CGFloat(filter.pointPixelScale)
                var size = win.frame.size
                if let r = rect, r.width > 8, r.height > 8 { cfg.sourceRect = r; size = r.size }
                cfg.width = Int(size.width * scale) & ~1; cfg.height = Int(size.height * scale) & ~1
                cfg.minimumFrameInterval = CMTime(value: 1, timescale: CMTimeScale(max(10, min(60, fps))))
                cfg.showsCursor = cursor; cfg.queueDepth = 6; cfg.ignoreShadowsSingleWindow = true
                cfg.capturesAudio = audio; cfg.excludesCurrentProcessAudio = false
                cfg.captureMicrophone = mic
                self.filter = filter; self.config = cfg; self.segments = []; self.accumulated = 0; self.paused = false
                let dir = folder.map { URL(fileURLWithPath: $0) } ?? FileManager.default.urls(for: .moviesDirectory, in: .userDomainMask)[0].appendingPathComponent("Chess Recordings")
                try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
                let fmt = DateFormatter(); fmt.dateFormat = "yyyy-MM-dd 'at' HH.mm.ss"
                let clean = label.replacingOccurrences(of: "/", with: "-").prefix(40)
                self.finalURL = dir.appendingPathComponent("Chess \(clean.isEmpty ? "" : clean + " ")\(fmt.string(from: Date())).mp4")
                self.startSegment { err in
                    if let err = err { return done(err) }
                    self.active = true; self.showBar(); done(nil)
                    self.app?.sendToApp(["type": "rec", "state": "recording"])
                }
            }
        }
    }
    func startSegment(_ done: @escaping (String?) -> Void) {
        guard let filter = filter, let cfg = config else { return done("Not configured") }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("chess-seg-\(UUID().uuidString).mp4")
        let oc = SCRecordingOutputConfiguration(); oc.outputURL = url; oc.outputFileType = .mp4; oc.videoCodecType = .h264
        let out = SCRecordingOutput(configuration: oc, delegate: self)
        let s = SCStream(filter: filter, configuration: cfg, delegate: self)
        do { try s.addRecordingOutput(out) } catch { return done(error.localizedDescription) }
        stream = s
        s.startCapture { err in DispatchQueue.main.async {
            if let err = err { self.stream = nil; return done(err.localizedDescription) }
            self.segments.append(url); self.segStart = Date(); done(nil)
        } }
    }
    func stopSegment(_ then: @escaping () -> Void) {
        guard let s = stream else { return then() }
        if let st = segStart { accumulated += Date().timeIntervalSince(st) }; segStart = nil
        finishWaiters.append(then); stream = nil
        s.stopCapture { _ in }
        // safety net in case the finish callback never arrives
        DispatchQueue.main.asyncAfter(deadline: .now() + 4) { self.flushWaiters() }
    }
    func flushWaiters() { let w = finishWaiters; finishWaiters = []; w.forEach { $0() } }
    func recordingOutputDidFinishRecording(_ out: SCRecordingOutput) { DispatchQueue.main.async { self.flushWaiters() } }
    func recordingOutput(_ out: SCRecordingOutput, didFailWithError error: Error) { DispatchQueue.main.async { NSLog("rec failed: \(error)"); self.flushWaiters() } }
    func stream(_ stream: SCStream, didStopWithError error: Error) {
        DispatchQueue.main.async { if self.active && stream === self.stream { self.app?.sendToApp(["type": "rec", "state": "error", "error": error.localizedDescription]); self.stop() } }
    }

    func pause() { guard active, !paused else { return }; paused = true; stopSegment {}; update(); app?.sendToApp(["type": "rec", "state": "paused"]) }
    func resume() {
        guard active, paused else { return }
        startSegment { err in
            if let err = err { self.app?.sendToApp(["type": "rec", "state": "error", "error": err]); return }
            self.paused = false; self.update(); self.app?.sendToApp(["type": "rec", "state": "recording"])
        }
    }
    func stop() {
        guard active else { return }
        active = false; ticker?.invalidate(); bar?.panel.orderOut(nil); bar = nil
        let secs = elapsed
        stopSegment {
            let segs = self.segments.filter { FileManager.default.fileExists(atPath: $0.path) }
            guard let dst = self.finalURL else { return }
            Task {
                do {
                    try await mergeSegments(segs, to: dst)
                    segs.forEach { try? FileManager.default.removeItem(at: $0) }
                    await MainActor.run { self.app?.sendToApp(["type": "rec", "state": "done", "path": dst.path, "seconds": secs]) }
                } catch {
                    await MainActor.run { self.app?.sendToApp(["type": "rec", "state": "error", "error": "Saving failed: \(error.localizedDescription)"]) }
                }
            }
        }
    }
    func showBar() {
        let b = RecBar(); bar = b
        b.onPause = { [weak self] in guard let self = self else { return }; self.paused ? self.resume() : self.pause() }
        b.onStop = { [weak self] in self?.stop() }
        b.panel.orderFrontRegardless()
        ticker = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in self?.update() }
    }
    func update() { bar?.update(seconds: elapsed, paused: paused) }
}

@available(macOS 15.0, *)
func mergeSegments(_ segs: [URL], to dst: URL) async throws {
    try? FileManager.default.removeItem(at: dst)
    if segs.count == 1 { try FileManager.default.moveItem(at: segs[0], to: dst); return }
    guard !segs.isEmpty else { throw NSError(domain: "rec", code: 1, userInfo: [NSLocalizedDescriptionKey: "Nothing was recorded"]) }
    let comp = AVMutableComposition(); var cursor = CMTime.zero
    var tracks: [String: AVMutableCompositionTrack] = [:]
    for u in segs {
        let asset = AVURLAsset(url: u); let dur = try await asset.load(.duration)
        var perType: [AVMediaType: Int] = [:]
        for t in try await asset.load(.tracks) {
            let k = perType[t.mediaType, default: 0]; perType[t.mediaType] = k + 1
            let key = "\(t.mediaType.rawValue)-\(k)"
            if tracks[key] == nil { tracks[key] = comp.addMutableTrack(withMediaType: t.mediaType, preferredTrackID: kCMPersistentTrackID_Invalid) }
            try? tracks[key]?.insertTimeRange(CMTimeRange(start: .zero, duration: dur), of: t, at: cursor)
        }
        cursor = cursor + dur
    }
    guard let ex = AVAssetExportSession(asset: comp, presetName: AVAssetExportPresetHighestQuality) else { throw NSError(domain: "rec", code: 2) }
    try await ex.export(to: dst, as: .mp4)
}

func makeGif(src: URL, dst: URL, fps: Double, maxWidth: CGFloat) async throws {
    let asset = AVURLAsset(url: src); let dur = min(60, try await asset.load(.duration).seconds)
    let gen = AVAssetImageGenerator(asset: asset); gen.appliesPreferredTrackTransform = true
    gen.maximumSize = CGSize(width: maxWidth, height: maxWidth * 2)
    gen.requestedTimeToleranceBefore = CMTime(value: 1, timescale: 60); gen.requestedTimeToleranceAfter = CMTime(value: 1, timescale: 60)
    let n = max(1, Int(dur * fps))
    guard let dest = CGImageDestinationCreateWithURL(dst as CFURL, UTType.gif.identifier as CFString, n, nil) else { throw NSError(domain: "gif", code: 1) }
    CGImageDestinationSetProperties(dest, [kCGImagePropertyGIFDictionary: [kCGImagePropertyGIFLoopCount: 0]] as CFDictionary)
    let frameProps = [kCGImagePropertyGIFDictionary: [kCGImagePropertyGIFDelayTime: 1.0 / fps]] as CFDictionary
    for i in 0..<n {
        let (img, _) = try await gen.image(at: CMTime(seconds: Double(i) / fps, preferredTimescale: 600))
        CGImageDestinationAddImage(dest, img, frameProps)
    }
    if !CGImageDestinationFinalize(dest) { throw NSError(domain: "gif", code: 2) }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()


#if !STORE
// MARK: - native UCI engines (binaries live in Chess.app/Contents/Resources/engines/<id>/ or ~/Library/Application Support/Chess/engines/<id>/)
final class UCIHub {
    static let shared = UCIHub()
    struct Proc { let p: Process; let input: FileHandle }
    var procs: [String: Proc] = [:]; let q = DispatchQueue(label: "uci")
    var dirs: [URL] { [Bundle.main.resourceURL!.appendingPathComponent("engines"), supportDir.appendingPathComponent("engines")] }
    /// each engine folder holds an executable plus an optional engine.json ({name, exe, options:{...}})
    func list() -> [[String: Any]] {
        var out: [[String: Any]] = []; var seen = Set<String>()
        for base in dirs {
            for d in (try? FileManager.default.contentsOfDirectory(at: base, includingPropertiesForKeys: nil)) ?? [] where !seen.contains(d.lastPathComponent) {
                var meta: [String: Any] = [:]
                if let data = try? Data(contentsOf: d.appendingPathComponent("engine.json")), let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any] { meta = o }
                let exe = d.appendingPathComponent(meta["exe"] as? String ?? d.lastPathComponent)
                guard FileManager.default.isExecutableFile(atPath: exe.path) else { continue }
                seen.insert(d.lastPathComponent); meta["id"] = d.lastPathComponent; out.append(meta)
            }
        }
        return out
    }
    func resolve(_ name: String) -> (URL, URL, [String: Any])? {
        guard !name.contains("/"), !name.contains(".."), !name.isEmpty else { return nil }
        for base in dirs {
            let d = base.appendingPathComponent(name)
            var meta: [String: Any] = [:]
            if let data = try? Data(contentsOf: d.appendingPathComponent("engine.json")), let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any] { meta = o }
            let exe = d.appendingPathComponent(meta["exe"] as? String ?? name)
            if FileManager.default.isExecutableFile(atPath: exe.path) { return (exe, d, meta) }
        }
        return nil
    }
    func start(key: String, name: String, onLines: @escaping ([String]) -> Void) throws {
        stop(key)
        guard let (exe, dir, meta) = resolve(name) else { throw NSError(domain: "uci", code: 1, userInfo: [NSLocalizedDescriptionKey: "Engine \(name) is not installed"]) }
        let p = Process(); p.executableURL = exe; p.currentDirectoryURL = dir
        p.arguments = meta["args"] as? [String] ?? []
        let i = Pipe(), o = Pipe(); p.standardInput = i; p.standardOutput = o; p.standardError = FileHandle.nullDevice
        var buf = Data()
        o.fileHandleForReading.readabilityHandler = { h in
            let d = h.availableData; if d.isEmpty { h.readabilityHandler = nil; return }
            buf.append(d); var lines: [String] = []
            while let r = buf.firstIndex(of: 10) { let l = buf[buf.startIndex..<r]; buf.removeSubrange(buf.startIndex...r); lines.append(String(decoding: l, as: UTF8.self).trimmingCharacters(in: .whitespaces)) }
            if !lines.isEmpty { DispatchQueue.main.async { onLines(lines) } }
        }
        p.terminationHandler = { _ in DispatchQueue.main.async { onLines(["__exit"]) } }
        try p.run()
        procs[key] = Proc(p: p, input: i.fileHandleForWriting)
    }
    func send(_ key: String, _ line: String) { guard let pr = procs[key] else { return }; q.async { try? pr.input.write(contentsOf: Data((line + "\n").utf8)) } }
    func stop(_ key: String) { if let pr = procs.removeValue(forKey: key) { try? pr.input.write(contentsOf: Data("quit\n".utf8)); let p = pr.p; DispatchQueue.global().asyncAfter(deadline: .now() + 1) { if p.isRunning { p.terminate() } } } }
    func stopAll() { procs.keys.forEach(stop) }
}
#endif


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
            // path = model name only, e.g. "gemini-2.5-flash"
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
