import SwiftUI

// MARK: - Play
struct TVPlayHome: View {
    @State private var path: [Coach] = Demo.screen == "game" ? [Coach.all[4]] : []
    @State private var side: Side? = nil
    let engineBot = Coach(id: "core", name: "Chess Core", emoji: "⚙️", elo: 1500, level: "Engine", style: "The built-in engine. Pick its strength below.", color: .gray,
                          hello: ["Ready."], good: [], oops: [], win: ["Checkmate."], lose: ["Well played."])
    @State private var engineElo = 1500
    var body: some View {
        NavigationStack(path: $path) {
            ScrollView {
                VStack(alignment: .leading, spacing: 40) {
                    Text("Choose your opponent").font(.title2).bold()
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 40), count: 4), spacing: 40) {
                        ForEach(Coach.all) { c in
                            NavigationLink(value: c) { CoachCard(coach: c) }.buttonStyle(.card)
                        }
                    }
                    Text("Engine").font(.title2).bold()
                    HStack(spacing: 30) {
                        ForEach([600, 1000, 1500, 2000, 2500, 3000], id: \.self) { e in
                            Button { engineElo = e; path.append(Coach(id: "core-\(e)", name: "Chess Core", emoji: "⚙️", elo: e, level: "Engine", style: engineBot.style, color: .gray, hello: ["Ready."], good: [], oops: [], win: ["Checkmate."], lose: ["Well played."])) } label: {
                                VStack { Text("\(e)").font(.title2).bold(); Text("Elo").font(.caption).foregroundStyle(.secondary) }.frame(width: 160, height: 110)
                            }
                        }
                    }
                    Picker("Play as", selection: Binding(get: { side.map { $0 == .white ? 0 : 1 } ?? 2 }, set: { side = $0 == 0 ? .white : $0 == 1 ? .black : nil })) {
                        Text("Random").tag(2); Text("White").tag(0); Text("Black").tag(1)
                    }.pickerStyle(.segmented).frame(maxWidth: 700)
                }
                .padding(.horizontal, 80).padding(.vertical, 40)
            }
            .navigationDestination(for: Coach.self) { c in TVGameScreen(coach: c.id.hasPrefix("core") ? nil : c, elo: c.elo, side: side) }
        }
    }
}
struct CoachCard: View {
    let coach: Coach
    var body: some View {
        VStack(spacing: 14) {
            Text(coach.emoji).font(.system(size: 90)).frame(width: 150, height: 150).background(coach.color.opacity(0.35), in: Circle())
            Text(coach.name).font(.headline)
            Text("\(coach.elo) · \(coach.level)").font(.caption).foregroundStyle(.secondary)
        }
        .padding(24).frame(width: 330, height: 330)
    }
}

struct TVGameScreen: View {
    let coach: Coach?; let elo: Int; let side: Side?
    @StateObject private var c = PlayController()
    @State private var flipped = false
    @State private var saved = false
    var body: some View {
        HStack(alignment: .top, spacing: 60) {
            RemoteBoard(position: c.position, flipped: flipped != (c.userSide == .black), lastMove: c.lastMove, hint: c.hintMove, enabled: c.isUserTurn) { c.userMove($0) }
                .frame(width: 900, height: 900)
            VStack(alignment: .leading, spacing: 24) {
                GlassCard {
                    HStack(spacing: 20) {
                        Text(coach?.emoji ?? "⚙️").font(.system(size: 64))
                        VStack(alignment: .leading) {
                            Text(coach.map { "\($0.name) · \($0.elo)" } ?? "Chess Core · \(c.elo)").font(.headline)
                            Text(c.thinking ? "Thinking…" : c.message).font(.body).foregroundStyle(.secondary).lineLimit(3)
                        }
                    }
                }
                GlassCard { MoveListView(sans: c.game.sans).frame(height: 330) }
                HStack(spacing: 24) {
                    Button { c.hint() } label: { Label("Hint", systemImage: "lightbulb") }.disabled(!c.isUserTurn)
                    Button { c.undo() } label: { Label("Undo", systemImage: "arrow.uturn.backward") }.disabled(c.game.moves.isEmpty || c.over)
                    Button { flipped.toggle() } label: { Label("Flip", systemImage: "arrow.up.arrow.down") }
                }
                HStack(spacing: 24) {
                    if c.over { Button { c.start(coach: coach, elo: elo, side: side) } label: { Label("New game", systemImage: "plus") } }
                    else { Button(role: .destructive) { c.resign() } label: { Label("Resign", systemImage: "flag") } }
                }
            }
            .frame(width: 720)
        }
        .padding(60)
        .onAppear { if c.game.moves.isEmpty && c.message.isEmpty { c.start(coach: coach, elo: elo, side: side) } }
        .onChange(of: c.over) { _, over in if over && !saved { saved = true; TVHistory.record(c, coach: coach) } }
        .onChange(of: c.game.moves.count) { _, n in if n == 0 { saved = false } }
    }
}

