// Chess for Apple Watch: the daily puzzle (same as on your other devices), quick 1–2 move puzzles, and your streak.
// Native SwiftUI with the built-in rules library; progress syncs through iCloud.
import SwiftUI
import WidgetKit
import WatchKit

@main
struct ChessWatchApp: App {
    init() { SharedProgress.seedDemoIfAsked(); SharedProgress.syncNow(); GameCenter.shared.authenticate() }
    var body: some Scene { WindowGroup { WatchHome() } }
}

struct WatchHome: View {
    @State private var refresh = 0
    @State private var path: [String] = Demo.screen.map { [$0] } ?? []
    var body: some View {
        NavigationStack(path: $path) {
            List {
                NavigationLink { WatchPuzzleView(daily: true) } label: {
                    HStack {
                        Text("☀️").font(.title2)
                        VStack(alignment: .leading) {
                            Text("Daily puzzle").font(.headline)
                            Text(SharedProgress.solvedToday() ? "Solved ✓" : "Not solved yet").font(.caption2).foregroundStyle(SharedProgress.solvedToday() ? .green : .secondary)
                        }
                    }
                }
                NavigationLink { WatchPuzzleView(daily: false) } label: {
                    HStack {
                        Text("🧩").font(.title2)
                        VStack(alignment: .leading) { Text("Quick puzzles").font(.headline); Text("Rating \(SharedProgress.nativeRating)").font(.caption2).foregroundStyle(.secondary) }
                    }
                }
                NavigationLink { WatchStats() } label: {
                    HStack {
                        Text("🔥").font(.title2)
                        VStack(alignment: .leading) { Text("Streak \(SharedProgress.dailyStreak())").font(.headline); Text("Stats and challenges").font(.caption2).foregroundStyle(.secondary) }
                    }
                }
            }
            .navigationTitle("Chess")
            .navigationDestination(for: String.self) { s in
                switch s { case "stats": WatchStats(); case "quick": WatchPuzzleView(daily: false); default: WatchPuzzleView(daily: true) }
            }
            .id(refresh)
            .onAppear { refresh += 1 }
            .onReceive(NotificationCenter.default.publisher(for: NSUbiquitousKeyValueStore.didChangeExternallyNotification)) { _ in refresh += 1 }
        }
    }
}

struct WatchPuzzleView: View {
    let daily: Bool
    @State private var run: PuzzleRun?
    @State private var selected: Square?
    @State private var status = "Your move"
    @State private var failed = false
    @State private var seen: Set<String> = []
    @State private var rating = SharedProgress.nativeRating
    @State private var showMoves = false

