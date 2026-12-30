import { lineCp } from './analysis.js';
import { Chess } from './vendor/chess.js';

// 72 levels from 50 to 3600 (every 50 points) + Maximum. Each level uses the most human-like engine available for it:
//  < 1100  Stockfish + a beginner mistake model (hangs pieces, grabs material, misses threats)
//  1100–1900  Maia (trained on real human games at that rating) when installed, else Stockfish with UCI_Elo / mistake model
//  1900–3150  Stockfish UCI_Elo (native full Stockfish if installed)
//  3200–3600  full-strength engines held back by thinking time
//  Maximum  the strongest installed engine with long thinking time
import { engineFor, isInstalled, bestAnalysisId } from './engines.js';
import { store, isStore } from './util.js';
import { CORE, BUILTIN_ID } from './engine.js';
import { playerBots, playerBotById, bookMove, asBot } from './playerbot.js';
const NAMES = ['Pebble', 'Pip', 'Sprout', 'Button', 'Mossy', 'Tadpole', 'Pudding', 'Waffle', 'Biscuit', 'Clover', 'Bramble', 'Maple', 'Hazel', 'Juniper', 'Rowan', 'Willow', 'Cedar', 'Aspen', 'Birch', 'Linden', 'Sage', 'Ember', 'Flint', 'Quill', 'Harbor', 'Atlas', 'Beacon', 'Comet', 'Drift', 'Echo', 'Falcon', 'Garnet', 'Halo', 'Indigo', 'Jasper', 'Kestrel', 'Lumen', 'Marlow', 'Nova', 'Onyx', 'Pike', 'Quartz', 'Raven', 'Sable', 'Talon', 'Umbra', 'Vega', 'Wren', 'Xenon', 'Yarrow', 'Zephyr', 'Argent', 'Basalt', 'Cobalt', 'Dynamo', 'Eclipse', 'Fathom', 'Granite', 'Helix', 'Ion', 'Javelin', 'Krypton', 'Lodestar', 'Monolith', 'Nebula', 'Obsidian', 'Paragon', 'Quasar', 'Radiant', 'Sentinel', 'Titan', 'Zenith'];
export const BANDS = [['Beginner', 50, 750, '🌱'], ['Improver', 800, 1150, '🍀'], ['Club', 1200, 1650, '🌲'], ['Strong club', 1700, 1950, '🗿'], ['Expert', 2000, 2350, '🛡️'], ['Master', 2400, 2750, '🏹'], ['Grandmaster', 2800, 3100, '🏔️'], ['Engine', 3150, 3600, '🐟']];
const STYLE = r => r < 300 ? 'Just learned how the pieces move — hangs pieces a lot.' : r < 600 ? 'Grabs anything it can, forgets to defend.' : r < 900 ? 'Knows the basics, misses simple tactics.' : r < 1100 ? 'Beginner club player: attacks, but leaves pieces loose.'
  : r < 1500 ? 'Plays like a real club player at this rating.' : r < 1900 ? 'Solid club player: few blunders, decent plans.' : r < 2300 ? 'Expert: punishes mistakes.' : r < 2700 ? 'Master strength.' : r < 3100 ? 'Grandmaster strength.' : 'Engine strength — stronger than any human.';
