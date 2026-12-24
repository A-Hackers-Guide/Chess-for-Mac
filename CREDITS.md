# Credits & licenses

Chess for Mac is licensed under the **GNU GPL v3** (see `LICENSE`). It bundles or uses:

| Part | Author | License |
|---|---|---|
| Stockfish 19 (WASM build, `web/js/vendor/stockfish-*`) | The Stockfish developers / nmrugg stockfish.js | GPL-3.0 |
| chess.js | Jeff Hlywa | BSD-2-Clause |
| Lichess puzzle database (`web/data/lichess`) | lichess.org | CC0 |
| Classic pieces (`web/img/pieces/*.svg`) | Colin M.L. Burnett | GPLv2+ |
| Merida pieces | Armando Hernandez Marroquin | GPLv2+ |
| MPChess pieces | Maxime Chupin | GPLv3+ |
| Chessnut pieces | Alexis Luengas | Apache-2.0 |
| Fantasy, Spatial, Celtic pieces | Maurizio Monge | MIT |
| Shapes pieces | flugsio | CC BY-SA 4.0 |
| Kiwen Suwi pieces | neverRare | CC BY 4.0 |
| Totoy pieces | Kosal Sen | CC BY 4.0 |
| Papercut pieces | Nikolay Anzarov | CC BY 4.0 |
| Rhos pieces | RhosGFX | CC0 |

Piece sets were taken from the lichess.org repository (`public/piece/`), whose COPYING.md lists the licenses above.

Native engines are **not** bundled. `engines/build-engines.sh` downloads them from their official sources and builds them on your Mac. Each keeps its own license (Stockfish, Lc0, Maia, Ethereal, Berserk, Koivisto, Weiss, Stash, Rodent IV, Fairy-Stockfish, Sunfish, VICE and others).

All coaches and bots are original characters. "Legends" bots are Rodent IV engine personalities modelled on historical playing styles. They are not the players themselves.
