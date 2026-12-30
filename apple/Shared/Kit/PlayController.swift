// Playing a game against the built-in engine or a coach bot (Apple TV and the Vision Pro 3D board).
import Foundation
import SwiftUI

/// Original coach characters (the same cast as the web app's "Play vs Coach"), each with a strength and some chatter.
public struct Coach: Identifiable, Hashable, Sendable {
    public let id: String, name: String, emoji: String, elo: Int, level: String, style: String
    public let color: Color
    public let hello: [String], good: [String], oops: [String], win: [String], lose: [String]
    public static func == (a: Coach, b: Coach) -> Bool { a.id == b.id }
    public func hash(into h: inout Hasher) { h.combine(id) }

    public static let all: [Coach] = [
        Coach(id: "pip", name: "Pip", emoji: "🐣", elo: 400, level: "First steps", style: "Super friendly. Explains how the pieces move and cheers every capture.", color: .green,
              hello: ["Hi! Let's have fun. Knights jump, remember!", "Ready? I'll go slow."], good: ["Ooh, nice capture!", "You spotted that!"], oops: ["Hmm, is that piece safe?", "Wait, can I take that?"], win: ["Yay, that was fun! Again?"], lose: ["You won! High five!"]),
        Coach(id: "rosa", name: "Grandma Rosa", emoji: "👵", elo: 550, level: "First steps", style: "Warm and slow. Protect your king like a grandchild.", color: .pink,
              hello: ["Come, sit. Tea and chess, dear?"], good: ["Clever little thing!", "Oh, very good."], oops: ["Mind your king, sweetheart."], win: ["Checkmate, dear. Shall we try again?"], lose: ["Well done! You've grown so much."]),
        Coach(id: "kai", name: "Kai", emoji: "🛹", elo: 800, level: "Beginner", style: "Plays fast and attacks early. Learn to punish it.", color: .orange,
              hello: ["Yo! Let's go fast."], good: ["Okay okay, that was slick."], oops: ["Whoa, wide open there."], win: ["Gotcha! Rematch?"], lose: ["Respect. You got me."]),
        Coach(id: "priya", name: "Priya", emoji: "🌿", elo: 950, level: "Improving", style: "Calm and clear. Check every capture before you move.", color: .teal,
              hello: ["Let's play carefully. Checks, captures, threats."], good: ["Good habit, you checked that."], oops: ["Count the attackers on that square."], win: ["That's the game. Let's look at what happened."], lose: ["Lovely technique. Well played."]),
        Coach(id: "sam", name: "Sam", emoji: "🎒", elo: 1100, level: "Improving", style: "Your study buddy. Talks through plans and loves tactics.", color: .blue,
              hello: ["Plan time! Develop, castle, then attack?"], good: ["Ha, I missed that!", "Nice tactic."], oops: ["Was that part of the plan?"], win: ["GG! Want to try again?"], lose: ["GG, you outplayed me."]),
        Coach(id: "bjorn", name: "Bjorn", emoji: "🪓", elo: 1250, level: "Club", style: "Big laugh. Pawn storms and king attacks.", color: .brown,
              hello: ["Ha! Let us storm the castle!"], good: ["Strong move, friend!"], oops: ["Your king looks cold out there."], win: ["Victory! Another round?"], lose: ["Ho! A worthy opponent!"]),
        Coach(id: "mei", name: "Mei", emoji: "🎋", elo: 1400, level: "Club", style: "Precise and tidy. Small advantages grow.", color: .red,
              hello: ["Let's keep it clean."], good: ["Precise."], oops: ["That square is weak now."], win: ["The small edge was enough."], lose: ["Very tidy. Well done."]),
        Coach(id: "diego", name: "Diego", emoji: "🎭", elo: 1550, level: "Advanced", style: "A showman. Gambits and sacrifices, and when they work.", color: .purple,
              hello: ["Welcome to the show!"], good: ["Bravo!"], oops: ["The crowd gasps..."], win: ["And the curtain falls!"], lose: ["Encore! You stole the show."]),
        Coach(id: "arjun", name: "Arjun", emoji: "🧮", elo: 1800, level: "Advanced", style: "Calculation coach. Count every move of the line.", color: .indigo,
              hello: ["Calculate, then move."], good: ["Correctly calculated."], oops: ["Count it again, one more move."], win: ["The calculation held."], lose: ["Excellent calculation."]),
        Coach(id: "claire", name: "Claire", emoji: "♔", elo: 2000, level: "Expert", style: "Endgame lover. Trades down to test your technique.", color: .cyan,
              hello: ["Let's see your endgame."], good: ["Good technique."], oops: ["That endgame just got harder."], win: ["Technique wins."], lose: ["Beautiful endgame play."]),
        Coach(id: "professor", name: "The Professor", emoji: "🎓", elo: 2400, level: "Master", style: "Strong and quiet. Shows no mercy, explains nothing.", color: .gray,
              hello: ["Begin."], good: ["Hm."], oops: ["Inaccurate."], win: ["As expected."], lose: ["Remarkable. Well played."]),
    ]
}

