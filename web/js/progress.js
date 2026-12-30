// Progress snapshot for the native side (widgets, Watch, Game Center, Siri): sent ~2 s after any progress change
// and once at startup. Also keeps the daily challenges, the best streak and the synced "recent games" list current.
import { store, isNative, native, localDay } from './util.js';
import { games, rating, streakDays } from './history.js';

let timer = null;
/** call after a game, puzzle, lesson, daily puzzle or achievement */
export function progressChanged() { clearTimeout(timer); timer = setTimeout(flush, 2000); }

const total = kind => Object.values(store.get('activity', {})).reduce((n, d) => n + (d[kind] || 0), 0);
const won = g => g.userColor && g.result && g.result !== '1/2-1/2' && (g.result === '1-0') === (g.userColor === 'w');

/** last ~30 games in a small form, for iCloud (no analysis blobs) */
export function slimGame(g) {
  const o = {}; for (const k of ['id', 'date', 'pgn', 'white', 'black', 'result', 'reason', 'mode', 'userColor', 'botId', 'oppRating', 'myRating', 'moves', 'accuracy']) if (g[k] != null) o[k] = g[k];
  return o;
}
function keepRecent() {
  const list = games().slice(0, 30).map(slimGame); let size = 0; const out = [];
  for (const g of list) { size += (g.pgn || '').length + 200; if (size > 120000) break; out.push(g); }
  const cur = store.get('recentGames', []);
  if (cur.map(g => g.id).join() !== out.map(g => g.id).join() || JSON.stringify(cur.map(g => g.accuracy)) !== JSON.stringify(out.map(g => g.accuracy))) store.set('recentGames', out);
}

export async function snapshot() {
  const { challenges, level } = await import('./challenges.js');
  const { unlocked } = await import('./achievements.js');
  const streak = streakDays(); const best = Math.max(store.get('bestStreak', 0), streak);
  const daily = Object.keys(store.get('daily', {})).filter(k => /^\d{4}-\d\d-\d\d$/.test(k)).sort().slice(-60);
  const g = games()[0];
  return {
    v: 1, date: localDay(), streak, bestStreak: best, dailySolvedDates: daily,
    puzzleRating: rating('puzzles'), botRating: rating('bots'), puzzlesSolved: total('puzzles'), gamesPlayed: games().length, wins: games().filter(won).length,
    sprintBest: Math.max(store.get('best', {}).rush || 0, rating('rush') || 0), achievements: Object.keys(unlocked()),
    lastGame: g ? { pgn: g.pgn, white: g.white, black: g.black, result: g.result, date: new Date(g.date).toISOString() } : null,
    challenges: challenges().map(c => ({ title: c.title, done: c.done, total: c.total })), level: level().label,
  };
}

async function flush() {
  try {
    const streak = streakDays(); if (streak > store.get('bestStreak', 0)) store.set('bestStreak', streak);
    keepRecent();
    (await import('./challenges.js')).checkChallenges();
    if (isNative) native('progress', await snapshot()).catch(() => {});
  } catch (e) { console.warn('progress', e); }
}
