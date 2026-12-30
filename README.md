# ♞ Chess

A free, ad-free, offline chess trainer for **iPhone, iPad, Mac, Apple TV, Apple Watch and Apple Vision Pro**. Built with Swift, SwiftUI and WKWebView, with Stockfish (GitHub edition) or the app's own Chess Core engine (App Store edition).

## Features
- **Play**: 73 bot levels (50–3600 + Max) with "Match me", ladder mode, 23 **Legends** style bots (Rodent IV personalities), and **player style bots**. A style bot learns any chess.com player's openings and strength from their public games.
- **Coaches**: 64 animated cartoon coaches (adjustable voice spread, optional cartoon voices, or a manual mode that plays your own imported clips through fun filters), each with their own face, voice and teaching style. They react to your moves with about 20 animations, and you can trade emotes with them. You can also **create your own coach** from a photo (the photo only suggests colours and is never saved).
- **Game Recap & analysis**: move classification, Explain, "Second opinion" from several engines, and an engine arena and tournaments.
- **Training**: about 294,000 Lichess puzzles, 220+ lessons, openings, endgames, and a study plan from your own games.
- **Trainers**: ☀️ Daily puzzle with its own streak, 👁 Vision (find or name squares), ♚ Checkmate Patterns (9 classic mates to learn and drill), ♞ Knight Moves routes, 🔮 Guess the Move through 12 classic games, 🙈 blindfold and ⚖️ odds games against bots, and ⚔️ Puzzle Duel races.
- **Liquid Glass** looks (dark and light) with a floating glass tab bar, plus 🔔 reminders for the daily puzzle and your streak (skipped on days you've already played), an app-icon badge, richer haptics (iPhone Taptic Engine, Mac Force Touch trackpad) and iPhone Home Screen quick actions.
- **🤖 Share with AI** (My games): tick what to include (coach prompt, stats, skills and study plan, openings, game list, PGNs, final FENs, your mistakes, last 10/25/50 games, hide your name), then send it as plain text through the share menu: an AI chat app, Messages, Notes, Mail, or Copy / Save .txt.
- **Achievements**: 45 badges for games, ratings, puzzles, streaks, trainers and daily challenges, plus Game Center achievements and leaderboards in the App Store edition.
- **🎯 Daily challenges**: three small goals a day, chosen for your level, with progress rings, a perfect-day streak and badges.
- **🗓 Training plan**: a 7-day plan built from your weak spots, with 2–4 tasks a day that open the right screen.
- **📖 Opening explorer**: search by name, ECO code or moves, a folding move tree, and your own win/draw/loss results for each move.
- **👥 Play a friend**: Pass & play on one device, or SharePlay over FaceTime (App Store edition). No engine help in friend games.
- **♿ Accessibility**: VoiceOver reads the board and announces moves, typed moves ("Nf3", "O-O"), keyboard play, a high-contrast board, visible focus rings and reduced motion.
- **AI players (optional)**: Claude, OpenAI, Gemini, OpenRouter or local Ollama. They play text-only to keep usage tiny, with a usage cap, commentary, and an illegal-moves mode. Keys are stored in the macOS Keychain.
- **Looks**: 179 boards, 23 piece sets, 14 app themes, accent colours, fonts, and a board choice per game.
- **chess.com / ChessKid**: view and import your finished games and analyse them afterwards.

> Fair play: the app never analyses a live game on chess.com or ChessKid. Analysis is only for finished games.

## On every Apple device (App Store edition)
- **iPhone & iPad:** the full app plus **widgets** (daily puzzle board, streak, Lock Screen), **Siri & Shortcuts** ("Solve the daily puzzle in Chess", "Check my Chess streak"), **SharePlay** games with a friend on FaceTime, **Game Center** leaderboards and achievements, and **iCloud sync** of your progress.
- **Mac:** the full app, sandboxed, with Game Center, iCloud and SharePlay.
- **Apple Vision Pro:** the app in a window plus a **3D board** in a volume: look at a piece, pinch, and pinch a square.
- **Apple TV:** a native big-screen app. Play 11 coaches or the engine (600–3000) with the Siri Remote, solve the daily and rated puzzles, and replay classic games, your TV games or your last game from your other devices.
- **Apple Watch:** the daily puzzle, quick 1–2 move puzzles, your streak and stats, and complications.
- The **daily puzzle** is the same on every device, and solving it anywhere counts for your streak everywhere.

Build it with Xcode from `apple/project.yml` (see [STORE.md](STORE.md)): `cd apple && xcodegen`, then open `Chess.xcodeproj`. `apple/build-sims.sh` builds every platform for the simulators.

## Install
Download `Chess.app.zip` from [Releases](../../releases), unzip it and move it to Applications. The app is ad-hoc signed, so the first time, **right-click → Open**.

## iPhone & iPad
Download `Chess.ipa` from [Releases](../../releases) and install it with a sideloading tool such as **SideStore**, **AltStore** or **LiveContainer**. These tools sign the app with your own Apple ID; the IPA itself is unsigned. You get the same app with a phone layout: bottom tabs, a full-width board and haptics. On iOS the built-in Stockfish 19 does all the analysis, because native engines are Mac-only.

**AltStore / SideStore source:** add `https://raw.githubusercontent.com/A-Hackers-Guide/Chess-for-Mac/main/altstore.json` under Sources, and the store keeps Chess updated.

## App Store edition

The real App Store build is the Xcode project in `apple/` (all six platforms). `./build-ios.sh store` and `./build.sh store` still make quick store-mode builds of the iPhone and Mac apps with the same switches: no self-updating, no other-store links, no chess.com windows or API proxy, no add-on engines, Mac sandboxed, and the Chess Core engine instead of Stockfish (`STORE_GPL=1` keeps Stockfish). See [STORE.md](STORE.md), [store/README.md](store/README.md) and the [privacy policy](PRIVACY.md).

## Updates
Both apps check for updates every time they open (Settings › ⬆️ Updates turns this off).
- **Mac:** the new version downloads by itself. From the Home screen the app restarts into it after a 10-second countdown; anywhere else it installs when you quit.
- **iPhone/iPad:** new features download by themselves (only the files that changed) and load on the next restart. When an update needs a new IPA, **Update app** opens **SideHub** to install it; without SideHub it adds the Chess source to AltStore or SideStore, or opens this GitHub page.

## Build from source
```bash
./build.sh              # builds and installs Chess.app
./build-ios.sh          # builds build/ios/Chess.ipa  (./build-ios.sh sim → simulator build)
engines/build-engines.sh   # optional: builds native engines (Stockfish 7–19, Lc0, Maia, …)
cd apple && xcodegen    # App Store project for all six platforms → apple/Chess.xcodeproj
apple/Tests/run-core-tests.sh   # Chess Core engine tests (perft, SAN, PGN, UCI)
```
You need Xcode (27 or later for the App Store project; command-line tools for the scripts). Engine builds also need git, make and clang. Data for the native apps comes from `python3 tools/gen-apple-data.py`, and icons from `python3 apple/tools/make-assets.py`.

## Layout
- `web/`: the app UI (vanilla JS), shared by Mac, iPhone, iPad and Vision Pro.
- `native/main.swift`: Mac shell. `native-ios/Shell.swift`: iPhone/iPad/Vision shell, plus `native-ios/main.swift`, the sideload entry point.
- `apple/Shared/ChessCore`: the Chess Core engine and rules (Swift, original code). `apple/Shared/Kit`: board view, puzzles, coaches and shared progress. `apple/Shared/Bridge` and `apple/Shared/Services`: the web ↔ native bridge, iCloud, Game Center, SharePlay and Siri.
- `apple/TV`, `apple/Watch`, `apple/Vision`, `apple/Widgets`, `apple/iOS`, `apple/Mac`: per-platform code and assets.

## License
GPL-3.0. See [CREDITS.md](CREDITS.md) for third-party parts. The App Store edition leaves out third-party GPL code by default; see [STORE.md](STORE.md) and [store/LICENSING.md](store/LICENSING.md).
