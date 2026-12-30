// Widgets (iPhone, iPad Home and Lock Screen) and complications (Apple Watch): the daily puzzle and your streak.
// The same file builds both extensions; watchOS gets the accessory families only.
import WidgetKit
import SwiftUI

struct ChessEntry: TimelineEntry {
    let date: Date
    let puzzle: Puzzle?
    let solved: Bool
    let streak: Int
    let snapshot: ProgressSnapshot?
}

struct ChessProvider: TimelineProvider {
    func entry(_ d: Date = Date()) -> ChessEntry {
        ChessEntry(date: d, puzzle: DailyPuzzle.puzzle(for: d), solved: SharedProgress.solvedToday(d), streak: SharedProgress.dailyStreak(d), snapshot: SharedProgress.snapshot())
    }
    func placeholder(in context: Context) -> ChessEntry { ChessEntry(date: Date(), puzzle: DailyPuzzle.puzzle(), solved: false, streak: 3, snapshot: nil) }
    func getSnapshot(in context: Context, completion: @escaping (ChessEntry) -> Void) { completion(entry()) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<ChessEntry>) -> Void) {
        let now = Date()
        let midnight = Calendar.current.startOfDay(for: now.addingTimeInterval(86400))
        completion(Timeline(entries: [entry(now), entry(midnight.addingTimeInterval(5))], policy: .after(midnight.addingTimeInterval(60))))
    }
}

// MARK: - Daily puzzle widget
struct DailyPuzzleWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "DailyPuzzle", provider: ChessProvider()) { e in DailyPuzzleView(e).widgetURL(URL(string: "chess://daily")).containerBackground(.fill.tertiary, for: .widget) }
            .configurationDisplayName("Daily Puzzle")
            .description("Today's puzzle, the same on all your devices.")
            #if os(watchOS)
            .supportedFamilies([.accessoryRectangular, .accessoryInline, .accessoryCircular, .accessoryCorner])
            #else
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryRectangular, .accessoryInline])
            #endif
    }
}

struct DailyPuzzleView: View {
    @Environment(\.widgetFamily) var family
    let e: ChessEntry
    init(_ e: ChessEntry) { self.e = e }
    var toMove: String { e.puzzle.map { $0.playerSide == .white ? "White to move" : "Black to move" } ?? "" }
    var body: some View {
        switch family {
        case .accessoryInline:
            Text(e.solved ? "♞ Daily puzzle ✓ · 🔥\(e.streak)" : "♞ Daily puzzle · \(toMove)")
        case .accessoryCircular:
            ZStack { AccessoryWidgetBackground(); VStack(spacing: 0) { Text(e.solved ? "✓" : "♞").font(.title3.bold()); Text("\(e.streak)").font(.caption2) } }
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 2) {
                Text("Daily puzzle").font(.headline).widgetAccentable()
                Text(e.solved ? "Solved ✓" : toMove).font(.caption)
                Text("🔥 \(e.streak) day streak").font(.caption2).foregroundStyle(.secondary)
            }.frame(maxWidth: .infinity, alignment: .leading)
        #if os(watchOS)
        case .accessoryCorner:
            Text(e.solved ? "✓" : "♞").font(.title3).widgetLabel { Text("🔥 \(e.streak)") }
        #endif
        default:
            #if !os(watchOS)
            homeScreen
            #else
            EmptyView()
            #endif
        }
    }
    #if !os(watchOS)
    @ViewBuilder var homeScreen: some View {
        let board = e.puzzle.map { p in BoardView(position: p.startPosition, flipped: p.playerSide == .black, lastMove: p.setupMove, coordinates: false).clipShape(RoundedRectangle(cornerRadius: 6)) }
        switch family {
        case .systemSmall:
            VStack(alignment: .leading, spacing: 6) {
                board
                HStack { Text(e.solved ? "Solved ✓" : toMove).font(.caption.bold()); Spacer(); Text("🔥\(e.streak)").font(.caption) }
            }
        case .systemLarge:
            VStack(alignment: .leading, spacing: 10) {
                header
                board
                challenges
            }
        default:
            HStack(spacing: 14) {
                board
                VStack(alignment: .leading, spacing: 6) {
                    header
                    if let r = e.puzzle?.rating { Text("Puzzle \(r)").font(.caption).foregroundStyle(.secondary) }
                    challenges
                }
            }
        }
    }
    var header: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("Daily puzzle").font(.headline)
            Text(e.solved ? "Solved ✓ · 🔥 \(e.streak)" : "\(toMove) · 🔥 \(e.streak)").font(.caption).foregroundStyle(e.solved ? .green : .secondary)
        }
    }
    @ViewBuilder var challenges: some View {
        if let ch = e.snapshot?.challenges, !ch.isEmpty {
            VStack(alignment: .leading, spacing: 3) {
                ForEach(ch.prefix(3)) { c in
                    HStack(spacing: 4) { Text(c.done >= c.total ? "✅" : "▫️").font(.caption2); Text(c.title).font(.caption2).lineLimit(1) }
                }
            }
        }
    }
    #endif
}

// MARK: - Streak widget
struct StreakWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "Streak", provider: ChessProvider()) { e in StreakView(e: e).widgetURL(URL(string: e.solved ? "chess://home" : "chess://daily")).containerBackground(.fill.tertiary, for: .widget) }
            .configurationDisplayName("Chess Streak")
            .description("Your daily-puzzle streak and ratings.")
            #if os(watchOS)
            .supportedFamilies([.accessoryCircular, .accessoryInline, .accessoryCorner])
            #else
            .supportedFamilies([.systemSmall, .accessoryCircular, .accessoryInline])
            #endif
    }
}
struct StreakView: View {
    @Environment(\.widgetFamily) var family
    let e: ChessEntry
    var body: some View {
        switch family {
        case .accessoryInline: Text("🔥 \(e.streak) · \(e.solved ? "done today" : "puzzle waiting")")
        case .accessoryCircular:
            Gauge(value: Double(min(e.streak, 7)), in: 0...7) { Text("🔥") } currentValueLabel: { Text("\(e.streak)") }.gaugeStyle(.accessoryCircular)
        #if os(watchOS)
        case .accessoryCorner: Text("🔥").font(.title2).widgetLabel { Text("\(e.streak) days") }
        #endif
        default:
            VStack(spacing: 4) {
                Text("🔥").font(.system(size: 40))
                Text("\(e.streak)").font(.system(size: 34, weight: .heavy, design: .rounded))
                Text(e.streak == 1 ? "day streak" : "days streak").font(.caption).foregroundStyle(.secondary)
                if let r = e.snapshot?.puzzleRating { Text("Puzzles \(r)").font(.caption2).foregroundStyle(.secondary) }
            }
        }
    }
}

@main
struct ChessWidgetBundle: WidgetBundle {
    var body: some Widget { DailyPuzzleWidget(); StreakWidget() }
}
