// Home dashboard: quick actions, ratings, streak, daily goals, recent games, suggestions.
import { el, store, isStore, feature, native, toast } from '../util.js';
import { builtinName } from '../engine.js';
import { challengesCard } from '../challenges.js';
import { planCard } from './plan.js';
import { go } from '../app.js';
import { rating, games, streakDays, today, mistakes } from '../history.js';
import { botById } from '../bots.js';
import { dayKey, dailyStreak } from './puzzles.js';
import { pieceNode } from '../board.js';
const pic = (code, emoji) => store.get('settings', {}).menuIcons === 'emoji' ? emoji : el('span.tile-piece', pieceNode(code, 'menu-piece'));

export default {
  id: 'home', title: 'Home', icon: '⌂',
  /** 📖 Opening of the day (same for everyone each day, named lines of 3+ moves) */
  openingCard() {
    const host = el('div.card.ood-card'); const k = dayKey();
    import('../data/openings.js').then(({ OPENINGS }) => {
      const pool = OPENINGS.filter(o => o.moves.split(' ').length >= 4 && o.idea); if (!pool.length) return;
      let h = 7; for (const c of k + 'open') h = (h * 31 + c.charCodeAt(0)) >>> 0; const o = pool[h % pool.length];
      const moves = o.moves.split(' ').map((m, i) => (i % 2 ? '' : (i / 2 + 1) + '. ') + m).join(' ');
      host.append(el('div.row', el('div.grow', el('div.muted.small', '📖 OPENING OF THE DAY · ' + o.eco), el('h3', o.name), el('div.ood-moves', moves), el('p.muted', o.idea)),
        el('div.col', el('button.btn.primary', { onclick: () => go('openings', { preview: o.name }) }, 'Explore'), el('button.btn', { onclick: () => go('openings', { tab: 'train', train: o.name }) }, '🏋️ Practise'))));
    });
    return host;
  },
  /** 📅 This week: activity per day plus wins / puzzles / accuracy */
  weekCard() {
    const act = store.get('activity', {}); const days = []; const d = new Date(); d.setDate(d.getDate() - 6);
    for (let i = 0; i < 7; i++) { const k = d.toISOString().slice(0, 10); const a = act[k] || {}; days.push([d.toLocaleDateString(undefined, { weekday: 'narrow' }), Object.values(a).reduce((x, y) => x + y, 0), k]); d.setDate(d.getDate() + 1); }
    const since = Date.now() - 7 * 864e5; const wk = games().filter(g => g.date >= since && g.userColor);
    const won = wk.filter(g => g.result !== '1/2-1/2' && (g.result === '1-0') === (g.userColor === 'w')).length;
    const accs = wk.map(g => g.accuracy && (g.userColor === 'b' ? g.accuracy.b : g.accuracy.w)).filter(x => x != null);
    const pz = days.reduce((n, [, , k]) => n + ((act[k] || {}).puzzles || 0), 0);
    const max = Math.max(1, ...days.map(x => x[1]));
    if (!days.some(x => x[1]) && !wk.length) return '';
    return el('div.card.week-card', el('h3', '📅 This week'),
      el('div.week-row',
        el('div.week-bars', days.map(([lbl, n]) => el('div.wb', el('div.wb-bar' + (n ? '.on' : ''), { style: { height: Math.max(4, n / max * 52) + 'px' }, title: n + ' activities' }), el('div.wb-l', lbl)))),
        el('div.week-stats',
          el('div', el('b', wk.length), el('span.muted.small', ' games')), el('div', el('b', won), el('span.muted.small', ' wins')),
          el('div', el('b', pz), el('span.muted.small', ' puzzles')), accs.length ? el('div', el('b', Math.round(accs.reduce((a, b) => a + b, 0) / accs.length) + '%'), el('span.muted.small', ' avg accuracy')) : '')));
  },
  mount(main) {
    const t = today(); const recent = games().slice(0, 6); const mist = mistakes().filter(m => !m.solved).length;
    const tile = (icon, title, sub, fn, cls = '') => el('div.tile' + cls, { onclick: fn }, el('div.tile-icon', icon), el('div.tile-title', title), el('div.tile-sub', sub));
    const user = store.get('chesscomUser', '');
    const tips = [];
    if (mist) tips.push(['🧠', `${mist} positions from your games are waiting as puzzles.`, () => go('puzzles', { mode: 'mistakes' })]);
    const lastBot = games().find(g => g.mode === 'bot');
    if (lastBot && !lastBot.accuracy) tips.push(['🔍', 'Review your last game against ' + (botById(lastBot.botId)?.name || 'a bot') + '.', () => go('review', { pgn: lastBot.pgn, gameId: lastBot.id, userColor: lastBot.userColor })]);
    if (!Object.keys(store.get('lessonsDone', {})).length) tips.push(['🎓', 'Start with the first lesson — the fundamentals make everything else easier.', () => go('learn')]);
    if (!user) tips.push(isStore ? ['📥', 'Import your finished online games by username to recap them here.', () => go('chesscom')] : ['🌐', 'Link your chess.com account to review your online games.', () => go('chesscom')]);
    this.root = el('div.view.page.home',
      el('div.home-hero', el('div', el('h1', 'Chess'), el('div.muted', `Play, review, and train — no ads, all offline with ${builtinName()}.`)),
        el('div.stat-row',
          el('div.stat', el('div.stat-num', '🔥 ' + streakDays()), el('div.stat-label', 'day streak')),
          el('div.stat', el('div.stat-num', rating('bots')), el('div.stat-label', 'vs bots')),
          el('div.stat', el('div.stat-num', rating('puzzles')), el('div.stat-label', 'puzzles')),
          el('div.stat', el('div.stat-num', (store.get('best', {}).rush || 0)), el('div.stat-label', 'best sprint')))),
      el('div.tiles',
        tile(pic('wP', '♟'), 'Play a bot', 'With live coach', () => go('play'), '.big.green'),
        tile('☀️', 'Daily puzzle', store.get('daily', {})[dayKey()] ? `✅ Done · ${dailyStreak()}-day streak` : 'New puzzle today', () => go('puzzles', { mode: 'daily' }), store.get('daily', {})[dayKey()] ? '' : '.glow'),
        tile('🧩', 'Puzzles', `Rating ${rating('puzzles')}`, () => go('puzzles')),
        tile('🔥', 'Puzzle Sprint', '3 minutes', () => go('puzzles', { mode: 'rush', theme: 180 })),
        tile('🎓', 'Lessons', 'Step-by-step courses', () => go('learn')),
        tile('📖', 'Openings', 'Explorer & trainer', () => go('openings')),
        tile(pic('wR', '♔'), 'Endgames', 'Drills vs the engine', () => go('endgames')),
        tile('🎯', 'Trainers', 'Vision · Guess the Move', () => go('trainers')),
        tile('🏆', 'Achievements', 'Badges you\'ve earned', () => go('awards')),
        tile('🔬', 'Analysis', 'Free board + engine', () => go('analysis')),
        ...(isStore ? [tile('📥', 'Import games', user || 'By username', () => go('chesscom'))] : [tile('🌐', 'Chess.com', user || 'Link account', () => go('chesscom')), tile('🧒', 'ChessKid', 'Play & review', () => go('chesskid'))]),
        feature('shareplay') ? tile('📡', 'Play a friend', 'SharePlay over FaceTime', () => go('play', { mode: 'shareplay' })) : ''),
      el('div.home-cols.home-daily', challengesCard(go), planCard()),
      feature('gamecenter') ? gcCard() : '',
      this.weekCard(), this.openingCard(),
      el('div.home-cols',
        el('div.card', el('h3', '💡 Suggested next'), tips.length ? '' : el('p.muted', 'You\'re all caught up. Try a daily challenge above!'), ...tips.map(([i, text, fn]) => el('div.tip', { onclick: fn }, el('span', i), el('span', text)))),
        el('div.card', el('h3', 'Recent games'), recent.length ? recent.map(g => el('div.recent', { onclick: () => go('review', { pgn: g.pgn, gameId: g.id, userColor: g.userColor }) },
          el('span.res.' + (g.result === '1/2-1/2' ? 'D' : (g.result === '1-0') === (g.userColor === 'w') ? 'W' : 'L'), g.result === '1/2-1/2' ? 'D' : (g.result === '1-0') === (g.userColor === 'w') ? 'W' : 'L'),
          el('span.grow', `${g.white} vs ${g.black}`), g.accuracy ? el('span.acc-chip', (g.userColor === 'b' ? g.accuracy.b : g.accuracy.w)?.toFixed(1)) : '', el('span.muted.small', new Date(g.date).toLocaleDateString()))) : el('div.muted', 'No games yet — play your first one!'),
          el('button.btn.small', { onclick: () => go('history') }, 'All games ⟶'))));
    main.append(this.root);
    this._ch = () => { const c = this.root.querySelector('.chal-card'); if (c) c.replaceWith(challengesCard(go)); }; window.addEventListener('challenges', this._ch);
    import('../challenges.js').then(c => c.checkChallenges());
  },
  unmount() { this.root.remove(); window.removeEventListener('challenges', this._ch); },
};

/** 🎮 Game Center (shown only when the shell offers it) */
export function gcCard() {
  const show = what => native('gcShow', { what }).catch(() => toast('Game Center is not available right now', 'bad'));
  return el('div.card.gc-card', el('div.row.wrap', el('div.grow.gc-text', el('h3', '🎮 Game Center'), el('div.muted.small', 'Your achievements and leaderboards, shared with friends.')),
    el('button.btn', { onclick: () => show('achievements') }, '🏆 Achievements'), el('button.btn', { onclick: () => show('leaderboards') }, '📊 Leaderboards')));
}
