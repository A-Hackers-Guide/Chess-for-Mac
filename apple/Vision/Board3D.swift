// Vision Pro: a 3D chessboard in a volume. Look at a piece and pinch to pick it up, then pinch a square to move.
// Opponents are the coach bots and the built-in engine (PlayController). Pieces are built from simple shapes,
// so no third-party 3D art is involved.
#if os(visionOS)
import SwiftUI
import RealityKit

private let S: Float = 0.068               // square size in metres
private let boardY: Float = -0.17          // board top, relative to the volume centre

struct Board3DView: View {
    @StateObject private var c = PlayController()
    @State private var selected: Square?
    @State private var coachID = "sam"
    @State private var root = Entity()
    @State private var piecesRoot = Entity()
    @State private var built = false

    var targets: Set<Square> { selected.map { Set(c.position.legalMoves(from: $0).map(\.to)) } ?? [] }

    var body: some View {
        RealityView { content, attachments in
            if !built { buildBoard(); built = true }
            content.add(root)
            if let panel = attachments.entity(for: "panel") {
                panel.position = [0, boardY + 0.16, -S * 4 - 0.05]
                content.add(panel)
            }
        } update: { _, _ in
            syncPieces()
        } attachments: {
            Attachment(id: "panel") { panel }
        }
        .gesture(SpatialTapGesture().targetedToAnyEntity().onEnded { v in tapped(v.entity) })
        .onAppear { if c.game.moves.isEmpty { c.start(coach: Coach.all.first { $0.id == coachID }) } }
        .onChange(of: c.game.moves.count) { _, _ in selected = nil; syncPieces() }
        .onChange(of: selected) { _, _ in syncPieces() }
        .onChange(of: c.userSide) { _, side in root.orientation = simd_quatf(angle: side == .black ? .pi : 0, axis: [0, 1, 0]) }
    }

    var panel: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text(c.title).font(.headline)
                Spacer()
                Picker("Opponent", selection: $coachID) { ForEach(Coach.all) { Text("\($0.emoji) \($0.name)").tag($0.id) } }
                    .pickerStyle(.menu)
            }
            Text(c.thinking ? "Thinking…" : c.message).font(.callout).foregroundStyle(.secondary).lineLimit(2)
            HStack {
                Button("New game") { c.start(coach: Coach.all.first { $0.id == coachID }) }
                Button("Undo") { c.undo() }.disabled(c.game.moves.isEmpty || c.over)
                Button("Hint") { c.hint() }.disabled(!c.isUserTurn)
                if !c.over { Button("Resign", role: .destructive) { c.resign() } }
            }
        }
        .padding(20).frame(width: 560).glassBackgroundEffect()
    }

    // MARK: scene
    func pos(_ sq: Square) -> SIMD3<Float> { [(Float(Sq.file(sq)) - 3.5) * S, boardY, (3.5 - Float(Sq.rank(sq))) * S] }

    func buildBoard() {
        let light = SimpleMaterial(color: UIColor(red: 0.93, green: 0.88, blue: 0.76, alpha: 1), roughness: 0.55, isMetallic: false)
        let dark = SimpleMaterial(color: UIColor(red: 0.45, green: 0.31, blue: 0.20, alpha: 1), roughness: 0.55, isMetallic: false)
        let frame = ModelEntity(mesh: .generateBox(width: S * 8 + 0.03, height: 0.02, depth: S * 8 + 0.03, cornerRadius: 0.006),
                                materials: [SimpleMaterial(color: UIColor(red: 0.24, green: 0.15, blue: 0.09, alpha: 1), roughness: 0.4, isMetallic: false)])
        frame.position = [0, boardY - 0.012, 0]
        root.addChild(frame)
        for sq in 0..<64 {
            let isLight = (Sq.file(sq) + Sq.rank(sq)) % 2 == 1
            let tile = ModelEntity(mesh: .generateBox(width: S, height: 0.004, depth: S), materials: [isLight ? light : dark])
            tile.name = "sq-\(sq)"; tile.position = pos(sq) - [0, 0.002, 0]
            tile.components.set(InputTargetComponent()); tile.components.set(HoverEffectComponent())
            tile.generateCollisionShapes(recursive: false)
            root.addChild(tile)
        }
        root.addChild(piecesRoot)
    }

    func syncPieces() {
        piecesRoot.children.removeAll()
        let p = c.position
        let highlight = SimpleMaterial(color: UIColor(red: 1, green: 0.82, blue: 0.2, alpha: 0.9), roughness: 0.3, isMetallic: false)
        let dot = SimpleMaterial(color: UIColor(white: 0.1, alpha: 0.55), roughness: 0.5, isMetallic: false)
        for sq in 0..<64 {
            if let piece = p[sq] {
                let e = PieceFactory.make(piece)
                e.name = "pc-\(sq)"; e.position = pos(sq)
                if selected == sq { e.position.y += 0.025 }
                if let m = c.lastMove, m.to == sq, selected == nil {   // glide the last move in
                    e.position = pos(m.from); e.move(to: Transform(translation: pos(sq)), relativeTo: piecesRoot, duration: 0.35, timingFunction: .easeInOut)
                }
                piecesRoot.addChild(e)
            }
            if targets.contains(sq) {
                let marker = ModelEntity(mesh: .generateCylinder(height: 0.002, radius: p[sq] == nil ? S * 0.16 : S * 0.45), materials: [p[sq] == nil ? dot : highlight])
                marker.position = pos(sq) + [0, 0.001, 0]
                piecesRoot.addChild(marker)
            }
            if let m = c.lastMove, m.from == sq || m.to == sq {
                let tint = ModelEntity(mesh: .generateBox(width: S * 0.96, height: 0.0008, depth: S * 0.96), materials: [SimpleMaterial(color: UIColor(red: 0.95, green: 0.85, blue: 0.3, alpha: 0.35), isMetallic: false)])
                tint.position = pos(sq) + [0, 0.0005, 0]
                piecesRoot.addChild(tint)
            }
        }
    }

    func tapped(_ e: Entity) {
        var node: Entity? = e
        while let n = node, !(n.name.hasPrefix("sq-") || n.name.hasPrefix("pc-")) { node = n.parent }
        guard let name = node?.name, let sq = Int(name.dropFirst(3)), c.isUserTurn else { return }
        if let from = selected, from != sq {
            let moves = c.position.legalMoves(from: from).filter { $0.to == sq }
            if let m = moves.first(where: { $0.promotion == nil || $0.promotion == .queen }) { c.userMove(m); selected = nil; return }
        }
        if let piece = c.position[sq], piece.side == c.userSide, selected != sq { selected = sq } else { selected = nil }
    }
}