/// Games played on the TV, kept for Replays (on this device).
@MainActor enum TVHistory {
    static let key = "tv.games"
    static func record(_ c: PlayController, coach: Coach?) {
        let opp = coach?.name ?? "Chess Core \(c.elo)"
        let headers = ["Event": "Apple TV game", "White": c.userSide == .white ? "You" : opp, "Black": c.userSide == .black ? "You" : opp,
                       "Date": DailyPuzzle.key().replacingOccurrences(of: "-", with: "."), "Result": c.resigned ? (c.userSide == .white ? "0-1" : "1-0") : c.game.result.pgn]
        var list = UserDefaults.standard.stringArray(forKey: key) ?? []
        list.insert(c.game.pgn(headers: headers), at: 0)
        UserDefaults.standard.set(Array(list.prefix(30)), forKey: key)
        let won = (headers["Result"] == "1-0" && c.userSide == .white) || (headers["Result"] == "0-1" && c.userSide == .black)
        GameCenter.shared.gameFinished(won: won, opponentElo: c.elo)
    }
    static func games() -> [(headers: [String: String], game: Game)] { (UserDefaults.standard.stringArray(forKey: key) ?? []).compactMap { Game.parsePGN($0) } }
}

// MARK: - Puzzles
struct TVPuzzleHome: View {
    enum PuzzleMode: Hashable { case daily, rated }
    @State private var path: [PuzzleMode] = Demo.screen == "daily" ? [.daily] : Demo.screen == "puzzle" ? [.rated] : []
    var body: some View {
        NavigationStack(path: $path) {
            VStack(alignment: .leading, spacing: 50) {
                Text("Puzzles").font(.largeTitle).bold()
                HStack(spacing: 50) {
                    NavigationLink(value: PuzzleMode.daily) {
                        bigTile("☀️", "Daily puzzle", SharedProgress.solvedToday() ? "Solved today · streak \(SharedProgress.dailyStreak())" : "The same puzzle on all your devices")
                    }.buttonStyle(.card)
                    NavigationLink(value: PuzzleMode.rated) {
                        bigTile("🧩", "Rated puzzles", "Your rating: \(SharedProgress.nativeRating)")
                    }.buttonStyle(.card)
                }
                Spacer()
            }
            .padding(80)
            .navigationDestination(for: PuzzleMode.self) { m in TVPuzzleScreen(daily: m == .daily) }
        }
    }
    func bigTile(_ icon: String, _ title: String, _ sub: String) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(icon).font(.system(size: 90)); Text(title).font(.title2).bold(); Text(sub).foregroundStyle(.secondary)
        }.padding(40).frame(width: 640, height: 380, alignment: .topLeading)
    }
}

