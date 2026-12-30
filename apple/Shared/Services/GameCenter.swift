// Game Center: sign-in, leaderboards and achievements on every platform. Ids must match App Store Connect
// (see STORE.md › Game Center). Nothing happens until the player is signed in to Game Center.
import Foundation
import GameKit
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

final class GameCenter: NSObject, @unchecked Sendable {
    static let shared = GameCenter()
    enum Board: String, CaseIterable { case puzzle = "chess.leaderboard.puzzle", bot = "chess.leaderboard.bot", sprint = "chess.leaderboard.sprint", streak = "chess.leaderboard.streak" }
    enum Panel { case achievements, leaderboards, dashboard }
    private(set) var authenticated = false
    private var reported: Set<String> { get { Set(UserDefaults.standard.stringArray(forKey: "gc.reported") ?? []) } set { UserDefaults.standard.set(Array(newValue), forKey: "gc.reported") } }
    private var best: [String: Int] { get { UserDefaults.standard.dictionary(forKey: "gc.best") as? [String: Int] ?? [:] } set { UserDefaults.standard.set(newValue, forKey: "gc.best") } }

    static func achievementID(_ webID: String) -> String { "chess.ach." + webID.replacingOccurrences(of: "-", with: "_") }

    func authenticate() {
        #if os(watchOS)
        GKLocalPlayer.local.authenticateHandler = { [weak self] _ in self?.authenticated = GKLocalPlayer.local.isAuthenticated }
        #else
        GKLocalPlayer.local.authenticateHandler = { [weak self] vc, _ in
            DispatchQueue.main.async {
                self?.authenticated = GKLocalPlayer.local.isAuthenticated
                if let vc { Self.present(vc) }
            }
        }
        #endif
    }
    var playerName: String? { GKLocalPlayer.local.isAuthenticated ? GKLocalPlayer.local.displayName : nil }

    #if !os(watchOS)
    #if canImport(UIKit)
    static func present(_ vc: UIViewController) {
        let root = UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow ?? ($0 as? UIWindowScene)?.windows.first }.first?.rootViewController
        var top = root; while let p = top?.presentedViewController { top = p }
        top?.present(vc, animated: true)
    }
    #elseif canImport(AppKit)
    static func present(_ vc: NSViewController) { (NSApp.keyWindow ?? NSApp.windows.first)?.contentViewController?.presentAsSheet(vc) }
    #endif
    func show(_ panel: Panel) {
        guard GKLocalPlayer.local.isAuthenticated else { authenticate(); return }
        DispatchQueue.main.async {
            switch panel {
            case .achievements: GKAccessPoint.shared.trigger(state: .achievements) {}
            case .leaderboards: GKAccessPoint.shared.trigger(state: .leaderboards) {}
            case .dashboard: GKAccessPoint.shared.trigger(state: .dashboard) {}
            }
        }
    }
    #else
    func show(_ panel: Panel) {}
    #endif

    /// Submit only when the value beats what this device already sent (Game Center keeps the best anyway).
    func submit(_ value: Int, to board: Board) {
        guard value > 0, GKLocalPlayer.local.isAuthenticated, value > (best[board.rawValue] ?? 0) else { return }
        best[board.rawValue] = value
        GKLeaderboard.submitScore(value, context: 0, player: GKLocalPlayer.local, leaderboardIDs: [board.rawValue]) { _ in }
    }
    /// Unlock achievements by the web app's ids (each one is reported once).
    func unlock(_ webIDs: [String]) {
        guard GKLocalPlayer.local.isAuthenticated else { return }
        let fresh = webIDs.map(Self.achievementID).filter { !reported.contains($0) }
        guard !fresh.isEmpty else { return }
        let list = fresh.map { id -> GKAchievement in let a = GKAchievement(identifier: id); a.percentComplete = 100; a.showsCompletionBanner = true; return a }
        GKAchievement.report(list) { [weak self] err in if err == nil { DispatchQueue.main.async { self?.reported.formUnion(fresh) } } }
    }

    // Native events (TV, Watch, Vision 3D board)
    func puzzleSolved(rating: Int, daily: Bool, streak: Int) {
        if daily { unlock(streak >= 7 ? ["daily1", "daily7"] : ["daily1"]); submit(streak, to: .streak) }
        let solved = SharedProgress.nativeSolved + (SharedProgress.snapshot()?.puzzlesSolved ?? 0)
        unlock([solved >= 10 ? "puzzles10" : nil, solved >= 100 ? "puzzles100" : nil].compactMap { $0 })
    }
    func gameFinished(won: Bool, opponentElo: Int) {
        unlock(["first-game"] + (won ? ["first-win"] : []) + (won && opponentElo >= 1000 ? ["beat1000"] : []) + (won && opponentElo >= 1500 ? ["beat1500"] : []) + (won && opponentElo >= 2000 ? ["beat2000"] : []))
    }
    /// From the web app's progress snapshot.
    func apply(_ s: ProgressSnapshot) {
        unlock(s.achievements ?? [])
        if let v = s.puzzleRating { submit(v, to: .puzzle) }
        if let v = s.botRating { submit(v, to: .bot) }
        if let v = s.sprintBest { submit(v, to: .sprint) }
        submit(max(s.bestStreak ?? 0, SharedProgress.dailyStreak()), to: .streak)
    }
}
