// ☁️ iCloud sync between the player's own devices. The native side mirrors these store keys to iCloud key-value
// storage (1 MB limit, so only small things: progress, ratings, achievements, settings and the last ~30 games).
// Values from another device arrive as {type:'storeSync', values}; maps are merged so no device loses progress.
import { store, isNative, native } from './util.js';

export const SYNC_KEYS = [
  // progress & ratings
  'ratings', 'ratingHistory', 'best', 'activity', 'achievements', 'bestStreak', 'ladder', 'battleWins',
  // daily puzzle, challenges, training plan
  'daily', 'dayLog', 'challengeDone', 'perfectDays', 'trainingPlan',
  // lessons & trainers
  'lessonsDone', 'openingProgress', 'repertoire', 'endgameProgress', 'vision', 'mates', 'guess', 'knightBest', 'knightDone',
  // settings & looks
  'settings', 'playCfg', 'voiceSpread', 'cartoonVoices', 'botEmotes', 'coachVoice', 'fx', 'customCoaches', 'chesscomUser',
  // the last ~30 games (slim copies; merged into My games)
  'recentGames',
];

export function initSync() { if (isNative) native('syncKeys', { keys: SYNC_KEYS }).catch(() => {}); }

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const maxNum = (a, b) => (typeof a === 'number' && typeof b === 'number') ? Math.max(a, b) : (b ?? a);
const union = (a, b) => [...new Set([...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])])];
/** merge rules per key: counters take the max, sets take the union, everything else takes the newer (incoming) value */
const MERGE = {
  activity: (l, r) => { const o = { ...l }; for (const [d, x] of Object.entries(r)) { o[d] = { ...(o[d] || {}) }; for (const [k, n] of Object.entries(x || {})) o[d][k] = maxNum(o[d][k], n); } return o; },
  dayLog: (l, r) => MERGE.activity(l, r),
  daily: (l, r) => ({ ...r, ...l }),
  lessonsDone: (l, r) => ({ ...r, ...l }),
  achievements: (l, r) => { const o = { ...r }; for (const [k, t] of Object.entries(l)) o[k] = o[k] ? Math.min(o[k], t) : t; return o; },
  best: (l, r) => { const o = { ...l }; for (const [k, v] of Object.entries(r)) o[k] = maxNum(o[k], v); return o; },
  battleWins: (l, r) => MERGE.best(l, r),
  vision: (l, r) => MERGE.best(l, r), mates: (l, r) => MERGE.best(l, r), guess: (l, r) => MERGE.best(l, r),
  openingProgress: (l, r) => { const o = { ...l }; for (const [k, v] of Object.entries(r)) o[k] = o[k] ? { ok: Math.max(o[k].ok || 0, v.ok || 0), tries: Math.max(o[k].tries || 0, v.tries || 0) } : v; return o; },
  challengeDone: (l, r) => { const o = { ...l }; for (const [d, ids] of Object.entries(r)) o[d] = union(o[d], ids); return o; },
  ratingHistory: (l, r) => { const o = { ...l }; for (const [k, list] of Object.entries(r)) { const seen = new Set((o[k] || []).map(x => x[0])); o[k] = [...(o[k] || []), ...(list || []).filter(x => !seen.has(x[0]))].sort((a, b) => a[0] - b[0]).slice(-1000); } return o; },
};
const ARRAY_MERGE = {
  perfectDays: (l, r) => union(l, r).sort(),
  repertoire: (l, r) => union(l, r),
  recentGames: (l, r) => { const m = new Map(); for (const g of [...l, ...r]) if (g && g.id && !m.has(g.id)) m.set(g.id, g); return [...m.values()].sort((a, b) => b.date - a.date).slice(0, 30); },
};
const NUM_MAX = new Set(['bestStreak', 'knightBest', 'knightDone']);

/** apply values from another device without echoing them back; returns the keys that changed */
export function applySync(values = {}) {
  const changed = []; const pushBack = {};
  for (const [key, incoming] of Object.entries(values)) {
    if (!SYNC_KEYS.includes(key)) continue;
    const local = store.get(key, null); let merged = incoming;
    try {
      if (MERGE[key] && isObj(local) && isObj(incoming)) merged = MERGE[key](local, incoming);
      else if (ARRAY_MERGE[key] && Array.isArray(local) && Array.isArray(incoming)) merged = ARRAY_MERGE[key](local, incoming);
      else if (NUM_MAX.has(key) && typeof local === 'number') merged = maxNum(local, incoming);
    } catch { merged = incoming; }
    if (JSON.stringify(merged) === JSON.stringify(local)) continue;
    store.apply({ [key]: merged }); changed.push(key);
    if (JSON.stringify(merged) !== JSON.stringify(incoming)) pushBack[key] = merged; // this device had more: share the union
  }
  if (changed.includes('recentGames')) mergeGames(store.get('recentGames', []));
  for (const [k, v] of Object.entries(pushBack)) store.set(k, v);
  return changed;
}
/** games played on another device join My games (kept locally, not synced back as a whole) */
function mergeGames(list) {
  const have = new Set(store.get('games', []).map(g => g.id)); const add = list.filter(g => g && g.id && !have.has(g.id)); if (!add.length) return;
  store.update('games', [], l => { l.push(...add); l.sort((a, b) => b.date - a.date); if (l.length > 500) l.length = 500; });
}
