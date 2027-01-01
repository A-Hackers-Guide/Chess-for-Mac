# Chess: App Store edition

One **free** universal purchase for iPhone, iPad, Mac, Apple TV, Apple Watch and Apple Vision Pro, built from `apple/project.yml` (XcodeGen). The GitHub/sideload editions (`build.sh`, `build-ios.sh`) still build as before.

- Bundle ID: `com.ahackersguide.chess` (iOS, iPadOS, macOS, tvOS, visionOS: universal purchase). Watch app: `com.ahackersguide.chess.watchkitapp`. Widgets: `com.ahackersguide.chess.widgets` and `com.ahackersguide.chess.watchkitapp.widgets`.
- Team: `356BJ4JVMN`. Version 2.0.0; build numbers are the upload date and time (see the checklist).
- App Group: `group.com.ahackersguide.chess`. iCloud key-value store: `$(TeamIdentifierPrefix)com.ahackersguide.chess`.
- No account, no ads, no in-app purchases, no tracking, no servers.

## ASC CHECKLIST (app 6854430636, "Chess Coach: Puzzles & Play")

Everything needed in App Store Connect. **Don't press Add for Review / Submit until the user says so.**

- **Builds** (version 2.0.0; archived and checked in `build/archives`, **not uploaded yet**; upload with `tools/upload.sh`, which reuses these archives): iOS + Watch: `202612310601` (signed) · macOS, tvOS, visionOS: `202701010051` (unsigned: Xcode had no account that night, so run `tools/upload.sh mac tv vision` after signing in; it archives and signs them afresh)
- **Screenshots** (`store/screenshots/`, opaque PNG):
  - iPhone 6.9" 1320×2868: `iphone/01-home` `02-daily` `03-play` `04-learn` `05-awards` `06-recap`
  - iPad 13" 2064×2752: `ipad/01-home` `02-play` `03-daily` `05-awards`
  - Mac 2880×1800: `mac/01-home` `02-play` `03-daily` `04-learn` `05-awards`
  - Apple TV 3840×2160: `tv/01-home` `02-game` `03-daily` `04-replay` `05-progress`
  - Apple Watch Ultra 422×514: `watch/01-home` `02-daily` `03-stats`
  - Vision Pro 3840×2160: `vision/01-home` (one shot is enough; more need the visionOS simulator runtime, which was removed from this Mac)
