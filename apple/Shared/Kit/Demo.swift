// Launch argument for screenshots and App Review: `-demo <screen>` opens that screen directly
// (TV: game, puzzle, daily, replay, progress · Watch: daily, quick, stats · Vision: board3d).
import Foundation
public enum Demo {
    public static let screen: String? = {
        let a = ProcessInfo.processInfo.arguments
        guard let i = a.firstIndex(of: "-demo"), i + 1 < a.count else { return nil }
        return a[i + 1]
    }()
}