struct TVPuzzleScreen: View {
    let daily: Bool
    @State private var run: PuzzleRun?
    @State private var status = ""
    @State private var showHint = false
    @State private var seen: Set<String> = []
    @State private var rating = SharedProgress.nativeRating
    @State private var failed = false
    var body: some View {
        HStack(alignment: .top, spacing: 60) {
            if let r = run {
                RemoteBoard(position: r.position, flipped: r.puzzle.playerSide == .black, lastMove: r.lastMove, hint: showHint ? r.hint : nil, enabled: !r.solved) { m in play(m) }
                    .frame(width: 900, height: 900)
                VStack(alignment: .leading, spacing: 24) {
                    GlassCard {
                        VStack(alignment: .leading, spacing: 10) {
                            Text(daily ? "Daily puzzle" : "Rated puzzle").font(.headline)
                            Text("\(r.puzzle.playerSide == .white ? "White" : "Black") to move").font(.title3)
                            Text("Puzzle rating \(r.puzzle.rating)\(r.puzzle.themeText.isEmpty ? "" : " · " + (r.solved ? r.puzzle.themeText : "?"))").foregroundStyle(.secondary)
                            if !daily { Text("Your rating: \(rating)").foregroundStyle(.secondary) }
                        }
                    }
                    GlassCard { Text(status).font(.title3).frame(minHeight: 90, alignment: .topLeading) }
                    HStack(spacing: 24) {
                        Button { showHint = true } label: { Label("Hint", systemImage: "lightbulb") }.disabled(r.solved)
                        if r.solved || failed {
                            if !daily { Button { next() } label: { Label("Next puzzle", systemImage: "arrow.right") } }
                        }
                    }
                }
                .frame(width: 720)
            } else {
                ProgressView()
            }
        }
        .padding(60)
        .onAppear { if run == nil { next() } }
    }
    func next() {
        failed = false; showHint = false
        let p: Puzzle? = daily ? DailyPuzzle.puzzle() : PuzzleBank.pick(from: PuzzleBank.load("tv-puzzles"), near: rating, seen: seen)
        guard let p else { status = "No puzzles found."; return }
        seen.insert(p.id); run = PuzzleRun(p)
        status = daily && SharedProgress.solvedToday() ? "Already solved today. Play it again for fun." : "Find the best move."
    }
    func play(_ m: Move) {
        guard var r = run else { return }
        let o = r.play(m)
        run = r; showHint = false
        switch o {
        case .correct: status = "✓ Correct. Keep going!"
        case .solved:
            status = "🎉 Solved!"
            if daily { SharedProgress.addSolved([DailyPuzzle.key()]); status += " Daily streak: \(SharedProgress.dailyStreak())" }
            else if !failed { rating = PuzzleRating.update(rating, puzzle: r.puzzle.rating, won: true); SharedProgress.nativeRating = rating }
            SharedProgress.nativeSolved += 1
            GameCenter.shared.puzzleSolved(rating: rating, daily: daily, streak: SharedProgress.dailyStreak())
        case .wrong:
            status = "✗ Not that one. Try again."
            if !daily && !failed { failed = true; rating = PuzzleRating.update(rating, puzzle: r.puzzle.rating, won: false); SharedProgress.nativeRating = rating }
        case .illegal: status = "That move isn't legal."
        }
    }
}

// MARK: - Replays
struct ReplayItem: Identifiable, Hashable {
    let id: String, title: String, subtitle: String, about: String, pgn: String
}
struct TVReplayHome: View {
    @State private var path: [ReplayItem] = []
    var items: [ReplayItem] {
        var out: [ReplayItem] = []
        if let g = SharedProgress.snapshot()?.lastGame, let pgn = g.pgn, !pgn.isEmpty {
            out.append(ReplayItem(id: "last", title: "Your last game", subtitle: "\(g.white ?? "?") – \(g.black ?? "?")  \(g.result ?? "")", about: "Synced from your other devices.", pgn: pgn))
        }
        for (i, g) in TVHistory.games().prefix(10).enumerated() {
            out.append(ReplayItem(id: "tv\(i)", title: "\(g.headers["White"] ?? "?") – \(g.headers["Black"] ?? "?")", subtitle: "Apple TV · \(g.headers["Result"] ?? "")", about: "", pgn: g.game.pgn(headers: g.headers)))
        }
        for c in Classics.all { out.append(ReplayItem(id: c.id, title: c.title, subtitle: "\(c.white) – \(c.black), \(c.year)", about: c.about, pgn: c.pgn)) }
        return out
    }
    var body: some View {
        NavigationStack(path: $path) {
            ScrollView {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 40), count: 3), spacing: 40) {
                    ForEach(items) { it in
                        NavigationLink(value: it) {
                            VStack(alignment: .leading, spacing: 10) {
                                Text(it.title).font(.headline).lineLimit(2)
                                Text(it.subtitle).font(.caption).foregroundStyle(.secondary)
                                Text(it.about).font(.caption2).foregroundStyle(.secondary).lineLimit(3)
                            }.padding(30).frame(width: 520, height: 260, alignment: .topLeading)
                        }.buttonStyle(.card)
                    }
                }.padding(80)
            }
            .navigationTitle("Replays")
            .navigationDestination(for: ReplayItem.self) { TVReplayScreen(item: $0) }
            .onAppear { if Demo.screen == "replay", path.isEmpty, let it = items.first(where: { $0.id == "immortal" }) ?? items.first { path = [it] } }
        }
    }
}

