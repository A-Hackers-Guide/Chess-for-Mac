// Siri, Shortcuts and Spotlight: App Intents for iPhone, iPad, Mac and Vision Pro.
import AppIntents
import Foundation

enum IntentRouter {
    static let launched = Date()
    /// Opens a screen of the web app. If the app is just launching, the page may not be listening yet, so it asks again later.
    static func navigate(_ view: String, _ params: [String: Any] = [:]) {
        let msg: [String: Any] = ["type": "navigate", "view": view, "params": params]
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { Bridge.host?.sendToApp(msg) }
        if Date().timeIntervalSince(launched) < 8 { DispatchQueue.main.asyncAfter(deadline: .now() + 3) { Bridge.host?.sendToApp(msg) } }
    }
}

struct DailyPuzzleIntent: AppIntent {
    static let title: LocalizedStringResource = "Solve the Daily Puzzle"
    static let description = IntentDescription("Opens today's puzzle, the same one on all your devices.")
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { IntentRouter.navigate("puzzles", ["mode": "daily"]); return .result() }
}
struct PlayBotIntent: AppIntent {
    static let title: LocalizedStringResource = "Play a Game"
    static let description = IntentDescription("Starts a game against a bot or coach.")
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { IntentRouter.navigate("play"); return .result() }
}
struct PuzzleSprintIntent: AppIntent {
    static let title: LocalizedStringResource = "Start a Puzzle Sprint"
    static let description = IntentDescription("Solve as many puzzles as you can against the clock.")
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { IntentRouter.navigate("puzzles", ["mode": "rush"]); return .result() }
}
struct ReviewLastGameIntent: AppIntent {
    static let title: LocalizedStringResource = "Recap My Last Game"
    static let description = IntentDescription("Opens your most recent finished game with move-by-move feedback.")
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { IntentRouter.navigate("review", ["last": true]); return .result() }
}
struct PlayFriendIntent: AppIntent {
    static let title: LocalizedStringResource = "Play a Friend with SharePlay"
    static let description = IntentDescription("Starts a SharePlay chess game in your FaceTime call.")
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { IntentRouter.navigate("play", ["mode": "shareplay"]); return .result() }
}
struct StreakIntent: AppIntent {
    static let title: LocalizedStringResource = "Check My Chess Streak"
    static let description = IntentDescription("Tells you your daily-puzzle streak and whether today's puzzle is done.")
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let n = SharedProgress.dailyStreak(), done = SharedProgress.solvedToday()
        let s = SharedProgress.snapshot()
        var text = n == 0 ? "No streak yet." : "Your daily puzzle streak is \(n) day\(n == 1 ? "" : "s")."
        text += done ? " Today's puzzle is solved." : " Today's puzzle is waiting for you."
        if let r = s?.puzzleRating { text += " Puzzle rating: \(r)." }
        return .result(dialog: IntentDialog(stringLiteral: text))
    }
}

struct ChessShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: DailyPuzzleIntent(), phrases: ["Solve the daily puzzle in \(.applicationName)", "\(.applicationName) daily puzzle"], shortTitle: "Daily Puzzle", systemImageName: "sun.max")
        AppShortcut(intent: StreakIntent(), phrases: ["Check my \(.applicationName) streak", "What's my \(.applicationName) streak"], shortTitle: "My Streak", systemImageName: "flame")
        AppShortcut(intent: PlayBotIntent(), phrases: ["Play a game in \(.applicationName)", "Play \(.applicationName)"], shortTitle: "Play a Game", systemImageName: "checkerboard.rectangle")
        AppShortcut(intent: PuzzleSprintIntent(), phrases: ["Start a puzzle sprint in \(.applicationName)"], shortTitle: "Puzzle Sprint", systemImageName: "bolt")
        AppShortcut(intent: ReviewLastGameIntent(), phrases: ["Recap my last game in \(.applicationName)"], shortTitle: "Last Game Recap", systemImageName: "magnifyingglass")
        AppShortcut(intent: PlayFriendIntent(), phrases: ["Play a friend in \(.applicationName)"], shortTitle: "Play a Friend", systemImageName: "shareplay")
    }
}
