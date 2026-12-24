// 👥 Other players (inside the Chess.com tab): look up anyone, people you played (head-to-head), compare with you, follow list.
import { el, store, getJSON, toast } from '../util.js';
import { go } from '../app.js';
import { ccLiveGames } from '../gamesdb.js';

const API = 'https://api.chess.com/pub';
const CATS = [['chess_rapid', '⏱ Rapid'], ['chess_blitz', '⚡ Blitz'], ['chess_bullet', '🔫 Bullet'], ['chess_daily', '☀️ Daily']];
const lc = s => String(s || '').toLowerCase();
const cache = {};
async function cached(url, ttl = 15 * 60e3) { const c = cache[url]; if (c && Date.now() - c.t < ttl) return c.v; const v = await getJSON(url); cache[url] = { t: Date.now(), v }; return v; }
export const follows = () => store.get('ccFollow', []);
const isFollowed = u => follows().some(f => lc(f.user) === lc(u));
function snap(stats) { const o = {}; for (const [k] of CATS) if (stats[k]?.last) o[k] = stats[k].last.rating; if (stats.tactics?.highest) o.tactics = stats.tactics.highest.rating; return o; }
function toggleFollow(user, stats) {
  store.update('ccFollow', [], l => { const i = l.findIndex(f => lc(f.user) === lc(user)); if (i >= 0) l.splice(i, 1); else l.push({ user, added: Date.now(), hist: stats ? [[Date.now(), snap(stats)]] : [] }); });
}

/** my games, normalized: prefer the full synced archive, else what the tab loaded */
function myGames(view) {
  const synced = ccLiveGames(); if (synced.length) return synced;
  return view.s.games.filter(g => g.rules === 'chess').map(g => { const { color, me, opp } = view.me(g); return { key: g.url, date: g.end_time * 1000, pgn: g.pgn, userColor: color, res: view.result(g), opp: { name: opp.username, rating: opp.rating }, tc: g.time_class, eco: g.eco, myRating: me.rating }; });
}
function opponents(view) {
  const m = {};
  for (const g of myGames(view)) { const k = lc(g.opp?.name); if (!k) continue; const o = m[k] = m[k] || { name: g.opp.name, games: [], w: 0, l: 0, d: 0, last: 0, rating: 0 }; o.games.push(g); o[g.res === 'W' ? 'w' : g.res === 'L' ? 'l' : 'd']++; if (g.date > o.last) { o.last = g.date; o.rating = g.opp.rating; } }
  return Object.values(m);
}

export function render(view) {
  const S = view.s; S.psub = S.psub || 'played';
  if (S.player) return player(view, S.player);
  const inp = el('input.big-input', { placeholder: 'Look up any chess.com username…', onkeydown: e => e.key === 'Enter' && inp.value.trim() && view.openPlayer(inp.value.trim()) });
  const sub = el('div.seg.small', [['played', '🤝 People I played'], ['follow', `⭐ Following (${follows().length})`]].map(([k, l]) => el('button' + (S.psub === k ? '.on' : ''), { onclick: () => { S.psub = k; render(view); } }, l)));
  const body = el('div');
  view.body.replaceChildren(el('div.row', inp, el('button.btn.primary', { onclick: () => inp.value.trim() && view.openPlayer(inp.value.trim()) }, '🔍 Look up')), el('div.row', sub), body);
  if (S.psub === 'played') played(view, body); else followList(view, body);
}

function played(view, body) {
  const S = view.s; S.psort = S.psort || 'games';
  const list = opponents(view).sort((a, b) => S.psort === 'games' ? b.games.length - a.games.length : S.psort === 'rating' ? b.rating - a.rating : S.psort === 'recent' ? b.last - a.last : (a.w - a.l) - (b.w - b.l));
  const sorter = el('div.seg.small', [['games', 'Most games'], ['recent', 'Recent'], ['rating', 'Highest rated'], ['nemesis', 'Nemesis first']].map(([k, l]) => el('button' + (S.psort === k ? '.on' : ''), { onclick: () => { S.psort = k; played(view, body); } }, l)));
  body.replaceChildren(el('div.row.wrap', sorter, el('span.muted.small', `${list.length} opponents${ccLiveGames().length ? '' : ' (from loaded months — sync in My games for your whole history)'}`)),
    el('div.game-rows', list.length ? list.slice(0, 400).map(o => el('div.grow-row', { onclick: () => view.openPlayer(o.name) },
      el('div.grow', el('b', o.name), el('span.muted', ` (${o.rating})`), el('div.muted.small', `${o.games.length} game${o.games.length > 1 ? 's' : ''} · last ${new Date(o.last).toLocaleDateString()}`)),
      el('span.h2h', el('span.w', o.w), ' / ', el('span.l', o.l), ' / ', el('span.d', o.d)),
      el('span.acc-chip', Math.round((o.w + o.d / 2) / o.games.length * 100) + '%'),
      el('button.btn.small', { onclick: e => { e.stopPropagation(); view.openPlayer(o.name); } }, '👤 View'))) : el('div.muted.pad', 'No opponents yet.')));
}

