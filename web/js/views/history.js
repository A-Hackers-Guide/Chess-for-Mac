// 📜 My games: every game (this app + chess.com live + chess.com bots + imported), Analyze all → True Elo, category ratings, study plan.
import { el, store, download, toast, modal, isNative, isStore, native } from '../util.js';
import { go } from '../app.js';
import { allGames, SOURCES, TCS, syncChessCom, syncBotGames, importPgnText, deleteGame, ccUser } from '../gamesdb.js';
import { analyzeAll, onJob, jobState, pauseJob, stopJob, trueElo, computeRatings, analysisOf, CAT_NAMES, matchLevel } from '../analyzeall.js';
import { catalogById } from '../engines.js';
import { shareWithAI } from '../shareai.js';

const RES_TXT = { W: 'W', L: 'L', D: 'D', '–': '–' };
const TC_ICON = { bullet: '🔫', blitz: '⚡', rapid: '⏱', daily: '☀️', bot: '🤖', other: '♟' };

export default {
  id: 'history', title: 'My games', icon: '📜',
  mount(main) {
    this.s = { main, f: { src: 'all', tc: 'all', res: 'all', q: '' }, show: 150, ...(this.s?.f ? { f: this.s.f } : {}) };
    this.root = el('div.view.page'); main.append(this.root);
    this.off = onJob(() => this.renderJob());
    this.render();
    if (ccUser() && Date.now() - store.get('ccSyncedAt', 0) > 6 * 3600e3) this.syncCC(true);
  },
  unmount() { this.s.dead = true; this.off?.(); this.root.remove(); },

  render() {
    const S = this.s;
    S.jobEl = el('div'); S.listEl = el('div');
    this.root.replaceChildren(
      el('div.row.wrap', el('h1.grow', '📜 My games'),
        el('button.btn', { onclick: () => isStore && !ccUser() ? go('chesscom') : this.syncCC() }, isStore ? '📥 Import games by username' : '🔄 Sync chess.com games'),
        isStore ? '' : el('button.btn', { onclick: () => this.syncBots() }, '🤖 Sync chess.com bot games'),
        el('button.btn', { onclick: () => this.importDialog() }, '📥 Import PGN'),
        el('button.btn.primary', { onclick: () => shareWithAI(this.filtered()) }, '🤖 Share with AI'),
        el('button.btn.small', { onclick: () => download('my-games.pgn', allGames().map(g => g.pgn).join('\n\n')) }, '⤓ Export all')),
      this.eloBlock(), S.jobEl, S.listEl);
    this.renderJob(); this.renderList();
  },

  // ---------- True Elo dashboard ----------
  eloBlock() {
    const r = trueElo();
    const btn = el('button.btn.primary.big', { onclick: () => this.startAnalyze() }, r ? '🧠 Analyze all (update)' : '🧠 Analyze all');
    if (!r) return el('div.card.elo-card', el('div.row', el('div.grow', el('h2', '🧠 Your True Elo'), el('p.muted', 'Analyze all checks every finished game with the engine, oldest first, then works out how strong you really are: results vs each opponent\'s rating, how well you played (accuracy, blunders, average loss per move), time control, colour and recent form. Then it tells you exactly what to study.')), btn));
    const chart = el('canvas.rating-chart', { width: 900, height: 200 });
    const card = (label, v, sub, gap) => el('div.cat-card' + (gap != null ? (gap <= -100 ? '.weak' : gap >= 100 ? '.strong' : '') : ''), el('div.cat-label', label), el('div.cat-num', v ?? '–'), sub ? el('div.cat-sub', sub) : '');
    const tc = Object.entries(r.tcs).map(([k, x]) => card(TCS[k], x.rating, `${x.n} game${x.n > 1 ? 's' : ''}${x.few ? ' · few' : ''}`, x.rating - r.rating));
    const col = [['w', '♔ As White'], ['b', '♚ As Black']].map(([k, l]) => r.colors[k] ? card(l, r.colors[k].rating, `${r.colors[k].n} games`, r.colors[k].rating - r.rating) : '');
    const skills = Object.entries(r.cats).map(([k, c]) => card(CAT_NAMES[k], c.rating, c.rating == null ? 'not enough data' : (c.rating - r.rating >= 0 ? '+' : '') + (c.rating - r.rating) + ' vs your level', c.rating == null ? null : c.rating - r.rating));
    const lvl = matchLevel(r.rating);
    const plan = r.plan || { focus: [], badOpenings: [], strengths: [] };
    const el2 = el('div.card.elo-card',
      el('div.row.wrap', el('div.elo-big', el('div.muted.small', 'TRUE ELO'), el('div.elo-num', r.rating), el('div.muted.small', `${r.games} games · ${r.analysed} analysed${r.avgAccuracy ? ` · avg accuracy ${r.avgAccuracy.toFixed(1)}` : ''}`)),
        el('div.grow', chart),
        el('div.col', btn, el('button.btn', { onclick: () => go('play', { cfg: { mode: 'bot', level: lvl }, matchMe: true }) }, `🎯 Play your level (${lvl})`))),
      el('h4', 'By time control & colour'), el('div.cat-grid', ...tc, ...col),
      el('h4', 'By skill'), el('div.cat-grid', ...skills),
      el('h3', '📚 What to work on to get stronger'),
      plan.focus.length ? plan.focus.map((it, i) => el('div.plan-item', el('div.plan-n', i + 1), el('div.grow', el('b', `${it.name}: ${it.rating} (${it.gap >= 0 ? '+' : ''}${it.gap})`), el('div.muted.small', it.why),
        el('div.row.wrap', it.links.map(([v, p, label]) => el('button.btn.small', { onclick: () => go(v, p) }, label)))))) : el('p.muted', 'No clear weak spot yet — analyse more games, or keep playing rated puzzles and bots at your level.'),
      plan.badOpenings.length ? el('div.plan-item', el('div.plan-n', '📖'), el('div.grow', el('b', 'Openings that are costing you points'), ...plan.badOpenings.map(o => el('div.small', `${o.name} — ${o.pct}% in ${o.n} games`)), el('button.btn.small', { onclick: () => go('openings') }, 'Study them in Openings'))) : '',
      el('div.plan-item', el('div.plan-n', '🧠'), el('div.grow', el('b', `Puzzles from your own mistakes (${store.get('mistakes', []).length})`), el('div.muted.small', 'Every blunder and mistake from your analysed games becomes a puzzle: find the move you missed.'), el('button.btn.small', { onclick: () => go('puzzles', { mode: 'mistakes' }) }, 'Solve them'))),
      plan.strengths.length ? el('p.muted.small', '💪 Strengths: ' + plan.strengths.map(s => `${s.name} (${s.rating})`).join(', ')) : '');
    requestAnimationFrame(() => drawLine(chart, r.hist));
    return el2;
  },
  async startAnalyze() {
    const n = allGames().filter(g => g.userColor && !analysisOf(g.key)).length;
    if (!n) { computeRatings(); this.render(); return toast('All games already analysed — ratings updated', 'good'); }
    analyzeAll().then(() => { if (!this.s.dead) this.render(); toast('Analysis finished — True Elo updated', 'good'); });
    this.renderJob();
  },
  renderJob() {
    const S = this.s, j = jobState(); if (!S.jobEl) return;
    if (!j || (!j.running && !j.paused)) return S.jobEl.replaceChildren();
    const eta = j.done ? Math.round((Date.now() - j.started) / j.done * (j.total - j.done) / 60000) : null;
    S.jobEl.replaceChildren(el('div.card.job-card', el('div.row', el('b.grow', `🧠 Analysing ${j.done} / ${j.total} games…`), el('span.muted.small', `${catalogById(j.engine)?.name || j.engine}${eta != null ? ` · ~${eta} min left` : ''}`),
      el('button.btn.small', { onclick: () => pauseJob(!j.paused) }, j.paused ? '▶ Resume' : '⏸ Pause'), el('button.btn.small', { onclick: () => { stopJob(); setTimeout(() => this.render(), 300); } }, '■ Stop')),
      el('div.progress', el('div.progress-fill', { style: { width: (j.total ? j.done / j.total * 100 : 0) + '%' } })), el('div.muted.small', j.current || '')));
  },

  // ---------- list ----------
  renderList() {
    const S = this.s, f = S.f; const all = allGames();
    const seg = (key, opts) => el('div.seg.small', opts.map(([l, v]) => el('button' + (f[key] === v ? '.on' : ''), { onclick: () => { f[key] = v; S.show = 150; this.renderList(); } }, l)));
    const q = f.q.toLowerCase();
    const list = this.filtered(all);
    const cnt = k => all.filter(g => g.source === k).length;
    const W = list.filter(g => g.res === 'W').length, L = list.filter(g => g.res === 'L').length, D = list.filter(g => g.res === 'D').length;
    const rows = list.slice(0, S.show).map(g => {
      const a = analysisOf(g.key); const acc = a?.accuracy ?? g.accuracy;
      return el('div.grow-row', { onclick: () => this.review(g) },
        el('span.res.' + g.res, RES_TXT[g.res] || '–'), el('span.tc', { title: TCS[g.tc] }, TC_ICON[g.tc] || ''), el('span.src-badge.src-' + g.source, { title: SOURCES[g.source] }, SOURCES[g.source].split(' ')[0]),
        el('span.side', g.userColor === 'w' ? '♔' : g.userColor === 'b' ? '♚' : ''),
        el('div.grow', el('div', el('b', g.opp?.name || `${g.white} vs ${g.black}`), g.opp?.rating ? ` (${g.opp.rating})` : '', g.myRating ? el('span.muted', `  you ${g.myRating}`) : ''),
          el('div.muted.small', [SOURCES[g.source], g.how, a ? `${a.blunders} blunders · ${a.mistakes} mistakes` : ''].filter(Boolean).join(' · '))),
        acc != null ? el('span.acc-chip', acc.toFixed(1)) : el('span.muted.small', 'not analysed'),
        el('span.muted.small', new Date(g.date).toLocaleDateString()),
        g.source === 'cc' && g.opp?.name ? el('button.btn.small', { title: 'See this player', onclick: e => { e.stopPropagation(); go('chesscom', { tab: 'players', player: g.opp.name }); } }, '👤') : '',
        el('button.btn.small', { onclick: e => { e.stopPropagation(); this.review(g); } }, 'Review'),
        el('button.icon-btn.small', { title: 'Remove from list', onclick: async e => { e.stopPropagation(); if (await modal('Remove game?', 'It will be hidden from My games (chess.com games come back if you clear hidden games).', [{ label: 'Cancel' }, { label: 'Remove', primary: true, value: 'y' }]) === 'y') { deleteGame(g.key); this.renderList(); } } }, '🗑'));
    });
    S.listEl.replaceChildren(
      el('div.row.wrap.filters', seg('src', [['All ' + all.length, 'all'], [`🏠 App ${cnt('app')}`, 'app'], ...(isStore ? [[`🌐 Public ${cnt('cc')}`, 'cc']] : [[`🌐 Chess.com ${cnt('cc')}`, 'cc'], [`🤖 Chess.com bots ${cnt('ccbot')}`, 'ccbot']]), [`📥 Imported ${cnt('imp')}`, 'imp']])),
      el('div.row.wrap.filters', seg('tc', [['Any', 'all'], ['🔫 Bullet', 'bullet'], ['⚡ Blitz', 'blitz'], ['⏱ Rapid', 'rapid'], ['☀️ Daily', 'daily'], ['🤖 Bots', 'bot']]),
        seg('res', [['Any', 'all'], ['Wins', 'W'], ['Losses', 'L'], ['Draws', 'D']]),
        el('input.search', { placeholder: 'Search player…', value: f.q, oninput: e => { f.q = e.target.value; clearTimeout(S.qt); S.qt = setTimeout(() => this.renderList(), 250); } }),
        el('span.muted.small', `${list.length} games · ${W}W ${L}L ${D}D`)),
      el('div.game-rows', rows.length ? rows : el('div.muted.pad', all.length ? 'No games match.' : isStore ? 'No games yet. Play here, or import your games by username.' : 'No games yet. Play here, or sync your chess.com games.')),
      list.length > S.show ? el('button.btn.center-btn', { onclick: () => { S.show += 300; this.renderList(); } }, `Show more (${list.length - S.show})`) : '');
  },
  filtered(all = allGames()) {
    const f = this.s.f, q = f.q.toLowerCase();
    return all.filter(g => (f.src === 'all' || g.source === f.src) && (f.tc === 'all' || g.tc === f.tc) && (f.res === 'all' || g.res === f.res) && (!q || `${g.white} ${g.black}`.toLowerCase().includes(q)));
  },
  review(g) { go('review', { pgn: g.pgn, userColor: g.userColor, gameId: g.id, username: g.source === 'cc' ? ccUser() : undefined }); },

  // ---------- syncing ----------
  async syncCC(quiet = false) {
    if (!ccUser()) { if (!quiet) { toast(isStore ? 'Enter a username first' : 'Link your chess.com username first'); go('chesscom'); } return; }
    const t = quiet ? null : toast(isStore ? 'Importing public games…' : 'Syncing chess.com games…');
    try { const r = await syncChessCom({ onProgress: p => { if (t) t.textContent = p; } }); if (!quiet) toast(`${isStore ? 'Imported' : 'Chess.com synced'}: ${r.months} months${r.added > 0 ? `, ${r.added} new games` : ''}`, 'good'); if (!this.s.dead) this.renderList(); }
    catch (e) { if (!quiet) toast((isStore ? 'Import failed: ' : 'Chess.com sync failed: ') + e.message, 'bad'); }
  },
  async syncBots() {
    if (!isNative) return this.importDialog('Bot-game sync needs the Mac app (it reads your signed-in Chess.com window). Here you can paste or open PGNs instead:');
    const box = el('div.muted.small', 'Opening your chess.com bot-game archive…');
    const wrap = el('div.modal-wrap', el('div.modal', el('h2', '🤖 Syncing chess.com bot games'), box, el('p.small.muted', 'This uses the Chess.com window, signed in as you. Nothing leaves your Mac except the normal chess.com page loads.')));
    document.body.append(wrap);
    try {
      const r = await syncBotGames({ onProgress: p => box.textContent = p });
      wrap.remove();
      if (r.signedOut && !r.added) { if (await modal('Sign in to chess.com', 'The Chess.com window isn\'t signed in. Sign in there, then press Sync again.', [{ label: 'OK' }, { label: 'Open Chess.com', primary: true, value: 'o' }]) === 'o') native('openSite', { site: 'chesscom', url: 'https://www.chess.com/login' }); return; }
      if (!r.scanned) return modal('No bot games found', el('div', el('p', 'I couldn\'t find computer games on your archive page.'), el('p.small', 'In the Chess.com window, open Profile → Games → filter “vs Computer”, then press “Sync chess.com bot games” again — it also reads whatever page that window is showing. Or download the PGN there and use Import PGN.')));
      toast(`${r.added} bot game${r.added === 1 ? '' : 's'} imported${r.failed ? `, ${r.failed} couldn't be read` : ''}`, r.added ? 'good' : '');
      this.renderList();
    } catch (e) { wrap.remove(); toast('Bot sync failed: ' + e.message, 'bad'); }
  },
  async importDialog(note) {
    const ta = el('textarea', { rows: 10, placeholder: 'Paste one or more PGN games here…' });
    const names = el('input', { placeholder: isStore ? 'Your name in these PGNs' : 'Your name in these PGNs (if not your chess.com username)', value: store.get('myNames', []).join(', ') });
    const file = el('input', { type: 'file', accept: '.pgn,.txt', multiple: true, onchange: async () => { ta.value = (await Promise.all([...file.files].map(f => f.text()))).join('\n\n'); } });
    const body = el('div', note ? el('p.small', note) : '', ta, el('div.row', el('span.small', 'or open files: '), file), names);
    if (await modal('📥 Import PGN', body, [{ label: 'Cancel' }, { label: 'Import', primary: true, value: 'y' }]) !== 'y' || !ta.value.trim()) return;
    store.set('myNames', names.value.split(',').map(s => s.trim()).filter(Boolean));
    const r = importPgnText(ta.value);
    toast(`Imported ${r.added} game${r.added === 1 ? '' : 's'}${r.bad ? `, ${r.bad} unreadable` : ''}${r.unknownSide ? ` — couldn't tell your side in ${r.unknownSide}` : ''}`, r.added ? 'good' : 'bad');
    this.renderList();
  },
};

function drawLine(c, hist) {
  const g = c.getContext('2d'); const W = c.width = c.clientWidth * 2, H = c.height = 320; g.clearRect(0, 0, W, H);
  if (!hist || hist.length < 2) { g.fillStyle = '#888'; g.font = '24px system-ui'; g.fillText('Your True Elo over time appears here.', 20, 60); return; }
  const v = hist.map(x => x[1]); const lo = Math.min(...v) - 30, hi = Math.max(...v) + 30;
  g.font = '22px system-ui'; g.fillStyle = '#999';
  for (let i = 0; i <= 4; i++) { const r = lo + (hi - lo) * i / 4, y = H - 20 - (H - 40) * i / 4; g.fillText(Math.round(r), 4, y + 7); g.strokeStyle = '#ffffff14'; g.beginPath(); g.moveTo(70, y); g.lineTo(W, y); g.stroke(); }
  g.strokeStyle = '#81b64c'; g.lineWidth = 4; g.beginPath();
  hist.forEach(([, r], i) => { const x = 70 + (W - 80) * i / (hist.length - 1), y = H - 20 - (H - 40) * (r - lo) / (hi - lo); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
}
