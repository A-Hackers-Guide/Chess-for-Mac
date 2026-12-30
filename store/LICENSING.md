# Licensing for the App Store edition

> **This is not legal advice.** It is a research summary with sources. For a firm answer, ask a lawyer who knows software licensing.

Researched 30 December 2026. Every claim has a link. Claims I could not check against a primary source are marked **(unverified)**.

---

## Short answer

- Your own code is **not** a problem. You hold all the copyright, so you can publish it on the App Store under any terms you like, whatever the GPL says.
- The real question is the **third-party** copyleft parts in the bundle: **Stockfish 19** (GPLv3) and the **GPL and CC BY-SA piece sets**. The FSF's view is that Apple's App Store terms add restrictions the GPL forbids. Under that view, only the copyright holders can lawfully send those parts through the App Store.
- In practice, many Stockfish apps are on the App Store, including Lichess's own GPL app. I found **no record** of the Stockfish team objecting to one. Their one lawsuit, against ChessBase, was about hidden source code and missing licence notices. It had nothing to do with App Store terms.
- **Recommended safe default for the store build:** your own **Chess Core** engine plus one **MIT-licensed NNUE engine**: **Caissa** (strongest) or **Arasan** (clearest licence, nets included). Use **MIT, Apache-2.0 or CC0 piece sets** (Chessnut, Fantasy, Spatial, Celtic, Rhos), with chess.js (BSD-2) and the Lichess puzzles (CC0). Stockfish and the GPL and CC BY-SA sets stay in the GitHub edition. Section 6 has the details.

---

## 1. The App Store and GPLv3 conflict

### What the FSF says

- **GNU Go, May 2010.** The FSF said an iPhone port of GNU Go on the App Store broke the GPL. Its reason was that the iTunes Store terms put extra legal limits on how people may use and share the software, which GPLv2 §6 forbids. The FSF asked Apple to "come into compliance". Apple removed the app instead.
  https://www.fsf.org/news/2010-05-app-store-compliance
- **Follow-up, 26 May 2010.** The FSF pointed to the "Usage Rules" in the store terms. It argued those rules apply "in addition to" any licence the developer supplies, so a developer's own licence does not cure the problem. It also said its analysis applies to all versions of the GPL and AGPL, so GPLv3 too.
  https://www.fsf.org/blogs/licensing/more-about-the-app-store-gpl-enforcement
- **VLC, 2010–2011.** Rémi Denis-Courmont, a VLC developer and copyright holder, complained to Apple that the App Store build of VLC broke the GPLv2. On the VLC list he relayed the FSF's position that the Usage Rules conflict with the GPL. Apple pulled VLC in early 2011.
  https://mailman.videolan.org/pipermail/vlc-devel/2010-October/076876.html
  https://mailman.videolan.org/pipermail/vlc-devel/2010-November/077027.html
  https://www.engadget.com/2011-01-09-the-gpl-the-app-store-and-you.html
- **How VLC came back.** VLC for iOS 2.0 returned in July 2013, rewritten and dual-licensed under MPL-2.0 and GPLv2+. VideoLAN's press note says the MPLv2 is the licence that applies to App Store distribution. VideoLAN solved the problem by relicensing, not by arguing the terms were compatible.
  https://images.videolan.org/press/ios2out.html
  https://thenextweb.com/news/vlc-for-ios-will-return-to-the-app-store-on-july-19-full-re-write-open-source-licensed-under-mplv2-and-gplv2
- **The GPLv3 text.** §10 says you may not impose "any further restrictions" on the rights the licence grants.
  https://www.gnu.org/licenses/gpl-3.0.html

### What Apple's terms say now

