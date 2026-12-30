// Chess.com: link by username (public API), ratings, game list, insights, review, daily puzzle, and the chess.com window.
import { el, store, getJSON, httpGet, toast, isNative, native } from '../util.js';
import { go } from '../app.js';
import { ccBotGames, syncBotGames, ccLiveGames } from '../gamesdb.js';
import * as PL from './ccplayers.js';

const API = 'https://api.chess.com/pub';
const TC = { rapid: '⏱ Rapid', blitz: '⚡ Blitz', bullet: '🔫 Bullet', daily: '☀️ Daily' };
const RES = { win: 'W', checkmated: 'L', agreed: 'D', repetition: 'D', timeout: 'L', resigned: 'L', stalemate: 'D', lose: 'L', insufficient: 'D', '50move': 'D', abandoned: 'L', kingofthehill: 'L', threecheck: 'L', timevsinsufficient: 'D', bughousepartnerlose: 'L' };

export function openChessComWindow(path = '') {
  if (isNative) native('openSite', { site: 'chesscom', url: 'https://www.chess.com/' + path }).catch(e => toast(e.message, 'bad'));
  else window.open('https://www.chess.com/' + path, '_blank');
}

/** fetch the user's most recent finished game (used by the chess.com window's "Review" button too) */
export async function latestGame(user) {
  const arch = (await getJSON(`${API}/player/${user}/games/archives`)).archives || [];
  for (let i = arch.length - 1; i >= Math.max(0, arch.length - 2); i--) { const g = (await getJSON(arch[i])).games || []; const std = g.filter(x => x.rules === 'chess' && x.pgn); if (std.length) return std.sort((a, b) => b.end_time - a.end_time)[0]; }
  return null;
}
export function reviewChessComGame(g, user) {
  const color = g.white.username.toLowerCase() === user.toLowerCase() ? 'w' : 'b';
  go('review', { pgn: g.pgn, userColor: color, username: user });
}

