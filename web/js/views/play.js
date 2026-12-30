// Play vs bots, a friend on the same device (pass & play) or over SharePlay, with live coach, clocks, hints and takebacks.
import { el, $, store, modal, toast, sleep, feature, native, announce, isStore } from '../util.js';
import { GameView, GameModel, MoveList, navBar, bindKeys, announceMove, speakMove } from '../gameview.js';
import { Coach, judgeCard } from '../coach.js';
import { BOTS, BANDS, botById, botForRating, botEngine, botMove, say } from '../bots.js';
import { trueElo, matchLevel } from '../analyzeall.js';
import { catalogById } from '../engines.js';
import { play as sfx, playMove } from '../sound.js';
import { engine } from '../engine.js';
import { settings } from '../settings.js';
import { saveGame, rating, setRating, elo, logActivity, addMistake } from '../history.js';
import { loadOpenings, openingFor, isBookMove, CLASS } from '../analysis.js';
import { Chess } from '../vendor/chess.js';
import { go } from '../app.js';
import { openExplainer } from '../explainer.js';
import { LEGEND_LEVELS } from '../bots.js';
import { playerBots, asBot, buildPlayerBot, deletePlayerBot } from '../playerbot.js';
import { COACHES, coachById, coachMove, trapHints, COACH_LINES, COACH_BANDS, allCoaches } from '../coachbot.js';
import { openCoachMaker } from '../coachmaker.js';
import { getClip, playClip, eventFor, stopClip } from '../voiceclips.js';
import { confetti, react, resultBanner, boardEmote } from '../fx.js';
import { bookMove, playerBotById } from '../playerbot.js';
import { makeFace, speak, stopSpeaking, voiceFor } from '../face.js';
import { explainMove, uciToSan } from '../analysis.js';
import { figSan } from '../gameview.js';

const TIMES = [['∞', null, 0], ['1 min', 60, 0], ['3 | 2', 180, 2], ['5 min', 300, 0], ['10 min', 600, 0], ['15 | 10', 900, 10], ['30 min', 1800, 0]];

/** start position where `side` is missing a piece: p = f-pawn, n = b-knight, r = a-rook (castling fixed), q = queen */
function oddsFen(kind, side) {
  const rows = ['rnbqkbnr', 'pppppppp', '8', '8', '8', '8', 'PPPPPPPP', 'RNBQKBNR'];
  const back = side === 'w' ? 7 : 0, pawns = side === 'w' ? 6 : 1; const up = side === 'w' ? s => s.toUpperCase() : s => s;
  const set = (r, file, ch) => { const a = rows[r].split(''); a[file] = ch; rows[r] = a.join('').replace(/1+/g, m => m.length); };
  if (kind === 'p') set(pawns, 5, '1'); if (kind === 'n') set(back, 1, '1'); if (kind === 'r') set(back, 0, '1'); if (kind === 'q') set(back, 3, '1');
  let castle = 'KQkq'; if (kind === 'r') castle = castle.replace(side === 'w' ? 'Q' : 'q', '');
  void up; return rows.join('/') + ' w ' + castle + ' - 0 1';
}