@MainActor
public final class PlayController: ObservableObject {
    @Published public private(set) var game = Game()
    @Published public private(set) var thinking = false
    @Published public var message = ""
    @Published public private(set) var hintMove: Move?
    @Published public var userSide: Side = .white
    public private(set) var coach: Coach?
    public private(set) var elo = 1200
    private let engine = Engine(hashMB: 8)
    private var token = 0

    public init() {}
    public var position: Position { game.current }
    public var lastMove: Move? { game.moves.last }
    public var isUserTurn: Bool { position.sideToMove == userSide && game.result == .ongoing && !thinking && !resigned }
    public var title: String { coach.map { "\($0.emoji) \($0.name) · \($0.elo)" } ?? "Chess Core · \(elo)" }

    public func start(coach: Coach?, elo: Int = 1200, side: Side? = nil) {
        token += 1; engine.newGame()
        self.coach = coach; self.elo = coach?.elo ?? elo
        userSide = side ?? (Bool.random() ? .white : .black)
        game = Game(); hintMove = nil; thinking = false; resigned = false
        message = coach?.hello.randomElement() ?? "Good luck!"
        if userSide == .black { engineMove() }
    }
    public func userMove(_ m: Move) {
        guard isUserTurn, position.isLegal(m) else { return }
        let captured = position.isCapture(m)
        game.play(m); hintMove = nil
        if captured, let c = coach, Int.random(in: 0..<3) == 0 { message = c.good.randomElement() ?? "" }
        if !finishIfOver() { engineMove() }
    }
    func engineMove() {
        guard game.result == .ongoing else { return }
        thinking = true; token += 1; let t = token
        let pos = position, hist = Array(game.positions.dropLast()), elo = self.elo, eng = engine
        Task.detached(priority: .userInitiated) {
            let think = elo < 1000 ? 600 : elo < 1800 ? 900 : 1400
            let m = eng.bestMove(pos, history: hist, elo: elo, movetimeMs: think, seed: nil)
            try? await Task.sleep(nanoseconds: 350_000_000)     // a short beat so the move doesn't feel instant
            await MainActor.run {
                guard t == self.token, let m else { self.thinking = false; return }
                self.thinking = false
                self.game.play(m)
                if !self.finishIfOver(), let c = self.coach, self.position.inCheck, Int.random(in: 0..<2) == 0 { self.message = c.oops.randomElement() ?? "" }
            }
        }
    }
    @discardableResult func finishIfOver() -> Bool {
        let r = game.result
        guard r != .ongoing else { return false }
        let userWon: Bool? = { switch r { case .whiteWins: return userSide == .white; case .blackWins: return userSide == .black; default: return nil } }()
        message = r.text + ". " + (userWon == true ? (coach?.lose.randomElement() ?? "Well played!") : userWon == false ? (coach?.win.randomElement() ?? "Good game.") : "A draw.")
        return true
    }
    public func undo() {
        token += 1; thinking = false
        game.undo(); if position.sideToMove != userSide, !game.moves.isEmpty { game.undo() }
        if position.sideToMove != userSide { engineMove() }
        hintMove = nil
    }
    public func hint() {
        guard isUserTurn else { return }
        let pos = position, hist = Array(game.positions.dropLast())
        Task.detached { let m = Engine(hashMB: 4).bestMove(pos, history: hist, elo: 2600, movetimeMs: 700, seed: nil); await MainActor.run { self.hintMove = m } }
    }
    public func resign() {
        guard game.result == .ongoing else { return }
        token += 1; thinking = false
        message = "You resigned. " + (coach?.win.randomElement() ?? "Good game.")
        resigned = true
    }
    @Published public private(set) var resigned = false
    public var over: Bool { resigned || game.result != .ongoing }
}