function human(r) { // interpolated mistake model for low levels
  const A = [[50, 1, 30, 900, 0.6], [250, 1, 20, 400, 0.35], [400, 2, 14, 260, 0.25], [600, 3, 10, 170, 0.16], [800, 4, 8, 110, 0.10], [1000, 5, 6, 75, 0.06], [1200, 6, 5, 50, 0.035], [1350, 7, 4, 38, 0.025]];
  let i = A.findIndex(a => a[0] >= r); if (i <= 0) i = Math.max(1, i < 0 ? A.length - 1 : 1); const a = A[i - 1], b = A[i]; const t = Math.max(0, Math.min(1, (r - a[0]) / (b[0] - a[0])));
  const L = (x, y) => x + (y - x) * t; return { depth: Math.round(L(a[1], b[1])), multipv: Math.round(L(a[2], b[2])), temp: L(a[3], b[3]), blunder: L(a[4], b[4]) };
}
export const BOTS = [];
for (let r = 50, i = 0; r <= 3600; r += 50, i++) { const band = BANDS.find(b => r >= b[1] && r <= b[2]) || BANDS.at(-1); BOTS.push({ id: 'lvl-' + r, name: NAMES[i % NAMES.length], rating: r, icon: band[3], band: band[0], style: STYLE(r) }); }
BOTS.push({ id: 'max', name: 'Maximum', rating: 3650, icon: '👑', band: 'Engine', style: 'The strongest engine installed, thinking for several seconds. Nobody beats this.', max: true });
// 🏛 Legends: Rodent IV engine personalities modelled on famous players' styles (not the players themselves)
const LEGENDS = [['tal', 'Tal style', 'Wild sacrifices and attacks — like the "Magician from Riga".'], ['morphy', 'Morphy style', 'Fast development and open-game attacks, 1850s romantic chess.'],
  ['fischer', 'Fischer style', 'Clean, classical and direct.'], ['kasparov', 'Kasparov style', 'Dynamic, aggressive, initiative above all.'], ['karpov', 'Karpov style', 'Quiet squeezes and prophylaxis.'],
  ['petrosian', 'Petrosian style', 'Ultra-defensive — prevents your plans before you have them.'], ['alekhine', 'Alekhine style', 'Complex attacking chess.'],
  ['botvinnik', 'Botvinnik style', 'Scientific and strategic.'], ['lasker', 'Lasker style', 'Practical and psychological fighter.'], ['nimzowitsch', 'Nimzowitsch style', 'Blockades and overprotection.'],
  ['anderssen', 'Anderssen style', 'Romantic-era all-out attack.'], ['marshall', 'Marshall style', 'Gambits and swindles.'], ['larsen', 'Larsen style', 'Unusual openings and creativity.'],
  ['spassky', 'Spassky style', 'Universal, balanced player.'], ['anand', 'Anand style', 'Quick and harmonious play.'], ['topalov', 'Topalov style', 'Sharp, sacrificial, uncompromising.'],
  ['rubinstein', 'Rubinstein style', 'Positional mastery and rook endgames.'], ['steinitz', 'Steinitz style', 'Accumulating small advantages.'], ['reti', 'Réti style', 'Hypermodern control from a distance.'],
  ['kortchnoi', 'Korchnoi style', 'Stubborn counter-attacker.'], ['tarrasch', 'Tarrasch style', 'Space and active pieces.'], ['pawnsacker', 'Pawn Sacker', 'Throws pawns at you for activity.'], ['grumpy', 'Grumpy', 'Hates trading pieces.']];
export const LEGEND_LEVELS = [1200, 1600, 2000, 2400, 2800];
// the built-in core engine tops out around 2200, so its edition only offers honest levels (plus its full strength as Maximum)
if (CORE) { for (let i = BOTS.length - 1; i >= 0; i--) if (!BOTS[i].max && BOTS[i].rating > 2200) BOTS.splice(i, 1); BANDS.splice(0, BANDS.length, ...BANDS.filter(b => b[1] <= 2200 || b[0] === 'Engine')); BOTS.find(b => b.max).style = 'The built-in engine at full strength, thinking for a few seconds.'; }
// Legends are Rodent IV personalities (Mac add-on engine) named after historical players: not part of the App Store edition
if (!isStore) for (const [k, name, style] of LEGENDS) BOTS.push({ id: 'legend-' + k, name, get rating() { return store.get('legendLevel', 2000); }, icon: '🏛️', band: 'Legends', style: style + ' (Rodent IV personality, inspired by public games.)', rodent: k + '.txt' });
if (!isStore) BANDS.push(['Legends', 1200, 2800, '🏛️'], ['Players', 0, 0, '👤']);
const OLD = { pebble: 250, sprout: 400, pip: 600, clover: 800, maple: 1000, juniper: 1200, atlas: 1400, nova: 1600, vega: 1800, titan: 2000, orion: 2200, zenith: 2500 };
export const botById = id => (typeof id === 'string' && id.startsWith('pb:') && playerBotById(id) ? asBot(playerBotById(id)) : null) || BOTS.find(b => b.id === id) || (OLD[id] ? BOTS.find(b => b.rating === OLD[id]) : null) || BOTS.find(b => b.rating === 1000);
export const botForRating = r => BOTS.find(b => b.rating === r && !b.rodent) || BOTS.filter(b => !b.rodent && !b.max).sort((a, b) => Math.abs(a.rating - r) - Math.abs(b.rating - r))[0] || botById(null);
/** which engine plays a level (for display) */
export function botEngine(bot) {
  const r = bot.rating;
  if (bot.max) return bestAnalysisId();
  if (bot.rodent) return isInstalled('rodent') ? 'rodent' : bestAnalysisId();
  if (r >= 1100 && r <= 1900) { const m = 'maia-' + Math.round(r / 100) * 100; if (isInstalled(m)) return m; }
  return r >= 1900 ? bestAnalysisId() : BUILTIN_ID;
}

