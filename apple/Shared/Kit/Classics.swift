// Classic games for replays (game scores of historical games are public facts). Data: Resources/classics.json.
import Foundation

public struct ClassicGame: Codable, Identifiable, Hashable, Sendable {
    public let id: String, title: String, white: String, black: String, year: Int, result: String?, about: String, pgn: String
}
public enum Classics {
    public static let all: [ClassicGame] = {
        guard let u = Bundle.main.url(forResource: "classics", withExtension: "json"), let d = try? Data(contentsOf: u) else { return [] }
        return (try? JSONDecoder().decode([ClassicGame].self, from: d)) ?? []
    }()
}