struct TVReplayScreen: View {
    let item: ReplayItem
    @State private var game = Game()
    @State private var ply = 0
    @State private var playing = false
    @State private var timer: Timer?
    var body: some View {
        HStack(alignment: .top, spacing: 60) {
            BoardView(position: game.positions[min(ply, game.positions.count - 1)], lastMove: ply > 0 ? game.moves[ply - 1] : nil)
                .frame(width: 900, height: 900).clipShape(RoundedRectangle(cornerRadius: 12)).shadow(radius: 24)
            VStack(alignment: .leading, spacing: 24) {
                GlassCard {
                    VStack(alignment: .leading, spacing: 8) {
                        Text(item.title).font(.title3).bold(); Text(item.subtitle).foregroundStyle(.secondary)
                        if !item.about.isEmpty { Text(item.about).font(.callout).foregroundStyle(.secondary) }
                    }
                }
                GlassCard { MoveListView(sans: game.sans, current: ply - 1).frame(height: 360) }
                HStack(spacing: 20) {
                    Button { ply = 0 } label: { Image(systemName: "backward.end.fill") }
                    Button { ply = max(0, ply - 1) } label: { Image(systemName: "chevron.left") }
                    Button { toggle() } label: { Image(systemName: playing ? "pause.fill" : "play.fill") }
                    Button { ply = min(game.moves.count, ply + 1) } label: { Image(systemName: "chevron.right") }
                    Button { ply = game.moves.count } label: { Image(systemName: "forward.end.fill") }
                }
                Text("Play/Pause on the remote starts the replay.").font(.caption).foregroundStyle(.secondary)
            }.frame(width: 720)
        }
        .padding(60)
        .onAppear { if let g = Game.parsePGN(item.pgn)?.game { game = g; if Demo.screen == "replay" { ply = min(17, g.moves.count) } } }
        .onDisappear { timer?.invalidate() }
        .onPlayPauseCommand { toggle() }
    }
    func toggle() {
        playing.toggle(); timer?.invalidate()
        guard playing else { return }
        if ply >= game.moves.count { ply = 0 }
        timer = Timer.scheduledTimer(withTimeInterval: 1.6, repeats: true) { t in
            Task { @MainActor in if ply < game.moves.count { ply += 1 } else { t.invalidate(); playing = false } }
        }
    }
}

// MARK: - Progress
struct TVProgressView: View {
    @State private var snap = SharedProgress.snapshot()
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 40) {
                Text("Your progress").font(.largeTitle).bold()
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 30), count: 4), spacing: 30) {
                    stat("🔥", "\(SharedProgress.dailyStreak())", "Daily streak")
                    stat("🧩", "\(SharedProgress.nativeRating)", "TV puzzle rating")
                    stat("🎯", snap?.puzzleRating.map(String.init) ?? "–", "Puzzle rating")
                    stat("♟", snap?.botRating.map(String.init) ?? "–", "Bot rating")
                    stat("✅", "\((snap?.puzzlesSolved ?? 0) + SharedProgress.nativeSolved)", "Puzzles solved")
                    stat("🎮", snap?.gamesPlayed.map(String.init) ?? "\(TVHistory.games().count)", "Games")
                    stat("🏆", "\(snap?.achievements?.count ?? 0)", "Achievements")
                    stat("📅", "\(snap?.bestStreak ?? 0)", "Best training streak")
                }
                if let ch = snap?.challenges, !ch.isEmpty {
                    Text("Today's challenges").font(.title2).bold()
                    ForEach(ch) { c in
                        HStack { Text(c.done >= c.total ? "✅" : "⬜️"); Text(c.title); Spacer(); Text("\(min(c.done, c.total))/\(c.total)").foregroundStyle(.secondary) }.font(.title3)
                    }
                }
                HStack(spacing: 30) {
                    Button { GameCenter.shared.show(.achievements) } label: { Label("Achievements", systemImage: "trophy") }
                    Button { GameCenter.shared.show(.leaderboards) } label: { Label("Leaderboards", systemImage: "list.number") }
                }
                Text("Progress syncs through your iCloud account from Chess on your iPhone, iPad and Mac.").font(.caption).foregroundStyle(.secondary)
            }.padding(80)
        }
        .onAppear { SharedProgress.syncNow(); snap = SharedProgress.snapshot() }
        .onReceive(NotificationCenter.default.publisher(for: NSUbiquitousKeyValueStore.didChangeExternallyNotification)) { _ in snap = SharedProgress.snapshot() }
    }
    func stat(_ icon: String, _ value: String, _ label: String) -> some View {
        VStack(spacing: 8) { Text(icon).font(.system(size: 50)); Text(value).font(.title).bold(); Text(label).font(.caption).foregroundStyle(.secondary) }
            .frame(maxWidth: .infinity).padding(30).background(.regularMaterial, in: RoundedRectangle(cornerRadius: 24))
    }
}
