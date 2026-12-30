// Settings.
import { el, store, toast, modal, isNative, isStore, native } from '../util.js';
import { checkNow, updateInfo } from '../update.js';
import { notifyPrefs, notifyOn, enableNotifications, setNotifyPref } from '../notify.js';
import { settings, setSetting, BOARD_THEMES, PIECE_SETS, PIECE_CREDITS } from '../settings.js';
import { CORE, builtinName } from '../engine.js';
import { BOARDS, boardCount, swatch, openBoardPicker } from '../boards.js';
import { pieceNode } from '../board.js';
import { UI_THEMES, ACCENTS, UI_SIZES } from '../uithemes.js';

export default {
  id: 'settings', title: 'Settings', icon: '⚙',
  mount(main) { this.main = main; this.draw(); this._u = () => this.paintUpdate(); window.addEventListener('update-info', this._u); native('updateInfo').then(m => { this.uinfo = m; this.paintUpdate(); }).catch(() => {}); },
  notifyCard() {
    const p = notifyPrefs(), on = notifyOn();
    const timeRow = (k, tk, label, sub) => el('div.set-row', el('div.grow', el('div', label), el('div.muted.small', sub)),
      el('input', { type: 'time', value: p[tk], disabled: !on || !p[k], onchange: e => setNotifyPref(tk, e.target.value || p[tk]) }),
      el('input', { type: 'checkbox', checked: p[k], disabled: !on, onchange: e => { setNotifyPref(k, e.target.checked); this.draw(); } }));
    return el('div.card', el('h3', '🔔 Reminders'),
      el('label.set-row', el('div.grow', el('div', 'Notifications'), el('div.muted.small', 'Gentle reminders. Skipped on days you have already played.')),
        el('input', { type: 'checkbox', checked: on, onchange: async e => {
          const ok = await enableNotifications(e.target.checked);
          if (e.target.checked && !ok) { e.target.checked = false; toast(window.__platform === 'ios' ? 'Allow notifications for Chess in Settings › Notifications (or update the app in ⬆️ Updates)' : 'Allow notifications for Chess in System Settings › Notifications', 'bad'); }
          else if (ok) toast('🔔 Reminders on', 'good');
          this.draw(); } })),
      timeRow('daily', 'dailyTime', '☀️ Daily puzzle', 'When the new puzzle is waiting'),
      timeRow('streak', 'streakTime', '🔥 Streak saver', "Only if you haven't played yet that day"),
      el('label.set-row', el('div.grow', el('div', 'App icon badge'), el('div.muted.small', 'A 1 on the icon until you solve the daily puzzle')),
        el('input', { type: 'checkbox', checked: p.badge, disabled: !on, onchange: e => setNotifyPref('badge', e.target.checked) })));
  },
  updateCard() {
    this.uStatus = el('div.muted.small');
    const c = el('div.card', el('h3', '⬆️ Updates'),
      el('div.set-row', el('div.grow', el('div', 'Version'), this.uStatus), el('button.btn', { onclick: () => checkNow() }, 'Check now')),
      el('label.set-row', el('div.grow', el('div', 'Update automatically'), el('div.muted.small', window.__platform === 'ios' ? 'Checks when the app opens and downloads new features by itself. Big changes still need a new IPA.' : 'Checks when the app opens, downloads the new version and restarts into it.')),
        el('input', { type: 'checkbox', checked: store.get('autoUpdate', true) !== false, onchange: e => store.set('autoUpdate', e.target.checked) })),
      window.__platform === 'ios' ? el('div.set-row', el('div.grow', el('div', '📲 Install the latest app'), el('div.muted.small', 'Opens your installer app to get the newest version, or the download page if none is found.')), el('button.btn', { onclick: () => native('installApp').then(w => w && toast(w === 'github' ? 'Opening the download page…' : 'Opening your installer app…')).catch(() => {}) }, 'Install')) : '');
    this.paintUpdate(); return c;
  },
  paintUpdate() {
    const m = updateInfo() || this.uinfo; if (!this.uStatus || !m) return;
    const st = { checking: 'Checking…', downloading: `Downloading ${m.latest}…`, ready: `${m.latest} ready — restart to finish`, 'app-needed': `${m.latest} needs a new app install`, available: `${m.latest} available`, none: 'Up to date', error: 'Could not check (offline?)', installing: 'Installing…' }[m.state] || '';
    this.uStatus.textContent = `Chess ${m.current}${m.app && m.app !== m.current ? ` (app ${m.app})` : ''}${st ? ' · ' + st : ''}`;
  },
  draw() {
    const s = settings();
    const tog = (k, label, sub) => el('label.set-row', el('div.grow', el('div', label), sub ? el('div.muted.small', sub) : ''), el('input', { type: 'checkbox', checked: !!s[k], onchange: e => setSetting(k, e.target.checked) }));
    const num = (k, label, min, max, step, sub) => el('label.set-row', el('div.grow', el('div', label), sub ? el('div.muted.small', sub) : ''), el('input', { type: 'range', min, max, step, value: s[k], oninput: e => { setSetting(k, +e.target.value); e.target.nextSibling.textContent = e.target.value; } }), el('span.range-val', s[k]));
    const keep = this.root ? [this.root.scrollTop, this.main.scrollTop, document.scrollingElement.scrollTop] : null;
    this.root?.remove();
    this.root = el('div.view.page.settings', el('h1', '⚙ Settings'),
      el('div.card', el('h3', '🔊 Coach voices'),
        el('div.set-row', el('div.grow', 'How different coaches sound', el('div.muted.small', 'Pushes every coach further from a normal voice')), el('input', { type: 'range', min: 1, max: 3, step: 0.1, value: store.get('voiceSpread', 1.8), oninput: e => store.set('voiceSpread', +e.target.value) })),
        el('div.set-row', el('div.grow', 'Cartoon voices', el('div.muted.small', window.__platform === 'ios' ? 'Uses the fun novelty voices on your device' : "Uses the Mac's fun voices (Zarvox, Bubbles, Jester…)")), el('input', { type: 'checkbox', checked: store.get('cartoonVoices', false), onchange: e => store.set('cartoonVoices', e.target.checked) })),
        el('div.set-row', el('div.grow', 'Bot emotes on the board'), el('input', { type: 'checkbox', checked: store.get('botEmotes', true), onchange: e => store.set('botEmotes', e.target.checked) })),
        isNative ? el('label.set-row', el('div.grow', '📳 Haptics', el('div.muted.small', window.__platform === 'ios' ? 'Taps for moves, a buzz for right and wrong answers' : 'Feel moves on a Force Touch trackpad')), el('input', { type: 'checkbox', checked: store.get('haptics', true), onchange: e => store.set('haptics', e.target.checked) })) : '',
        el('div.set-row', el('div.grow', '♟ Menu icons', el('div.muted.small', 'Chess pieces (in your piece set) or emoji')), el('select', { onchange: e => { setSetting('menuIcons', e.target.value); import('../app.js').then(a => a.refreshMenuIcons()); } }, ['pieces', 'emoji'].map(v => el('option', { value: v, selected: (s.menuIcons || 'pieces') === v }, v === 'pieces' ? 'Chess pieces' : 'Emoji')))),
        el('div.set-row', el('div.grow', 'Animations & confetti'), el('input', { type: 'checkbox', checked: store.get('fx', true), onchange: e => store.set('fx', e.target.checked) }))),
      el('div.card', el('h3', '🖌 App look'),
        el('div.ui-grid', Object.entries(UI_THEMES).map(([k, t]) => el('div.ui-opt' + (s.uiTheme === k ? '.on' : ''), { onclick: () => { setSetting('uiTheme', k); this.draw(); } },
          el('div.ui-prev', { style: { background: t.v.bg || '#312e2b' } }, el('span', { style: { background: t.v.panel || '#262522' } }), el('span', { style: { background: t.v.card || '#2b2926' } }), el('i', { style: { background: (ACCENTS[s.accent] || ACCENTS.green)[0] } })), t.name))),
        el('div.set-row', el('div.grow', 'Accent colour'), el('div.row', Object.entries(ACCENTS).map(([k, [c]]) => el('span.accent-dot' + (s.accent === k ? '.on' : ''), { title: k, style: { background: c }, onclick: () => { setSetting('accent', k); this.draw(); } })))),
        el('div.set-row', el('div.grow', el('div', 'Menu & text size'), el('div.muted.small', window.__platform === 'ios' ? 'Auto follows your iPhone/iPad text size' : 'Makes menus, buttons and panels bigger or smaller')), el('div.seg.wrap', UI_SIZES.map(([k, l]) => el('button' + ((s.uiSize || 'auto') === k ? '.on' : ''), { onclick: () => { setSetting('uiSize', k); this.draw(); } }, l)))),
        el('div.set-row', el('div.grow', 'Font'), el('div.seg', [['system', 'System'], ['rounded', 'Rounded'], ['serif', 'Serif'], ['mono', 'Mono']].map(([k, l]) => el('button' + (s.uiFont === k ? '.on' : ''), { onclick: () => { setSetting('uiFont', k); this.draw(); } }, l)))),
        el('div.set-row', el('div.grow', 'Corners'), el('div.seg', [['sharp', 'Sharp'], ['normal', 'Normal'], ['round', 'Round']].map(([k, l]) => el('button' + (s.corners === k ? '.on' : ''), { onclick: () => { setSetting('corners', k); this.draw(); } }, l)))),
        el('div.set-row', el('div.grow', 'Density'), el('div.seg', [['comfy', 'Comfortable'], ['compact', 'Compact']].map(([k, l]) => el('button' + (s.density === k ? '.on' : ''), { onclick: () => { setSetting('density', k); this.draw(); } }, l))))),
      el('div.card', el('h3', 'Board'),
        el('div.set-row', el('div.grow', el('div', 'Default board'), el('div.muted.small', `${BOARDS[s.boardTheme]?.name || 'Green'} · ${boardCount} boards to choose from. The 🎨 button under any board changes it for that game only.`)), swatch(BOARDS[s.boardTheme] || BOARDS.green), el('button.btn', { onclick: () => openBoardPicker({ allowGame: false, onPick: () => this.draw() }) }, '🎨 Choose board')),
        el('div.theme-swatches', ['green', 'brown', 'icy-sea', 'walnut', 'marble', 'glass', 'neon', '8-bit', 'tournament', 'carrara', 'galaxy', 'felt'].map(k => { const w = swatch(BOARDS[k]); w.title = BOARDS[k].name; if (s.boardTheme === k) w.classList.add('on'); w.onclick = () => { setSetting('boardTheme', k); this.draw(); }; return w; })),
        el('h4', `Pieces · ${Object.keys(PIECE_SETS).length} sets`),
        el('div.piece-grid', Object.entries(PIECE_SETS).map(([k, l]) => el('div.piece-opt' + (s.pieceSet === k ? '.on' : ''), { onclick: () => { setSetting('pieceSet', k); this.draw(); import('../app.js').then(a => a.refreshMenuIcons()); } },
          el('div.row-pc', ['wK', 'wQ', 'wN', 'bK', 'bB', 'bP'].map(c => pieceNode(c, 'pp', k))), l))),
        tog('highContrast', '◐ High-contrast board', 'Stark light and dark squares with bold highlights, easier to see'),
        tog('coords', 'Show coordinates'), tog('legalDots', 'Show legal moves'), tog('highlightLast', 'Highlight last move'), tog('figurine', 'Piece icons in notation (♘f3)'),
        num('animMs', 'Animation speed (ms)', 0, 400, 20)),
      el('div.card', el('h3', 'Gameplay'), tog('autoQueen', 'Always promote to queen'), tog('premoves', 'Allow premoves'), tog('confirmResign', 'Confirm before resigning'), tog('sound', 'Sounds'), tog('zenMode', 'Zen mode', 'Hide extra UI while playing'),
        tog('moveEntry', '⌨️ Typed moves', 'A box under the board: type e4, Nf3 or O-O and press Return. With a keyboard you can also move between squares with the arrow keys and press Space to pick up and drop a piece.')),
      el('div.card', el('h3', 'Coach & analysis'), tog('coachLive', 'Live coach on by default', 'Shows 3 good / 3 middling / 3 bad moves on your turn (bots and analysis only)'), tog('coachArrows', 'Coach arrows on board'), tog('coachShowBad', 'Show bad moves'), tog('showEvalBar', 'Eval bar'),
        num('coachDepth', 'Coach depth', 8, 18, 1, 'Higher is stronger but slower'), num('reviewDepth', 'Game Recap depth', 10, 20, 1, '14 is fast and accurate; 18+ is slower')),
      isNative ? this.notifyCard() : '',
      isNative && !isStore ? this.updateCard() : '',
      el('div.card', el('h3', 'Data'),
        el('div.row', el('button.btn', { onclick: () => { const blob = JSON.stringify(Object.fromEntries(['games', 'ratings', 'ratingHistory', 'mistakes', 'lessonsDone', 'openingProgress', 'repertoire', 'endgameProgress', 'best', 'activity', 'settings'].map(k => [k, store.get(k, null)]))); import('../util.js').then(u => u.download('chess-backup.json', blob)); } }, '⤓ Back up my progress'),
          el('button.btn.danger', { onclick: async () => { if (await modal('Reset all progress?', 'This deletes your games, ratings and progress. It cannot be undone.', [{ label: 'Cancel' }, { label: 'Reset everything', primary: true, value: 1 }])) { ['games', 'ratings', 'ratingHistory', 'mistakes', 'lessonsDone', 'openingProgress', 'repertoire', 'endgameProgress', 'best', 'activity', 'seenPuzzles'].forEach(k => store.set(k, null)); toast('Progress reset'); } } }, 'Reset progress'))),
      el('div.card.small', el('h3', '🔒 About & privacy'),
        el('p.muted', `Privacy: everything you do here stays on ${isStore ? 'your devices (synced through your own iCloud account when iCloud is on)' : 'this device'}. The app has no account, no ads, no tracking and no analytics. It only goes online when you ask it to: ${isStore ? 'importing public games for a username you type' : 'fetching your public chess.com games'}, an AI player you set up with your own key (only the board and moves are sent, after you agree), or reminders scheduled on this device.`),
        el('p.muted', CORE ? `Engine: ${builtinName()}, the app's own native chess engine${window.__engineCredits ? ' (' + window.__engineCredits + ')' : ''}.` : 'Engine: Stockfish 19 (GPLv3) via stockfish.js.', ' Chess logic: chess.js (BSD-2). Puzzle and move data: Lichess open database (CC0).'),
        el('p.muted', 'Piece sets: ' + PIECE_CREDITS.map(([n, who, lic]) => `${n} by ${who} (${lic})`).join(' · ') + '.'),
        el('p.muted', isStore ? 'Fair play: the engine never helps in a live game on another site or in a SharePlay game. Imported games are recapped only after they finish.' + ' Not affiliated with Chess.com.' : 'Fair play: the coach and engine never run on live chess.com or ChessKid games. Review those after they finish.'),
        el('div.row.wrap', el('button.btn.small', { onclick: () => openLink('https://a-hackers-guide.github.io/apps/chess/') }, 'Help & support'),
          el('button.btn.small', { onclick: () => openLink('https://a-hackers-guide.github.io/apps/chess/privacy.html') }, 'Privacy policy'),
          el('button.btn.small', { onclick: () => openLink('https://github.com/A-Hackers-Guide/Chess-for-Mac') }, 'Source code (GPLv3)'))));
    this.main.append(this.root);
    if (keep) { this.root.style.animation = 'none'; this.root.scrollTop = keep[0]; this.main.scrollTop = keep[1]; document.scrollingElement.scrollTop = keep[2]; }
  },
  unmount() { window.removeEventListener('update-info', this._u); this.root.remove(); },
};

function openLink(url) { if (isNative) native('openURL', { url }).catch(() => window.open(url, '_blank')); else window.open(url, '_blank'); }
