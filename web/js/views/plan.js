// 🗓 Training plan: 7 days of 2–4 concrete tasks built from your weak spots (the study plan from "Analyze all" in
// My games, or your mistakes and level when there's no analysis yet). Tasks tick themselves off from your activity.
import { el, store, toast, localDay, modal } from '../util.js';
import { go } from '../app.js';
import { trueElo, CAT_NAMES, LINKS } from '../analyzeall.js';
import { mistakes, rating } from '../history.js';
import { dayLog, level } from '../challenges.js';

const KIND = { puzzles: 'puzzles', learn: 'lessons', openings: 'openings', endgames: 'endgames', play: 'games' };
const addDays = (k, n) => { const [y, m, d] = k.split('-').map(Number); return localDay(new Date(y, m - 1, d + n)); };

/** weak spots, worst first: [{cat, name, why, links}] */
function weaknesses() {
  const r = trueElo(); const focus = (r?.plan?.focus || []).map(f => ({ cat: f.cat, name: f.name, why: f.why, links: f.links }));
  if (focus.length) return focus;
  const ms = mistakes(); const bl = ms.filter(m => m.cls === 'blunder').length;
  const guess = [bl >= 3 ? 'blunders' : 'tactics', 'tactics', 'endgame', 'opening'].filter((x, i, a) => a.indexOf(x) === i);
  return guess.map(cat => ({ cat, name: CAT_NAMES[cat], why: cat === 'blunders' ? `${bl} blunders in your recent games.` : 'A good all-round focus for your level.', links: LINKS[cat] }));
}

export function makePlan() {
  const weak = weaknesses().slice(0, 3); const { tier } = level(); const start = localDay();
  const pz = [5, 8, 10, 12, 15, 15][tier]; const hasMist = mistakes().some(m => !m.solved);
  const task = (label, view, params, n = 1) => ({ id: Math.random().toString(36).slice(2, 8), label, view, params, kind: KIND[view] || null, n: KIND[view] ? n : 1, done: false });
  const days = [];
  for (let i = 0; i < 7; i++) {
    const w = weak[i % weak.length]; const [v, p, label] = w.links[Math.floor(i / weak.length) % w.links.length];
    const focusPz = v === 'puzzles'; const t = [task(focusPz && p.mode === 'rated' ? `Solve ${pz} rated puzzles` : label, v, p, focusPz ? (p.mode === 'rated' ? pz : Math.max(3, Math.round(pz / 2))) : 1)];
    if (hasMist && i % 3 === 1) t.push(task('Solve 3 puzzles from your own mistakes', 'puzzles', { mode: 'mistakes' }, 3));
    else if (!focusPz) t.push(task(`Solve ${pz} rated puzzles`, 'puzzles', { mode: 'rated' }, pz));
    else t.push(task('Finish a lesson', 'learn', {}));
    t[0].focus = w.name;
    if (i % 2 === 0) t.push(task('Play a bot at your level', 'play', { cfg: { mode: 'bot', level: Math.round(rating('bots') / 50) * 50 }, matchMe: true }));
    if (i === 3) t.push(task('Puzzle Sprint: beat your best', 'puzzles', { mode: 'rush', theme: 180 }));
    if (i === 5) t.push(task('Drill an opening from your repertoire', 'openings', { tab: 'train' }));
    if (i === 6) t.push(task('Recap your games: run Analyze all in My games', 'history', {}));
    days.push({ date: addDays(start, i), tasks: t });
  }
  const plan = { v: 1, created: Date.now(), start, focus: weak.map(w => ({ name: w.name, why: w.why })), days };
  store.set('trainingPlan', plan); return plan;
}
export const getPlan = () => store.get('trainingPlan', null);
/** tick tasks off from what you did that day (puzzles, lessons, drills, games) */
export function refreshPlan() {
  const p = getPlan(); if (!p) return null; let changed = false;
  for (const d of p.days) { const log = dayLog(d.date); for (const t of d.tasks) if (!t.done && t.kind && (log[t.kind] || 0) >= t.n) { t.done = true; changed = true; } }
  if (changed) store.set('trainingPlan', p); return p;
}
const pct = p => { const all = p.days.flatMap(d => d.tasks); return all.length ? Math.round(all.filter(t => t.done).length / all.length * 100) : 0; };
const expired = p => !p || localDay() > p.days[p.days.length - 1].date;
function toggle(date, id) { store.update('trainingPlan', null, p => { const t = p?.days.find(d => d.date === date)?.tasks.find(x => x.id === id); if (t) t.done = !t.done; }); }

