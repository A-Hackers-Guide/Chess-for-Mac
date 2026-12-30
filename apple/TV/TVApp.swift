// Chess for Apple TV: native SwiftUI (no WebKit on tvOS). Play the built-in engine or coach bots with the
// Siri Remote, solve puzzles (the daily puzzle and rated ones), and replay classic games and your last game.
import SwiftUI
import GameKit

@main
struct ChessTVApp: App {
    init() { SharedProgress.seedDemoIfAsked(); SharedProgress.syncNow(); GameCenter.shared.authenticate() }
    var body: some Scene {
        WindowGroup { TVRoot() }
    }
}

struct TVRoot: View {
    @State private var tab: Int = { switch Demo.screen { case "puzzle", "daily": return 1; case "replay": return 2; case "progress": return 3; default: return 0 } }()
    var body: some View {
        TabView(selection: $tab) {
            TVPlayHome().tabItem { Label("Play", systemImage: "checkerboard.rectangle") }.tag(0)
            TVPuzzleHome().tabItem { Label("Puzzles", systemImage: "puzzlepiece.extension") }.tag(1)
            TVReplayHome().tabItem { Label("Replays", systemImage: "play.rectangle") }.tag(2)
            TVProgressView().tabItem { Label("Progress", systemImage: "chart.line.uptrend.xyaxis") }.tag(3)
        }
        .onOpenURL { url in
            switch url.host { case "puzzles", "daily": tab = 1; case "replay": tab = 2; default: tab = 0 }
        }
    }
}

// MARK: - Interactive board for the Siri Remote: swipe to move the focus, click to pick up and drop a piece.
struct RemoteBoard: View {
    let position: Position
    var flipped = false
    var lastMove: Move? = nil
    var hint: Move? = nil
    var enabled = true
    var onMove: (Move) -> Void
    @State private var selected: Square?
    @State private var promo: (Square, Square)?
    @FocusState private var focus: Square?

    var targets: Set<Square> { selected.map { Set(position.legalMoves(from: $0).map(\.to)) } ?? [] }
    var body: some View {
        GeometryReader { g in
            let s = min(g.size.width, g.size.height) / 8
            VStack(spacing: 0) {
                ForEach(0..<8, id: \.self) { row in
                    HStack(spacing: 0) {
                        ForEach(0..<8, id: \.self) { col in
                            let sq = squareAt(row: row, col: col, flipped: flipped)
                            Button { tap(sq) } label: {
                                SquareCell(position: position, sq: sq, size: s, lastMove: lastMove, selected: selected ?? (hint?.from == sq ? sq : nil),
                                           isTarget: targets.contains(sq) || hint?.to == sq, focused: focus == sq, rankLabel: col == 0, fileLabel: row == 7)
                            }
                            .buttonStyle(FlatSquareStyle())
                            .focused($focus, equals: sq)
                            .accessibilityLabel(squareDescription(position, sq))
                        }
                    }
                }
            }
            .frame(width: s * 8, height: s * 8)
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .shadow(color: .black.opacity(0.45), radius: 24, y: 12)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .aspectRatio(1, contentMode: .fit)
        .onAppear { if focus == nil { focus = position.legalMoves.first?.from ?? 12 } }
        .onChange(of: position) { _, _ in selected = nil }
        .confirmationDialog("Promote to", isPresented: Binding(get: { promo != nil }, set: { if !$0 { promo = nil } })) {
            ForEach([PieceKind.queen, .rook, .bishop, .knight], id: \.self) { k in
                Button(pieceName(k).capitalized) { if let (f, t) = promo { onMove(Move(from: f, to: t, promotion: k)) }; promo = nil; selected = nil }
            }
        }
        .onExitCommand { selected = nil }
    }
    func tap(_ sq: Square) {
        guard enabled else { return }   // stays focusable while the engine thinks
        if let from = selected {
            if from == sq { selected = nil; return }
            let moves = position.legalMoves(from: from).filter { $0.to == sq }
            if moves.count > 1 { promo = (from, sq); return }
            if let m = moves.first { selected = nil; onMove(m); return }
        }
        if let p = position[sq], p.side == position.sideToMove, !position.legalMoves(from: sq).isEmpty { selected = sq } else { selected = nil }
    }
}
/// No lift or scale: the focus ring is drawn by SquareCell so the grid stays perfectly flat.
struct FlatSquareStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View { configuration.label.opacity(configuration.isPressed ? 0.85 : 1) }
}

// MARK: - shared chrome
struct GlassCard<Content: View>: View {
    @ViewBuilder var content: Content
    var body: some View {
        content.padding(28).frame(maxWidth: .infinity, alignment: .leading)
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 28))
    }
}
struct MoveListView: View {
    let sans: [String]
    var current: Int? = nil
    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVGrid(columns: [GridItem(.fixed(70)), GridItem(.flexible()), GridItem(.flexible())], alignment: .leading, spacing: 8) {
                    ForEach(0..<((sans.count + 1) / 2), id: \.self) { i in
                        Text("\(i + 1).").foregroundStyle(.secondary).id("row\(i)")
                        moveText(2 * i)
                        if 2 * i + 1 < sans.count { moveText(2 * i + 1) } else { Text("") }
                    }
                }
                .font(.system(size: 26, design: .rounded)).id("list")
                Color.clear.frame(height: 1).id("end")
            }
            .onChange(of: sans.count) { _, _ in if current == nil { withAnimation { proxy.scrollTo("end") } } }
            .onChange(of: current) { _, c in withAnimation { follow(proxy, c) } }
            .onAppear { follow(proxy, current) }
        }
    }
    /// Replays keep the move being shown in view; live games stick to the newest move.
    func follow(_ proxy: ScrollViewProxy, _ c: Int?) {
        guard let c else { proxy.scrollTo("end"); return }
        if c < 0 { proxy.scrollTo("row0", anchor: .top) } else { proxy.scrollTo("row\(c / 2)", anchor: .center) }
    }
    func moveText(_ i: Int) -> some View {
        Text(sans[i]).fontWeight(current == i ? .bold : .regular).foregroundStyle(current == i ? Color.accentColor : .primary)
            .accessibilityLabel(spokenMove(sans[i]))
    }
}