/// Stylised Staunton-like pieces from primitive meshes.
enum PieceFactory {
    static let white = SimpleMaterial(color: UIColor(red: 0.96, green: 0.94, blue: 0.88, alpha: 1), roughness: 0.35, isMetallic: false)
    static let black = SimpleMaterial(color: UIColor(red: 0.12, green: 0.10, blue: 0.09, alpha: 1), roughness: 0.3, isMetallic: false)

    static func make(_ p: Piece) -> Entity {
        let m = p.side == .white ? white : black
        let e = Entity()
        func add(_ mesh: MeshResource, _ y: Float, x: Float = 0, z: Float = 0, rot: simd_quatf? = nil) {
            let me = ModelEntity(mesh: mesh, materials: [m]); me.position = [x, y, z]; if let r = rot { me.orientation = r }; e.addChild(me)
        }
        add(.generateCylinder(height: 0.008, radius: 0.024), 0.004)
        add(.generateCylinder(height: 0.006, radius: 0.019), 0.011)
        var h: Float = 0.05
        switch p.kind {
        case .pawn:
            add(.generateCone(height: 0.026, radius: 0.014), 0.026); add(.generateSphere(radius: 0.012), 0.043); h = 0.056
        case .rook:
            add(.generateCylinder(height: 0.034, radius: 0.015), 0.031); add(.generateCylinder(height: 0.010, radius: 0.019), 0.052)
            for i in 0..<4 { let a = Float(i) * .pi / 2; add(.generateBox(size: 0.008), 0.061, x: cos(a) * 0.013, z: sin(a) * 0.013) }; h = 0.066
        case .knight:
            add(.generateCylinder(height: 0.026, radius: 0.015), 0.027)
            let face: Float = p.side == .white ? -1 : 1   // knights look toward the opponent
            add(.generateBox(width: 0.016, height: 0.036, depth: 0.026, cornerRadius: 0.006), 0.055, z: 0.002 * face, rot: simd_quatf(angle: 0.35 * face, axis: [1, 0, 0]))
            add(.generateBox(width: 0.014, height: 0.014, depth: 0.026, cornerRadius: 0.005), 0.064, z: 0.012 * face)
            add(.generateCone(height: 0.010, radius: 0.004), 0.078, x: 0.004, z: -0.004 * face); add(.generateCone(height: 0.010, radius: 0.004), 0.078, x: -0.004, z: -0.004 * face); h = 0.082
        case .bishop:
            add(.generateCone(height: 0.040, radius: 0.015), 0.034); add(.generateSphere(radius: 0.011), 0.058); add(.generateSphere(radius: 0.004), 0.071); h = 0.075
        case .queen:
            add(.generateCone(height: 0.050, radius: 0.017), 0.039); add(.generateCylinder(height: 0.006, radius: 0.015), 0.066)
            for i in 0..<8 { let a = Float(i) * .pi / 4; add(.generateSphere(radius: 0.0035), 0.071, x: cos(a) * 0.012, z: sin(a) * 0.012) }
            add(.generateSphere(radius: 0.006), 0.075); h = 0.082
        case .king:
            add(.generateCone(height: 0.054, radius: 0.017), 0.041); add(.generateCylinder(height: 0.008, radius: 0.016), 0.070)
            add(.generateBox(width: 0.006, height: 0.022, depth: 0.006), 0.085); add(.generateBox(width: 0.016, height: 0.006, depth: 0.006), 0.087); h = 0.097
        }
        e.components.set(InputTargetComponent()); e.components.set(HoverEffectComponent())
        e.components.set(CollisionComponent(shapes: [.generateBox(size: [0.04, h, 0.04]).offsetBy(translation: [0, h / 2, 0])]))
        return e
    }
}
#endif
