// 👤 Player style bots: learn a chess.com player's openings and strength from their PUBLIC games (official public API),
// then play like them: their own moves while the position is in their repertoire, engine-at-their-rating after that.
import { store, getJSON } from './util.js';
import { Chess } from './vendor/chess.js';

const API = 'https://api.chess.com/pub';
const BOOK_PLIES = 24;
const key = fen => fen.split(' ').slice(0, 4).join(' ');
export const playerBots = () => store.get('playerBots', []);
export const playerBotById = id => playerBots().find(p => p.id === id);
export const deletePlayerBot = id => store.update('playerBots', [], l => { const i = l.findIndex(p => p.id === id); if (i >= 0) l.splice(i, 1); });

/** build (or rebuild) a style bot. months: how many recent months of games to learn from */
export async function buildPlayerBot(username, { months = 3, maxGames = 400, onProgress } = {}) {
  const user = String(username).trim().toLowerCase();
  if (!/^[a-z0-9_-]{2,25}$/.test(user)) throw new Error('That does not look like a chess.com username');
  const prof = await getJSON(`${API}/player/${user}`).catch(() => null);
  if (!prof) throw new Error('No chess.com player with that name');
  const stats = await getJSON(`${API}/player/${user}/stats`).catch(() => ({}));
  const arch = ((await getJSON(`${API}/player/${user}/games/archives`)).archives || []).slice(-months).reverse();
  const tree = {}; const tcCount = {}; let games = 0, wins = 0, draws = 0, moves = 0, blunderish = 0;
  for (const [i, url] of arch.entries()) {
    onProgress?.(`Reading ${url.split('/').slice(-2).join('/')} (${i + 1}/${arch.length})…`);
    const list = (await getJSON(url).catch(() => ({ games: [] }))).games || [];
    for (const g of list) {
      if (games >= maxGames) break;
      if (g.rules && g.rules !== 'chess') continue;
      const color = g.white?.username?.toLowerCase() === user ? 'w' : g.black?.username?.toLowerCase() === user ? 'b' : null; if (!color || !g.pgn) continue;
      const c = new Chess(); try { c.loadPgn(g.pgn); } catch { continue; }
      const sans = c.history(); const r = new Chess();
      for (let p = 0; p < Math.min(BOOK_PLIES, sans.length); p++) {
        const fen = r.fen(); const m = r.move(sans[p]); if (!m) break;
        if (r.turn() !== color) { const k = key(fen); const u = m.from + m.to + (m.promotion || ''); (tree[k] = tree[k] || {})[u] = (tree[k][u] || 0) + 1; }
      }
      games++; tcCount[g.time_class] = (tcCount[g.time_class] || 0) + 1; moves += sans.length;
      const res = (color === 'w' ? g.white : g.black).result; if (res === 'win') wins++; else if (['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'].includes(res)) draws++;
      if (['resigned', 'checkmated'].includes(res) && sans.length < 40) blunderish++;
    }
  }
  if (!games) throw new Error('No public standard games found for that player');
  // their rating in the time control they play most
  const topTc = Object.entries(tcCount).sort((a, b) => b[1] - a[1])[0]?.[0] || 'rapid';
  const rating = stats['chess_' + topTc]?.last?.rating || stats.chess_rapid?.last?.rating || stats.chess_blitz?.last?.rating || 1200;
  // keep only positions seen at least once on their side, trimmed to the most common moves
  for (const k of Object.keys(tree)) { const e = Object.entries(tree[k]).sort((a, b) => b[1] - a[1]).slice(0, 5); tree[k] = Object.fromEntries(e); }
  const bot = { id: 'pb:' + user, user: prof.username || user, rating, topTc, games, score: Math.round((wins + draws / 2) / games * 100), avgLen: Math.round(moves / games / 2), shortLosses: blunderish, positions: Object.keys(tree).length, tree, built: Date.now(), avatar: null };
  store.update('playerBots', [], l => { const i = l.findIndex(p => p.id === bot.id); if (i >= 0) l[i] = bot; else l.push(bot); });
  return bot;
}

/** a move from the player's repertoire for this position, weighted by how often they played it; null when out of book */
export function bookMove(bot, fen) {
  const e = bot?.tree?.[key(fen)]; if (!e) return null;
  const tot = Object.values(e).reduce((a, b) => a + b, 0); let x = Math.random() * tot;
  for (const [u, n] of Object.entries(e)) { x -= n; if (x <= 0) { try { if (new Chess(fen).move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })) return u; } catch { return null; } } }
  return null;
}

/** shape of a player bot as the Play tab expects a bot */
export function asBot(p) {
  return { id: p.id, name: `${p.user} (style bot)`, rating: Math.round(p.rating / 50) * 50 || 1200, exactRating: p.rating, icon: '👤', band: 'Players', player: true,
    style: `Plays ${p.user}'s openings from ${p.games} public chess.com games (${p.topTc}, rated ${p.rating}). Out of their book it plays at their rating. Not the real player.` };
}
