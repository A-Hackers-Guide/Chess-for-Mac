// One place for ALL your games: games played in this app, chess.com live/daily games (public API, cached per month),
// chess.com BOT games (read from your own signed-in chess.com window) and PGNs you import.
import { store, getJSON, httpGet, isNative, isStore, native, uid } from './util.js';
import { games as appGames } from './history.js';
import { botById } from './bots.js';
import { Chess } from './vendor/chess.js';

const API = 'https://api.chess.com/pub';
const CC_RES = { win: 'W', agreed: 'D', repetition: 'D', stalemate: 'D', insufficient: 'D', '50move': 'D', timevsinsufficient: 'D' };
export const SOURCES = isStore ? { app: '🏠 This app', cc: '🌐 Public games', imp: '📥 Imported' } : { app: '🏠 This app', cc: '🌐 Chess.com', ccbot: '🤖 Chess.com bot', imp: '📥 Imported' };
export const TCS = { bullet: '🔫 Bullet', blitz: '⚡ Blitz', rapid: '⏱ Rapid', daily: '☀️ Daily', bot: '🤖 Bots', other: '♟ Other' };

const lc = s => String(s || '').toLowerCase();
export const ccUser = () => store.get('chesscomUser', '');
export const myNames = () => [ccUser(), 'you', ...store.get('myNames', [])].filter(Boolean).map(lc);