export default {
  id: 'chesscom', title: 'Chess.com', icon: '🌐',
  mount(main, params = {}) {
    this.s = { main, user: store.get('chesscomUser', ''), games: [], months: [], tab: params.tab || 'games', player: params.player || null, filter: { kind: 'live', tc: 'all', res: 'all', color: 'all' } };
    this.root = el('div.view.page'); main.append(this.root);
    this.s.user ? this.load() : this.linkScreen();
  },
  unmount() { this.root.remove(); this.s.dead = true; },

  linkScreen(err) {
    const inp = el('input.big-input', { placeholder: 'Your chess.com username', value: this.s.user || '', onkeydown: e => e.key === 'Enter' && link() });
    const link = () => { const u = inp.value.trim(); if (!u) return; this.s.user = u; store.set('chesscomUser', u); this.root.replaceChildren(el('div.center.pad', 'Loading…')); this.load(); };
    this.root.replaceChildren(el('div.link-card',
      el('div.big-icon', '🌐'), el('h1', 'Link your Chess.com account'),
      el('p.muted', 'Enter your username to bring in your ratings, stats and games. Every game can be reviewed with Stockfish, and your mistakes become practice puzzles.'),
      err ? el('p.bad', err) : '',
      el('div.row', inp, el('button.btn.primary.big', { onclick: link }, 'Link')),
      el('div.divider', 'or'),
      el('button.btn.big', { onclick: () => openChessComWindow('login') }, '🔐 Sign in & play on chess.com'),
      el('p.muted.small', 'The chess.com window only loads chess.com. When a game finishes, press “Review this game” in that window to analyse it here.')));
  },

  async load() {
    const S = this.s; const u = S.user;
    this.root.replaceChildren(el('div.center.pad.muted', 'Loading ' + u + '…'));
    try {
      const [profile, stats, arch] = await Promise.all([getJSON(`${API}/player/${u}`), getJSON(`${API}/player/${u}/stats`), getJSON(`${API}/player/${u}/games/archives`)]);
      S.profile = profile; S.stats = stats; S.months = (arch.archives || []).slice().reverse(); S.loadedMonths = 0; S.games = [];
      await this.loadMore(2);
      if (S.dead) return;
      this.render();
    } catch (e) { if (!S.dead) this.linkScreen(`Couldn't load “${u}”: ${e.message}. Check the spelling (and your internet connection).`); }
  },
  async loadMore(n = 1) {
    const S = this.s;
    for (let i = 0; i < n && S.loadedMonths < S.months.length; i++) {
      const url = S.months[S.loadedMonths++];
      const g = (await getJSON(url)).games || [];
      if (g.length && !g.some(x => x.pgn)) { // some archives omit PGNs: fetch the month's PGN file and match by link
        try { const all = (await httpGet(url + '/pgn')).split(/\n\n(?=\[Event )/); for (const x of g) x.pgn = all.find(p => x.url && p.includes(x.url)) || null; } catch {}
      }
      S.games.push(...g.filter(x => x.pgn));
    }
    S.games.sort((a, b) => b.end_time - a.end_time);
  },

  me(g) { const w = g.white.username.toLowerCase() === this.s.user.toLowerCase(); return { color: w ? 'w' : 'b', me: w ? g.white : g.black, opp: w ? g.black : g.white }; },
  result(g) { const r = this.me(g).me.result; return RES[r] || (r === 'win' ? 'W' : 'L'); },
  opening(g) { const m = /openings\/([^"]+)$/.exec(g.eco || ''); return m ? decodeURIComponent(m[1]).replace(/-/g, ' ').replace(/\s\d.*$/, '') : ''; },

  render() {
    const S = this.s; const p = S.profile, st = S.stats;
    const rc = (key, label) => { const x = st['chess_' + key]; if (!x) return ''; const r = x.record || {};
      return el('div.rcard', el('div.rlabel', label), el('div.rnum', x.last?.rating ?? '–'), el('div.rsub', `Best ${x.best?.rating ?? '–'}`), el('div.rsub', `${r.win || 0}W / ${r.loss || 0}L / ${r.draw || 0}D`)); };
    const extra = [st.tactics?.highest && el('div.rcard', el('div.rlabel', '🧩 Puzzles'), el('div.rnum', st.tactics.highest.rating), el('div.rsub', 'Highest')),
      st.puzzle_rush?.best && el('div.rcard', el('div.rlabel', '🔥 Chess.com puzzle rush'), el('div.rnum', st.puzzle_rush.best.score), el('div.rsub', 'Best score'))];
    const tabs = el('div.tabs', [['games', 'Games'], ['insights', 'Insights'], ['players', '👥 Other players'], ['daily', 'Daily puzzle']].map(([k, l]) => el('button' + (S.tab === k ? '.on' : ''), { onclick: () => { S.tab = k; if (k === 'players') S.player = null; this.render(); } }, l)));
    this.body = el('div.tab-body');
    this.root.replaceChildren(
      el('div.cc-head',
        el('div.cc-avatar', { style: p.avatar ? { backgroundImage: `url(${p.avatar})` } : {} }, p.avatar ? '' : '♟'),
        el('div.grow', el('h1', p.username || S.user, p.title ? el('span.title-badge', p.title) : ''), el('div.muted', [p.name, p.location, p.followers != null ? `${p.followers} followers` : '', p.joined ? 'Joined ' + new Date(p.joined * 1000).toLocaleDateString() : ''].filter(Boolean).join(' · '))),
        el('div.col', el('button.btn.primary', { onclick: () => openChessComWindow('play/online') }, '▶ Play on chess.com'),
          el('button.btn', { onclick: () => this.reviewLatest() }, '🔍 Review my last game'),
          el('button.btn.small', { onclick: () => { store.set('chesscomUser', ''); this.s.user = ''; this.linkScreen(); } }, 'Unlink'))),
      el('div.rcards', rc('rapid', TC.rapid), rc('blitz', TC.blitz), rc('bullet', TC.bullet), rc('daily', TC.daily), ...extra.filter(Boolean)),
      tabs, this.body);
    this[S.tab]();
  },

  async reviewLatest() { const S = this.s; const g = S.games.find(x => x.rules === 'chess') || await latestGame(S.user); if (!g) return toast('No finished games found'); reviewChessComGame(g, S.user); },

  games() {
    const S = this.s; const f = S.filter;
    const seg = (key, opts) => el('div.seg.small', opts.map(([l, v]) => el('button' + (f[key] === v ? '.on' : ''), { onclick: () => { f[key] = v; this.games(); } }, l)));
    if (f.kind === 'bots') return this.botGames(seg);
    const list = S.games.filter(g => g.rules === 'chess' && (f.tc === 'all' || g.time_class === f.tc) && (f.color === 'all' || this.me(g).color === f.color) && (f.res === 'all' || this.result(g) === f.res));
    const rows = list.slice(0, 300).map(g => {
      const { color, me, opp } = this.me(g); const r = this.result(g);
      const acc = g.accuracies ? g.accuracies[color === 'w' ? 'white' : 'black'] : null;
      return el('div.grow-row', { onclick: () => reviewChessComGame(g, S.user) },
        el('span.res.' + r, r), el('span.tc', TC[g.time_class]?.split(' ')[0] || ''),
        el('span.side', color === 'w' ? '♔' : '♚'),
        el('div.grow', el('div', el('b', opp.username), ` (${opp.rating})`, el('span.muted', `  you ${me.rating}`)), el('div.muted.small', this.opening(g))),
        acc ? el('span.acc-chip', acc.toFixed(1)) : '',
        el('span.muted.small', new Date(g.end_time * 1000).toLocaleDateString()),
        el('button.btn.small', { title: 'See ' + opp.username, onclick: e => { e.stopPropagation(); this.openPlayer(opp.username); } }, '👤'),
        el('button.btn.small', { onclick: e => { e.stopPropagation(); reviewChessComGame(g, S.user); } }, 'Review'));
    });
    this.body.replaceChildren(
      el('div.row.filters', seg('kind', [['🌐 Live & daily', 'live'], [`🤖 Bots (${ccBotGames().length})`, 'bots']]), seg('tc', [['All', 'all'], ['Rapid', 'rapid'], ['Blitz', 'blitz'], ['Bullet', 'bullet'], ['Daily', 'daily']]), seg('res', [['Any', 'all'], ['Wins', 'W'], ['Losses', 'L'], ['Draws', 'D']]), seg('color', [['Both', 'all'], ['White', 'w'], ['Black', 'b']])),
      el('div.game-rows', rows.length ? rows : el('div.muted.pad', 'No games match.')),
      S.loadedMonths < S.months.length ? el('button.btn.center-btn', { onclick: async e => { e.target.textContent = 'Loading…'; await this.loadMore(1); this.games(); } }, `Load older games (${S.months.length - S.loadedMonths} more months)`) : '');
  },

  botGames(seg) {
    const S = this.s, f = S.filter; const res = { W: 'W', L: 'L', D: 'D' };
    const list = ccBotGames().filter(g => (f.res === 'all' || g.res === f.res) && (f.color === 'all' || g.userColor === f.color));
    this.body.replaceChildren(
      el('div.row.filters', seg('kind', [['🌐 Live & daily', 'live'], [`🤖 Bots (${ccBotGames().length})`, 'bots']]), seg('res', [['Any', 'all'], ['Wins', 'W'], ['Losses', 'L'], ['Draws', 'D']]), seg('color', [['Both', 'all'], ['White', 'w'], ['Black', 'b']]),
        el('button.btn.small.primary', { onclick: async e => { const b = e.target; b.disabled = true; try { const r = await syncBotGames({ onProgress: p => b.textContent = p }); toast(`${r.added} new bot games${r.signedOut && !r.added ? ' — sign in to chess.com in its window first' : ''}`, r.added ? 'good' : ''); } catch (x) { toast(x.message, 'bad'); } this.games(); } }, '🔄 Sync bot games')),
      el('p.muted.small', 'Chess.com\'s public API leaves out games vs its computer bots, so these are read from your own signed-in Chess.com window (Mac app). You can also import bot-game PGNs in My games.'),
      el('div.game-rows', list.length ? list.slice(0, 400).map(g => el('div.grow-row', { onclick: () => go('review', { pgn: g.pgn, userColor: g.userColor }) },
        el('span.res.' + g.res, res[g.res] || '–'), el('span.tc', '🤖'), el('span.side', g.userColor === 'w' ? '♔' : '♚'),
        el('div.grow', el('div', el('b', g.opp?.name || '?'), g.opp?.rating ? ` (${g.opp.rating})` : '')), el('span.muted.small', new Date(g.date).toLocaleDateString()),
        el('button.btn.small', { onclick: e => { e.stopPropagation(); go('review', { pgn: g.pgn, userColor: g.userColor }); } }, 'Review'))) : el('div.muted.pad', 'No bot games yet — press “Sync bot games”.')));
  },
  openPlayer(name) { this.s.tab = 'players'; this.s.player = name; this.render(); },
  players() { PL.render(this); },

  insights() {
    const S = this.s; const gs = S.games.filter(g => g.rules === 'chess'); if (!gs.length) return this.body.replaceChildren(el('div.muted.pad', 'No games yet.'));
    const score = list => { const w = list.filter(g => this.result(g) === 'W').length, d = list.filter(g => this.result(g) === 'D').length; return { n: list.length, w, d, l: list.length - w - d, pct: list.length ? Math.round((w + d / 2) / list.length * 100) : 0 }; };
    const bar = (label, s) => el('div.wdl', el('div.wdl-label', label, el('span.muted', ` ${s.n} games · ${s.pct}%`)),
      el('div.wdl-bar', el('span.w', { style: { flex: s.w } }, s.w || ''), el('span.d', { style: { flex: s.d } }, s.d || ''), el('span.l', { style: { flex: s.l } }, s.l || '')));
    const byOpening = {}; gs.forEach(g => { const o = this.opening(g) || 'Unknown'; const c = this.me(g).color; const k = (c === 'w' ? '♔ ' : '♚ ') + o; (byOpening[k] = byOpening[k] || []).push(g); });
    const ops = Object.entries(byOpening).filter(([, l]) => l.length >= 2).sort((a, b) => b[1].length - a[1].length).slice(0, 12);
    const how = {}; gs.forEach(g => { const r = this.me(g).me.result; if (r !== 'win') how[r] = (how[r] || 0) + 1; });
    const wins = {}; gs.forEach(g => { if (this.me(g).me.result === 'win') { const r = this.me(g).opp.result; wins[r] = (wins[r] || 0) + 1; } });
    const best = gs.filter(g => this.result(g) === 'W').sort((a, b) => this.me(b).opp.rating - this.me(a).opp.rating)[0];
    const accs = gs.map(g => g.accuracies?.[this.me(g).color === 'w' ? 'white' : 'black']).filter(Boolean);
    const weakest = ops.map(([k, l]) => [k, score(l)]).filter(([, s]) => s.n >= 3).sort((a, b) => a[1].pct - b[1].pct)[0];
    const tips = [];
    if ((how.timeout || 0) > gs.length * 0.1) tips.push('⏱ You lose a lot on time. Try longer time controls or move faster in simple positions.');
    if ((how.checkmated || 0) > (how.resigned || 0)) tips.push('👑 Many losses are by checkmate. Do the "Checkmate patterns" course and watch for back-rank weaknesses.');
    if (weakest && weakest[1].pct < 45) tips.push(`📖 Your weakest opening is ${weakest[0]} (${weakest[1].pct}%). Study it in the Openings trainer.`);
    if (accs.length && accs.reduce((a, b) => a + b, 0) / accs.length < 75) tips.push('🧩 Your average accuracy is below 75. Daily tactics puzzles will help most.');
    const c = el('canvas.rating-chart', { width: 900, height: 220 });
    this.body.replaceChildren(el('div.insights',
      tips.length ? el('div.card', el('h3', '🎯 What to work on'), ...tips.map(t => el('p', t))) : '',
      el('div.card', el('h3', `Results (last ${gs.length} games)`), bar('Overall', score(gs)), bar('As White', score(gs.filter(g => this.me(g).color === 'w'))), bar('As Black', score(gs.filter(g => this.me(g).color === 'b'))),
        ...Object.keys(TC).map(k => { const l = gs.filter(g => g.time_class === k); return l.length ? bar(TC[k], score(l)) : ''; })),
      el('div.card', el('h3', '📈 Rating trend'), c),
      el('div.card', el('h3', '📖 Openings'), ...ops.map(([k, l]) => bar(k, score(l)))),
      el('div.card.two', el('div', el('h3', 'How you lose'), ...Object.entries(how).sort((a, b) => b[1] - a[1]).map(([k, n]) => el('div.kv', el('span', k), el('b', n)))),
        el('div', el('h3', 'How you win'), ...Object.entries(wins).sort((a, b) => b[1] - a[1]).map(([k, n]) => el('div.kv', el('span', 'opponent ' + k), el('b', n))))),
      el('div.card', el('h3', 'Highlights'),
        best ? el('div.kv', el('span', 'Best win'), el('b', { onclick: () => reviewChessComGame(best, S.user), style: { cursor: 'pointer' } }, `${this.me(best).opp.username} (${this.me(best).opp.rating}) →`)) : '',
        accs.length ? el('div.kv', el('span', 'Average accuracy (reviewed on chess.com)'), el('b', (accs.reduce((a, b) => a + b, 0) / accs.length).toFixed(1))) : '',
        el('div.kv', el('span', 'Average game length'), el('b', Math.round(gs.reduce((a, g) => a + (g.pgn.match(/\d+\.\s/g) || []).length, 0) / gs.length) + ' moves')))));
    // rating chart
    requestAnimationFrame(() => {
      const g = c.getContext('2d'); const W = c.width = c.clientWidth * 2, H = c.height = 360; g.clearRect(0, 0, W, H);
      const cols = { rapid: '#81b64c', blitz: '#f7c631', bullet: '#e5734a', daily: '#5c8bb0' };
      const series = Object.keys(cols).map(k => [k, gs.filter(x => x.time_class === k).map(x => [x.end_time, this.me(x).me.rating]).sort((a, b) => a[0] - b[0])]).filter(([, s]) => s.length > 1);
      if (!series.length) return;
      const all = series.flatMap(([, s]) => s); const t0 = Math.min(...all.map(x => x[0])), t1 = Math.max(...all.map(x => x[0])); const r0 = Math.min(...all.map(x => x[1])) - 30, r1 = Math.max(...all.map(x => x[1])) + 30;
      g.font = '22px system-ui'; g.fillStyle = '#999'; for (let i = 0; i <= 4; i++) { const r = r0 + (r1 - r0) * i / 4; const y = H - 30 - (H - 50) * i / 4; g.fillText(Math.round(r), 4, y + 6); g.strokeStyle = '#ffffff14'; g.beginPath(); g.moveTo(70, y); g.lineTo(W, y); g.stroke(); }
      series.forEach(([k, s], si) => { g.strokeStyle = cols[k]; g.lineWidth = 4; g.beginPath(); s.forEach(([t, r], i) => { const x = 70 + (W - 80) * (t - t0) / Math.max(1, t1 - t0), y = H - 30 - (H - 50) * (r - r0) / (r1 - r0); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); g.fillStyle = cols[k]; g.fillText(k, 80 + si * 110, 24); });
    });
  },

  async daily() {
    this.body.replaceChildren(el('div.muted.pad', 'Loading daily puzzle…'));
    try {
      const pz = await getJSON(`${API}/puzzle`);
      this.body.replaceChildren(el('div.card', el('h3', '☀️ ' + pz.title), el('p.muted', 'Chess.com\'s daily puzzle. Solve it in the puzzle trainer:'),
        el('button.btn.primary', { onclick: () => go('puzzles', { external: { fen: pz.fen, pgn: pz.pgn, title: pz.title } }) }, 'Solve it'),
        el('button.btn', { onclick: async () => { const r = await getJSON(`${API}/puzzle/random`); go('puzzles', { external: { fen: r.fen, pgn: r.pgn, title: r.title } }); } }, '🎲 Random chess.com puzzle')));
    } catch (e) { this.body.replaceChildren(el('div.bad.pad', 'Could not load the daily puzzle: ' + e.message)); }
  },
};
