// ChessKid: sign in & play in the ChessKid window; review finished games here (ChessKid has no public API).
import { el, store, toast, isNative, native } from '../util.js';
import { go } from '../app.js';
import { GameModel } from '../gameview.js';

export function openChessKidWindow(path = '') {
  if (isNative) native('openSite', { site: 'chesskid', url: 'https://www.chesskid.com/' + path }).catch(e => toast(e.message, 'bad'));
  else window.open('https://www.chesskid.com/' + path, '_blank');
}

export default {
  id: 'chesskid', title: 'ChessKid', icon: '🧒',
  mount(main) {
    const name = store.get('chesskidUser', '');
    const ta = el('textarea.pgn-in', { rows: 8, placeholder: 'Paste a ChessKid game (PGN) here…' });
    const nameIn = el('input', { value: name, placeholder: 'Your ChessKid username (used to know which side you played)', onchange: e => store.set('chesskidUser', e.target.value.trim()) });
    const review = () => {
      const pgn = ta.value.trim(); if (!pgn) return toast('Paste a game first');
      let g; try { g = GameModel.fromPgn(pgn); } catch { return toast('That doesn\'t look like a PGN', 'bad'); }
      const u = (nameIn.value || '').toLowerCase(); const color = u && (g.headers.Black || '').toLowerCase() === u ? 'b' : 'w';
      go('review', { pgn, userColor: color, username: nameIn.value });
    };
    this.root = el('div.view.page', el('div.link-card',
      el('div.big-icon', '🧒'), el('h1', 'ChessKid'),
      el('p.muted', 'Sign in and play in the ChessKid window. For a full Stockfish review (every move labeled Best, Good, Inaccuracy, Mistake or Blunder, plus puzzles made from your mistakes):'),
      el('ol.steps', el('li', 'In the ChessKid window open ', el('b', 'Game History'), ' and click a finished game.'), el('li', 'Press ', el('b', '🔍 Review this game'), ' in the window’s toolbar.'), el('li', 'If it can’t read the game, use ChessKid’s PGN option, copy it, and paste it below.')),
      el('button.btn.primary.big', { onclick: () => openChessKidWindow('login') }, '🔐 Sign in & play on ChessKid'),
      el('div.divider', 'review a finished game'),
      nameIn, ta,
      el('div.row', el('button.btn.primary', { onclick: review }, '🔍 Review'), el('button.btn', { onclick: async () => { try { ta.value = await navigator.clipboard.readText(); } catch { if (isNative) ta.value = await native('paste'); } } }, '📋 Paste')),
      el('p.muted.small', 'Fair play: analysis only runs on finished games. ChessKid, like chess.com, closes accounts that use engine help during games.')));
    main.append(this.root);
  },
  unmount() { this.root.remove(); },
};
