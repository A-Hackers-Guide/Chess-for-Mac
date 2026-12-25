// App shell: sidebar navigation, routing, native events (chess.com / ChessKid windows).
import { el, $, store, toast, isNative, native, getJSON } from './util.js';
import { applyTheme } from './settings.js';
import './engines.js';
import { pieceNode } from './board.js';

const VIEWS = {
  home: () => import('./views/home.js'), play: () => import('./views/play.js'), puzzles: () => import('./views/puzzles.js'),
  learn: () => import('./views/learn.js'), openings: () => import('./views/openings.js'), endgames: () => import('./views/endgames.js'), free: () => import('./views/free.js'), slides: () => import('./views/slides.js'), engines: () => import('./views/engines.js'),
  analysis: () => import('./views/analysis.js'), review: () => import('./views/review.js'), history: () => import('./views/history.js'),
  chesscom: () => import('./views/chesscom.js'), chesskid: () => import('./views/chesskid.js'), settings: () => import('./views/settings.js'),
  trainers: () => import('./views/trainers.js'), awards: () => import('./views/awards.js'),
};
const NAV = [
  ['home', '⌂', 'Home'], ['play', '♟', 'Play'], ['puzzles', '🧩', 'Puzzles'], ['learn', '🎓', 'Learn'], ['openings', '📖', 'Openings'], ['endgames', '♔', 'Endgames'], ['trainers', '🎯', 'Trainers'], ['awards', '🏆', 'Achievements'], ['free', '🧪', 'Free'], ['slides', '🎬', 'Slideshow'],
  null, ['analysis', '🔬', 'Analysis'], ['engines', '⚙️', 'Engines'], ['review', '🔍', 'Review'], ['history', '📜', 'My games'],
  null, ['chesscom', '🌐', 'Chess.com'], ['chesskid', '🧒', 'ChessKid'],
];
// chess.com-style menu: the main sections get real piece pictures in your chosen piece set
const PIECE_ICONS = { home: 'wK', play: 'wP', puzzles: 'wN', learn: 'wB', openings: 'wQ', endgames: 'wR' };
let iconSet = null;
function refreshIcons() {
  const s = store.get('settings', {}); const key = (s.menuIcons || 'pieces') + '|' + (s.pieceSet || '');
  if (key === iconSet) return; iconSet = key;
  document.querySelectorAll('.nav-item[data-id], .tab[data-id], .more-item[data-id]').forEach(n => {
    const id = n.dataset.id, code = PIECE_ICONS[id]; const ic = n.querySelector('.nav-icon, .tab-icon, .mi-icon'); if (!ic) return;
    if (!ic.dataset.emoji) ic.dataset.emoji = ic.textContent;
    if (code && s.menuIcons !== 'emoji') { const p = pieceNode(code, 'menu-piece'); ic.replaceChildren(p); ic.classList.add('has-piece'); }
    else { ic.replaceChildren(ic.dataset.emoji); ic.classList.remove('has-piece'); }
  });
}
function moreIcon(id, ic) { const s = store.get('settings', {}); const code = PIECE_ICONS[id]; return code && s.menuIcons !== 'emoji' ? el('span.more-icon.has-piece', pieceNode(code, 'menu-piece')) : el('span.more-icon', ic); }
export function refreshMenuIcons() { iconSet = null; refreshIcons(); }
let current = null, currentId = null, token = 0, recLoaded = false;

export function markRecLoaded() { recLoaded = true; }
export async function go(id, params = {}) {
  const my = ++token; refreshIcons();
  const mod = (await VIEWS[id]()).default; if (my !== token) return;
  try { current && current.unmount && current.unmount(); } catch (e) { console.error(e); }
  const main = $('#main'); main.replaceChildren();
  current = mod; currentId = id; store.set('lastView', ['play', 'review'].includes(id) ? id : id);
  document.querySelectorAll('.nav-item, .tab').forEach(n => n.classList.toggle('on', n.dataset.id === id || (n.dataset.id === 'more' && !TABS.includes(id))));
  document.querySelector('.more-sheet')?.remove();
  if (recLoaded) import('./recorder.js').then(m => m.onRoute(id));
  try { await mod.mount(main, params); } catch (e) { console.error(e); main.append(el('div.pad.bad', 'Something went wrong: ' + e.message)); }
}

function sidebar() {
  const nav = el('nav#sidebar',
    el('div.logo', { onclick: () => go('home') }, el('span.logo-mark', '♞'), el('span.logo-text', 'Chess')),
    ...NAV.map(n => n ? el('div.nav-item', { 'data-id': n[0], onclick: () => go(n[0]) }, el('span.nav-icon', n[1]), el('span.nav-label', n[2])) : el('div.nav-sep')),
    el('div.grow'),
    el('div.nav-item', { 'data-id': 'settings', onclick: () => go('settings') }, el('span.nav-icon', '⚙'), el('span.nav-label', 'Settings')),
    el('div.nav-item.collapse', { onclick: () => { document.body.classList.toggle('nav-small'); store.set('navSmall', document.body.classList.contains('nav-small')); } }, el('span.nav-icon', '⇤'), el('span.nav-label', 'Collapse')));
  return nav;
}

