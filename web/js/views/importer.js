// 📥 Import games by username (App Store edition): finished games from the public chess.com API, fetched natively.
// Games are only reviewed after they have finished. No site windows, no live-game help.
import { el, store, toast } from '../util.js';
import { go } from '../app.js';
import { syncPublic, ccLiveGames, ccUser } from '../gamesdb.js';

const RES = { W: 'Win', L: 'Loss', D: 'Draw' };

export default {
  id: 'chesscom', title: 'Import games', icon: '📥',
  mount(main) { this.root = el('div.view.page.importer'); main.append(this.root); this.s = { months: 3 }; this.render(); },
  unmount() { this.s.dead = true; this.root.remove(); },
  render(status = '') {
    const S = this.s; const user = ccUser();
    const inp = el('input.big-input', { placeholder: 'Username', value: user, autocapitalize: 'off', autocomplete: 'off', spellcheck: false, 'aria-label': 'Username', onkeydown: e => e.key === 'Enter' && run() });
    const run = async () => {
      const u = inp.value.trim(); if (!/^[A-Za-z0-9_-]{2,25}$/.test(u)) return toast('Enter a valid username (letters, numbers, - or _)', 'bad');
      if (u.toLowerCase() !== user.toLowerCase()) store.set('chesscomUser', u);
      btn.disabled = true; btn.textContent = 'Importing…';
      try { const r = await syncPublic(u, { months: S.months, onProgress: t => { btn.textContent = t; } }); if (S.dead) return; toast(r.fetched ? `Imported ${r.fetched} month${r.fetched > 1 ? 's' : ''} of games${r.added ? ` · ${r.added} new` : ''}` : 'No public games found for that name', r.fetched ? 'good' : ''); }
      catch (e) { if (!S.dead) toast('Could not import: ' + e.message, 'bad'); }
      if (!S.dead) this.render();
    };
    const btn = el('button.btn.primary.big', { onclick: run }, '📥 Import');
    const list = ccLiveGames().sort((a, b) => b.date - a.date);
    this.root.replaceChildren(
      el('div.link-card',
        el('div.big-icon', '📥'), el('h1', 'Import games by username (public API)'),
        el('p.muted', 'Type a username to bring in its finished, public games. Every game can then be recapped with the engine, and your mistakes become practice puzzles.'),
        el('div.row', inp, btn),
        el('div.row', el('span.muted.small', 'How far back:'), el('div.seg.small', [[1, '1 month'], [3, '3 months'], [6, '6 months'], [12, '1 year']].map(([v, l]) => el('button' + (S.months === v ? '.on' : ''), { onclick: () => { S.months = v; this.render(); } }, l)))),
        el('p.muted.small', 'Not affiliated with Chess.com. Only public, finished games are read; nothing is sent anywhere else.'), status ? el('p', status) : ''),
      list.length ? el('div.card', el('div.row', el('h3.grow', `${list.length} imported games`), el('button.btn.small', { onclick: () => go('history', {}) }, 'All my games ⟶')),
        el('div.game-rows', list.slice(0, 60).map(g => el('div.grow-row', { onclick: () => go('review', { pgn: g.pgn, userColor: g.userColor }) },
          el('span.res.' + g.res, g.res), el('span.side', g.userColor === 'w' ? '♔' : '♚'),
          el('div.grow', el('div', el('b', g.opp?.name || '?'), g.opp?.rating ? ` (${g.opp.rating})` : ''), el('div.muted.small', `${RES[g.res] || ''} · ${g.tc || ''}`)),
          el('span.muted.small', new Date(g.date).toLocaleDateString()),
          el('button.btn.small', { onclick: e => { e.stopPropagation(); go('review', { pgn: g.pgn, userColor: g.userColor }); } }, 'Recap'))))) : '');
  },
};