// ---------- chess.com live / daily (public API) ----------
function normCC(g, user) {
  if (g.rules !== 'chess' || !g.pgn) return null;
  const w = lc(g.white.username) === lc(user); const me = w ? g.white : g.black, opp = w ? g.black : g.white;
  const id = (g.url || '').split('/').pop() || g.uuid || uid();
  return { key: 'cc:' + id, source: 'cc', date: g.end_time * 1000, pgn: g.pgn, white: g.white.username, black: g.black.username, whiteElo: g.white.rating, blackElo: g.black.rating,
    userColor: w ? 'w' : 'b', res: CC_RES[me.result] || (me.result === 'win' ? 'W' : 'L'), how: me.result === 'win' ? opp.result : me.result,
    tc: g.time_class, timeControl: g.time_control, opp: { name: opp.username, rating: opp.rating }, myRating: me.rating, url: g.url,
    accuracy: g.accuracies ? g.accuracies[w ? 'white' : 'black'] : null, eco: g.eco };
}
async function fetchMonth(url) {
  const g = (await getJSON(url)).games || [];
  if (g.length && !g.some(x => x.pgn)) { try { const all = (await httpGet(url + '/pgn')).split(/\n\n(?=\[Event )/); for (const x of g) x.pgn = all.find(p => x.url && p.includes(x.url)) || null; } catch {} }
  return g;
}
/** Download every month of your chess.com archive (past months are cached forever). */
export async function syncChessCom({ onProgress, months = Infinity } = {}) {
  const user = ccUser(); if (!user) throw new Error(isStore ? 'Enter a username first' : 'Link your chess.com username first');
  if (isStore) return syncPublic(user, { onProgress, months });
  const arch = ((await getJSON(`${API}/player/${user}/games/archives`)).archives || []).slice(-months);
  const cache = store.get('ccMonths', {}); const now = new Date(); const cur = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  let i = 0, added = 0;
  for (const url of arch) {
    i++; const isCur = url.endsWith(cur) || i >= arch.length - 1;
    if (cache[url] && !isCur) continue;
    onProgress?.(`Chess.com: month ${i} of ${arch.length}…`);
    const list = (await fetchMonth(url)).map(g => normCC(g, user)).filter(Boolean);
    added += list.length - (cache[url]?.games.length || 0);
    cache[url] = { t: Date.now(), user: lc(user), games: list };
  }
  store.set('ccMonths', cache); store.set('ccSyncedAt', Date.now());
  return { months: arch.length, added };
}
/** App Store edition: finished games by public username, fetched natively (it validates the name and only reads the
 *  public archive endpoints). Resolves {archives:[url…], months:[{month:'YYYY/MM', games:[…]}]}. */
export async function syncPublic(user, { onProgress, months = Infinity } = {}) {
  const cache = store.get('ccMonths', {}); const mine = Object.values(cache).filter(m => m.user === lc(user)).length;
  const n = Number.isFinite(months) ? months : mine ? 2 : 6;
  onProgress?.(`Fetching the last ${n} month${n > 1 ? 's' : ''} of public games…`);
  const r = await native('publicGames', { username: user, months: n });
  let added = 0;
  for (const m of r?.months || []) {
    const url = `${API}/player/${lc(user)}/games/${m.month}`;
    const list = (m.games || []).map(g => normCC(g, user)).filter(Boolean);
    added += list.length - (cache[url]?.games.length || 0);
    cache[url] = { t: Date.now(), user: lc(user), games: list };
  }
  store.set('ccMonths', cache); store.set('ccSyncedAt', Date.now());
  return { months: (r?.archives || []).length, added: Math.max(0, added), fetched: (r?.months || []).length };
}
export const ccLiveGames = () => { const u = lc(ccUser()); return Object.values(store.get('ccMonths', {})).filter(m => m.user === u).flatMap(m => m.games); };

// ---------- chess.com BOT games ----------
const T = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++=';
/** chess.com's compact "TCN" move list → [{from,to,promotion}] */
export function decodeTCN(n) {
  const out = [];
  for (let i = 0; i + 1 < n.length; i += 2) {
    const m = {}; const s = T.indexOf(n[i]); let c = T.indexOf(n[i + 1]);
    if (c > 63) { m.promotion = 'qnrbkp'[Math.floor((c - 64) / 3)]; c = s + (s < 16 ? -8 : 8) + ((c - 1) % 3) - 1; }
    if (s > 75) m.drop = 'qnrbkp'[s - 79]; else m.from = T[s % 8] + (Math.floor(s / 8) + 1);
    m.to = T[c % 8] + (Math.floor(c / 8) + 1); out.push(m);
  }
  return out;
}
function deep(o, key, d = 0) { if (!o || typeof o !== 'object' || d > 7) return undefined; if (key in o && o[key] != null) return o[key]; for (const v of Object.values(o)) { const r = deep(v, key, d + 1); if (r !== undefined) return r; } return undefined; }
export function botGameFromCallback(id, data, rowText = '') {
  const user = ccUser();
  let pgn = deep(data, 'pgn'); if (typeof pgn !== 'string' || !/\d\./.test(pgn)) pgn = null;
  const h = { ...(deep(data, 'pgnHeaders') || {}) };
  const c = new Chess();
  if (pgn) { try { c.loadPgn(pgn); } catch { pgn = null; } }
  if (!pgn) {
    const tcn = deep(data, 'moveList'); if (typeof tcn !== 'string' || !tcn.length) return null;
    if (h.FEN && h.SetUp === '1') try { c.load(h.FEN); } catch {}
    for (const m of decodeTCN(tcn)) { if (m.drop) return null; try { c.move(m); } catch { break; } }
    if (c.history().length < 2) return null;
  }
  const hdr = { ...c.getHeaders(), ...h };
  // players: headers, else the "players" block
  const players = deep(data, 'players') || {};
  const pl = Object.values(players).filter(p => p && typeof p === 'object');
  const byColor = col => pl.find(p => lc(p.color) === col || lc(p.color) === col[0]);
  hdr.White = hdr.White || byColor('white')?.username || '?'; hdr.Black = hdr.Black || byColor('black')?.username || '?';
  const wElo = +(hdr.WhiteElo || byColor('white')?.rating || 0) || null, bElo = +(hdr.BlackElo || byColor('black')?.rating || 0) || null;
  let userColor = lc(hdr.White) === lc(user) ? 'w' : lc(hdr.Black) === lc(user) ? 'b' : null;
  if (!userColor) { const comp = /computer|bot|stockfish|engine/i; userColor = comp.test(hdr.Black) ? 'w' : comp.test(hdr.White) ? 'b' : 'w'; }
  const oppName = userColor === 'w' ? hdr.Black : hdr.White;
  let oppElo = userColor === 'w' ? bElo : wElo;
  if (!oppElo && rowText) { const m = new RegExp(oppName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\(?(\\d{3,4})').exec(rowText) || /\((\d{3,4})\)/.exec(rowText); if (m) oppElo = +m[1]; }
  if (!hdr.Result || hdr.Result === '*') { const win = lc(deep(data, 'colorOfWinner')); hdr.Result = win === 'white' ? '1-0' : win === 'black' ? '0-1' : c.isDraw() ? '1/2-1/2' : c.isCheckmate() ? (c.turn() === 'w' ? '0-1' : '1-0') : '*'; }
  hdr.Event = hdr.Event || 'vs Computer'; hdr.Site = 'Chess.com'; hdr.Link = `https://www.chess.com/game/computer/${id}`;
  if (oppElo) hdr[userColor === 'w' ? 'BlackElo' : 'WhiteElo'] = String(oppElo);
  for (const [k, v] of Object.entries(hdr)) try { c.setHeader(k, String(v)); } catch {}
  const end = deep(data, 'endTime') || deep(data, 'end_time'); const dateH = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(hdr.Date || '');
  const date = end ? (end > 1e12 ? end : end * 1000) : dateH ? Date.UTC(+dateH[1], dateH[2] - 1, +dateH[3], 12) : Date.now();
  const res = resultFor(hdr.Result, userColor);
  return { key: 'ccbot:' + id, source: 'ccbot', date, pgn: c.pgn(), white: hdr.White, black: hdr.Black, whiteElo: wElo, blackElo: bElo, userColor, res, tc: 'bot',
    opp: { name: oppName, rating: oppElo, bot: true }, url: hdr.Link, how: deep(data, 'gameEndReason') || '' };
}
export const ccBotGames = () => store.get('ccBotGames', []);
/** Reads your bot games from the signed-in chess.com window. Mac app only. */
export async function syncBotGames({ onProgress, navigate = true } = {}) {
  if (!isNative) throw new Error('Bot-game sync works in the Mac app (it uses your signed-in Chess.com window). Use “Import PGN” here instead.');
  const known = ccBotGames().map(g => g.key.slice(6));
  const prog = e => onProgress?.(e.detail.progress); window.addEventListener('native-botSync', prog);
  try {
    const r = JSON.parse(await native('syncBotGames', { known, navigate, maxPages: 60 }));
    const rows = Object.fromEntries((r.rows || []).map(x => [x.id, x.text]));
    const got = [], failed = [];
    for (const it of r.games || []) { const g = it.data && botGameFromCallback(it.id, it.data, rows[it.id]); g ? got.push(g) : failed.push(it.id); }
    store.update('ccBotGames', [], l => { const have = new Set(l.map(x => x.key)); for (const g of got) if (!have.has(g.key)) l.push(g); l.sort((a, b) => b.date - a.date); });
    return { added: got.length, failed: failed.length, scanned: r.scanned, signedOut: r.signedOut };
  } finally { window.removeEventListener('native-botSync', prog); }
}

// ---------- PGN import ----------
export function resultFor(result, color) { if (!color || !result || result === '*') return '–'; if (result === '1/2-1/2') return 'D'; return (result === '1-0') === (color === 'w') ? 'W' : 'L'; }
export function importPgnText(text) {
  const chunks = String(text).replace(/\uFEFF/g, '').replace(/\r/g, '').split(/\n\s*\n(?=\s*\[Event )/).map(s => s.trim()).filter(Boolean);
  const names = myNames(); const out = []; let bad = 0;
  for (const p of chunks) {
    const c = new Chess(); try { c.loadPgn(p); } catch { bad++; continue; }
    if (c.history().length < 1) { bad++; continue; }
    const h = c.getHeaders();
    const userColor = names.includes(lc(h.White)) ? 'w' : names.includes(lc(h.Black)) ? 'b' : null;
    const isBot = /computer|bot|stockfish|engine|komodo/i.test((userColor === 'w' ? h.Black : h.White) || '') || /computer|bot/i.test(h.Event || '');
    const d = /^(\d{4})\.(\d{2})\.(\d{2})/.exec(h.Date || ''); const date = d ? Date.UTC(+d[1], d[2] - 1, +d[3], 12) : Date.now();
    const tc = isBot ? 'bot' : tcFromControl(h.TimeControl);
    const key = 'imp:' + hash(p);
    out.push({ key, source: 'imp', date, pgn: p, white: h.White || '?', black: h.Black || '?', whiteElo: +h.WhiteElo || null, blackElo: +h.BlackElo || null, userColor, res: resultFor(h.Result, userColor), tc,
      opp: userColor ? { name: userColor === 'w' ? h.Black : h.White, rating: +(userColor === 'w' ? h.BlackElo : h.WhiteElo) || null, bot: isBot } : null, myRating: userColor ? +(userColor === 'w' ? h.WhiteElo : h.BlackElo) || null : null });
  }
  let added = 0;
  store.update('importedGames', [], l => { const have = new Set(l.map(x => x.key)); for (const g of out) if (!have.has(g.key)) { l.push(g); added++; } });
  return { added, total: out.length, bad, unknownSide: out.filter(g => !g.userColor).length };
}
export function tcFromControl(tcs) { if (!tcs || tcs === '-') return 'other'; if (tcs.includes('/')) return 'daily'; const [b, inc] = tcs.split('+').map(Number); const t = (b || 0) + 40 * (inc || 0); return t < 180 ? 'bullet' : t < 600 ? 'blitz' : t < 86400 ? 'rapid' : 'daily'; }
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
export const importedGames = () => store.get('importedGames', []);

// ---------- this app ----------
function normApp(g) {
  const bot = g.botId ? botById(g.botId) : null;
  const oppName = g.userColor === 'w' ? g.black : g.white;
  return { key: 'app:' + g.id, id: g.id, source: 'app', date: g.date, pgn: g.pgn, white: g.white, black: g.black, userColor: g.userColor, res: resultFor(g.result, g.userColor), how: g.reason || '',
    tc: g.mode === 'local' || g.mode === 'friend' ? 'other' : 'bot', opp: { name: oppName, rating: g.oppRating || bot?.rating || null, bot: g.mode !== 'local' && g.mode !== 'friend' }, myRating: g.myRating || null,
    accuracy: g.accuracy ? (g.userColor === 'b' ? g.accuracy.b : g.accuracy.w) : null, mode: g.mode };
}

/** Every game, newest first. */
export function allGames() {
  const list = [...appGames().map(normApp), ...ccLiveGames(), ...(isStore ? [] : ccBotGames()), ...importedGames()];
  const seen = new Set(store.get('hiddenGames', [])); return list.filter(g => !seen.has(g.key) && seen.add(g.key)).sort((a, b) => b.date - a.date);
}
export function deleteGame(key) {
  if (key.startsWith('imp:')) store.update('importedGames', [], l => { const i = l.findIndex(x => x.key === key); if (i >= 0) l.splice(i, 1); });
  else if (key.startsWith('ccbot:')) store.update('ccBotGames', [], l => { const i = l.findIndex(x => x.key === key); if (i >= 0) l.splice(i, 1); });
  else if (key.startsWith('app:')) store.update('games', [], l => { const i = l.findIndex(x => x.id === key.slice(4)); if (i >= 0) l.splice(i, 1); });
  else store.update('hiddenGames', [], l => { if (!l.includes(key)) l.push(key); });
}