// ---------- phone layout: bottom tab bar + "More" sheet ----------
const TABS = ['home', 'play', 'puzzles', 'learn'];
function tabbar() {
  const tab = (id, ic, label, fn) => el('button.tab', { 'data-id': id, onclick: fn || (() => go(id)) }, el('span.tab-icon', ic), el('span.tab-label', label));
  return el('nav#tabbar', ...TABS.map(id => { const n = NAV.find(x => x && x[0] === id); return tab(id, n[1], n[2]); }), tab('more', '☰', 'More', openMore));
}
function openMore() {
  if (document.querySelector('.more-sheet')) { document.querySelector('.more-sheet').remove(); return; }
  const items = [...NAV.filter(n => n && !TABS.includes(n[0])), ['settings', '⚙', 'Settings']].filter(n => !(window.__platform === 'ios' && n[0] === 'slides'));
  const sheet = el('div.more-sheet', { onclick: e => { if (e.target === sheet) sheet.remove(); } },
    el('div.more-panel', el('div.more-grip'), el('div.more-grid', items.map(([id, ic, label]) => el('button.more-item' + (currentId === id ? '.on' : ''), { onclick: () => { sheet.remove(); go(id); } }, moreIcon(id, ic), el('span', label))))));
  document.body.append(sheet);
}

// ---------- chess.com / ChessKid windows ----------
// After a game ends on chess.com (detected by polling the public API while the window is open), open the review automatically.
let watch = null;
async function pollChessCom() {
  const user = store.get('chesscomUser', ''); if (!user || !watch) return;
  try {
    const { latestGame, reviewChessComGame } = await import('./views/chesscom.js');
    const g = await latestGame(user); if (!g || !watch) return;
    if (watch.since == null) { watch.since = g.end_time; return; }
    if (g.end_time > watch.since) {
      watch.since = g.end_time;
      toast('♟ Your chess.com game finished — opening Game Review', 'good');
      if (isNative) native('focusMain').catch(() => {});
      reviewChessComGame(g, user);
    }
  } catch {}
}
async function reviewFromSite({ site, url, pgn }) {
  if (pgn) { const { GameModel } = await import('./gameview.js'); try { GameModel.fromPgn(pgn); go('review', { pgn, username: store.get(site + 'User', '') }); return; } catch {} }
  if (site === 'chesscom') {
    const user = store.get('chesscomUser', '');
    if (!user) { toast('Link your chess.com username first so I can fetch your games'); return go('chesscom'); }
    const id = /\/game\/(?:live|daily)?\/?(\d+)/.exec(url || '')?.[1];
    const { reviewChessComGame } = await import('./views/chesscom.js');
    try {
      const arch = (await getJSON(`https://api.chess.com/pub/player/${user}/games/archives`)).archives || [];
      for (let i = arch.length - 1; i >= Math.max(0, arch.length - 3); i--) {
        const gs = ((await getJSON(arch[i])).games || []).filter(g => g.pgn);
        const g = id ? gs.find(x => x.url && x.url.endsWith('/' + id)) : gs.sort((a, b) => b.end_time - a.end_time)[0];
        if (g) return reviewChessComGame(g, user);
      }
      toast(id ? 'That game isn\'t finished yet (or isn\'t yours). Reviews open once a game is over.' : 'No finished games found', 'bad');
    } catch (e) { toast('Could not reach chess.com: ' + e.message, 'bad'); }
  } else {
    toast('Couldn\'t read the game from the page — copy its PGN and paste it here');
    go('chesskid');
  }
}
window.__fromNative = msg => {
  if (msg.type === 'update') return import('./update.js').then(m => m.onUpdate(msg));
  if (msg.type === 'siteOpened' && msg.site === 'chesscom') { if (!watch) { watch = { since: null, timer: setInterval(pollChessCom, 30000) }; pollChessCom(); } }
  else if (msg.type === 'siteClosed' && msg.site === 'chesscom') { if (watch) { clearInterval(watch.timer); watch = null; } }
  else if (msg.type === 'review') reviewFromSite(msg);
  else if (msg.type === 'navigate') go(msg.view, msg.params || {});
  else if (msg.type === 'rec') { recLoaded = true; import('./recorder.js').then(m => m.onNative(msg)); }
  else if (msg.type === 'recHotkey') { recLoaded = true; import('./recorder.js').then(m => m.hotkey()); }
  else if (msg.type === 'audience' || msg.type === 'audienceClosed') window.dispatchEvent(new CustomEvent('audience-native', { detail: msg }));
  else if (msg.type === 'audienceMenu') go('slides');
  else if (msg.type === 'uci' || msg.type === 'botSync') window.dispatchEvent(new CustomEvent('native-' + msg.type, { detail: msg }));
};

// ---------- boot ----------
applyTheme();
if (store.get('navSmall', false)) document.body.classList.add('nav-small');
document.body.append(sidebar(), el('main#main'), tabbar());
if (window.__platform === 'ios') document.documentElement.classList.add('ios');
go('home');
import('./update.js');
import('./notify.js');
// iPhone/iPad text size can change while the app is in the background.
document.addEventListener('visibilitychange', () => { if (!document.hidden && window.__platform === 'ios') applyTheme(); });
window.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && /^[1-9]$/.test(e.key)) { const ids = NAV.filter(Boolean).map(n => n[0]); const id = ids[+e.key - 1]; if (id) { e.preventDefault(); go(id); } } });
// Warm up every screen in the background so the first tap on a tab is instant (matters on iPhone).
setTimeout(() => { const ids = Object.keys(VIEWS); let i = 0; const next = () => { if (i >= ids.length) return; VIEWS[ids[i++]]().catch(() => {}).finally(() => setTimeout(next, 60)); }; next(); }, 1500);