function taskRow(d, t, redraw) {
  const today = d.date === localDay();
  return el('div.plan-task' + (t.done ? '.done' : ''),
    el('input', { type: 'checkbox', checked: t.done, 'aria-label': (t.done ? 'Done: ' : 'Mark done: ') + t.label, onchange: () => { toggle(d.date, t.id); redraw(); } }),
    el('span.grow', t.focus ? el('span.plan-focus', t.focus) : '', t.label, t.kind && t.n > 1 && today && !t.done ? el('span.muted.small', ` · ${Math.min(t.n, dayLog(d.date)[t.kind] || 0)}/${t.n}`) : ''),
    t.done ? '' : el('button.btn.small', { onclick: () => go(t.view, t.params) }, 'Go'));
}

/** Home: today's tasks */
export function planCard() {
  const p = refreshPlan(); const host = el('div.card.plan-card');
  const draw = () => {
    const q = getPlan(); if (expired(q)) { host.replaceChildren(el('div.row', el('div.grow', el('h3', '🗓 Training plan'), el('div.muted.small', q ? 'Your week is done — make the next one.' : 'A 7-day plan built from your weak spots.')), el('button.btn.primary', { onclick: () => { makePlan(); draw(); } }, q ? 'New week' : 'Make my plan'))); return; }
    const d = q.days.find(x => x.date === localDay()); const n = q.days.indexOf(d) + 1;
    host.replaceChildren(el('div.row', el('h3.grow', `🗓 Training plan · day ${n} of 7`), el('span.muted.small', pct(q) + '%'), el('button.btn.small', { onclick: () => go('plan') }, 'Week ⟶')),
      el('div.progress', el('div.progress-fill', { style: { width: pct(q) + '%' } })), ...(d ? d.tasks.map(t => taskRow(d, t, draw)) : []));
  };
  void p; draw(); return host;
}

export default {
  id: 'plan', title: 'Training plan', icon: '🗓',
  mount(main) { this.root = el('div.view.page.plan'); main.append(this.root); this.draw(); },
  unmount() { this.root.remove(); },
  draw() {
    let p = refreshPlan(); const today = localDay();
    if (!p) { this.root.replaceChildren(el('h1', '🗓 Training plan'), el('div.card', el('p', 'A week of short, concrete tasks aimed at your weak spots: lessons, puzzles, drills and games. Each day takes about 15–30 minutes, and tasks tick themselves off as you do them.'),
      el('p.muted.small', trueElo() ? 'Built from your analysed games (My games › Analyze all).' : 'Tip: run Analyze all in My games first for a plan built from your own games.'), el('button.btn.primary.big', { onclick: () => { makePlan(); this.draw(); } }, 'Make my plan'))); return; }
    const redo = async () => { if (await modal('New plan?', 'This replaces the current week with a fresh plan built from your latest weak spots.', [{ label: 'Cancel' }, { label: 'Make a new plan', primary: true, value: 1 }])) { makePlan(); toast('🗓 New training plan ready', 'good'); this.draw(); } };
    this.root.replaceChildren(
      el('div.row.wrap', el('h1.grow', '🗓 Training plan'), el('button.btn', { onclick: redo }, '↻ New plan')),
      el('div.card', el('div.row', el('b.grow', expired(p) ? 'This week is over — great work!' : `${pct(p)}% done this week`), el('span.muted.small', `${p.days[0].date} → ${p.days[6].date}`)), el('div.progress', el('div.progress-fill', { style: { width: pct(p) + '%' } })),
        el('div.muted.small', 'Focus: ', ...p.focus.map((f, i) => [i ? ' · ' : '', el('b', f.name)])), ...p.focus.filter(f => f.why).map(f => el('div.muted.small', `${f.name}: ${f.why}`))),
      el('div.plan-days', p.days.map((d, i) => el('div.card.plan-day' + (d.date === today ? '.today' : d.date < today ? '.past' : ''),
        el('div.row', el('b.grow', `Day ${i + 1}`), el('span.muted.small', d.date === today ? 'Today' : new Date(d.date + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })), d.tasks.every(t => t.done) ? el('span', '✅') : ''),
        ...d.tasks.map(t => taskRow(d, t, () => this.draw()))))));
  },
};