async function followList(view, body) {
  const fl = follows();
  if (!fl.length) return body.replaceChildren(el('div.muted.pad', 'Star ⭐ a player on their page to follow their ratings here.'));
  body.replaceChildren(el('div.muted.pad', 'Updating ratings…'));
  for (const f of fl) { const last = f.hist.at(-1); if (!last || Date.now() - last[0] > 3 * 3600e3) try { const st = await cached(`${API}/player/${lc(f.user)}/stats`); const s = snap(st); if (!last || JSON.stringify(last[1]) !== JSON.stringify(s)) f.hist.push([Date.now(), s]); else last[0] = Date.now(); if (f.hist.length > 300) f.hist.shift(); } catch {} }
  store.set('ccFollow', fl);
  const delta = (f, k) => { const h = f.hist.filter(x => x[1][k] != null); if (h.length < 2) return ''; const d = h.at(-1)[1][k] - h[0][1][k]; return d ? el('span.' + (d > 0 ? 'good' : 'bad'), ` ${d > 0 ? '+' : ''}${d}`) : ''; };
  body.replaceChildren(el('div.game-rows', fl.map(f => { const cur = f.hist.at(-1)?.[1] || {};
    return el('div.grow-row', { onclick: () => view.openPlayer(f.user) }, el('div.grow', el('b', '⭐ ' + f.user), el('div.muted.small', `following since ${new Date(f.added).toLocaleDateString()}`)),
      ...CATS.map(([k, l]) => el('span.small', `${l.split(' ')[0]} ${cur[k] ?? '–'}`, delta(f, k))),
      el('button.icon-btn.small', { title: 'Unfollow', onclick: e => { e.stopPropagation(); toggleFollow(f.user); followList(view, body); } }, '✕')); })),
    el('p.muted.small', 'Changes are counted from when you started following.'));
}

