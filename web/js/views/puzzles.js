// Puzzles: rated trainer, themes, Puzzle Sprint, Puzzle Duel, Streak, learn-from-your-mistakes, daily puzzle.
import { el, store, toast, fmtClock, isStore, localDay } from '../util.js';
import { GameView, GameModel, figSan, announceMove } from '../gameview.js';
import { Chess } from '../vendor/chess.js';
import { play as sfx, playMove } from '../sound.js';
import { rating, setRating, elo, logActivity, mistakes, ratingHistory } from '../history.js';
import { engine } from '../engine.js';
import { go } from '../app.js';
import { lineCp } from '../analysis.js';
import { openExplainer } from '../explainer.js';

let PZ = null;
// Lichess puzzle database (CC0), sharded by 100-point rating bands in data/lichess/
let LX = null; const LXB = {};
async function lxIndex() { if (LX !== null) return LX; try { LX = await (await fetch('data/lichess/index.json')).json(); } catch { LX = false; } return LX; }
function lxBand(b) { return LXB[b] || (LXB[b] = fetch(`data/lichess/b${b}.json`).then(r => r.json()).then(rows => rows.map(([id, fen, mv, r, th]) => ({ id: 'L' + id, fen, moves: mv.split(' '), rating: r, themes: th.split(' ') }))).catch(() => [])); }
export async function lichessPick(target, theme, seen = new Set()) {
  const ix = await lxIndex(); if (!ix) return null;
  const B = Math.round(target / 100) * 100; const bands = [B, B - 100, B + 100, B - 200, B + 200].filter(b => ix.bands[b]);
  for (const b of bands) { const pool = (await lxBand(b)).filter(p => !seen.has(p.id) && (!theme || p.themes.includes(theme)) && Math.abs(p.rating - target) <= 150); if (pool.length) return pool[Math.floor(Math.random() * pool.length)]; }
  return null;
}
/** ☀️ Daily puzzle: the same puzzle on every device each day (offline): data/daily.json, index = whole days from
 *  2026-01-01 to the local date (both as UTC midnights), modulo its length. The Watch and TV apps use the same rule. */
export const dayKey = (d = new Date()) => localDay(d);
export function dailyIndex(len, d = new Date()) { const days = Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2026, 0, 1)) / 864e5); return ((days % len) + len) % len; }
let DAILY = null;
export async function loadDaily() { if (DAILY) return DAILY; try { DAILY = await (await fetch('data/daily.json')).json(); } catch { DAILY = []; } return DAILY; }
export async function todaysDaily(d = new Date()) { const all = await loadDaily(); return all.length ? all[dailyIndex(all.length, d)] : null; }
export function dailyPuzzle(all) {
  const pool = all.filter(p => p.rating >= 900 && p.rating <= 1400); if (!pool.length) return all[0];
  let h = 2166136261; for (const c of dayKey()) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return pool[(h >>> 0) % pool.length];
}
export function dailyStreak() { const d = store.get('daily', {}); let n = 0; const t = new Date(); if (!d[dayKey(t)]) t.setDate(t.getDate() - 1); while (d[dayKey(t)]) { n++; t.setDate(t.getDate() - 1); } return n; }
function markDaily(clean) { const k = dayKey(); store.update('daily', {}, d => { if (!d[k]) d[k] = clean ? 'clean' : 'solved'; }); const n = dailyStreak(); toast(`☀️ Daily puzzle done! ${n}-day streak`, 'good'); import('../achievements.js').then(a => { a.unlock('daily1'); if (n >= 7) a.unlock('daily7'); }); import('../notify.js').then(m => m.reschedule()).catch(() => {}); import('../progress.js').then(m => m.progressChanged()).catch(() => {}); }
async function loadPuzzles() { if (PZ) return PZ; try { PZ = (await import('../data/puzzles.js')).PUZZLES; } catch { PZ = []; } return PZ; }
const THEME_NAMES = { mateIn1: 'Mate in 1', mateIn2: 'Mate in 2', 'mateIn3+': 'Mate in 3+', mateIn3: 'Mate in 3', mateIn4: 'Mate in 4', mateIn5: 'Mate in 5', mate: 'Checkmate', oneMove: 'One move', veryLong: 'Very long', fork: 'Fork', pin: 'Pin', skewer: 'Skewer', discoveredAttack: 'Discovered attack', doubleCheck: 'Double check', hangingPiece: 'Hanging piece', promotion: 'Promotion', sacrifice: 'Sacrifice', backRankMate: 'Back-rank mate', endgame: 'Endgame', crushing: 'Crushing', advantage: 'Advantage', short: 'Short', long: 'Long' };

