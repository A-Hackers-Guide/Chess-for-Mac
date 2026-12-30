// 🎯 Daily challenges: three small tasks a day (one puzzle task, one game, one study task), picked from the date
// and the player's level so every device shows the same three. Finishing all three is a "perfect day".
import { store, localDay, toast, el } from './util.js';
import { games, rating } from './history.js';

const LEVELS = [[0, 'Beginner'], [700, 'Improver'], [1100, 'Club player'], [1500, 'Strong club player'], [1900, 'Expert'], [2300, 'Master']];
/** {tier 0–5, label} from the bot rating (the most played rating) */
export function level() {
  const r = rating('bots'); let tier = 0; LEVELS.forEach(([min], i) => { if (r >= min) tier = i; });
  return { tier, label: LEVELS[tier][1], rating: r };
}

// ---------- per-day counters (local calendar days) ----------
export const dayLog = (day = localDay()) => store.get('dayLog', {})[day] || {};
function trim(log) { const keys = Object.keys(log).sort(); while (keys.length > 45) delete log[keys.shift()]; }
/** count something for today (called from logActivity) */
export function record(kind, n = 1) { const d = localDay(); store.update('dayLog', {}, l => { const x = l[d] = l[d] || {}; x[kind] = (x[kind] || 0) + n; trim(l); }); }
/** keep today's best value (e.g. Puzzle Sprint score) */
export function recordMax(kind, v) { const d = localDay(); store.update('dayLog', {}, l => { const x = l[d] = l[d] || {}; if (!(x[kind] >= v)) x[kind] = v; trim(l); }); import('./progress.js').then(m => m.progressChanged()).catch(() => {}); }

const won = g => g.userColor && g.result && g.result !== '1/2-1/2' && (g.result === '1-0') === (g.userColor === 'w');
const gamesOn = day => games().filter(g => localDay(new Date(g.date)) === day);

// [id, group, title(n), targets by tier, measure(day, n), [view, params]]
const POOL = [
  ['puzzles', 'A', n => `Solve ${n} puzzles`, [3, 5, 5, 8, 10, 10], d => dayLog(d).puzzles || 0, ['puzzles', { mode: 'rated' }]],
  ['daily', 'A', () => 'Solve the daily puzzle', [1, 1, 1, 1, 1, 1], d => store.get('daily', {})[d] ? 1 : 0, ['puzzles', { mode: 'daily' }]],
  ['sprint', 'A', n => `Score ${n}+ in Puzzle Sprint`, [5, 8, 10, 12, 15, 18], d => dayLog(d).sprint || 0, ['puzzles', { mode: 'rush', theme: 180 }]],
  ['near', 'B', () => 'Beat a bot near your rating', [1, 1, 1, 1, 1, 1], d => gamesOn(d).filter(g => g.mode === 'bot' && won(g) && (g.oppRating || 0) >= (g.myRating || rating('bots')) - 100).length, ['play', { cfg: { mode: 'bot', level: Math.round(rating('bots') / 50) * 50 }, matchMe: true }]],
  ['play', 'B', n => `Play ${n} games`, [1, 2, 2, 2, 3, 3], d => gamesOn(d).length, ['play', {}]],
  ['win', 'B', () => 'Win a game', [1, 1, 1, 1, 1, 1], d => gamesOn(d).filter(won).length, ['play', {}]],
  ['lesson', 'C', () => 'Finish a lesson', [1, 1, 1, 1, 1, 1], d => dayLog(d).lessons || 0, ['learn', {}]],
  ['opening', 'C', n => n > 1 ? `Play ${n} opening drills` : 'Play an opening drill', [1, 1, 2, 2, 3, 3], d => dayLog(d).openings || 0, ['openings', { tab: 'train' }]],
  ['endgame', 'C', () => 'Complete an endgame drill', [1, 1, 1, 1, 1, 1], d => dayLog(d).endgames || 0, ['endgames', {}]],
];
function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

/** today's three challenges with progress */
export function challenges(day = localDay()) {
  const { tier } = level(); const h = hash(day + ':' + tier);
  return ['A', 'B', 'C'].map((g, i) => {
    const pool = POOL.filter(p => p[1] === g); const [id, , title, targets, measure, link] = pool[(h >>> (i * 8)) % pool.length];
    const total = targets[tier]; const v = Math.min(total, measure(day, total));
    return { id, title: title(total), done: v, total, complete: v >= total, go: link };
  });
}

// ---------- completion, perfect days ----------
export const perfectDays = () => store.get('perfectDays', []);
export function perfectStreak() {
  const set = new Set(perfectDays()); const d = new Date(); let n = 0;
  if (!set.has(localDay(d))) d.setDate(d.getDate() - 1);
  while (set.has(localDay(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
/** toast + confetti for newly finished challenges; called (debounced) whenever progress changes */
export function checkChallenges() {
  const day = localDay(); const list = challenges(day); const doneMap = store.get('challengeDone', {}); const had = doneMap[day] || [];
  const fresh = list.filter(c => c.complete && !had.includes(c.id)); if (!fresh.length) return;
  store.update('challengeDone', {}, m => { m[day] = [...new Set([...(m[day] || []), ...fresh.map(c => c.id)])]; const ks = Object.keys(m).sort(); while (ks.length > 60) delete m[ks.shift()]; });
  const perfect = list.every(c => c.complete) && !perfectDays().includes(day);
  if (perfect) store.update('perfectDays', [], l => { l.push(day); l.sort(); if (l.length > 400) l.shift(); });
  import('./fx.js').then(fx => fx.confetti(perfect ? 110 : 40)).catch(() => {});
  import('./sound.js').then(s => s.play(perfect ? 'win' : 'correct')).catch(() => {});
  if (perfect) toast(`🌟 Perfect day! All three challenges done${perfectStreak() > 1 ? ` · ${perfectStreak()} days in a row` : ''}`, 'good');
  else for (const c of fresh) toast(`🎯 Challenge complete: ${c.title}`, 'good');
  import('./achievements.js').then(a => a.checkAll()).catch(() => {});
  window.dispatchEvent(new CustomEvent('challenges'));
}

/** Home card: three progress rings + perfect-day streak */
export function challengesCard(go) {
  const list = challenges(); const streak = perfectStreak(); const n = list.filter(c => c.complete).length;
  const ring = c => { const p = Math.round(c.done / c.total * 100); const r = el('div.chal-ring' + (c.complete ? '.done' : ''), { role: 'img', 'aria-label': `${c.done} of ${c.total}` }, el('span', c.complete ? '✓' : `${c.done}/${c.total}`)); r.style.setProperty('--p', p); return r; };
  return el('div.card.chal-card',
    el('div.row.chal-head', el('h3.grow', '🎯 Daily challenges'), el('span.muted.small', `${n}/3 today`), streak ? el('span.chip.chal-streak', { title: 'Perfect days in a row' }, `🌟 ${streak}`) : ''),
    el('div.chal-list', list.map(c => el('div.chal' + (c.complete ? '.done' : ''), { onclick: () => go(c.go[0], c.go[1]), title: c.complete ? 'Done!' : 'Go' }, ring(c), el('div.chal-title', c.title)))),
    n === 3 ? el('div.muted.small.chal-note', '🌟 Perfect day — see you tomorrow!') : el('div.muted.small.chal-note', 'New challenges every day, matched to your level.'));
}