async function player(view, name) {
  const S = view.s; const u = lc(name);
  view.body.replaceChildren(el('div.muted.pad', `Loading ${name}…`));
  let p, st, mine;
  try { [p, st, mine] = await Promise.all([cached(`${API}/player/${u}`), cached(`${API}/player/${u}/stats`), Promise.resolve(view.s.stats)]); }
  catch (e) { view.body.replaceChildren(el('button.link', { onclick: () => { S.player = null; render(view); } }, '⟵ Players'), el('div.bad.pad', `Couldn't find “${name}”: ${e.message}`)); return; }
  if (S.player !== name) return;
  const h2h = myGames(view).filter(g => lc(g.opp?.name) === u).sort((a, b) => b.date - a.date);
  const w = h2h.filter(g => g.res === 'W').length, l = h2h.filter(g => g.res === 'L').length, d = h2h.length - w - l;
  const rec = x => x?.record ? `${x.record.win}W ${x.record.loss}L ${x.record.draw}D` : '';
  const pct = x => { const r = x?.record; if (!r) return null; const n = r.win + r.loss + r.draw; return n ? Math.round((r.win + r.draw / 2) / n * 100) : null; };
  const cmpRow = (label, a, b) => el('tr', el('td', label), el('td.' + (a != null && b != null ? (a > b ? 'good' : a < b ? 'bad' : '') : ''), a ?? '–'), el('td.' + (a != null && b != null ? (b > a ? 'good' : b < a ? 'bad' : '') : ''), b ?? '–'));
  const followBtn = el('button.btn' + (isFollowed(name) ? '' : '.primary'), { onclick: () => { toggleFollow(p.username || name, st); player(view, name); } }, isFollowed(name) ? '★ Following' : '☆ Follow');
  const openingsBox = el('div.card', el('h3', '📖 Their favourite openings'), el('div.muted.small', 'Loading their recent games…'));
  view.body.replaceChildren(
    el('button.link', { onclick: () => { S.player = null; render(view); } }, '⟵ Other players'),
    el('div.cc-head', el('div.cc-avatar', { style: p.avatar ? { backgroundImage: `url(${p.avatar})` } : {} }, p.avatar ? '' : '♟'),
      el('div.grow', el('h1', p.username || name, p.title ? el('span.title-badge', p.title) : ''), el('div.muted', [p.name, p.followers != null ? `${p.followers} followers` : '', p.joined ? 'Joined ' + new Date(p.joined * 1000).toLocaleDateString() : '', p.last_online ? 'Last online ' + new Date(p.last_online * 1000).toLocaleDateString() : ''].filter(Boolean).join(' · '))),
      el('div.col', followBtn, el('button.btn', { onclick: () => import('./chesscom.js').then(m => m.openChessComWindow('member/' + u)) }, 'Open on chess.com'))),
    el('div.rcards', ...CATS.map(([k, label]) => st[k] ? el('div.rcard', el('div.rlabel', label), el('div.rnum', st[k].last?.rating ?? '–'), el('div.rsub', `Best ${st[k].best?.rating ?? '–'}`), el('div.rsub', rec(st[k]))) : ''),
      st.tactics?.highest ? el('div.rcard', el('div.rlabel', '🧩 Puzzles'), el('div.rnum', st.tactics.highest.rating), el('div.rsub', 'Highest')) : ''),
    el('div.card', el('h3', `⚖️ ${p.username || name} vs you`), el('table.cmp', el('tr', el('th', ''), el('th', p.username || name), el('th', 'You (' + S.user + ')')),
      ...CATS.map(([k, label]) => cmpRow(label, st[k]?.last?.rating, mine?.[k]?.last?.rating)),
      ...CATS.map(([k, label]) => cmpRow(label.split(' ')[0] + ' score %', pct(st[k]), pct(mine?.[k]))),
      cmpRow('🧩 Puzzles (best)', st.tactics?.highest?.rating, mine?.tactics?.highest?.rating))),
    el('div.card', el('h3', `🤝 Your games together: ${h2h.length}`), h2h.length ? el('div.wdl-bar', el('span.w', { style: { flex: w } }, w || ''), el('span.d', { style: { flex: d } }, d || ''), el('span.l', { style: { flex: l } }, l || '')) : el('p.muted', 'You haven\'t played each other (in your synced games).'),
      el('div.game-rows', h2h.slice(0, 50).map(g => el('div.grow-row', { onclick: () => go('review', { pgn: g.pgn, userColor: g.userColor, username: S.user }) },
        el('span.res.' + g.res, g.res), el('span.side', g.userColor === 'w' ? '♔' : '♚'), el('div.grow', `${g.tc} · them ${g.opp.rating}${g.myRating ? ` · you ${g.myRating}` : ''}`), el('span.muted.small', new Date(g.date).toLocaleDateString()), el('button.btn.small', 'Review'))))),
    openingsBox);
  // their openings from their last 2 months
  try {
    const arch = (await cached(`${API}/player/${u}/games/archives`, 3600e3)).archives || [];
    const gs = []; for (const a of arch.slice(-2)) gs.push(...((await cached(a, 3600e3)).games || []));
    if (S.player !== name) return;
    const ops = {};
    for (const g of gs.filter(x => x.rules === 'chess')) { const white = lc(g.white.username) === u; const m = /openings\/([^"?]+)/.exec(g.eco || ''); const o = m ? decodeURIComponent(m[1]).replace(/-/g, ' ').replace(/\s\d.*$/, '') : 'Unknown'; const k = (white ? '♔ ' : '♚ ') + o; const r = (white ? g.white : g.black).result;
      const s = ops[k] = ops[k] || { n: 0, sc: 0 }; s.n++; s.sc += r === 'win' ? 1 : ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'].includes(r) ? 0.5 : 0; }
    const top = Object.entries(ops).sort((a, b) => b[1].n - a[1].n).slice(0, 8);
    openingsBox.replaceChildren(el('h3', '📖 Their favourite openings'), el('div.muted.small', `From their last ${gs.length} games — useful to prepare before you play them.`),
      ...top.map(([k, s]) => el('div.kv', el('span', k), el('b', `${s.n} games · ${Math.round(s.sc / s.n * 100)}%`))));
  } catch { openingsBox.replaceChildren(el('h3', '📖 Their favourite openings'), el('div.muted.small', 'Couldn\'t load their recent games.')); }
}