    var targets: Set<Square> { selected.flatMap { s in run.map { Set($0.position.legalMoves(from: s).map(\.to)) } } ?? [] }
    var body: some View {
        ScrollView {
            VStack(spacing: 6) {
                if let r = run {
                    let flip = r.puzzle.playerSide == .black
                    BoardView(position: r.position, flipped: flip, lastMove: r.lastMove, selected: selected, targets: targets, coordinates: false)
                        .overlay {
                            GeometryReader { g in
                                let s = min(g.size.width, g.size.height) / 8
                                ForEach(0..<64, id: \.self) { i in
                                    let row = i / 8, col = i % 8
                                    Color.clear.contentShape(Rectangle()).frame(width: s, height: s)
                                        .position(x: CGFloat(col) * s + s / 2, y: CGFloat(row) * s + s / 2)
                                        .onTapGesture { tap(squareAt(row: row, col: col, flipped: flip)) }
                                }
                            }
                            .accessibilityHidden(true)
                        }
                        .accessibilityHint("Use Moves to pick a move by name.")
                    Text(status).font(.footnote).multilineTextAlignment(.center).frame(maxWidth: .infinity)
                    HStack {
                        if r.solved || failed {
                            if !daily { Button("Next") { next() }.tint(.green) }
                        } else {
                            Button("Moves") { showMoves = true }
                            Button("Hint") { if let h = r.hint { selected = h.from; status = "Try the highlighted piece" } }
                        }
                    }
                    .buttonStyle(.bordered)
                    Text("\(r.puzzle.playerSide == .white ? "White" : "Black") to move · \(r.puzzle.rating)").font(.caption2).foregroundStyle(.secondary)
                } else { ProgressView() }
            }
        }
        .navigationTitle(daily ? "Daily" : "Puzzles")
        .onAppear { if run == nil { next() } }
        .sheet(isPresented: $showMoves) {
            if let r = run {
                List(r.position.legalMoves, id: \.self) { m in
                    Button(r.position.san(m)) { showMoves = false; play(m) }
                        .accessibilityLabel(spokenMove(r.position.san(m)))
                }
            }
        }
    }
    func next() {
        failed = false; selected = nil
        let p = daily ? DailyPuzzle.puzzle() : PuzzleBank.pick(from: PuzzleBank.load("quick"), near: rating, seen: seen)
        guard let p else { status = "No puzzles"; return }
        seen.insert(p.id); run = PuzzleRun(p)
        status = daily && SharedProgress.solvedToday() ? "Solved today. Again for fun!" : "Find the best move"
    }
    func tap(_ sq: Square) {
        guard let r = run, !r.solved else { return }
        if let from = selected, from != sq, r.position.legalMoves(from: from).contains(where: { $0.to == sq }) {
            selected = nil; play(Move(from: from, to: sq)); return
        }
        if let pc = r.position[sq], pc.side == r.position.sideToMove { selected = sq; WKHaptic.click() } else { selected = nil }
    }
    func play(_ m: Move) {
        guard var r = run else { return }
        let o = r.play(m); run = r
        switch o {
        case .correct: status = "✓ Good! Keep going"; WKHaptic.success()
        case .solved:
            status = "🎉 Solved!"; WKHaptic.success()
            if daily { SharedProgress.addSolved([DailyPuzzle.key()]); status = "🎉 Solved! Streak \(SharedProgress.dailyStreak())" }
            else if !failed { rating = PuzzleRating.update(rating, puzzle: r.puzzle.rating, won: true); SharedProgress.nativeRating = rating }
            SharedProgress.nativeSolved += 1
            GameCenter.shared.puzzleSolved(rating: rating, daily: daily, streak: SharedProgress.dailyStreak())
            WidgetCenter.shared.reloadAllTimelines()
        case .wrong:
            status = "✗ Not quite. Try again"; WKHaptic.failure()
            if !daily && !failed { failed = true; rating = PuzzleRating.update(rating, puzzle: r.puzzle.rating, won: false); SharedProgress.nativeRating = rating }
        case .illegal: status = "Illegal move"
        }
    }
}

struct WatchStats: View {
    var body: some View {
        let s = SharedProgress.snapshot()
        List {
            row("🔥", "Daily streak", "\(SharedProgress.dailyStreak())")
            row("🧩", "Watch rating", "\(SharedProgress.nativeRating)")
            if let r = s?.puzzleRating { row("🎯", "Puzzle rating", "\(r)") }
            if let r = s?.botRating { row("♟", "Bot rating", "\(r)") }
            row("✅", "Solved here", "\(SharedProgress.nativeSolved)")
            if let ch = s?.challenges, !ch.isEmpty {
                Section("Today") { ForEach(ch) { c in row(c.done >= c.total ? "✅" : "⬜️", c.title, "\(min(c.done, c.total))/\(c.total)") } }
            }
        }
        .navigationTitle("Stats")
    }
    func row(_ icon: String, _ t: String, _ v: String) -> some View { HStack { Text(icon); Text(t).font(.caption); Spacer(); Text(v).font(.headline) } }
}

enum WKHaptic {
    static func click() { WKInterfaceDevice.current().play(.click) }
    static func success() { WKInterfaceDevice.current().play(.success) }
    static func failure() { WKInterfaceDevice.current().play(.failure) }
}