All quotes below are from the Apple Media Services Terms, last updated 14 September 2026 (https://www.apple.com/legal/internet-services/itunes/us/terms.html):

- **Usage Rules.** Your use of apps and other content "must follow" the Usage Rules, and any other use is a material breach. The rules include device and account limits and Family Sharing limits.
- **Default licence.** Every app is governed by Apple's Licensed Application EULA "unless" Apple or the developer provides an overriding custom licence.
- **The Standard EULA** (https://www.apple.com/legal/internet-services/itunes/dev/stdeula/) grants a "nontransferable license" for use on Apple devices you own or control, subject to the Usage Rules. It forbids redistributing or sublicensing the app. It forbids copying, reverse-engineering and modifying the app, except "to the extent" open-source licence terms allow.
- **That exception is narrow.** It relaxes the copying, reverse-engineering and modification limits for open-source parts. It does not say the open-source licence overrides the EULA as a whole, and the rule against redistribution has no such exception. The exception does show that Apple expects open-source components inside apps, but it does not clearly give users every GPL freedom. **My reading, not a court ruling.**

### Does a custom EULA change anything?

Only partly.

- App Store Connect lets you replace Apple's Standard EULA with your own plain-text EULA in chosen countries.
  https://developer.apple.com/help/app-store-connect/manage-app-information/provide-a-custom-license-agreement/
- The Apple Developer Program License Agreement sets minimum terms for any custom EULA (Schedule 1, Exhibit B). Its "Scope of License" says the licence "must be limited to a non-transferable license" for Apple devices the user owns or controls, "as permitted by the Usage Rules".
  https://developer.apple.com/support/terms/apple-developer-program-license-agreement/
- So a custom EULA cannot fully grant GPL freedoms, and the Usage Rules in the Media Services Terms still apply to the user. A custom EULA can say clearly that the open-source parts are under their own licences, which helps on the edges. It does not remove the FSF's objection.

### Why your own code is fine and third-party GPL code is the issue

- **GPL FAQ, "Is the developer of a GPL-covered program bound by the GPL?"** The GPL is a licence from the developer to others, so the developer "is not bound by it".
  https://www.gnu.org/licenses/gpl-faq.en.html#DeveloperViolate
- **GPL FAQ, "ReleaseUnderGPLAndNF".** A copyright holder can release the same code under different non-exclusive licences at different times.
  https://www.gnu.org/licenses/gpl-faq.en.html#ReleaseUnderGPLAndNF
- **What this means for you.** You can ship your GPL-3.0 code through the App Store and keep it GPL on GitHub. The only people who could object are the other copyright holders: the Stockfish authors (`AUTHORS` lists 326 entries, https://github.com/official-stockfish/Stockfish/blob/master/AUTHORS) and the authors of the GPL and BY-SA piece sets.
- **What happens if they object.** The practical risk is not a lawsuit from Apple. It is a copyright claim to Apple, which can lead Apple to remove the app (see §4e).

---

## 2. How the Stockfish project treats App Store apps

- **Their licence and README.** Stockfish is GPLv3. Anyone may redistribute or even sell it, but you "MUST always include the license and the full source code" (or a pointer to it), and changes must also be released under GPLv3. The README says nothing about app stores.
  https://github.com/official-stockfish/Stockfish/blob/master/README.md
- **Their website.** The home page says the engine is "Available on" iOS among other platforms. The download page lists **SmallFish** as the "Recommended iOS App" and links straight to the App Store.
  https://stockfishchess.org/
  https://stockfishchess.org/download/
  So the project points users to a third-party App Store build of Stockfish.
- **FAQ.** https://stockfishchess.org/faq/ served the home page when I fetched it. I found no FAQ text about app stores or permission requests. **(unverified whether an FAQ section on this exists elsewhere in their docs)**
- **The ChessBase case, 2021–2022.**
  - Tord Romstad and Stéphane Nicolet sued ChessBase in the Munich I District Court over Fat Fritz 2 and Houdini 6. Their complaint was that ChessBase hid that Stockfish was the origin, and that customers did not get the GPL text or the corresponding source. They terminated ChessBase's licence under GPLv3.
    https://stockfishchess.org/blog/2021/our-lawsuit-against-chessbase/
  - The settlement was announced on 18 November 2022. ChessBase stopped selling Stockfish-based products for a year, after which its licence would be reinstated. It also named a compliance officer, set up foss.chessbase.com, credited Stockfish, and agreed that nets it offers for Stockfish would be GPL or compatible. The Stockfish team sought no money.
    https://stockfishchess.org/blog/2022/chessbase-stockfish-agreement/
    https://fsfe.org/news/2022/news-20221212-01.html
  - **The case had nothing to do with App Store terms.** It was about source code, licence notices and credit.
- **Any objection to App Store apps?** I found none from the Stockfish project against App Store apps that publish their source.
  - In a 2011 TalkChess thread, Tord Romstad's posts, quoted by another user, are about Apple's own rule against copycat apps. He said renamed exact copies "obviously doesn't harm me" and that all he could do was inform Apple. That concern was copycats, not the GPL.
    https://talkchess.com/viewtopic.php?p=408934
  - I found no takedown or GPL complaint by Stockfish against an App Store app. **(Absence of evidence, so unverified.)**
- **Official Stockfish iOS app.**
  - "Stockfish Chess" (id305558605) has **Tord Romstad** as seller and lists Romstad, Costalba and Kiiski as copyright holders for 2009–2014. The description says the full source is available under the GPL. Its last version is 2.13.0 from 29 October 2014, and it is still listed.
    https://apps.apple.com/app/id305558605
  - That app was the authors shipping their own code, which matters given the copyright-holder point in §1.
  - A Mac App Store version (id801463932, by Daylen Yang) says the source is on stockfishchess.org under GPLv3.
    https://apps.apple.com/us/app/id801463932
    https://github.com/daylen/stockfish-mac (GPL-3.0)

---

## 3. App Store apps that ship Stockfish

| App | Publisher | Source published? | Notes |
|---|---|---|---|
| Lichess (id1662361230) | lichess.org | Yes. https://github.com/lichess-org/mobile is GPL-3.0 and uses the `multistockfish` package | Free, iOS, iPadOS, Mac and visionOS. Release notes mention Stockfish 18 and 19. The listing calls it open source but has no source link. https://apps.apple.com/us/app/lichess/id1662361230 |
| SmallFish (id675049147) | Ted Wong | No source link or GPL mention on the listing | $4.99. "based on the Stockfish chess engine". Recommended on stockfishchess.org/download. https://apps.apple.com/us/app/id675049147 |
| Stockfish Chess (id305558605) | Tord Romstad (author) | Says the source is under the GPL | The original official app, last updated in 2014. |
| Stockfish for Mac (id801463932) | Daylen Yang | Yes, GPLv3 (stockfish-mac) | Mac App Store. |
| Chessbits (id6757203359) | ? | **(unverified)** | Search results describe it as offering Stockfish. https://apps.apple.com/us/app/chessbits/id6757203359 |
| BanksiaGUI (id1534720619) | ? | **(unverified)** | Search results say it bundles open-source engines including Stockfish. The listing gave a 404 when I fetched it. |

**What this shows in practice.** GPL Stockfish apps, with and without source, have sat on the App Store for years. The project itself recommends one, and I found no takedowns. The risk is legal and theoretical, not one that has actually happened.

---

## 4. Options

### (a) Keep Stockfish, publish the matching source for every build, accept the leftover risk

- **What to do:**
  - Keep the app GPL-3.0.
  - Link the exact source of each store build from inside the app and from the listing: a tag per version, including the stockfish.js build and the net.
  - Ship the GPL text in the app.
  - Credit Stockfish and nmrugg/stockfish.js. The stockfish.js README says its engine code is GPLv3 and its non-engine code is MIT (https://github.com/nmrugg/stockfish.js).
- **Pros:** Strongest engine (CCRL 40/15: Stockfish 18 at 3649). No engineering work. You meet every obligation ChessBase was sued over. You are in the same position as Lichess and SmallFish.
- **Cons:** It is still against the FSF's reading. Any one of more than 300 Stockfish contributors could in theory file an App Store claim.
- **Risk: low in practice, moderate in theory.**

### (b) A permissively licensed engine for the store build

I checked every licence below with the GitHub licence API or by reading the LICENSE file. Ratings are from **CCRL 40/15, best versions only, computed 29 Dec 2026** (https://computerchess.org.uk/ccrl/4040/). Some come from CCRL Blitz (https://computerchess.org.uk/ccrl/404/), where marked.

**Truly permissive (MIT, Apache, WTFPL):**

| Engine | Licence (file) | Language | CCRL 40/15 | iOS, watchOS or WASM notes |
|---|---|---|---|---|
| **Caissa** | MIT, © 2021 Michał Witanowski (https://github.com/Witek902/Caissa/blob/master/LICENSE) | C++ | 2.0: **3631** (rank 16) | README lists hand-written ARM NEON plus a scalar fallback. The repo mentions Emscripten. Builds for iOS and macOS look likely; watchOS would need the scalar or NEON path and a small hash. **Check where the net file is hosted and that it is under MIT too.** |
| **Arasan** | MIT, © 1994-2026 Jon Dart (https://github.com/jdart1/arasan-chess/blob/master/LICENSE) | C++ | 25.2: **3584** | The LICENSE says MIT covers the `src`, `book` and `network` directories, so this is the clearest licence for the nets. README lists an `arasanx-64-neon` ARM build, and the repo mentions Emscripten. Check any third-party subfolders (e.g. tablebase code) **(unverified)**. |
| **Renegade** | MIT, © 2022-2026 Krisztián Peőcz (https://github.com/pkrisz99/Renegade/blob/master/LICENSE) | C++ | 1.2.0: **3581** | NEON reference found. Large 17M-parameter net. Net licence **(unverified)**. |
| **Heimdall** | Apache-2.0 (https://github.com/nocturn9x/heimdall) | Nim | 1.5.2: **3568** | Nim compiles to C, so iOS is possible but unusual. **(unverified)** |
| **Starzix** | WTFPL (https://github.com/zzzzz151/Starzix), archived | C++ | 6.0: **3605** | Archived. WTFPL is permissive but informal. |
| **Calvin** | MIT, © 2025 Dan Kelsey (https://github.com/kelseyde/calvin-chess-engine) | Java | 6.1.1: **3521** | Java, so not practical on iOS. |
| **Altair** | MIT (https://github.com/Alex2262/AltairChessEngine) | C++ | 7.0.0: **3505** | **(unverified port)** |
| **Patricia** | MIT, © 2024 Adam Kulju (https://github.com/Adam-Kulju/Patricia) | C++ | 5.1: **3487** | Aggressive style, which could make a fun bot. |
| **akimbo** | MIT, © 2023 Jamie Whiting (https://github.com/jw1912/akimbo) | Rust | 1.0.0: **3473** | Rust targets iOS and WASM. |
| **Willow** | MIT (https://github.com/Adam-Kulju/Willow) | C++ | 4.0: **3443** | |
| **Midnight** | MIT (https://github.com/archishou/MidnightChessEngine) | C++ | 9: **3439** | |
| **Leorik** | MIT, © 2023 Thomas Jahn (https://github.com/lithander/Leorik/blob/master/LICENSE) | C# | 3.2: **3403** | C#, so it needs .NET or NativeAOT for iOS; awkward. |
| **Pedantic** | MIT (https://github.com/JoAnnP38/Pedantic) | C# | 2.1.0: **3357** | C#. |
| **Lynx** | MIT (https://github.com/lynx-chess/Lynx) | C# | 1.11.0: **3317** | C#. |
| **Svart** | MIT (https://github.com/1337crisis/svart) | Rust | 6: **3239** | Rust. |
| **4ku** | MIT, © 2021 kz04px (https://github.com/kz04px/4ku/blob/master/LICENSE) | C++ | 4.0: **3028** | Tiny, hand-crafted evaluation with no net. Easy to build for WASM or watchOS. |
| **Mess** | Apache-2.0 (https://github.com/raklaptudirm/mess) | Go | 0.3.0: 2773 | |
| VICE | MIT (https://github.com/bluefeversoft/vice) | C | not rated | Teaching engine. |

**Checked and NOT permissive.** Don't use these in the store build:

| Engine | Licence | Rating |
|---|---|---|
| Viridithas | **AGPL-3.0** (https://github.com/cosmobobak/viridithas/blob/master/LICENSE) | 3632 |
| Pawnocchio | **GPL-3.0** | 3641 |
| Carp | **GPL-3.0** | 3502 |
| Tofiks | **GPL-3.0** (https://github.com/likeawizard/tofiks) | Blitz 2777 |
| Rustic | **GPL-3.0** (https://codeberg.org/mvanthoor/rustic LICENSE; the GitHub mirror has no LICENSE file) | Blitz about 1800 |
| Reckless | AGPL-3.0 | |
| Integral, Sirius | no licence file on GitHub, so **not usable** | |
| Monty | AGPL-3.0 (official-monty); the older jw1912/monty is MIT | |
| Others | Ethereal, Berserk, Koivisto, Weiss, Obsidian, Alexandria, Clover, PlentyChess, Stormphrax, Smallbrain, Halogen and Stash are all GPL-3.0. Sunfish is GPL-3.0. | |

**"Caissa" naming note.** The strong MIT engine is **Witek902/Caissa**. `Timmoth/Caissa` does not exist on GitHub.

**About the "permissive" ratings.**
- A 3400+ engine is far beyond any human, so for play and hints the user won't notice the gap to Stockfish.
- For deep analysis, Caissa, Arasan and Renegade are within about 50–70 Elo of Stockfish on CCRL 40/15.
- On a phone, a WASM single-thread "lite" build matters more than list ratings.

**Option (b) overall.**
- **Pros:** Removes the GPL question for the engine. Strong options exist. MIT only needs a notice.
- **Cons:** Work to build and test a WASM or native build per platform. You must confirm the licence of each **network file**, because nets are often hosted separately from the code.
- **Risk: very low** once the net licence is confirmed.

### (c) Your own Swift engine, "Chess Core"

- About 2000 Elo class, written for this app, and you own it.
- **Pros:** No third-party licence at all. Runs natively on watchOS and tvOS. Easy to tune into bot levels.
- **Cons:** Weak for serious analysis and hints at the top end.
- **Risk: none.** Good as the always-present fallback and the watchOS engine.

### (d) Ask the Stockfish authors for written permission or an exception

- An exception needs agreement from **all** the copyright holders whose code is in the build. `AUTHORS` has 326 entries (https://github.com/official-stockfish/Stockfish/blob/master/AUTHORS), so a formal exception is not realistic.
- What is realistic is an informal written "no objection to App Store distribution with full source" from the maintainers, via GitHub or their Discord linked from stockfishchess.org.
- That lowers the practical risk but does not legally bind every contributor.
- **Pros:** Free, and goodwill. **Cons:** Not a complete licence; the answer may be slow or none.
- **Risk after doing it:** low.

### (e) Ask Apple (App Review)

- App Review can tell you whether the build passes review (contact: https://developer.apple.com/contact/app-store/).
- It cannot settle the licence question. Guideline 5.2 puts the burden on you: include only content "you created or that you have a license to use". Rights holders file claims through a web form.
  https://developer.apple.com/app-store/review/guidelines/
- Apple's dispute process collects the claimant's contact details and asks the parties to resolve it between themselves. Apple may remove an app on an IP claim.
  https://www.apple.com/legal/intellectual-property/dispute-forms/app-store
  https://www.apple.com/legal/dsa/en/redress-options.html
- So approval from App Review is no defence against a copyright holder's takedown.
- **Risk reduction from asking: minimal.**

---

## 5. Piece sets

Licences are from Lichess's `COPYING.md` (https://github.com/lichess-org/lila/blob/master/COPYING.md) and the upstream repos.

**Same question as Stockfish, so keep them out of the store build:**

| Set | Licence | Why |
|---|---|---|
| **Classic** (cburnett, `web/img/pieces/*.svg`, currently the root and default set) | GPLv2+ | GPL |
| **Merida** | GPLv2+ | GPL |
| **MPChess** | GPLv3+ | GPL |
| **Shapes** (flugsio) | CC BY-SA 4.0 | ShareAlike, plus the clause below |

**The CC 4.0 clause.** Both CC BY 4.0 and CC BY-SA 4.0 contain "No downstream restrictions" (§2(a)(5)(C)). It bars adding terms, or applying "Effective Technological Measures" such as DRM, if that restricts the licensed rights.
https://creativecommons.org/licenses/by/4.0/legalcode.en
So the **CC BY** sets (Kiwen Suwi, Totoy, Papercut) carry a milder form of the same question. My reading is that this is a low risk, since users can still get the SVGs freely from Lichess and your GitHub, but it is not zero. **(Interpretation; unverified by any ruling.)**

**Safe for the store build:**

| Set | Licence | Source |
|---|---|---|
| **Chessnut** | Apache-2.0, © 2015 Alexis Luengas | https://github.com/LexLuengas/chessnut-pieces (`LICENSE.txt`, `COPYRIGHT.txt`; no NOTICE file) |
| **Fantasy, Spatial, Celtic** | MIT, © Maurizio Monge | https://github.com/maurimo/chess-art/blob/main/LICENSE |
| **Rhos** | CC0 1.0, RhosGFX | per COPYING.md |
| Kiwen Suwi, Totoy, Papercut | CC BY 4.0 | Acceptable with attribution, but see the clause above. Second choice. |

**Suggested store default:** **Chessnut**, which is a clean Staunton-like design, or **Spatial**. Classic (cburnett) must not be the default in the store build.

---

## 6. Recommendation and attribution

### Recommended safe default (store build)

1. **Engine:**
   - **Chess Core** for bots, watchOS and tvOS.
   - **One MIT NNUE engine** for analysis and hints:
     - **Caissa** (3631), if its net file is confirmed MIT.
     - Otherwise **Arasan** (3584), whose LICENSE explicitly covers the nets.
   - Keep **Stockfish in the GitHub edition only**. That build has no App Store terms, so there is no conflict.
2. **Pieces:** Chessnut (default), Fantasy, Spatial, Celtic and Rhos. CC BY sets are optional extras. Leave out Classic, Merida, MPChess and Shapes.
3. **Keep:** chess.js (BSD-2) and the Lichess puzzles (CC0, "released under the Creative Commons CC0 license", https://database.lichess.org/).
4. **Your code:** stays GPL-3.0 on GitHub. Shipping it through the store is your right as the copyright holder. Optionally add a one-line note that the store binary is distributed by the copyright holder.
5. **If you prefer option (a):** ship Stockfish with an in-app link to the exact source tag of each build and the full GPL text. Optionally do (d) first. The practical risk is low, but it stays a known gray area.

### Attribution text (Settings › About & privacy › Licences)

Put the full licence texts (MIT, Apache-2.0, BSD-2-Clause) in the app bundle, not just links. MIT, BSD and Apache all require the notice to go "in all copies".

```
Chess engine: Caissa
Copyright (c) 2021 Michał Witanowski — MIT License
https://github.com/Witek902/Caissa
[full MIT licence text]

(or, if Arasan is used instead)
Chess engine: Arasan
Copyright 1994-2026 by Jon Dart — MIT License
https://github.com/jdart1/arasan-chess
[full MIT licence text]

chess.js
Copyright (c) 2025, Jeff Hlywa (jhlywa@gmail.com). All rights reserved.
BSD 2-Clause License — https://github.com/jhlywa/chess.js
[full BSD-2-Clause text, including the disclaimer]

Chessnut pieces
Copyright 2015 Alexis Luengas
Licensed under the Apache License, Version 2.0
https://github.com/LexLuengas/chessnut-pieces
[full Apache-2.0 text]

Fantasy, Spatial and Celtic pieces
Copyright (c) Maurizio Monge — MIT License
https://github.com/maurimo/chess-art
[full MIT licence text]

Rhos pieces by RhosGFX (https://rhosgfx.itch.io/) — CC0 1.0 (public domain dedication)

Puzzles from the lichess.org open database (https://database.lichess.org/) — CC0 1.0

(only if the CC BY sets are kept)
Kiwen Suwi pieces by neverRare (https://github.com/neverRare) — CC BY 4.0
Totoy pieces by Kosal Sen — CC BY 4.0
Papercut pieces by Nikolay Anzarov (https://nikoichu.itch.io/) — CC BY 4.0
Licence: https://creativecommons.org/licenses/by/4.0/ — no changes were made
[or describe changes, e.g. "recoloured"]
```

**Notes:**
- Apache-2.0 §4 asks you to include the licence, keep the copyright notices, and mark any files you changed. Chessnut has no NOTICE file to carry.
- CC BY 4.0 §3(a) needs the creator, any copyright notice, the licence link, and a note of any changes.
- CC0 needs nothing, but credit is good practice.
- Update `CREDITS.md` and the App Store review notes to match whichever engine and sets you ship. Remove the "Built-in Stockfish only" line if Stockfish leaves the store build.

### Still to check before shipping

- [ ] Licence of the **Caissa net file** (where it is hosted and under which licence).
- [ ] Any third-party subfolders in the engine you pick (e.g. tablebase probing code).
- [ ] That the chosen engine builds for WASM, or natively for arm64 iOS, macOS and visionOS, with acceptable speed and memory. watchOS is likely Chess Core only.
- [ ] Optional: ask the Stockfish maintainers (option d) if you want Stockfish in the store build later.
