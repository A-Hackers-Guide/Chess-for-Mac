// Saved games, ratings and progress tracking.
import { store, uid } from './util.js';

export function saveGame(g) { // {pgn, white, black, result, mode, userColor, botId, accuracy?}
  const rec = { id: uid(), date: Date.now(), ...g };
  store.update('games', [], list => { list.unshift(rec); if (list.length > 500) list.length = 500; });
  recheck(); return rec;
}
export const games = () => store.get('games', []);
export function updateGame(id, patch) { store.update('games', [], list => { const g = list.find(x => x.id === id); if (g) Object.assign(g, patch); }); }

export function elo(r, opp, score, k = 32) { const e = 1 / (1 + 10 ** ((opp - r) / 400)); return Math.round(r + k * (score - e)); }

export function rating(kind) { return store.get('ratings', {})[kind] ?? { bots: 800, puzzles: 1000, rush: 0, streak: 0 }[kind]; }
export function setRating(kind, v) {
  store.update('ratings', {}, r => { r[kind] = v; });
  store.update('ratingHistory', {}, h => { (h[kind] = h[kind] || []).push([Date.now(), v]); if (h[kind].length > 1000) h[kind].shift(); });
  recheck();
}
const recheck = () => { import('./achievements.js').then(m => m.checkAll()).catch(() => {}); import('./progress.js').then(m => m.progressChanged()).catch(() => {}); };
export const ratingHistory = kind => store.get('ratingHistory', {})[kind] || [];

/** daily activity for streaks / goals */
export function logActivity(kind, n = 1) {
  const day = new Date().toISOString().slice(0, 10);
  store.update('activity', {}, a => { a[day] = a[day] || {}; a[day][kind] = (a[day][kind] || 0) + n; });
  import('./challenges.js').then(c => c.record(kind, n)).catch(() => {});
  recheck(); import('./notify.js').then(m => m.reschedule()).catch(() => {});
}
export function streakDays() {
  const a = store.get('activity', {}); let n = 0; const d = new Date();
  for (;;) { const k = d.toISOString().slice(0, 10); if (a[k]) { n++; d.setDate(d.getDate() - 1); } else if (n === 0 && k === new Date().toISOString().slice(0, 10)) { d.setDate(d.getDate() - 1); } else break; }
  return n;
}
export const today = () => store.get('activity', {})[new Date().toISOString().slice(0, 10)] || {};

/** positions you got wrong — become "learn from your mistakes" puzzles */
export function addMistake(m) { // {fen, best:[uci...], played, cls, source}
  store.update('mistakes', [], list => { if (!list.some(x => x.fen === m.fen)) list.unshift({ id: uid(), date: Date.now(), solved: 0, ...m }); if (list.length > 400) list.length = 400; });
}
export const mistakes = () => store.get('mistakes', []);
