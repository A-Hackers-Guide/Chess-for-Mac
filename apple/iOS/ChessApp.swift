// App Store entry for iPhone, iPad and Apple Vision Pro. The main window is the WebKit app (native-ios/Shell.swift)
// with native services (Game Center, iCloud, SharePlay, widgets, Siri). On Vision Pro there is also a
// volumetric 3D board (Board3D.swift) you play with look-and-pinch.
import SwiftUI
import UserNotifications

@main
struct ChessApp: App {
    @UIApplicationDelegateAdaptor(ChessAppDelegate.self) var delegate
    init() { AppServices.registerAll() }
    var body: some Scene {
        mainWindow
        #if os(visionOS)
        WindowGroup(id: "board3d") { Board3DView() }
            .windowStyle(.volumetric)
            .defaultSize(width: 0.9, height: 0.45, depth: 0.9, in: .meters)
        #endif
    }
    var mainWindow: some Scene {
        #if os(visionOS)
        WindowGroup(id: "main") {
            VisionMain()
        }
        .defaultSize(width: 1280, height: 860)
        #else
        WindowGroup(id: "main") { WebScreen().ignoresSafeArea().onOpenURL { DeepLink.open($0) } }
        #endif
    }
}

struct WebScreen: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> ChessVC { ChessVC() }
    func updateUIViewController(_ vc: ChessVC, context: Context) {}
}

#if os(visionOS)
struct VisionMain: View {
    @Environment(\.openWindow) private var openWindow
    var body: some View {
        WebScreen().onOpenURL { DeepLink.open($0) }
            .ornament(attachmentAnchor: .scene(.bottom)) { VisionOrnament() }
            .onAppear { if Demo.screen == "board3d" { openWindow(id: "board3d") } }
    }
}
struct VisionOrnament: View {
    @Environment(\.openWindow) private var openWindow
    var body: some View {
        HStack(spacing: 14) {
            Button { openWindow(id: "board3d") } label: { Label("3D Board", systemImage: "cube") }
            Button { DeepLink.navigate("puzzles", ["mode": "daily"]) } label: { Label("Daily puzzle", systemImage: "sun.max") }
            Button { GameCenter.shared.show(.dashboard) } label: { Label("Game Center", systemImage: "gamecontroller") }
        }
        .padding(12).glassBackgroundEffect()
    }
}
#endif

/// chess://daily, chess://play, chess://sprint, chess://review, chess://awards (widgets, Siri, notifications).
enum DeepLink {
    static let routes: [String: (String, [String: Any])] = [
        "daily": ("puzzles", ["mode": "daily"]), "puzzles": ("puzzles", [:]), "sprint": ("puzzles", ["mode": "rush"]),
        "play": ("play", [:]), "friend": ("play", ["mode": "shareplay"]), "review": ("review", ["last": true]),
        "awards": ("awards", [:]), "learn": ("learn", [:]), "trainers": ("trainers", [:]), "home": ("home", [:])]
    static func open(_ url: URL) {
        guard url.scheme == "chess", let r = routes[url.host ?? "home"] else { return }
        navigate(r.0, r.1)
    }
    /// Waits for the page if the app is still starting.
    static func navigate(_ view: String, _ params: [String: Any] = [:], attempt: Int = 0) {
        DispatchQueue.main.asyncAfter(deadline: .now() + (attempt == 0 ? 0.1 : 0.7)) {
            if let vc = mainVC, vc.isViewLoaded, !(vc.web?.isLoading ?? true) { vc.sendToApp(["type": "navigate", "view": view, "params": params]) }
            else if attempt < 12 { navigate(view, params, attempt: attempt + 1) }
        }
    }
}

final class ChessAppDelegate: NSObject, UIApplicationDelegate {
    func application(_ app: UIApplication, didFinishLaunchingWithOptions o: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = NotifyDelegate.shared
        return true
    }
    func application(_ app: UIApplication, configurationForConnecting s: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        if let item = options.shortcutItem { QuickActions.run(item) }
        let c = UISceneConfiguration(name: nil, sessionRole: s.role); c.delegateClass = ChessSceneDelegate.self; return c
    }
    func applicationWillTerminate(_ application: UIApplication) { store.flush() }
}
final class ChessSceneDelegate: NSObject, UIWindowSceneDelegate {
    func windowScene(_ ws: UIWindowScene, performActionFor item: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) { QuickActions.run(item); completionHandler(true) }
    func sceneDidEnterBackground(_ scene: UIScene) { store.flush() }
}
enum QuickActions {
    static func run(_ item: UIApplicationShortcutItem) {
        switch item.type { case "daily": DeepLink.navigate("puzzles", ["mode": "daily"]); case "rush": DeepLink.navigate("puzzles", ["mode": "rush"]); default: DeepLink.navigate("play") }
    }
}
