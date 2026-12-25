# ♞ Chess for Mac

A free, ad-free, offline chess trainer for macOS, in the spirit of the big chess sites. Built with Swift + WKWebView and Stockfish.

## Features
- **Play**: 73 bot levels (50–3600 + Max) with "Match me", ladder mode, 23 **Legends** style bots (Rodent IV personalities), and **player style bots**. A style bot learns any chess.com player's openings and strength from their public games.
- **Coaches**: 64 animated cartoon coaches (adjustable voice spread, optional cartoon voices, or a manual mode that plays your own imported clips through fun filters), each with their own face, voice and teaching style. They react to your moves with about 20 animations, and you can trade emotes with them. You can also **create your own coach** from a photo (the photo only suggests colours and is never saved).
- **Review & analysis**: move classification, Explain, "Second opinion" from several engines, and an engine arena and tournaments.
- **Training**: about 294,000 Lichess puzzles, 220+ lessons, openings, endgames, and a study plan from your own games.
- **Trainers**: ☀️ Daily puzzle with its own streak, 👁 Vision (find or name squares), ♚ Checkmate Patterns (9 classic mates to learn and drill), ♞ Knight Moves routes, 🔮 Guess the Move through 12 classic games, 🙈 blindfold and ⚖️ odds games against bots, and ⚔️ Puzzle Battle races.
- **Liquid Glass** looks (dark and light) with a floating glass tab bar, plus 🔔 reminders for the daily puzzle and your streak (skipped on days you've already played), an app-icon badge, richer haptics (iPhone Taptic Engine, Mac Force Touch trackpad) and iPhone Home Screen quick actions.
- **🤖 Share with AI** (My games): tick what to include (coach prompt, stats, skills and study plan, openings, game list, PGNs, final FENs, your mistakes, last 10/25/50 games, hide your name), then send it as plain text through the share menu: an AI chat app, Messages, Notes, Mail, or Copy / Save .txt.
- **Achievements**: 42 badges for games, ratings, puzzles, streaks and trainers.
- **AI players (optional)**: Claude, OpenAI, Gemini, OpenRouter or local Ollama. They play text-only to keep usage tiny, with a usage cap, commentary, and an illegal-moves mode. Keys are stored in the macOS Keychain.
- **Looks**: 179 boards, 23 piece sets, 14 app themes, accent colours, fonts, and a board choice per game.
- **chess.com / ChessKid**: view and import your finished games and analyse them afterwards.

> Fair play: the app never analyses a live game on chess.com or ChessKid. Analysis is only for finished games.

## Install
Download `Chess.app.zip` from [Releases](../../releases), unzip it and move it to Applications. The app is ad-hoc signed, so the first time, **right-click → Open**.

## iPhone & iPad
Download `Chess.ipa` from [Releases](../../releases) and install it with a sideloading tool such as **SideStore**, **AltStore** or **LiveContainer**. These tools sign the app with your own Apple ID; the IPA itself is unsigned. You get the same app with a phone layout: bottom tabs, a full-width board and haptics. On iOS the built-in Stockfish 19 does all the analysis, because native engines are Mac-only.

**AltStore / SideStore source:** add `https://raw.githubusercontent.com/A-Hackers-Guide/Chess-for-Mac/main/altstore.json` under Sources, and the store keeps Chess updated.

## App Store edition

`./build-ios.sh store` and `./build.sh store` make an App Store edition: no self-updating, no other-store links, no add-on engines, Mac sandboxed. See [store/README.md](store/README.md) and the [privacy policy](PRIVACY.md).

## Updates
Both apps check for updates every time they open (Settings › ⬆️ Updates turns this off).
- **Mac:** the new version downloads by itself. From the Home screen the app restarts into it after a 10-second countdown; anywhere else it installs when you quit.
- **iPhone/iPad:** new features download by themselves (only the files that changed) and load on the next restart. When an update needs a new IPA, **Update app** opens **SideHub** to install it; without SideHub it adds the Chess source to AltStore or SideStore, or opens this GitHub page.

## Build from source
```bash
./build.sh              # builds and installs Chess.app
./build-ios.sh          # builds build/ios/Chess.ipa  (./build-ios.sh sim → simulator build)
engines/build-engines.sh   # optional: builds native engines (Stockfish 7–19, Lc0, Maia, …)
```
You need Xcode command-line tools. Engine builds also need git, make and clang.

## License
GPL-3.0. See [CREDITS.md](CREDITS.md) for third-party parts.
