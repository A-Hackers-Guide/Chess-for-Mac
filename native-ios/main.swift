// Chess for iPhone/iPad — entry point of the sideload (GitHub) build, compiled with swiftc by build-ios.sh.
// The App Store build uses the SwiftUI entry in apple/iOS/ChessApp.swift instead; both share Shell.swift.
import UIKit
import UserNotifications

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
        let vc = ChessVC()
        #if !STORE
        WebUpdater.shared.vc = vc
        DispatchQueue.main.asyncAfter(deadline: .now() + 5) { if WebUpdater.shared.autoOn { WebUpdater.shared.check(manual: false) } }
        #endif
        let w = UIWindow(windowScene: ws); w.rootViewController = vc; w.makeKeyAndVisible(); window = w
        if let item = options.shortcutItem { DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { self.runShortcut(item) } }
    }
    // Home Screen quick actions (long-press the app icon)
    func windowScene(_ ws: UIWindowScene, performActionFor item: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) { runShortcut(item); completionHandler(true) }
    func runShortcut(_ item: UIApplicationShortcutItem) {
        let map: [String: [String: Any]] = ["daily": ["view": "puzzles", "params": ["mode": "daily"]], "play": ["view": "play", "params": [:]], "rush": ["view": "puzzles", "params": ["mode": "rush", "list": 180]]]
        guard var msg = map[item.type] else { return }; msg["type"] = "navigate"; mainVC?.sendToApp(msg)
    }
    func sceneWillEnterForeground(_ scene: UIScene) {
        #if !STORE
        let u = WebUpdater.shared
        if u.autoOn && Date().timeIntervalSince(u.lastCheck) > 3 * 3600 { u.check(manual: false) }
        #endif
    }
    func sceneDidEnterBackground(_ scene: UIScene) { store.flush() }
}

UIApplicationMain(CommandLine.argc, CommandLine.unsafeArgv, nil, NSStringFromClass(AppDelegate.self))