export default {
  id: 'puzzles', title: 'Puzzles', icon: '🧩',
  async mount(main, params = {}) {
    const S = this.s = { mode: null, theme: null };
    const layout = el('div.view.split'); main.append(layout);
    S.gv = new GameView(layout, { getDests: () => S.active && S.model.atEnd && S.model.turn === S.user ? S.model.dests() : null, onMove: (f, t, p) => this.move(f + t + (p || '')) });
    S.gv.showEval(false);
    S.panel = el('div.panel'); layout.append(S.panel);
    await loadPuzzles(); await lxIndex();
    if (params.external) this.startExternal(params.external);
    else if (params.mode) this.startMode(params.mode, params.list || params.theme);
    else this.home();
  },
  unmount() { const S = this.s; S.dead = true; clearInterval(S.timer); S.gv.destroy(); },

  home() {
    const S = this.s; S.battle = null; S.active = false; clearInterval(S.timer);
    S.model = new GameModel(); S.gv.setPlayers({ name: 'White' }, { name: 'Black' }); S.gv.show(S.model, { animate: false });
    const themes = {}; PZ.forEach(p => p.themes.forEach(t => themes[t] = (themes[t] || 0) + 1)); if (LX) Object.entries(LX.themes).forEach(([t, n]) => themes[t] = (themes[t] || 0) + n);
    const mist = mistakes();
    const card = (icon, title, sub, fn) => el('div.mode-card', { onclick: fn }, el('div.mode-icon', icon), el('div', el('b', title), el('div.muted.small', sub)));
    const hist = ratingHistory('puzzles');
    const spark = el('canvas.spark', { width: 300, height: 60 });
    S.panel.replaceChildren(el('div.panel-head', el('h2', '🧩 Puzzles'), el('div.muted', `Rating ${rating('puzzles')} · ${(PZ.length + (LX ? LX.total : 0)).toLocaleString()} puzzles`)),
      el('div.panel-scroll',
        hist.length > 1 ? spark : '',
        card('🎯', 'Rated puzzles', 'Puzzles matched to your rating', () => this.startMode('rated')),
        card('⚔️', 'Puzzle Duel', 'Race a bot for 3 minutes — first to solve more wins', () => this.battlePick()),
        card('🔥', 'Puzzle Sprint · 3 min', 'Solve as many as you can, 3 strikes', () => this.startMode('rush', 180)),
        card('⚡', 'Puzzle Sprint · 5 min', 'More time, same 3 strikes', () => this.startMode('rush', 300)),
        card('📈', 'Puzzle Streak', 'Gets harder every puzzle, one mistake ends it', () => this.startMode('streak')),
        card('🧠', `Learn from your mistakes (${mist.length})`, 'Positions where you went wrong in your games', () => mist.length ? this.startMode('mistakes') : toast('Play or review some games first — your mistakes show up here')),
        card('☀️', 'Daily puzzle', store.get('daily', {})[dayKey()] ? `✅ Solved today · ${dailyStreak()}-day streak` : 'Today\'s puzzle, the same on all your devices', () => this.startMode('daily')),
        isStore ? '' : card('🌐', 'Chess.com daily puzzle', 'Today\'s puzzle from chess.com', () => go('chesscom', {}) || this.daily()),
        el('h3', 'Themes'),
        el('div.theme-grid', Object.entries(themes).sort((a, b) => b[1] - a[1]).map(([t, n]) => el('button.theme', { onclick: () => this.startMode('theme', t) }, THEME_NAMES[t] || (t[0].toUpperCase() + t.slice(1)).replace(/([a-z])([A-Z0-9])/g, '$1 $2'), el('span.muted', ' ' + n.toLocaleString())))),
        el('div.muted.small', `Best sprint: ${store.get('best', {}).rush || 0} · Best streak: ${store.get('best', {}).streak || 0}`)));
    if (hist.length > 1) requestAnimationFrame(() => { const g = spark.getContext('2d'); const W = spark.width = spark.clientWidth * 2, H = spark.height = 120; const v = hist.slice(-100).map(x => x[1]); const lo = Math.min(...v) - 10, hi = Math.max(...v) + 10; g.strokeStyle = '#81b64c'; g.lineWidth = 3; g.beginPath(); v.forEach((r, i) => { const x = i / (v.length - 1) * W, y = H - (r - lo) / (hi - lo) * H; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); });
  },
  async daily() { go('chesscom'); },

  startMode(mode, arg) {
    const S = this.s; S.mode = mode; S.score = 0; S.strikes = 0; S.streak = 0; S.seen = new Set(store.get('seenPuzzles', []));
    if (mode === 'rush') { arg = +arg || 180; S.deadline = performance.now() + arg * 1000; S.rushLen = arg; clearInterval(S.timer); S.timer = setInterval(() => this.tickRush(), 200); }
    if (mode === 'theme') S.theme = arg;
    if (mode === 'mistakes') S.mistakeQueue = Array.isArray(arg) ? [...arg] : [...mistakes()].sort((a, b) => a.solved - b.solved);
    this.next();
  },
  async pick() {
    const S = this.s; let target = rating('puzzles');
    if (S.mode === 'rush') target = 600 + S.score * 70;
    if (S.mode === 'streak') target = 700 + S.streak * 60;
    if (LX && Math.random() < 0.9) { const p = await lichessPick(target, S.mode === 'theme' ? S.theme : null, S.seen); if (p) return p; }
    let pool = PZ.filter(p => !S.seen.has(p.id));
    if (S.mode === 'theme') pool = pool.filter(p => p.themes.includes(S.theme));
    if (!pool.length) { S.seen.clear(); pool = S.mode === 'theme' ? PZ.filter(p => p.themes.includes(S.theme)) : PZ; }
    pool = [...pool].sort((a, b) => Math.abs(a.rating - target) - Math.abs(b.rating - target)).slice(0, 12);
    return pool[Math.floor(Math.random() * pool.length)];
  },
  async next() {
    const S = this.s;
    if (S.mode === 'mistakes') {
      const m = S.mistakeQueue.shift(); if (!m) { sfx('win'); toast('All mistakes practiced! 🎉'); return this.home(); }
      return this.load({ id: m.id, fen: m.fen, setup: null, solution: m.best.slice(0, 1), rating: null, themes: [m.cls], note: `From ${m.source}. You played ${m.played}.`, mistake: m });
    }
    if (S.mode === 'daily') { const p = await todaysDaily() || dailyPuzzle(await loadPuzzles()); if (S.dead || !p) return this.home(); return this.load({ id: p.id, fen: p.fen, setup: p.moves[0], solution: p.moves.slice(1), rating: p.rating, themes: p.themes, note: '☀️ Daily puzzle · ' + new Date().toLocaleDateString() }); }
    const p = await this.pick(); if (S.dead) return; if (!p) { toast('No puzzles available yet'); return this.home(); }
    this.load({ id: p.id, fen: p.fen, setup: p.moves[0], solution: p.moves.slice(1), rating: p.rating, themes: p.themes });
  },
  startExternal(x) {
    const c = new Chess(); try { c.loadPgn(x.pgn); } catch {}
    const sol = c.history({ verbose: true }).map(m => m.from + m.to + (m.promotion || ''));
    this.s.mode = 'external'; this.load({ id: 'ext', fen: x.fen, setup: null, solution: sol, rating: null, themes: [], note: x.title });
  },
  load(pz) {
    const S = this.s; S.pz = pz; S.step = 0; S.failed = false; S.hinted = false; S.active = false;
    S.model = new GameModel(pz.fen);
    S.user = pz.setup ? (pz.fen.split(' ')[1] === 'w' ? 'b' : 'w') : pz.fen.split(' ')[1];
    S.gv.setOrientation(S.user === 'w' ? 'white' : 'black');
    S.gv.setPlayers({ name: 'White' }, { name: 'Black' });
    S.gv.board.setArrows([]); S.gv.board.setMarks({}); S.gv.board.setHighlights({});
    S.gv.show(S.model, { animate: false });
    this.panel();
    const begin = () => { S.active = true; this.status(`${S.user === 'w' ? 'White' : 'Black'} to move — find the best move`, 'turn-' + S.user); };
    if (pz.setup) setTimeout(() => { if (S.pz !== pz) return; const m = S.model.play(pz.setup); playMove(m, m?.check); S.gv.show(S.model); announceMove(m); begin(); }, 500);
    else begin();
  },
  panel() {
    const S = this.s; const pz = S.pz;
    const head = S.mode === 'rush' ? el('div.rush-head', S.rushClock = el('div.rush-clock', fmtClock(S.deadline - performance.now())), el('div.rush-score', S.score), el('div.strikes', '✗'.repeat(S.strikes) + '○'.repeat(3 - S.strikes)), S.battle ? (S.battleEl = el('div.rush-score.battle-bot', `${S.battle.ic} ${S.battle.score}`)) : '')
      : S.mode === 'streak' ? el('div.rush-head', el('div.rush-score', '🔥 ' + S.streak))
      : el('div.muted', pz.rating ? `Puzzle rating ${pz.rating} · Your rating ${rating('puzzles')}` : pz.note || '');
    S.statusEl = el('div.pz-status');
    S.panel.replaceChildren(el('div.panel-head', el('h2', { mode: '', rated: '🎯 Rated', rush: S.battle ? '⚔️ vs ' + S.battle.name : '🔥 Puzzle Sprint', streak: '📈 Streak', theme: '🏷 ' + (THEME_NAMES[S.theme] || S.theme), mistakes: '🧠 Your mistakes', daily: '☀️ Daily puzzle', external: '☀️ Chess.com puzzle' }[S.mode] || '🧩 Puzzle'), head),
      el('div.panel-scroll', S.statusEl, pz.note && S.mode === 'mistakes' ? el('p.muted.small', pz.note) : '',
        S.themesEl = el('div.themes-reveal')),
      el('div.panel-foot.actions',
        S.mode !== 'rush' && S.mode !== 'streak' ? el('button.btn', { onclick: () => this.hint() }, '💡 Hint') : '',
        S.mode !== 'rush' && S.mode !== 'streak' ? el('button.btn', { onclick: () => this.reveal() }, '👁 Solution') : '',
        S.nextBtn = el('button.btn.primary', { onclick: () => this.next(), hidden: S.mode === 'rush' || S.mode === 'streak' }, 'Next ⟶'),
        el('button.btn', { onclick: () => this.home() }, '⌂')));
  },
  status(text, cls = '') { this.s.statusEl.className = 'pz-status ' + cls; this.s.statusEl.textContent = text; },

  async move(uci) {
    const S = this.s; if (!S.active) return;
    const expected = S.pz.solution[S.step];
    const before = S.model.fen;
    const m = S.model.play(uci); if (!m) return;
    playMove(m, m.check); S.gv.show(S.model);
    let ok = uci === expected || (expected && uci.slice(0, 4) === expected.slice(0, 4) && !expected[4]);
    if (!ok && m.mate) ok = true; // any checkmate is fine
    if (!ok && S.mode === 'mistakes') { // accept moves nearly as good as the engine's
      const r = await engine('coach').analyse(before, { depth: 12, multipv: 1, searchmoves: [uci] });
      const b = await engine('coach').analyse(before, { depth: 12 });
      if (r.lines[0] && b.lines[0] && lineCp(b.lines[0]) - lineCp(r.lines[0]) < 40) ok = true;
    }
    if (!ok) return this.wrong(uci);
    S.step++;
    S.gv.board.setHighlights({ [m.to]: 'good' });
    if (S.step >= S.pz.solution.length || m.mate) return this.solved();
    this.status('✓ Correct — keep going!', 'good');
    S.active = false;
    setTimeout(() => { if (S.dead) return; const r = S.model.play(S.pz.solution[S.step]); S.step++; playMove(r, r?.check); S.gv.show(S.model); announceMove(r); S.gv.board.setHighlights({}); S.active = true; this.status('Your move', 'turn-' + S.user); }, 450);
  },
  wrong(uci) {
    const S = this.s; sfx('wrong'); S.gv.board.setHighlights({ [uci.slice(2, 4)]: 'bad' });
    const firstFail = !S.failed; S.failed = true;
    if (firstFail) this.grade(0);
    if (S.mode === 'rush') { S.strikes++; this.panel(); if (S.strikes >= 3) return this.endRun(); this.status('✗ Wrong', 'bad'); setTimeout(() => !S.dead && this.next(), 700); return; }
    if (S.mode === 'streak') { this.status('✗ Streak over', 'bad'); return setTimeout(() => this.endRun(), 800); }
    this.status('✗ Not the move. Try again, or see the solution.', 'bad');
    S.active = false;
    setTimeout(() => { if (S.dead) return; S.model.undo(); S.gv.show(S.model); S.gv.board.setHighlights({}); S.active = true; }, 600);
  },
  solved() {
    const S = this.s; S.active = false; sfx('correct');
    if (!S.failed) this.grade(1);
    S.seen.add(S.pz.id); store.set('seenPuzzles', [...S.seen].slice(-3000));
    logActivity('puzzles');
    S.themesEl.replaceChildren(...S.pz.themes.map(t => el('span.chip', THEME_NAMES[t] || t)), this.explainBtn());
    if (S.mode === 'mistakes' && S.pz.mistake) { const id = S.pz.mistake.id; store.update('mistakes', [], l => { const x = l.find(y => y.id === id); if (x) x.solved++; }); }
    if (S.mode === 'daily') { markDaily(!S.failed); S.nextBtn.textContent = 'Rated puzzles ⟶'; S.mode = 'rated'; }
    if (S.mode === 'rush') { S.score++; this.panel(); return setTimeout(() => !S.dead && this.next(), 350); }
    if (S.mode === 'streak') { S.streak++; return setTimeout(() => !S.dead && this.next(), 500); }
    this.status(S.failed ? 'Solved (with help)' : '🎉 Solved!', 'good');
    S.nextBtn.hidden = false;
  },
  grade(score) {
    const S = this.s; if (S.mode !== 'rated' && S.mode !== 'theme') return; if (!S.pz.rating || S.graded === S.pz.id) return; S.graded = S.pz.id;
    const before = rating('puzzles'); const after = elo(before, S.pz.rating, score, 24); setRating('puzzles', after);
    toast(`Rating ${before} → ${after} (${after >= before ? '+' : ''}${after - before})`, score ? 'good' : 'bad');
  },
  explainBtn() {
    const S = this.s; const pz = S.pz; const m = new GameModel(pz.fen); if (pz.setup) m.play(pz.setup);
    const fen = m.fen; const sol = pz.solution[0];
    return el('button.btn.small.explain-btn', { onclick: () => openExplainer({ fen, played: null, title: 'puzzle', orientation: S.gv.orientation }) }, '🎓 Explain the solution');
  },
  hint() { const S = this.s; const u = S.pz.solution[S.step]; if (!u || !S.active) return; if (!S.failed) { S.failed = true; this.grade(0); } S.gv.board.setHighlights({ [u.slice(0, 2)]: 'hint' }); },
  async reveal() {
    const S = this.s; if (!S.failed) { S.failed = true; this.grade(0); } S.active = false;
    while (S.step < S.pz.solution.length && !S.dead) { const m = S.model.play(S.pz.solution[S.step++]); if (!m) break; playMove(m, m.check); S.gv.show(S.model); S.gv.board.setArrows([{ from: m.from, to: m.to, color: 'best' }]); await new Promise(r => setTimeout(r, 700)); }
    this.status('Solution shown', ''); S.nextBtn.hidden = false;
    S.themesEl.replaceChildren(...S.pz.themes.map(t => el('span.chip', THEME_NAMES[t] || t)), el('button.btn.small', { onclick: () => go('analysis', { fen: S.pz.fen }) }, 'Analyze'), this.explainBtn());
  },
  battlePick() {
    const S = this.s; const opps = [['🐢', 'Turtle', 0.09], ['🦊', 'Fox', 0.14], ['🦉', 'Owl', 0.2], ['🐉', 'Dragon', 0.28]];
    S.panel.replaceChildren(el('div.panel-head', el('button.link', { onclick: () => this.home() }, '⟵ Puzzles'), el('h2', '⚔️ Puzzle Duel')),
      el('div.panel-scroll', el('p.muted', 'Solve as many puzzles as you can in 3 minutes while a bot races you. Three strikes and you\'re out. Puzzles get harder as you go.'),
        el('div.bot-grid', opps.map(([ic, name, speed]) => el('div.bot-card', { onclick: () => { S.battle = { ic, name, speed, score: 0 }; this.startMode('rush', 180); } }, el('div.bot-emoji', ic), el('b', name), el('div.muted.small', `~${Math.round(speed * 180 / 1.6)} puzzles`))))));
  },
  tickBattle() {
    const S = this.s; if (!S.battle || S.mode !== 'rush') return;
    // the bot solves a puzzle every ~1/speed seconds on average, slowing down as puzzles get harder
    if (Math.random() < S.battle.speed / 5 * Math.max(0.35, 1 - S.battle.score * 0.025)) { S.battle.score++; if (S.battleEl) S.battleEl.textContent = `${S.battle.ic} ${S.battle.score}`; }
  },
  tickRush() {
    this.tickBattle();
    const S = this.s; const left = S.deadline - performance.now();
    if (S.rushClock) { S.rushClock.textContent = fmtClock(left); S.rushClock.classList.toggle('low', left < 20000); }
    if (left <= 0) this.endRun();
  },
  endBattle() {
    const S = this.s; const b = S.battle; S.battle = null; const won = S.score > b.score, tie = S.score === b.score;
    sfx(won ? 'win' : 'end'); import('../fx.js').then(fx => { fx.resultBanner(won ? 'You win!' : tie ? 'Draw!' : b.name + ' wins', won); if (won) fx.confetti(90); });
    if (won) { store.update('battleWins', {}, w => { w[b.name] = (w[b.name] || 0) + 1; }); import('../achievements.js').then(a => { a.unlock('battle'); if (b.name === 'Dragon') a.unlock('dragon'); }); }
    S.panel.replaceChildren(el('div.panel-head', el('h2', '⚔️ Duel over')),
      el('div.panel-scroll.center', el('div.battle-score', el('div', el('div.huge', S.score), 'You'), el('div.vs', 'vs'), el('div', el('div.huge', b.score), b.ic + ' ' + b.name)),
        el('p', won ? '🏆 Victory!' : tie ? '🤝 A tie — rematch?' : 'So close — try again!')),
      el('div.panel-foot.actions', el('button.btn.primary', { onclick: () => { S.battle = { ...b, score: 0 }; this.startMode('rush', 180); } }, 'Rematch'), el('button.btn', { onclick: () => this.battlePick() }, 'Other bot'), el('button.btn', { onclick: () => this.home() }, 'Puzzles home')));
  },
  endRun() {
    const S = this.s; clearInterval(S.timer); S.active = false;
    if (S.battle && S.mode === 'rush') return this.endBattle();
    const kind = S.mode === 'rush' ? 'rush' : 'streak'; const val = S.mode === 'rush' ? S.score : S.streak;
    const best = store.get('best', {}); const record = val > (best[kind] || 0); if (record) store.update('best', {}, b => { b[kind] = val; });
    if (kind === 'rush') import('../challenges.js').then(c => c.recordMax('sprint', val)).catch(() => {});
    sfx(record ? 'win' : 'end');
    S.panel.replaceChildren(el('div.panel-head', el('h2', S.mode === 'rush' ? '🔥 Sprint over' : '📈 Streak over')),
      el('div.panel-scroll.center', el('div.huge', val), el('p', record ? '🏆 New personal best!' : `Best: ${best[kind] || 0}`)),
      el('div.panel-foot.actions', el('button.btn.primary', { onclick: () => this.startMode(S.mode, S.rushLen) }, 'Again'), el('button.btn', { onclick: () => this.home() }, 'Puzzles home')));
  },
};