- **Category:** Games › Board; secondary Education. **Price:** Free, no in-app purchases.
- **Copyright:** © 2026 A Hacker's Guide
- **Age rating:** every question None / No → 4+. If asked about AI-generated content: Yes (optional AI players, off by default, user's own key). Details below.
- **App Privacy:** Data Not Collected. Privacy URL https://a-hackers-guide.github.io/apps/chess/privacy.html
- **Support URL:** https://a-hackers-guide.github.io/apps/chess/ · **Marketing URL:** same
- **Export compliance:** no non-exempt encryption (`ITSAppUsesNonExemptEncryption = NO` in every Info.plist).
- **Game Center:** on for iOS, macOS, tvOS, visionOS; 4 leaderboards and 45 achievements (`store/gamecenter-achievements.csv`). Every build has the Game Center entitlement (checked by `tools/upload.sh`).
- **Review notes:** the "Review notes" section below.
- **Contact / demo:** no sign-in or demo account needed; every feature works offline without an account. Reviewer contact is already saved in App Store Connect.

## What each device gets

| Device | App | Highlights |
|---|---|---|
| iPhone, iPad | WebKit app (full feature set) + native services | Bots and coaches, Game Recap, puzzles, Puzzle Sprint and Duel, lessons, openings explorer, training plan, daily challenges, trainers, achievements, SharePlay games, Game Center, iCloud sync, widgets (Home and Lock Screen), Siri and Shortcuts, quick actions, VoiceOver board |
| Mac | WebKit app (AppKit, sandboxed) | Everything above except widgets, plus screen recording, the audience window and keyboard play |
| Apple Vision Pro | WebKit app in a window + **3D board volume** | Play coaches on a 3D board with look-and-pinch; an ornament opens the 3D board, the daily puzzle and Game Center |
| Apple TV | Native SwiftUI | Play 11 coaches or the engine at 600–3000 with the Siri Remote, the daily puzzle, rated puzzles (4,600 puzzles), replays of 12 classic games, your TV games and your last synced game, a progress dashboard and Game Center |
| Apple Watch | Native SwiftUI | Daily puzzle, quick 1–2 move puzzles (1,560), streak and stats, complications (circular, rectangular, inline, corner) |

Apple TV and Apple Watch have no WebKit, so they use the native **Chess Core** engine and rules library (`apple/Shared/ChessCore`).

## What the store build leaves out (and why)

| Sideload (GitHub) edition | App Store edition | Guideline |
|---|---|---|
| Updates itself (Mac app swap, iPhone web-content updates) | Compiled out (`#if !STORE`): updates come only from the App Store | 2.5.2, 2.4.5(vii) |
| "Install the latest app" via SideHub, AltStore or SideStore; AltStore source | Compiled out; no other-store links or URL-scheme queries | 2.3.10, 3.2.2 |
| Embedded, ad-blocked chess.com and ChessKid windows, auto-review and bot-game sync that read those pages | Compiled out (Mac and iOS), with no entry points in the web UI | 5.2.2, 4.0, fair play |
| `fetch` proxy to api.chess.com | Removed. One narrow command, `publicGames`, reads only `/pub/player/<username>/games/archives` and the monthly archives (finished games), one request at a time | 5.2.2 |
| Player-style bots that imitate real people from their public games | Hidden | 5.1, 5.2 |
| Add-on UCI engine programs (Mac) | Compiled out; the built-in engine only | 2.4.5(iv), sandbox |
| Stockfish 19 (GPLv3) and GPL / BY-SA piece sets | Left out by default (see Licensing) | GPL vs App Store terms |
| Not sandboxed (Mac) | App Sandbox: network client, user-selected files, Movies, microphone | 2.4.5(i) |

**Fair play.** The store build has no way to look at a live game on another site. Imported games are finished games from the public archive. Engine help, hints and evaluation are off in SharePlay games.

**Renamed.** These look-alikes of another site's product names are now original names in every edition: Puzzle Rush → **Puzzle Sprint**, Puzzle Battle → **Puzzle Duel**, Game Review → **Game Recap**. Bot and coach characters are original. Internal ids stayed the same, so existing progress carries over.

## Licensing (Stockfish is GPLv3)

Full research with sources: [store/LICENSING.md](store/LICENSING.md). It is not legal advice.

- **The risk.** The FSF's view is that Apple's Usage Rules add restrictions that GPLv3 §10 forbids, so only a copyright holder can put GPL code on the App Store (GNU Go 2010, VLC 2011). The app's own code is fine: you hold the copyright. The question is third-party code: Stockfish, and the Classic (cburnett, GPLv2+), Merida (GPLv2+), MPChess (GPLv3+) and Shapes (CC BY-SA) piece sets. In practice Stockfish apps do ship on the App Store, including Lichess's GPL app and SmallFish, which the Stockfish site links to. No objection from the Stockfish team is on record. Their only lawsuit, against ChessBase, was about hidden source code and missing notices.
- **Options:**
  1. **Keep the app open source, ship Stockfish, publish the matching source for every build, and accept the leftover risk.** Build with `STORE_GPL` (add it to `SWIFT_ACTIVE_COMPILATION_CONDITIONS`, or `STORE_GPL=1 ./build-ios.sh store`). Risk: low in practice, not zero in principle. A copyright holder could send Apple a takedown notice.
  2. **A permissively licensed engine for the store build.** The strongest verified MIT/Apache engines are Caissa (MIT, about 3630 CCRL; check its network file's licence), Arasan (MIT including its networks, about 3580) and Renegade (MIT). Viridithas is AGPL and Rustic is GPL, so neither works. This needs a WASM or native build of the chosen engine.
  3. **The app's own Chess Core engine** (original Swift code, which you own). It is weaker than Stockfish but plenty for bots, coaches, hints, puzzles and game recaps at club level.
  4. **Ask the Stockfish authors** for an exception. It isn't realistic: there are hundreds of copyright holders.
  5. **Ask Apple.** App Review doesn't rule on third-party licences. A complaint goes to Apple's legal process between the two parties.
- **Safe default, chosen for the store build: option 3.** Chess Core replaces Stockfish (`window.__engine = 'core'`), and the GPL and BY-SA piece sets are hidden and left out of the bundle (`window.__gplFree`). Chessnut (Apache-2.0) is the default piece set, with Fantasy, Spatial, Celtic (MIT), Rhos (CC0) and the CC BY sets as options. The store build therefore contains no third-party GPL code.
- **Decision for you:** keep this default, switch to option 1 (`STORE_GPL`), or plan option 2 later for stronger analysis. The GitHub edition keeps Stockfish either way.
- **Attribution** (Settings › About & privacy): chess.js © Jeff Hlywa (BSD-2-Clause); Chessnut pieces © Alexis Luengas (Apache-2.0); Fantasy, Spatial and Celtic pieces © Maurizio Monge (MIT); Rhos pieces by RhosGFX (CC0); Kiwen Suwi, Totoy and Papercut pieces (CC BY 4.0, by their authors); puzzles from the Lichess puzzle database (CC0).

## Listing

- **Name** (must be unique on the store, 30 characters max): **Chess Coach: Puzzles & Play**. Backups: *Knight School Chess*, *Checkmate Academy*. On the device it shows as **Chess**.
- **Subtitle** (30): *Learn, play bots, solve daily*
- **Category:** Games › Board. Secondary: Education.
- **Price:** Free. No in-app purchases.
- **Promotional text** (170): *New: Apple TV and Apple Watch apps, a 3D board on Vision Pro, SharePlay games with friends, daily challenges, widgets and Game Center.*
- **Description:**

  > A friendly chess trainer that works offline, with no ads and no account.
  >
  > PLAY: bots rated 50 to 3600 plus a full-strength engine, 60+ original coach characters who react, chat and teach as you play, "Match me" rating, ladder mode, odds and blindfold games, Pass & play, and SharePlay games with a friend on FaceTime.
  >
  > LEARN: Game Recap explains every move of your game, a 7-day training plan built from your weak spots, 500+ lessons, an opening explorer with your own results, endgame drills and checkmate patterns.
  >
  > PUZZLES: thousands of rated puzzles, a daily puzzle that matches on all your devices, Puzzle Sprint against the clock, Puzzle Duel against bots, and puzzles from your own mistakes.
  >
  > EVERY DAY: three daily challenges, streaks, 45 achievements and Game Center leaderboards.
  >
  > EVERYWHERE: progress syncs through your iCloud. iPhone and iPad widgets. Apple Watch daily puzzle and complications. A big-screen board on Apple TV played with the Siri Remote. A 3D board you play with your eyes and hands on Apple Vision Pro. Siri: "Solve the daily puzzle in Chess".
  >
  > ACCESSIBLE: VoiceOver reads the board and announces moves, you can type moves like "Nf3", and there's a high-contrast board, reduced motion and adjustable text size.
  >
  > Optional: import your finished games by public username, and play text-only AI opponents with your own API key (stored in your Keychain; the app asks before sending moves).

- **Keywords** (100): `chess,puzzles,tactics,trainer,coach,openings,endgame,daily puzzle,board game,learn chess,strategy`
- **Support URL:** https://a-hackers-guide.github.io/apps/chess/
- **Marketing URL:** https://a-hackers-guide.github.io/apps/chess/ (source code: https://github.com/A-Hackers-Guide/Chess-for-Mac)
- **Privacy policy URL:** https://a-hackers-guide.github.io/apps/chess/privacy.html (also in the app: Settings › About & privacy)
- **Copyright:** © 2026 A Hacker's Guide

Don't put "chess.com", "ChessKid" or other sites' names in the name, subtitle, keywords or screenshots.

- **What's New in 2.0:** *Chess now runs on every Apple device: a big-screen board for Apple TV, daily puzzles and a streak complication on Apple Watch, a 3D board on Vision Pro, widgets, Siri shortcuts, SharePlay games, Game Center and iCloud sync.*

## Other App Store Connect answers

- **Encryption (export compliance):** No non-exempt encryption; the app only uses HTTPS through Apple's system networking. `ITSAppUsesNonExemptEncryption = NO` is set in every target, so uploads skip the question.
- **Content rights:** Yes, the app contains third-party content, and we have the rights: Lichess puzzles (CC0), the 12 classic games are public-domain game scores, piece sets under Apache-2.0, MIT or CC0. Coach characters, art and voices are original.
- **Made for Kids:** No (a general audience app that is fine for kids; Kids Category rules forbid the optional third-party AI links).
- **Accessibility labels** (App Store "Accessibility Nutrition Labels", per device):

  | Label | iPhone / iPad / Mac / Vision | Apple TV | Apple Watch |
  |---|---|---|---|
  | VoiceOver | Yes: the board, pieces and moves are read aloud, moves can be typed | Yes: each square is announced as focus moves; move lists are read as words ("Knight takes f3, check") | Yes: board summary, and the Moves list picks a move by name |
  | Voice Control | Yes: every control has a name | Not applicable | Not claimed |
  | Larger Text | Yes (text size setting) | System sizes | System sizes |
  | Dark Interface | Yes | Yes (dark only) | Yes |
  | Differentiate Without Color Alone | Yes: move targets are dots and rings, check has a glow | Yes | Yes |
  | Sufficient Contrast | Yes: high-contrast board option | Default board | Default board |
  | Reduced Motion | Yes | Not claimed | Not claimed |
  | Captions / Audio Descriptions | Not applicable (no video) | Not applicable | Not applicable |

  Only claim a label after trying the common tasks (play a move, solve the daily puzzle, open settings) with that feature on.

## Age rating answers

All "None" or "No": no violence, no mature themes, no gambling, no contests with prizes, no unrestricted web access (links open only the app's own support, privacy and source pages), no user-generated content shared with others, no messaging (SharePlay sends chess moves only), no ads. Result: **4+**.

If the questionnaire asks about AI-generated content or chatbots, answer **Yes** for the optional AI players. They're off by default, need the user's own API key, and only comment on chess moves. Use whatever rating that produces.

## App Privacy ("nutrition label")

**Data Not Collected.** The developer collects nothing and runs no servers.
- Progress stays on the device and syncs through the user's own iCloud (key-value storage), which Apple doesn't count as collection by the developer.
- Game Center is Apple's service.
- Optional features send data only where the user points them, and none of it reaches the developer: AI players go to the provider whose key the user enters; "Import games by username" calls the public chess API with the username the user types.
- Privacy manifest: `store/PrivacyInfo.xcprivacy` (no tracking, no collected data types; required-reason APIs: file timestamps C617.1, UserDefaults CA92.1 + 1C8F.1).

## Game Center (create these in App Store Connect › Game Center)

Leaderboards (best score, high to low):

| ID | Name |
|---|---|
| `chess.leaderboard.puzzle` | Puzzle rating |
| `chess.leaderboard.bot` | Bot rating |
| `chess.leaderboard.sprint` | Puzzle Sprint best |
| `chess.leaderboard.streak` | Daily puzzle streak |

Achievements: `chess.ach.<id>` for every badge id in `web/js/achievements.js`, with `-` replaced by `_` (for example `chess.ach.first_win`, `chess.ach.daily7`). The full list is in [store/gamecenter-achievements.csv](store/gamecenter-achievements.csv), made by `python3 tools/gc-achievements.py`.

## Screenshots

Made with `apple/store-shots.sh <iphone|ipad|tv|watch|vision|mac>` (one platform per run): it launches the app with
`-demoData` (sample progress: 12-day streak, ratings, four games, finished lessons, earned badges; only with that launch argument)
and `-demo <screen>`, sets the status bar to 9:41 / full battery / full signal, and saves to `store/screenshots/<platform>/`.

The final list is in the ASC CHECKLIST at the top. All files are opaque PNGs (App Store Connect rejects an alpha channel).
On the Mac, `-demoData` uses a throwaway store, so screenshots never show or change the user's own progress.

No other sites' names appear on any screen.

## Review readiness (checked)

- **Offline:** everything but game import works with no network. Import says "You're offline. Connect to the internet to import games; everything else works offline." A slow or failing service gets its own plain message, never a raw error.
- **Empty states:** no games yet, no public games for a username, no mistakes to review, and no badges each show a short line and a next step.
- **Text size:** Settings › Look › Text size goes up to Largest (2×), and Auto follows the system size up to 2×. At 1.5× and above, stat rows become two columns and cards one, buttons wrap, and tab bars show icons only (still labelled for VoiceOver). Every main screen was checked at 2× on a 375-pt-wide screen with no clipped or overflowing text.
- **VoiceOver:** every button has a name. On TV and Watch the board reads out its pieces ("White: king g1, rook e2…") and moves by name ("Knight from b takes d7, check").
- **Dark mode:** the app is dark by default, and light themes are in Settings › Look.
- **Fair play:** the App Store build has no way to watch, follow or analyse a game in progress on another site. Its only network call for games is the public, read-only archive of *finished* games, and `strings` on the store binaries finds only `api.chess.com/pub/player/`. It calls no "ongoing games" or "to-move" endpoints and has no site windows or browser. During a SharePlay game between two people the engine, hints and evaluation bar are off ("Fair play: no engine help during a SharePlay game"); they return after the game ends.

## Tests

- `apple/Tests/run-core-tests.sh`: engine and rules (119 checks, including perft counts).
- `apple/Tests/run-kit-tests.sh`: move validation (pins, castling through check, en passant, promotion, mate and stalemate), PGN import (empty, garbage, illegal moves, Windows line endings, byte-order mark, NAGs, nested variations, multi-game files), puzzle solving and scoring (alternative mates accepted, wrong moves rejected, rating changes and limits), and every bundled puzzle solving by its own answer (75 checks).

## Review notes (paste into App Store Connect)

> Chess works fully offline with no account. The engine is our own ("Chess Core").
>
> - Apple TV: play a coach with the Siri Remote: swipe to move the focus, click to pick up a piece, click a square to move. Menu cancels a selection.
> - Apple Watch: open Daily puzzle, tap a piece, then tap a square (or use "Moves" to pick from a list).
> - Vision Pro: tap "3D Board" in the ornament under the window, look at a piece and pinch, then pinch a square.
> - SharePlay: start a FaceTime call between two devices, then Play › Play a friend (SharePlay).
> - "Import games by username" reads finished games from the public chess API for a username the user types. It is read-only and not affiliated with any chess site. There's no way to look at or analyse a live game on another site.
> - AI opponents are optional and off by default. They need the user's own API key, kept in the Keychain, and the app asks for consent before sending moves to the chosen provider.
> - Fair play: there is no way to view or analyse a game in progress on another site; engine help is off during SharePlay games between people.
> - Puzzles come from the Lichess puzzle database (CC0). Piece art is Apache-2.0, MIT or CC0 (credits in Settings › About & privacy).

## What only you can do

1. Team **356BJ4JVMN** is now in Xcode with an Apple Development certificate. Before archiving, choose it under Signing & Capabilities for each target (it is already the `DEVELOPMENT_TEAM` in `apple/project.yml`) and let Xcode create the profiles.
2. In the developer portal: register the bundle IDs above, the App Group, iCloud (key-value storage), Game Center and Group Activities. Xcode's automatic signing does most of this once the team is signed in.
3. In App Store Connect: accept the agreements, create the app record (iOS, macOS, tvOS and visionOS on one record for universal purchase), fill in the listing above, create the Game Center leaderboards and achievements, and set `ChessAppStoreID` in the Info.plists once the app has an id.
4. Upload the screenshots in `store/screenshots/` (listed under Screenshots below).
5. Upload the builds: `tools/upload.sh --check` (checks only), then `tools/upload.sh` archives and uploads iOS (with the Watch app and widgets inside), macOS, tvOS and visionOS one after another, signed automatically with team 356BJ4JVMN. Builds are numbered by date and time (for example 202612301530), version 2.0.0. Archives are deleted after each upload succeeds. Then pick the builds in App Store Connect and submit for review.

## Risks found

- **Name:** "Chess" alone is taken on the store; pick a unique listing name (above).
- **Public chess API terms:** the import identifies itself, makes one request at a time and reads only public, finished games. A reviewer may still ask about it. If they do, remove the import from the store build (`publicGames` in `apple/Shared/Bridge/Bridge.swift` and the import button).
- **AI players:** third-party AI with the user's own key. Consent and Keychain storage are in place, and 5.1.2(i) is covered by the consent prompt.
- **Mac screen recording** uses ScreenCaptureKit for the app's own windows, which asks for permission. That's expected.
- **Engine strength:** Chess Core is roughly club-to-expert level. Recaps are good but not Stockfish-grade. Option 2 above fixes this if needed.
- **Watch puzzles on small screens:** tapping squares on a 41 mm watch is tight; the "Moves" list is the fallback.