export default {
  id: 'play', title: 'Play', icon: '♟',
  mount(main, params = {}) {
    const S = this.s = { cfg: { botId: 'maple', color: 'w', time: 0, mode: 'bot', coach: true, takebacks: true, ...store.get('playCfg', {}), ...(params.cfg || {}) }, playing: false, marks: {} };
    if (S.cfg.mode === 'shareplay' && !feature('shareplay')) S.cfg.mode = 'bot';
    if (params.mode === 'shareplay' && feature('shareplay')) S.cfg.mode = 'shareplay';
    this._sp = e => this.spMsg(e.detail); window.addEventListener('native-shareplay', this._sp);
    loadOpenings();
    const model = S.model = new GameModel(params.fen);
    const layout = el('div.view.split'); main.append(layout);
    const gv = S.gv = new GameView(layout, {
      getDests: () => (S.playing && model.atEnd && this.isUserTurn()) || (!S.playing && model.atEnd && S.free) ? model.dests() : null,
      onMove: (f, t, p) => this.userMove(f + t + (p || '')),
      premoveColor: () => S.playing && S.cfg.mode === 'bot' && !this.isUserTurn() ? S.cfg.color : null,
    });
    gv.onBoardPick = (k, sc) => { S.gameBoard = sc === 'game' ? k : null; };
    const panel = S.panel = el('div.panel'); layout.append(panel);
    S.unkeys = bindKeys(model, () => this.refresh(false), { f: () => gv.flip(), h: () => this.hint(), z: () => this.zen(), Escape: () => this.zen(false) });
    if (params.pgn) { // continue from a position (e.g. "play from here")
      try { const g = GameModel.fromPgn(params.pgn); model.reset(g.startFen); g.moves.forEach(m => model.play(m.san)); } catch {}
    }
    if (params.matchMe && params.cfg?.level) { const b = botForRating(params.cfg.level); S.cfg.botId = b.id; S.cfg.mode = 'bot'; S.band = b.band; store.set('playCfg', { ...S.cfg }); }
    this.setupScreen();
    gv.show(model, { animate: false });
    if (params.autostart) this.start();
    if (params.mode === 'shareplay' && feature('shareplay')) { if (params.join) this.spMsg(params.join); else this.spStart(); }
  },
  zen(on) {
    const S = this.s; const z = on ?? !document.body.classList.contains('zen'); document.body.classList.toggle('zen', z);
    S.zenExit?.remove(); S.zenExit = null;
    if (z) { S.zenExit = el('button.btn.zen-exit', { onclick: () => this.zen(false) }, '✕ Exit zen'); document.body.append(S.zenExit); toast('🧘 Zen mode: just you and the board'); }
    setTimeout(() => S.gv?.fit?.(), 50);
  },
  peekBtn(on) {
    const S = this.s; S.peek?.remove(); S.peek = null; if (!on) return;
    S.peek = el('button.btn.small.peek-btn', { title: 'Peek at the pieces (hold)', onpointerdown: () => S.gv.root.classList.add('peeking'), onpointerup: () => S.gv.root.classList.remove('peeking'), onpointerleave: () => S.gv.root.classList.remove('peeking') }, '👁');
    S.gv.root.querySelector('.board-wrap').append(S.peek);
  },
  unmount() { const S = this.s; window.removeEventListener('native-shareplay', this._sp); if (S.sp) native('shareplayLeave').catch(() => {}); this.zen(false); clearInterval(S.timer); S.unkeys && S.unkeys(); S.gv.destroy(); engine('coach').stop(); engine('bot').stop(); S.dead = true; stopSpeaking(); stopClip(); },

  isUserTurn() { const S = this.s; return S.cfg.mode === 'local' || S.model.turn === S.cfg.color; },

  // ---------------- setup ----------------
  setupScreen() {
    const S = this.s; const cfg = S.cfg; S.playing = false; S.free = false;
    const bot = cfg.mode === 'coach' ? coachById(cfg.coachId) : botById(cfg.botId); const vsAI = cfg.mode !== 'local' && cfg.mode !== 'shareplay';
    S.gv.setPlayers({ name: vsAI && cfg.color === 'b' ? bot.name : 'You', rating: vsAI && cfg.color === 'b' ? bot.rating : null, clock: null }, { name: vsAI && cfg.color === 'w' ? bot.name : !vsAI ? 'Friend' : 'You', rating: vsAI && cfg.color === 'w' ? bot.rating : null, clock: null });
    S.gv.setOrientation(cfg.color === 'b' ? 'black' : 'white');
    const save = () => store.set('playCfg', { ...cfg });
    const seg = (opts, key, rerender = true) => el('div.seg', opts.map(([label, val]) => el('button' + (cfg[key] === val ? '.on' : ''), { onclick: () => { cfg[key] = val; save(); rerender && this.setupScreen(); } }, label)));
    const cur = botById(cfg.botId); S.band = S.band || cur.band;
    const myElo = trueElo()?.rating ?? rating('bots'); const matchR = matchLevel(myElo);
    const bandTabs = el('div.band-tabs', BANDS.map(([name, lo, hi, ic]) => el('button' + (S.band === name ? '.on' : ''), { onclick: () => { S.band = name; this.setupScreen(); } }, `${ic} ${name}${hi ? ` ${lo}–${hi}` : ''}`)));
    const bandBots = S.band === 'Players' ? playerBots().map(asBot) : BOTS.filter(b => b.band === S.band);
    const botGrid = el('div.bot-grid', bandBots.map(b => el('div.bot' + (b.id === cur.id ? '.on' : '') + (b.rating === matchR ? '.match' : ''), { onclick: () => { cfg.botId = b.id; save(); this.setupScreen(); } },
      el('div.bot-icon', b.icon), el('div.bot-name', b.name), el('div.bot-rating', b.max ? 'MAX' : b.rating))));
    const matchBtn = el('button.btn.primary', { onclick: () => { const b = botForRating(matchR); cfg.botId = b.id; S.band = b.band; save(); this.setupScreen(); toast(`Matched to level ${matchR} (your ${trueElo() ? 'True Elo' : 'bot rating'} is ${myElo})`); } }, `🎯 Match me (${matchR})`);
    S.panel.replaceChildren(
      el('div.panel-head', el('h2', '♟ Play')),
      el('div.panel-scroll',
        el('div.field', el('label', 'Opponent'), seg([['🎓 Coach', 'coach'], ['🤖 Computer', 'bot'], ['👥 Pass & play', 'local'], ...(feature('shareplay') ? [['📡 SharePlay', 'shareplay']] : [])], 'mode')),
        cfg.mode === 'local' ? el('p.muted.small', 'Two players, one device: take turns making moves. Flip the board with ⇅ if you like.') : '',
        cfg.mode === 'shareplay' ? el('div.card.sp-card', el('b', '📡 Play a friend over FaceTime'), el('p.muted.small', 'Start a FaceTime call with a friend who has this app, then press Start SharePlay. You each play on your own device. For fair play there are no engine hints, eval bar or coach during the game; the Game Recap opens up afterwards.'),
          el('button.btn.primary', { onclick: () => this.spStart() }, '📡 Start SharePlay')) : '',
        cfg.mode === 'coach' ? [el('p.muted.small', 'Play a real game against a coach who plays at your level, makes deliberate mistakes for you to punish, and explains every important moment.'),
          (() => { const cur = coachById(cfg.coachId); const f = makeFace(cur.look, 88); return el('div.bot-feature', f, el('div', el('b', `${cur.name} · ${cur.rating}`), el('div.muted', cur.style), el('button.btn.small', { onclick: () => { f.setMood('happy'); speak(COACH_LINES.hello(cur).replace(/<[^>]+>/g, ''), cur.voice, f); } }, '🔊 Say hello'))); })(),
          el('h4', 'Your coaches'), el('div.coach-grid', ...allCoaches().filter(c => c.custom).map(c => el('div.coach-card' + (cfg.coachId === c.id ? '.on' : ''), { onclick: () => { cfg.coachId = c.id; save(); this.setupScreen(); }, ondblclick: () => openCoachMaker(store.get('customCoaches', []).find(x => x.id === c.id), () => this.setupScreen()) }, makeFace(c.look, 60), el('b', c.name), el('div.muted', `${c.rating} · double-click to edit`))),
            el('div.coach-card', { onclick: () => openCoachMaker(null, () => this.setupScreen()) }, el('div', { style: { fontSize: '40px', height: '60px', lineHeight: '60px' } }, '＋'), el('b', 'Create a coach'), el('div.muted', 'from a photo'))),
          ...COACH_BANDS.map(([band, lo, hi]) => { const list = COACHES.filter(c => c.rating >= lo && c.rating < hi).sort((a, b) => a.rating - b.rating); return list.length ? [el('h4', band), el('div.coach-grid', list.map(c => el('div.coach-card' + ((cfg.coachId || COACHES[0].id) === c.id ? '.on' : ''), { onclick: () => { cfg.coachId = c.id; save(); this.setupScreen(); } }, makeFace(c.look, 60), el('b', c.name), el('div.muted', `${c.rating} · ${c.level}`))))] : []; }).flat()] : '',
        cfg.mode === 'bot' ? [el('div.bot-feature', el('div.bot-big', bot.icon), el('div', el('b', `${bot.name} · ${bot.max ? 'Maximum' : bot.rating}`), el('div.muted', bot.style), el('div.muted.small', '⚙️ ' + (catalogById(botEngine(bot))?.name || 'Stockfish')))),
          el('div.row', matchBtn, el('span.muted.small', 'Rounds down, or up if you are within 15 points of the next level.')),
          el('label.check', el('input', { type: 'checkbox', checked: !!cfg.ladder, onchange: e => { cfg.ladder = e.target.checked; if (cfg.ladder) { const L = store.get('ladder', {}); if (!L.level) { L.level = matchR; store.set('ladder', L); } cfg.botId = botForRating(L.level).id; S.band = botById(cfg.botId).band; } save(); this.setupScreen(); } }),
            ` 🪜 Ladder mode${cfg.ladder ? ` — you're on rung ${store.get('ladder', {}).level || matchR} (best ${store.get('ladder', {}).best || '–'})` : ': win to climb 50 points, lose → a lesson from that game'}`),
          cfg.ladder ? el('button.btn.small', { onclick: () => { store.set('ladder', { level: matchR }); cfg.botId = botForRating(matchR).id; save(); this.setupScreen(); } }, '↺ Restart ladder at my level') : '',
          bandTabs, S.band === 'Players' ? this.playerBuilder() : '', S.band === 'Legends' ? el('div.field', el('label', 'Legend strength'), el('div.seg.small', LEGEND_LEVELS.map(v => el('button' + (store.get('legendLevel', 2000) === v ? '.on' : ''), { onclick: () => { store.set('legendLevel', v); this.setupScreen(); } }, v)))) : '', botGrid,
          el('div.muted.small', `Your bot rating: ${rating('bots')}`)] : '',
        cfg.mode === 'shareplay' ? '' : [el('div.field', el('label', 'I play as'), seg([['♔ White', 'w'], ['🎲 Random', 'r'], ['♚ Black', 'b']], 'color')),
        el('div.field', el('label', 'Time control'), el('div.seg.wrap', TIMES.map(([label], i) => el('button' + (cfg.time === i ? '.on' : ''), { onclick: () => { cfg.time = i; save(); this.setupScreen(); } }, label)))),
        el('div.field', el('label', 'Training'),
          el('label.check', el('input', { type: 'checkbox', checked: cfg.coach, onchange: e => { cfg.coach = e.target.checked; save(); } }), ' Live coach (3 good / 3 middling / 3 bad moves)'),
          el('label.check', el('input', { type: 'checkbox', checked: cfg.takebacks, onchange: e => { cfg.takebacks = e.target.checked; save(); } }), ' Allow takebacks & hints'),
          el('div.row', el('span.muted', '⚖️ Odds: the bot starts without '), el('select', { onchange: e => { cfg.odds = e.target.value; save(); } }, [['', 'nothing (normal game)'], ['p', 'its f-pawn'], ['n', 'a knight'], ['r', 'a rook'], ['q', 'its queen']].map(([v, l]) => el('option', { value: v, selected: (cfg.odds || '') === v }, l)))),
          el('label.check', el('input', { type: 'checkbox', checked: !!cfg.blind, onchange: e => { cfg.blind = e.target.checked; save(); } }), ' 🙈 Blindfold (pieces hidden; tap 👁 to peek)')),
        el('div.field', el('label', 'Start position'), el('div.row', el('input.grow#startfen', { placeholder: 'Standard (or paste a FEN)', value: cfg.fen || '' }),
          el('button.btn.small', { onclick: () => { S.free = !S.free; toast(S.free ? 'Free move mode: move both sides to set up a line, then press Play' : 'Free move mode off'); } }, 'Set up')))]),
      el('div.panel-foot', el('button.btn', { title: 'Board for this game', onclick: async () => { const B = await import('../boards.js'); B.openBoardPicker({ current: S.gameBoard, onPick: (k, sc) => { S.gameBoard = sc === 'game' ? k : null; S.gv.setBoard(S.gameBoard); } }); } }, '🎨'), el('button.btn.primary.big.grow', { onclick: () => cfg.mode === 'shareplay' ? this.spStart() : this.start() }, cfg.mode === 'shareplay' ? '📡 Start SharePlay' : '▶  Play')));
  },

  playerBuilder() {
    const inp = el('input', { placeholder: 'chess.com username' }); const status = el('div.muted.small', 'Learns their openings and strength from their public games (last 3 months).');
    const go = async () => { const u = inp.value.trim(); if (!u) return; status.textContent = 'Starting…';
      try { const b = await buildPlayerBot(u, { onProgress: t => { status.textContent = t; } }); const cfg = this.s.cfg; cfg.botId = b.id; store.set('playCfg', { ...store.get('playCfg', {}), botId: b.id }); toast(`Built ${b.user} style bot from ${b.games} games`, 'good'); this.setupScreen(); }
      catch (e) { status.textContent = '⚠️ ' + e.message; } };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    return el('div.card', el('b', '👤 Play like a chess.com player'), el('div.row', inp, el('button.btn.primary', { onclick: go }, 'Build bot')), status,
      ...playerBots().map(p => el('div.row.small', el('span.grow', `${p.user} · ${p.rating} · ${p.games} games · ${p.positions} book positions`), el('button.btn.small', { onclick: () => { buildPlayerBot(p.user).then(() => this.setupScreen()); } }, '↻'), el('button.btn.small', { onclick: () => { deletePlayerBot(p.id); this.setupScreen(); } }, '🗑'))));
  },
  start() {
    const S = this.s; const cfg = S.cfg;
    const fenIn = $('#startfen')?.value.trim();
    if (fenIn) { try { new Chess(fenIn); S.model.reset(fenIn); } catch { return toast('That FEN is not valid', 'bad'); } }
    else if (!S.free && !S.model.moves.length) S.model.reset();
    S.color = cfg.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : cfg.color;
    S.odds = !fenIn && !S.free && cfg.odds && cfg.mode === 'bot' ? cfg.odds : '';
    if (S.odds) S.model.reset(oddsFen(S.odds, S.color === 'w' ? 'b' : 'w'));
    S.setupCfg = { ...cfg }; S.isCoach = cfg.mode === 'coach';
    S.cfg = { ...cfg, color: S.color, mode: S.isCoach ? 'bot' : cfg.mode, coach: S.isCoach ? true : cfg.coach, takebacks: S.isCoach ? true : cfg.takebacks };
    S.trap = null; S.lastTrapPly = -99; S.paused = false; S.trapsSet = 0; S.trapsFound = 0;
    const t = TIMES[cfg.time] || TIMES[0];
    S.clock = t[1] ? { w: t[1] * 1000, b: t[1] * 1000, inc: t[2] * 1000, last: null } : null;
    S.gv.root.classList.toggle('blind', !!cfg.blind && !S.isCoach); this.peekBtn(!!cfg.blind && !S.isCoach);
    S.playing = true; S.free = false; S.marks = {}; S.takebacks = 0; S.hints = 0; S.result = null; S.chat = [];
    const bot = S.isCoach ? coachById(cfg.coachId) : botById(cfg.botId); S.bot = bot;
    const me = { name: 'You', rating: S.cfg.mode === 'bot' && !S.isCoach ? rating('bots') : null };
    const opp = S.cfg.mode === 'bot' ? { name: bot.name, rating: bot.rating, icon: bot.icon } : { name: 'Friend' };
    S.gv.setPlayers(S.color === 'w' ? me : opp, S.color === 'w' ? opp : me);
    if (cfg.mode === 'local') S.gv.setPlayers({ name: 'White' }, { name: 'Black' });
    S.gv.setOrientation(S.color === 'w' ? 'white' : 'black');
    engine('bot').newGame();
    this.gameScreen();
    if (S.isCoach) this.coachSay(COACH_LINES.hello(bot)); else if (cfg.mode === 'bot') this.botSay(say('hello'));
    sfx('start');
    if (S.clock) { S.clock.last = performance.now(); clearInterval(S.timer); S.timer = setInterval(() => this.tick(), 100); }
    this.refresh(false);
    this.next();
  },

  // ---------------- game screen ----------------
  gameScreen() {
    const S = this.s; const cfg = S.cfg;
    S.judgeEl = el('div.judge-slot');
    S.chatEl = el('div.chat');
    S.openingEl = el('div.opening-name');
    const coachHost = el('div.coach-host');
    const listHost = el('div.list-host');
    S.panel.replaceChildren(
      el('div.panel-head', el('h2', cfg.mode === 'bot' ? `${S.bot.icon} vs ${S.bot.name}` : cfg.mode === 'shareplay' ? '📡 SharePlay game' : '👥 Pass & play'), S.openingEl),
      cfg.mode === 'bot' ? S.chatEl : '',
      S.judgeEl,
      el('div.panel-scroll.grow', coachHost),
      listHost,
      cfg.mode === 'bot' ? el('div.emote-bar', ['👍', '👏', '😂', '😮', '😅', '🔥', '🤝', '❤️', '🤔', '😎'].map(e => el('button', { title: 'Send emote', onclick: () => {
        boardEmote(S.gv.boardHost, e, 'bottom');
        // the coach / bot answers your emote
        const back = { '👍': ['thumbs', '👍'], '👏': ['clap', '😊'], '😂': ['laugh', '😂'], '😮': ['gasp', '😮'], '😅': ['sweat', '😅'], '🔥': ['fire', '🔥'], '🤝': ['nod', '🤝'], '❤️': ['hearts', '❤️'], '🤔': ['think', '🤔'], '😎': ['cool', '😎'] }[e];
        setTimeout(() => this.reactTo(back[0], back[1]), 700); } }, e))) : '',
      el('div.panel-foot.actions',
        cfg.takebacks ? el('button.btn', { onclick: () => this.takeback(), title: 'Take back' }, '↶ Undo') : '',
        cfg.takebacks ? el('button.btn', { onclick: () => this.hint(), title: 'Hint (H)' }, '💡 Hint') : '',
        el('button.btn', { onclick: () => S.gv.flip(), title: 'Flip (F)' }, '⇅'),
        el('button.btn', { onclick: () => this.zen(), title: 'Zen mode (Z): just the board' }, '🧘'),
        el('button.btn', { onclick: () => this.offerDraw() }, '½ Draw'),
        el('button.btn.danger', { onclick: () => this.resign() }, '🏳 Resign'),
        cfg.mode === 'shareplay' ? el('button.btn', { onclick: () => this.spLeave() }, '🚪 Leave') : ''));
    S.coach = new Coach(coachHost, S.gv, { onPlay: uci => this.isUserTurn() && S.model.atEnd && this.userMove(uci) });
    S.coach.onEval = best => { const t = S.coach.fen.split(' ')[1] === 'w' ? 1 : -1; S.gv.setEval(best.cp != null ? best.cp * t : null, best.mate != null ? best.mate * t : null); };
    S.coach.setVisible(cfg.coach);
    if (S.isCoach) S.coach.veil(true);
    if (!cfg.coach) coachHost.append(el('div.muted.pad', cfg.mode === 'shareplay' ? '🤝 Fair play: no engine help during a SharePlay game. Recap it together afterwards.' : 'Coach is off for this game. Use Review afterwards to see how you played.'));
    S.list = new MoveList(listHost, { onJump: p => { S.model.go(p); this.refresh(false); } });
    listHost.append(navBar(S.model, () => this.refresh(false)));
  },
  coachSay(text, buttons = []) {
    const S = this.s; if (!S.chatEl) return;
    S.chatEl.className = 'coach-talk';
    if (S.isCoach && S.bot.look) {
      if (!S.face || S.faceFor !== S.bot.id) { S.face = makeFace(S.bot.look, 64); S.faceFor = S.bot.id; }
      const mood = /careful|missed|blunder|mistake|oops/i.test(text) ? 'sad' : /wow|great|correct|well done|brilliant|nice|excellent|earned/i.test(text) ? 'happy' : /trap|hmm|let's see/i.test(text) ? 'sly' : '';
      S.face.setMood(mood); if (!S.reacted) react(S.face, /hello|hi |let's play|ready/i.test(text) ? 'wave' : mood === 'sad' ? 'shake' : mood === 'happy' ? 'cheer' : mood === 'sly' ? 'think' : 'nod'); S.reacted = false;
      const voiceOn = store.get('coachVoice', true);
      S.chatEl.replaceChildren(el('span.coach-av.face-av', S.face), el('div.coach-bubble', { html: text }, buttons.length ? el('div.coach-btns', buttons.map(([l, fn, primary]) => el('button.btn' + (primary ? '.primary' : ''), { onclick: fn }, l))) : '',
        el('button.btn.small.voice-btn', { title: 'Coach voice on/off', onclick: e => { const on = !store.get('coachVoice', true); store.set('coachVoice', on); e.target.textContent = on ? '🔊' : '🔇'; if (!on) stopSpeaking(); stopClip(); } }, voiceOn ? '🔊' : '🔇')));
      if (voiceOn) {
        if (S.bot.voiceMode === 'clips') { const id = S.bot.id; getClip(id, eventFor(text)).then(b => b || getClip(id, 'other')).then(b => { if (b) playClip(b, S.bot.clipFilter, S.face); else speak(text, S.bot.voice, S.face); }).catch(() => speak(text, S.bot.voice, S.face)); }
        else speak(text, S.bot.voice, S.face);
      }
      return;
    }
    S.chatEl.replaceChildren(el('span.coach-av', S.bot.icon), el('div.coach-bubble', { html: text }, buttons.length ? el('div.coach-btns', buttons.map(([l, fn, primary]) => el('button.btn' + (primary ? '.primary' : ''), { onclick: fn }, l))) : ''));
  },
  trapHint() {
    const S = this.s; if (!S.trap) return; const h = trapHints(S.trap); const i = Math.min(S.trapHint++, h.length - 1);
    if (i === h.length - 1) S.gv.board.setHighlights({ [S.trap.bestUci.slice(0, 2)]: 'hint' });
    this.coachSay('💡 ' + h[i], i < h.length - 1 ? [['💡 Another hint', () => this.trapHint()]] : []);
  },
  /** coach reactions to the user's move. returns true when the game is paused waiting for the user */
  coachReact(fenBefore, m) {
    const S = this.s; const j = S.coach.judge(fenBefore, m.uci);
    const san = figSan(m.san); const userColor = S.color;
    const resume = () => { S.paused = false; S.gv.board.setHighlights({}); this.next(); };
    const retry = trap => { S.model.undo(); S.paused = false; S.trap = trap || null; delete S.marks[S.model.moves.length]; S.judgeEl.replaceChildren(); S.gv.board.setHighlights({}); this.refresh(false); this.coachSay('Okay — try again. Find the best move!', trap ? [['💡 Hint', () => this.trapHint()]] : []); };
    if (S.trap && S.trap.fen === fenBefore) {
      const t = S.trap; S.trap = null; S.gv.board.setHighlights({});
      const found = m.uci === t.bestUci || (j && ['best', 'excellent', 'great', 'brilliant'].includes(j.cls));
      if (found) { S.trapsFound++; sfx('correct'); this.coachSay(`${COACH_LINES.praiseTrap()} <b>${san}</b> — ${(m.uci === t.bestUci ? t.reasons : j.reasons).join(', ').toLowerCase()}. My move ${figSan(t.mySan)} was a mistake and you made me pay for it.`); return false; }
      S.paused = true; S.gv.board.setArrows([]);
      this.coachSay(`You missed it! My move <b>${figSan(t.mySan)}</b> was a mistake. <b>${figSan(t.bestSan)}</b> would have punished it — ${t.reasons.join(', ').toLowerCase()}.`,
        [['↻ Try again', () => retry(t), true], ['🎓 Explain', () => openExplainer({ fen: fenBefore, played: m.uci, title: m.san, orientation: S.gv.orientation })], ['👁 Show me', () => { S.gv.board.setArrows([{ from: t.bestUci.slice(0, 2), to: t.bestUci.slice(2, 4), color: 'best' }]); }], ['Play on ⟶', resume]]);
      return true;
    }
    if (j && ['blunder', 'mistake'].includes(j.cls)) {
      S.paused = true;
      this.coachSay(`Careful! <b>${san}</b> is ${j.cls === 'blunder' ? 'a blunder' : 'a mistake'}: ${j.reasons.join(', ').toLowerCase()}. ${figSan(j.bestSan)} was better — ${j.bestReasons.join(', ').toLowerCase()}.`,
        [['↶ Take it back', () => retry(null), true], ['🎓 Explain', () => openExplainer({ fen: fenBefore, played: m.uci, title: m.san, orientation: S.gv.orientation })], ['Play on ⟶', resume]]);
      return true;
    }
    if (j && ['brilliant', 'great'].includes(j.cls)) this.coachSay(`Wow, <b>${san}</b>! ${j.reasons.join(', ')}.`);
    else if (j && j.cls === 'inaccuracy' && Math.random() < 0.6) this.coachSay(`<b>${san}</b> is okay, but ${figSan(j.bestSan)} was a bit better: ${j.bestReasons.join(', ').toLowerCase()}.`);
    else if (j && Math.random() < 0.25) this.coachSay(`${COACH_LINES.good()} <b>${san}</b> — ${j.reasons.join(', ').toLowerCase()}.`);
    return false;
  },
  /** coach face reaction + board emote from the opponent */
  reactTo(kind, emote) {
    const S = this.s; if (!kind) return;
    if (S.isCoach && S.face) { react(S.face, kind); S.reacted = true; setTimeout(() => { S.reacted = false; }, 50); }
    if (emote && S.cfg.mode === 'bot' && store.get('botEmotes', true)) boardEmote(S.gv.boardHost, emote, 'top');
  },
  botSay(text) { const S = this.s; if (!S.chatEl) return; S.chatEl.replaceChildren(el('span.chat-av', S.bot.icon), el('span.bubble', text)); },

  refresh(animate = true) {
    const S = this.s; S.gv.show(S.model, { animate });
    S.list && S.list.render(S.model, S.marks);
    const op = openingFor(S.model.sans.slice(0, S.model.cursor)); if (S.openingEl) S.openingEl.textContent = op ? `${op.eco} · ${op.name}` : '';
    if (S.playing && S.cfg.coach && S.coach) S.coach.update(S.model.fen, { active: S.model.atEnd && this.isUserTurn() });
    else if (S.coach && S.result) S.coach.update(S.model.fen, { active: true });
    this.updateClocks();
  },

  async next() {
    const S = this.s; if (!S.playing || S.dead) return;
    const st = S.model.status(); if (st.over) return this.finish(st.result, st.reason);
    if (S.paused) return;
    if (S.cfg.mode === 'bot' && !this.isUserTurn()) {
      S.model.go(S.model.moves.length);
      const fen = S.model.fen; const ply = S.model.moves.length; const botColor = S.color === 'w' ? 'black' : 'white';
      S.gv.players[botColor].thinking = true; S.gv.renderPlayers();
      const t0 = performance.now();
      let uci, trap = null;
      const book = S.isCoach && S.bot.styleBot && !isStore ? bookMove(playerBotById(S.bot.styleBot), fen) : null;
      if (book) uci = book; else if (S.isCoach) { const r = await coachMove(fen, S.bot, ply, S.lastTrapPly); uci = r.uci; trap = r.trap; } else uci = await botMove(fen, S.bot);
      const minDelay = S.clock ? 150 : 350 + Math.random() * 400;
      const wait = minDelay - (performance.now() - t0); if (wait > 0) await sleep(wait);
      S.gv.players[botColor].thinking = false;
      if (!S.playing || S.dead || S.model.moves.length !== ply || !uci) return;
      const wasViewing = !S.model.atEnd;
      S.model.go(S.model.moves.length);
      const m = S.model.play(uci); if (!m) return;
      if (trap) { S.trap = trap; S.lastTrapPly = ply; S.trapsSet++; S.trapHint = 0; S.coach.veil(true); if (S.bot.announce) this.coachSay(COACH_LINES.trap(), [['💡 Hint', () => this.trapHint()]]); }
      else if (S.isCoach && S.model.moves.length > 2 && Math.random() < 0.15) this.coachSay(['Your move.', 'Let\'s see what you do here.', 'Take your time and check for threats.'][Math.floor(Math.random() * 3)]);
      this.afterMove(m); announceMove(m);
      // premove
      const pm = S.gv.board.takePremove();
      if (pm && S.playing) { const legal = S.model.dests().get(pm.from)?.includes(pm.to); if (legal) setTimeout(() => this.userMove(pm.from + pm.to + (pm.promotion || '')), 30); }
    }
  },

  userMove(uci) {
    const S = this.s;
    if (!S.playing && S.free) { const m = S.model.play(uci); if (m) { playMove(m, m.check); this.refresh(); } return; }
    if (!S.playing || !S.model.atEnd || !this.isUserTurn()) return;
    const fenBefore = S.model.fen;
    const m = S.model.play(uci); if (!m) { sfx('illegal'); return; }
    // coach verdict
    if (S.cfg.coach) {
      const prev = S.model.moves.length >= 2 ? S.marks[S.model.moves.length - 2] : null;
      const j = S.coach.judge(fenBefore, m.uci, prev);
      if (j && S.model.moves.length <= 24 && isBookMove(S.model.sans, S.model.moves.length - 1) && !['blunder', 'mistake'].includes(j.cls)) { j.cls = 'book'; j.reasons = [openingFor(S.model.sans)?.name || 'Known opening theory', ...j.reasons].slice(0, 3); }
      if (j) {
        S.marks[S.model.moves.length - 1] = j.cls;
        if (j.cls === 'brilliant') import('../achievements.js').then(a => a.unlock('brilliant'));
        this.reactTo({ brilliant: 'starstruck', great: 'fire', best: 'thumbs', excellent: 'clap', good: 'nod', book: 'cool', inaccuracy: 'shrug', mistake: 'sweat', miss: 'facepalm', blunder: Math.random() < .5 ? 'scared' : 'facepalm' }[j.cls], { brilliant: '🤩', great: '🔥', blunder: Math.random() < .5 ? '😱' : '😬', miss: '🙈' }[j.cls]);
        S.judgeEl.replaceChildren(judgeCard(j, m.san, () => openExplainer({ fen: fenBefore, played: m.uci, title: m.san, orientation: S.gv.orientation })));
        if (['mistake', 'blunder', 'miss'].includes(j.cls)) addMistake({ fen: fenBefore, best: j.best.pv.slice(0, 3), played: m.uci, cls: j.cls, source: 'game vs ' + (S.bot?.name || 'friend') });
        if (S.cfg.mode === 'bot' && Math.random() < 0.5 && ['blunder', 'brilliant', 'great'].includes(j.cls)) this.botSay(j.cls === 'blunder' ? say('blunder') : say('good'));
      } else S.judgeEl.replaceChildren();
    }
    if (S.isCoach && this.coachReact(fenBefore, m)) { playMove(m, m.check); this.refresh(); return; }
    this.afterMove(m);
  },

  afterMove(m) {
    const S = this.s;
    if (S.cfg.mode === 'shareplay' && m.color === S.color) native('shareplayMove', { uci: m.uci, fen: m.fen, san: m.san }).catch(() => toast('Could not send your move — is SharePlay still on?', 'bad'));
    if (S.clock) { const c = m.color; S.clock[c] += S.clock.inc; S.clock.last = performance.now(); }
    playMove(m, m.check);
    S.gv.board.clearUserShapes();
    this.refresh();
    const st = S.model.status(); if (st.over) return this.finish(st.result, st.reason);
    this.next();
  },

  tick() {
    const S = this.s; if (!S.playing || !S.clock) return;
    const now = performance.now(); const t = S.model.turn; S.clock[t] -= now - S.clock.last; S.clock.last = now;
    if (S.clock[t] <= 0) { S.clock[t] = 0; const oppHasMaterial = /[QRBNPqrbnp]/.test(S.model.fen.split(' ')[0].replace(t === 'w' ? /[A-Z]/g : /[a-z]/g, '')); this.finish(oppHasMaterial ? (t === 'w' ? '0-1' : '1-0') : '1/2-1/2', 'time'); }
    this.updateClocks();
  },
  updateClocks() {
    const S = this.s; if (!S.clock) return; const t = S.model.turn;
    const p = S.gv.players; p.white.clock = S.clock.w; p.black.clock = S.clock.b; p.white.active = S.playing && t === 'w'; p.black.active = S.playing && t === 'b';
    const cl = S.gv.root.querySelectorAll('.clock'); // cheap update without full re-render
    if (cl.length === 2) { const topW = S.gv.orientation === 'black'; const vals = topW ? [S.clock.w, S.clock.b] : [S.clock.b, S.clock.w]; const act = topW ? [t === 'w', t === 'b'] : [t === 'b', t === 'w'];
      cl.forEach((c, i) => { const ms = vals[i]; const s = ms / 1000; c.textContent = s < 10 ? `0:0${Math.max(0, s).toFixed(1)}` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; c.classList.toggle('active', S.playing && act[i]); c.classList.toggle('low', ms < 20000); }); }
    else S.gv.renderPlayers();
  },

  hint() {
    const S = this.s; if (!S.playing || !this.isUserTurn() || !S.cfg.takebacks) return;
    S.hints++;
    const g = S.coach?.lastGroups;
    if (g && g.fen === S.model.fen) { const u = g.good[0].uci; S.gv.board.setHighlights({ [u.slice(0, 2)]: 'hint' }); toast('💡 Look at the highlighted piece. Press Hint again to see the move.'); if (S.hints % 2 === 0) S.gv.board.setArrows([{ from: u.slice(0, 2), to: u.slice(2, 4), color: 'best' }]); return; }
    engine('coach').analyse(S.model.fen, { depth: 12 }).then(r => { if (r.bestmove) { S.gv.board.setHighlights({ [r.bestmove.slice(0, 2)]: 'hint' }); toast('💡 Look at the highlighted piece.'); } });
  },
  takeback() {
    const S = this.s; if (!S.playing || !S.cfg.takebacks) return;
    engine('bot').stop();
    const n = S.cfg.mode === 'local' ? 1 : (this.isUserTurn() ? 2 : 1);
    for (let i = 0; i < n && S.model.moves.length; i++) { S.model.undo(); delete S.marks[S.model.moves.length]; }
    S.paused = false; S.model.go(S.model.moves.length); S.takebacks++; S.judgeEl.replaceChildren(); S.gv.board.setHighlights({});
    this.refresh(); this.next();
  },
  async offerDraw() {
    const S = this.s; if (!S.playing) return;
    if (S.cfg.mode === 'shareplay') { native('shareplayEvent', { kind: 'drawOffer' }).then(() => toast('½ Draw offered')).catch(() => {}); return; }
    if (S.cfg.mode === 'local') { const ok = await modal('Draw?', 'Both players agree to a draw?', [{ label: 'Cancel' }, { label: 'Agree', primary: true, value: 1 }]); if (ok) this.finish('1/2-1/2', 'agreement'); return; }
    const r = await engine('coach').analyse(S.model.fen, { depth: 10 });
    const cp = r.lines[0]?.wcp ?? 0; const botSide = S.color === 'w' ? -1 : 1;
    if (S.model.moves.length >= 30 && cp * botSide < 60 && !r.lines[0]?.wmate) { this.botSay('Okay, a draw it is.'); this.finish('1/2-1/2', 'agreement'); }
    else { this.botSay('No thanks, let\'s keep playing.'); toast('Draw declined'); }
  },
  async resign() {
    const S = this.s; if (!S.playing) return;
    if (settings().confirmResign) { const ok = await modal('Resign?', 'Are you sure you want to resign this game?', [{ label: 'Keep playing' }, { label: 'Resign', primary: true, value: 1 }]); if (!ok) return; }
    const loser = S.cfg.mode === 'local' ? S.model.turn : S.color;
    if (S.cfg.mode === 'shareplay') native('shareplayEvent', { kind: 'resign' }).catch(() => {});
    this.finish(loser === 'w' ? '0-1' : '1-0', 'resignation');
  },

  finish(result, reason) {
    const S = this.s; if (!S.playing) return; S.playing = false; S.result = result; clearInterval(S.timer); const rb = rating('bots');
    engine('bot').stop(); S.gv.board.takePremove();
    const cfg = S.cfg; const bot = S.bot;
    const userScore = cfg.mode === 'local' ? null : result === '1/2-1/2' ? 0.5 : (result === '1-0') === (S.color === 'w') ? 1 : 0;
    let ratingLine = '';
    if (S.isCoach && S.face) react(S.face, userScore === 1 ? 'hearts' : userScore === 0 ? 'laugh' : 'shrug');
    if (userScore === 1) { confetti(); resultBanner('You won! 🎉', true); } else if (userScore === 0) resultBanner(reason === 'checkmate' ? 'Checkmate' : 'Game over', false); else if (userScore === 0.5) resultBanner('Draw', false);
    if (userScore != null && S.isCoach) { ratingLine = `You punished ${S.trapsFound} of ${S.trapsSet} coach mistakes.`; this.coachSay(userScore === 1 ? 'Great game — you earned that win!' : userScore === 0 ? 'Good effort! Let\'s look at the review together to see where it turned.' : 'A hard-fought draw!'); }
    else if (userScore != null && cfg.mode === 'bot') {
      const before = rating('bots'); const after = S.odds ? before : elo(before, bot.rating, userScore, S.takebacks || S.hints ? 12 : 32); if (!S.odds) setRating('bots', after);
      ratingLine = `Bot rating ${before} → ${after} (${after >= before ? '+' : ''}${after - before})`;
      this.botSay(userScore === 1 ? say('lose') : userScore === 0 ? say('win') : 'A fair result!');
      if (S.setupCfg?.ladder) { const L = store.get('ladder', {}); const lv = L.level || bot.rating;
        if (userScore === 1) { L.level = Math.min(3600, lv + 50); L.best = Math.max(L.best || 0, L.level); ratingLine += ` · 🪜 Ladder: up to ${L.level}!`; } else ratingLine += userScore === 0 ? ` · 🪜 Ladder: stay at ${lv} — learn from this game and try again` : ` · 🪜 Ladder: draw, stay at ${lv}`;
        (L.log = L.log || []).push([Date.now(), lv, userScore]); if (L.log.length > 500) L.log.shift(); store.set('ladder', L); }
    }
    const sp = cfg.mode === 'shareplay';
    const white = cfg.mode === 'bot' ? (S.color === 'w' ? 'You' : bot.name) : sp ? (S.color === 'w' ? 'You' : 'Friend') : 'White', black = cfg.mode === 'bot' ? (S.color === 'b' ? 'You' : bot.name) : sp ? (S.color === 'b' ? 'You' : 'Friend') : 'Black';
    const pgn = S.model.pgn({ White: white, Black: black, Result: result, Termination: reason, WhiteElo: S.color === 'w' ? '' : bot?.rating, BlackElo: S.color === 'b' ? '' : bot?.rating });
    S.gv.root.classList.remove('blind'); this.peekBtn(false); if (S.cfg.blind) import('../achievements.js').then(a => userScore === 1 && a.unlock('blind'));
    const rec = saveGame({ pgn, white, black, result, reason, mode: sp ? 'friend' : cfg.mode, userColor: cfg.mode === 'bot' || sp ? S.color : null, botId: bot?.id, oppRating: bot?.rating, myRating: cfg.mode === 'bot' && !S.isCoach ? rb : null, moves: S.model.moves.length, board: S.gameBoard || null });
    logActivity('games');
    sfx(userScore === 1 ? 'win' : 'end');
    this.refresh(false);
    const title = userScore === 1 ? '🏆 You won!' : userScore === 0 ? 'You lost' : userScore === 0.5 ? 'Draw' : (result === '1-0' ? 'White wins' : result === '0-1' ? 'Black wins' : 'Draw');
    const counts = {}; Object.values(S.marks).forEach(k => counts[k] = (counts[k] || 0) + 1);
    const body = el('div', el('p.center.big', `${result} · by ${reason}`), ratingLine ? el('p.center', ratingLine) : '',
      Object.keys(counts).length ? el('div.mini-counts', Object.entries(counts).map(([k, n]) => el('span.chip', { style: { borderColor: CLASS[k].color } }, `${CLASS[k].icon} ${n} ${CLASS[k].label}`))) : '');
    if (sp) { S.gv.showEval(settings().showEvalBar); announce(`${title.replace(/[^\w ]/g, '').trim()}: ${result} by ${reason}`);
      return modal(title, body, [{ label: '🚪 Leave', value: 'leave' }, { label: '🔁 Rematch', value: 'rematch' }, { label: '🔍 Game Recap', primary: true, value: 'review' }]).then(v => {
        if (v === 'review') { this.spLeave(true); go('review', { pgn, gameId: rec.id, userColor: S.color }); } else if (v === 'rematch') this.spRematch(); else if (v === 'leave') this.spLeave(); }); }
    modal(title, body, [{ label: 'New game', value: 'new' }, { label: S.setupCfg?.ladder ? (userScore === 1 ? '🪜 Next rung' : '🪜 Try again') : 'Rematch', value: 'rematch' }, ...(userScore === 0 && !S.isCoach ? [{ label: '📚 Lesson from this loss', value: 'lesson' }] : []), { label: '🔍 Game Recap', primary: true, value: 'review' }]).then(async v => {
      if (v === 'review') go('review', { pgn, gameId: rec.id, userColor: S.color });
      else if (v === 'lesson') { toast('Building a lesson from your mistakes…'); const { analyseGame } = await import('../analyzeall.js'); const { bestAnalysisId } = await import('../engines.js'); const { mistakes } = await import('../history.js'); const key = 'app:' + rec.id;
        await analyseGame({ key, pgn, userColor: S.color }, { engineId: bestAnalysisId(), ...(bestAnalysisId().startsWith('wasm') ? { nodes: 150000 } : { depth: 16 }) });
        const list = mistakes().filter(m => m.game === key); if (list.length) go('puzzles', { mode: 'mistakes', list }); else { toast('No big mistakes found — check the review for small improvements'); go('review', { pgn, gameId: rec.id, userColor: S.color }); } }
      else if (v === 'rematch') { S.model.reset(); S.cfg = { ...S.setupCfg, color: S.color === 'w' ? 'b' : 'w' }; if (S.cfg.ladder) S.cfg.botId = botForRating(store.get('ladder', {}).level || botById(S.cfg.botId).rating).id; this.start(); }
      else if (v === 'new') { S.model.reset(); S.cfg = { ...S.setupCfg }; this.setupScreen(); S.gv.show(S.model, { animate: false }); }
      else { // closed: leave the final position with options
        S.panel.querySelector('.panel-foot.actions')?.replaceChildren(
          el('button.btn.primary', { onclick: () => go('review', { pgn, gameId: rec.id, userColor: S.color }) }, '🔍 Review'),
          el('button.btn', { onclick: () => { S.model.reset(); S.cfg = { ...S.setupCfg }; this.setupScreen(); S.gv.show(S.model, { animate: false }); } }, 'New game'));
      }
    });
  },

  // ---------------- 📡 SharePlay ----------------
  async spStart() {
    const S = this.s; if (!feature('shareplay')) return toast('SharePlay is not available here', 'bad');
    S.cfg.mode = 'shareplay'; store.set('playCfg', { ...store.get('playCfg', {}), mode: 'shareplay' }); S.sp = { state: 'starting', peers: 0 }; this.spWaiting();
    let ok = false; try { ok = await native('shareplayStart'); } catch { ok = false; }
    if (!ok && S.sp?.state === 'starting') { S.sp = null; toast('SharePlay needs a FaceTime call — start one with a friend, then try again', 'bad'); this.setupScreen(); }
  },
  spWaiting() {
    const S = this.s; if (S.playing) return;
    S.panel.replaceChildren(el('div.panel-head', el('h2', '📡 SharePlay')),
      el('div.panel-scroll', el('div.sp-wait', el('div.big-icon.sp-pulse', '📡'), el('h3', S.sp?.state === 'waiting' ? 'Waiting for your friend to join…' : 'Starting SharePlay…'),
        el('p.muted', 'Your friend gets an invitation in your FaceTime call. The game starts as soon as they join.'), S.sp?.peers ? el('p.muted.small', `${S.sp.peers} in the call`) : '')),
      el('div.panel-foot', el('button.btn.grow', { onclick: () => this.spLeave() }, 'Cancel')));
  },
  spMsg(msg) {
    const S = this.s; if (!msg || S.dead) return;
    if (msg.type === 'shareplay') {
      if (msg.state === 'ended') { const was = S.sp; S.sp = null; if (S.playing && S.cfg.mode === 'shareplay') { S.playing = false; S.gv.showEval(settings().showEvalBar); toast('📡 SharePlay ended — game stopped'); this.setupScreen(); } else if (was) { toast('📡 SharePlay ended'); this.setupScreen(); } return; }
      S.sp = { ...(S.sp || {}), state: msg.state, peers: msg.peers || 0 };
      if (msg.state === 'joined' && !(S.playing && S.cfg.mode === 'shareplay')) this.spBegin(msg.color, null);
      else if (msg.state === 'waiting') this.spWaiting();
    } else if (msg.type === 'shareplayNew') this.spBegin(msg.color, msg.fen);
    else if (msg.type === 'shareplayMove') {
      if (!S.playing || S.cfg.mode !== 'shareplay' || this.isUserTurn()) return;
      S.model.go(S.model.moves.length); const m = S.model.play(msg.uci);
      const key = f => (f || '').split(' ').slice(0, 4).join(' ');
      if (!m || (msg.fen && key(m.fen) !== key(msg.fen))) { if (m) S.model.undo(); if (msg.fen) { S.model.reset(msg.fen); toast('Board re-synced with your friend'); this.refresh(false); const st = S.model.status(); if (st.over) this.finish(st.result, st.reason); } return; }
      this.afterMove(m); announceMove(m);
    } else if (msg.type === 'shareplayEvent' && S.playing && S.cfg.mode === 'shareplay') {
      if (msg.kind === 'resign') { toast('Your friend resigned'); this.finish(S.color === 'w' ? '1-0' : '0-1', 'resignation'); }
      else if (msg.kind === 'drawAccept') this.finish('1/2-1/2', 'agreement');
      else if (msg.kind === 'drawOffer') modal('½ Draw offered', 'Your friend offers a draw.', [{ label: 'Keep playing' }, { label: 'Accept draw', primary: true, value: 1 }]).then(ok => { if (ok && S.playing) { native('shareplayEvent', { kind: 'drawAccept' }).catch(() => {}); this.finish('1/2-1/2', 'agreement'); } });
    }
  },
  spBegin(color, fen) {
    const S = this.s; S.sp = { ...(S.sp || {}), state: 'playing' };
    try { S.model.reset(fen || undefined); } catch { S.model.reset(); }
    S.color = color === 'b' ? 'b' : 'w'; S.odds = ''; S.isCoach = false; S.trap = null; S.paused = false; S.clock = null; clearInterval(S.timer); S.bot = null;
    S.setupCfg = { ...S.cfg, mode: 'shareplay' }; S.cfg = { ...S.cfg, mode: 'shareplay', color: S.color, coach: false, takebacks: false, blind: false, odds: '' };
    S.gv.root.classList.remove('blind'); this.peekBtn(false); S.gv.showEval(false); S.gv.board.setArrows([]); S.gv.board.setHighlights({});
    S.playing = true; S.free = false; S.marks = {}; S.takebacks = 0; S.hints = 0; S.result = null; S.chat = [];
    const me = { name: 'You', rating: null }, opp = { name: 'Friend', rating: null, icon: '📡' };
    S.gv.setPlayers(S.color === 'w' ? me : opp, S.color === 'w' ? opp : me); S.gv.setOrientation(S.color === 'w' ? 'white' : 'black');
    this.gameScreen(); sfx('start'); this.refresh(false);
    const msg = `SharePlay game started. You play ${S.color === 'w' ? 'White' : 'Black'}.`; toast('📡 ' + msg, 'good'); announce(msg);
  },
  spRematch() {
    const S = this.s; const color = S.color === 'w' ? 'b' : 'w'; const fen = new GameModel().fen;
    native('shareplayNew', { fen, color: color === 'w' ? 'b' : 'w' }).then(() => this.spBegin(color, fen)).catch(() => toast('Could not start a new game — is SharePlay still on?', 'bad'));
  },
  spLeave(quiet) {
    const S = this.s; native('shareplayLeave').catch(() => {}); S.sp = null;
    if (S.playing && S.cfg.mode === 'shareplay') { S.playing = false; S.gv.showEval(settings().showEvalBar); }
    if (quiet) return; S.cfg = { ...(S.setupCfg || S.cfg), mode: 'shareplay' }; S.model.reset(); S.gv.show(S.model, { animate: false }); this.setupScreen();
  },
};