const LINES = {
  hello: ['Good luck, have fun!', 'Let\'s play!', 'Ready when you are.', 'May the best player win.'],
  good: ['Nice move!', 'Hmm, good one.', 'You saw that?', 'Strong.'],
  blunder: ['Thank you!', 'Oops, was that a gift?', 'I\'ll take that.', 'Careful!'],
  win: ['Good game!', 'Well played, try again?', 'GG!'],
  lose: ['You got me. Well played!', 'Impressive!', 'GG, you earned it.'],
};
export const say = kind => LINES[kind][Math.floor(Math.random() * LINES[kind].length)];

/** choose a move for the bot */
export async function botMove(fen, bot) {
  const c = new Chess(fen); const legal = c.moves({ verbose: true });
  if (legal.length === 1) return legal[0].from + legal[0].to + (legal[0].promotion || '');
  if (bot.player) { const u = bookMove(playerBotById(bot.id), fen); if (u) return u; }
  const r = bot.rating, eid = botEngine(bot), native = !eid.startsWith('wasm');
  const e = engineFor(eid, 'bot');
  if (bot.max) return (await e.analyse(fen, { movetime: native ? 4000 : 2500 })).bestmove;
  if (bot.rodent && eid === 'rodent') {
    if (e._pers !== bot.rodent) { e.send(`setoption name PersonalityFile value ${bot.rodent}`); e._pers = bot.rodent; }
    const lvl = store.get('legendLevel', 2000);
    return (await e.analyse(fen, { elo: Math.max(800, Math.min(2800, lvl)), movetime: 700 })).bestmove;
  }
  if (bot.rodent) return (await e.analyse(fen, { elo: Math.max(1320, store.get('legendLevel', 2000)), movetime: 600 })).bestmove;
  if (eid.startsWith('maia')) {
    // Maia plays its top policy move (nodes 1); half-levels (1150, 1250…) blend in the next level down
    const lower = 'maia-' + Math.floor(r / 100) * 100; const use = r % 100 && isInstalled(lower) && Math.random() < 0.5 ? engineFor(lower, 'bot2') : e;
    const res = await use.analyse(fen, { nodes: 1 }); if (res.bestmove) return res.bestmove;
  }
  if (r >= 3200) { const ms = Math.round(native ? 40 * Math.pow(1.012, r - 3200) : 150 + (r - 3200) * 4); return (await e.analyse(fen, { movetime: Math.min(ms, 3000) })).bestmove; }
  if (r >= 1350) return (await e.analyse(fen, { elo: Math.min(3190, Math.max(1320, r)), movetime: 250 + Math.min(900, (r - 1300) / 2) })).bestmove;
  // human mistake model
  const h = human(r);
  const res = await e.analyse(fen, { depth: h.depth, multipv: Math.min(h.multipv, legal.length) });
  const lines = [...res.lines].sort((a, b) => lineCp(b) - lineCp(a));
  if (!lines.length) return res.bestmove;
  if (lines[0].mate === 1 && r >= 500) return lines[0].pv[0];             // even weak players see mate in one (most of the time)
  if (r < 500 && Math.random() < 0.25) { const caps = legal.filter(m => m.captured); if (caps.length) { const m = caps[Math.floor(Math.random() * caps.length)]; return m.from + m.to + (m.promotion || ''); } } // greedy capture
  if (Math.random() < h.blunder) return lines[Math.floor(Math.random() * lines.length)].pv[0];
  const top = lineCp(lines[0]);
  const w = lines.map(l => Math.exp(-(top - Math.max(top - 2000, lineCp(l))) / h.temp));
  let x = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lines.length; i++) { x -= w[i]; if (x <= 0) return lines[i].pv[0]; }
  return lines[0].pv[0];
}
