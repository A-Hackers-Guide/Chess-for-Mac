# App Store edition

> The full App Store build (iPhone, iPad, Mac, Apple TV, Apple Watch, Vision Pro, widgets, Game Center, iCloud, SharePlay) is now the Xcode project in `apple/`. The listing, review notes, licensing decision and checklist are in [STORE.md](../STORE.md). This page covers the quick script builds.

The same app as the GitHub version, built with a `STORE` switch that leaves out what App Review doesn't allow.

| GitHub edition | App Store edition | Why (App Review Guidelines) |
|---|---|---|
| Updates itself (Mac app swap, iPhone web-content updates) | Updates only through the App Store | 2.5.2, 2.4.5(vii) |
| "Install the latest app" via SideHub / AltStore / SideStore | Removed | 2.3.10, 3.2.2 |
| Add-on UCI engine programs (Mac) | Built-in Stockfish only | 2.4.5(iv), sandbox |
| Chess.com / ChessKid windows, bot-game sync, API proxy | Removed; finished games import by public username only | 5.2.2 |
| Stockfish 19 and GPL / BY-SA piece sets | Chess Core engine and permissive piece sets (`STORE_GPL=1` keeps Stockfish) | GPL vs App Store terms |
| Not sandboxed (Mac) | App Sandbox with network, user-chosen files, Movies, microphone | 2.4.5(i) |

Both editions ask before an AI player sends moves to a third-party AI service (5.1.2(i)) and show **Settings › About & privacy**.

## Build

```
./build-ios.sh store      # build/store-ios/Chess.ipa  (iPhone + iPad)
./build-ios.sh storesim   # build/store-ios-sim/Chess.app (try it in the simulator)
./build.sh store          # build/store/Chess.app (Mac, sandboxed)
```

Bundle ID defaults to `com.ahackersguide.chess`. Change it with `STORE_BUNDLE_ID=…`.

## Before submitting (needs your Apple Developer account, $99/year)

1. Enrol in the Apple Developer Program.
2. In App Store Connect create the app with the bundle ID above (one record can hold both iOS and macOS).
3. Make distribution certificates and provisioning profiles for that bundle ID:
   - iOS: save the profile as `store/embedded.mobileprovision`, then
     `IOS_SIGN_ID="Apple Distribution: <name> (<team>)" ./build-ios.sh store`
   - Mac: save the profile as `store/embedded.provisionprofile`, then
     `MAC_SIGN_ID="Apple Distribution: <name> (<team>)" MAC_INSTALLER_ID="3rd Party Mac Developer Installer: <name> (<team>)" ./build.sh store`
4. Upload `build/store-ios/Chess.ipa` and `build/store/Chess.pkg` with the Transporter app.
5. Store listing:
   - Name: something original (no "chess.com" in the name, subtitle, keywords or screenshots).
   - Privacy policy URL: https://github.com/A-Hackers-Guide/Chess-for-Mac/blob/main/PRIVACY.md
   - App Privacy questionnaire: **Data Not Collected**.
   - Age rating: 4+. Category: Games › Board.
   - Review notes: "Works offline with the built-in Stockfish engine (GPLv3; source linked in Settings › About & privacy). Chess.com sync uses chess.com's public API with the username the user types. AI players are optional, use the user's own API key, and ask permission before sending moves."
6. Screenshots: iPhone 6.9", iPad 13", Mac.

## Known gray areas

- Stockfish is GPLv3. Many App Store chess apps ship it; the source link in the app keeps the licence obligations met, but the FSF's view is that the App Store terms conflict with the GPL.
- Mac: "Review my last game" reads the PGN from the chess.com page the user is looking at. Remove it if a reviewer objects (5.2.2).
- Mac: a recordings folder picked outside Movies is only remembered until the app quits (sandbox).
