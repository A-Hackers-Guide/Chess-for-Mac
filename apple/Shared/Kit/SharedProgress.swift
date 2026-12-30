// Progress shared between the app on each device, its widgets and complications.
//  • App Group defaults: the snapshot the web app last sent (widgets on the same device read it).
//  • iCloud key-value store: the snapshot plus the set of days the daily puzzle was solved, merged across
//    iPhone, iPad, Mac, Apple TV, Apple Watch and Vision Pro. No servers: it's the user's own iCloud.
import Foundation

public struct ProgressSnapshot: Codable, Equatable, Sendable {
    public struct LastGame: Codable, Equatable, Sendable { public var pgn: String?; public var white: String?; public var black: String?; public var result: String?; public var date: String? }
    public struct Challenge: Codable, Equatable, Sendable, Identifiable { public var title: String; public var done: Int; public var total: Int; public var id: String { title } }
    public var v: Int? = 1
    public var date: String?
    public var streak: Int?
    public var bestStreak: Int?
    public var dailySolvedDates: [String]?
    public var puzzleRating: Int?
    public var botRating: Int?
    public var puzzlesSolved: Int?
    public var gamesPlayed: Int?
    public var wins: Int?
    public var sprintBest: Int?
    public var achievements: [String]?
    public var lastGame: LastGame?
    public var challenges: [Challenge]?
    public var level: String?
    public init() {}
}

public enum SharedProgress {
    public static let appGroup = "group.com.ahackersguide.chess"
    static let snapshotKey = "progress.snapshot", datesKey = "daily.solvedDates", nativeRatingKey = "native.puzzleRating", nativeSolvedKey = "native.puzzlesSolved"
    public static var groupDefaults: UserDefaults { UserDefaults(suiteName: appGroup) ?? .standard }
    static var cloud: NSUbiquitousKeyValueStore { .default }

    // MARK: snapshot
    public static func snapshot() -> ProgressSnapshot? {
        let local = groupDefaults.data(forKey: snapshotKey).flatMap { try? JSONDecoder().decode(ProgressSnapshot.self, from: $0) }
        #if os(tvOS) || os(watchOS)
        let remote = cloud.data(forKey: snapshotKey).flatMap { try? JSONDecoder().decode(ProgressSnapshot.self, from: $0) }
        return newer(local, remote)
        #else
        return local
        #endif
    }
    static func newer(_ a: ProgressSnapshot?, _ b: ProgressSnapshot?) -> ProgressSnapshot? {
        guard let a else { return b }; guard let b else { return a }
        return (b.date ?? "") > (a.date ?? "") ? b : a
    }
    public static func save(_ s: ProgressSnapshot, toCloud: Bool = true) {
        guard let d = try? JSONEncoder().encode(s) else { return }
        groupDefaults.set(d, forKey: snapshotKey)
        if toCloud { cloud.set(d, forKey: snapshotKey) }
    }

    // MARK: daily puzzle days (union across devices)
    public static func solvedDates() -> Set<String> {
        var s = Set(groupDefaults.stringArray(forKey: datesKey) ?? [])
        s.formUnion(cloud.array(forKey: datesKey) as? [String] ?? [])
        return s
    }
    /// Adds dates, keeps the last 400, writes both stores. Returns the merged set.
    @discardableResult public static func addSolved(_ dates: [String]) -> Set<String> {
        var s = solvedDates(); s.formUnion(dates)
        let keep = Array(s.sorted().suffix(400))
        groupDefaults.set(keep, forKey: datesKey); cloud.set(keep, forKey: datesKey)
        return Set(keep)
    }
    public static func solvedToday(_ date: Date = Date()) -> Bool { solvedDates().contains(DailyPuzzle.key(date)) }
    /// Days in a row the daily puzzle was solved, counting today if solved, else up to yesterday.
    public static func dailyStreak(_ now: Date = Date()) -> Int {
        let s = solvedDates(); var n = 0
        var day = s.contains(DailyPuzzle.key(now)) ? now : Calendar.current.date(byAdding: .day, value: -1, to: now)!
        while s.contains(DailyPuzzle.key(day)) { n += 1; day = Calendar.current.date(byAdding: .day, value: -1, to: day)! }
        return n
    }

    // MARK: native puzzle rating (TV, Watch)
    public static var nativeRating: Int {
        get { let v = Int(cloud.longLong(forKey: nativeRatingKey)); return v > 0 ? v : (groupDefaults.integer(forKey: nativeRatingKey).nonZero ?? snapshot()?.puzzleRating ?? 1200) }
        set { cloud.set(Int64(newValue), forKey: nativeRatingKey); groupDefaults.set(newValue, forKey: nativeRatingKey) }
    }
    public static var nativeSolved: Int {
        get { max(Int(cloud.longLong(forKey: nativeSolvedKey)), groupDefaults.integer(forKey: nativeSolvedKey)) }
        set { cloud.set(Int64(newValue), forKey: nativeSolvedKey); groupDefaults.set(newValue, forKey: nativeSolvedKey) }
    }
    public static func syncNow() { cloud.synchronize() }
}

extension Int { var nonZero: Int? { self == 0 ? nil : self } }
