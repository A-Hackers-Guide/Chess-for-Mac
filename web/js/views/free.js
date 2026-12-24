// 🧪 Free: a rules-free sandbox board, built-in chess variants, a variant maker, and a variant bot.
import { el, store, toast, modal, copyText, uid } from '../util.js';
import { play as sfx } from '../sound.js';
import { go } from '../app.js';
import { engine } from '../engine.js';
import { evalText, pvToSan } from '../analysis.js';
import { openExplainer } from '../explainer.js';
import { Chess } from '../vendor/chess.js';
import * as E from '../variants/vengine.js';
import { VBoard, vPieceNode } from '../variants/vboard.js';
import { BUILTINS } from '../variants/builtins.js';
import { LEVELS } from '../variants/vbot.js';

const STD = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
const FAIRY = ['A', 'C', 'M', 'L', 'Z', 'F', 'W', 'E', 'G'];
const NEW_LETTERS = 'HIJOSTUVXYD';
const opp = c => (c === 'w' ? 'b' : 'w');
const clone = o => JSON.parse(JSON.stringify(o));

// ---------- bot worker ----------
let worker = null, reqId = 0; const pending = new Map();
function botThink(def, st, level) {
  return new Promise((res, rej) => {
    const id = ++reqId;
    const fallback = () => import('../variants/vbot.js').then(m => setTimeout(() => { try { res(m.think(def, st, level)); } catch (e) { rej(e); } }, 20));
    try {
      if (!worker) {
        worker = new Worker(new URL('../variants/vbot-worker.js', import.meta.url), { type: 'module' });
        worker.onmessage = e => { const p = pending.get(e.data.id); if (!p) return; pending.delete(e.data.id); e.data.error ? p.rej(new Error(e.data.error)) : p.res(e.data.res); };
        worker.onerror = () => { const ps = [...pending.values()]; pending.clear(); worker?.terminate(); worker = null; ps.forEach(p => p.fallback()); };
      }
      pending.set(id, { res, rej, fallback }); worker.postMessage({ id, def, st, level });
    } catch { fallback(); }
  });
}
function stopBot() { if (worker) { worker.terminate(); worker = null; } pending.clear(); }

// ---------- descriptions ----------
export function pieceMoveText(d) {
  if (d.pawn) return 'Moves forward one square (two from its first rank), captures diagonally, and promotes on the last rank.';
  const parts = (d.moves || []).map(m => {
    const g = E.GROUPS[m.g]; if (!g) return '';
    let t = g.slide ? (g === E.GROUPS.orth ? 'straight' : 'diagonally') + (m.range ? ` up to ${m.range} square${m.range > 1 ? 's' : ''}` : ' any distance') : g.short.toLowerCase().replace('hop ⤢', 'hop 2 diagonally').replace('hop ✚', 'hop 2 straight') + ' jump';
    if (m.mode === 'move') t += ' (only to move)'; if (m.mode === 'capture') t += ' (only to capture)';
    return t;
  }).filter(Boolean);
  return parts.length ? 'Moves ' + parts.join(', ') + '.' : 'Can\'t move!';
}
function describeRules(V) {
  const R = V.rules, out = [];
  out.push({ checkmate: '👑 Checkmate the enemy king to win.', captureKing: '🗡️ Capture the enemy king to win — moving into check is allowed (and a mistake!).', captureAll: '🧹 Capture every enemy piece to win.', antichess: '🙃 Lose all your pieces (or run out of moves) to win.' }[R.win]);
  if (R.checks) out.push(`✔️ Giving ${R.checks} check${R.checks > 1 ? 's' : ''} wins.`);
  if (V.zoneSet.size) out.push(`🎯 Get your king to ${V.zoneSet.size <= 4 ? [...V.zoneSet].map(i => E.sqName(V, i)).join(', ') : 'the marked squares'} to win.`);
  if (R.atomic) out.push('💥 Captures explode, destroying every non-pawn piece next to the capture square.');
  if (R.drops) out.push('🎒 Captured pieces go to your pocket — drop them onto empty squares instead of moving.');
  if (R.forcedCapture) out.push('⚠️ If you can capture, you must.');
  if (R.noGivingCheck) out.push('🚫 You may not give check.');
  if (!R.castling) out.push('No castling.');
  if (!R.pawnDouble) out.push('Pawns only ever move one square.');
  if (R.stalemate !== 'draw' && R.win !== 'antichess') out.push(R.stalemate === 'win' ? 'Being stalemated wins.' : 'Stalemating your opponent wins.');
  return out;
}
const usedTypes = (V, setup) => [...new Set(E.parseSetup(V, setup || V.setup).filter(Boolean).map(p => p[1]))];

/** standard FEN for an 8×8 board with only standard pieces, or { why } */
function toFen(b, turn) {
  if (b.length !== 64) return { why: 'Only 8×8 boards can be analysed.' };
  const V = E.compile({ w: 8, h: 8, setup: '8/8/8/8/8/8/8/8' });
  if (b.some(p => p && !'KQRBNP'.includes(p[1]))) return { why: 'Fairy pieces on the board — Stockfish only knows normal chess.' };
  const n = c => b.filter(p => p === c + 'K').length;
  if (n('w') !== 1 || n('b') !== 1) return { why: 'Each side needs exactly one king for the engine.' };
  if (b.some((p, i) => p && p[1] === 'P' && (i < 8 || i >= 56))) return { why: 'Pawns can\'t stand on the first or last rank.' };
  const st = { board: b, turn, royalSides: { w: true, b: true } };
  if (E.inCheck(V, st, opp(turn))) return { why: `${turn === 'w' ? 'Black' : 'White'} is in check but it's ${turn === 'w' ? 'White' : 'Black'}'s move — that can't happen in real chess.` };
  let cs = '';
  if (b[4] === 'wK') { if (b[7] === 'wR') cs += 'K'; if (b[0] === 'wR') cs += 'Q'; }
  if (b[60] === 'bK') { if (b[63] === 'bR') cs += 'k'; if (b[56] === 'bR') cs += 'q'; }
  const fen = `${E.boardToSetup(V, b)} ${turn} ${cs || '-'} - 0 1`;
  try { new Chess(fen); } catch (e) { return { why: 'Not a legal chess position.' }; }
  return { fen };
}

export default {
  id: 'free', title: 'Free', icon: '🧪',
  async mount(main, params = {}) {
    const S = this.s = { mode: null };
    const layout = el('div.view.split'); main.append(layout);
    S.host = el('div.vhost'); layout.append(S.host);
    S.panel = el('div.panel'); layout.append(S.panel);
    S.board = new VBoard(S.host, {
      free: () => S.mode === 'sandbox' || S.mode === 'maker',
      getDests: i => this.dests(i),
      onMove: (f, t) => S.mode === 'sandbox' ? this.sbMove(f, t) : S.mode === 'maker' ? this.mkMove(f, t) : S.mode === 'play' ? this.userMove(f, t) : null,
      onDrop: (type, to) => S.mode === 'sandbox' ? this.sbPlace(type, to) : S.mode === 'maker' ? this.mkPlace(type, to) : S.mode === 'play' ? this.userDrop(type, to) : null,
      onRightClick: i => S.mode === 'sandbox' ? this.sbMove(i, -1) : S.mode === 'maker' ? this.mkMove(i, -1) : null,
    });
    this.keys = e => {
      if (e.target.closest('input,textarea,select')) return;
      if (S.mode === 'sandbox' && (e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); e.shiftKey ? this.sbRedo() : this.sbUndo(); }
    };
    window.addEventListener('keydown', this.keys);
    if (params.tab === 'variants') this.variants(); else if (params.tab === 'maker') this.maker(); else this.sandbox();
  },
  unmount() { const S = this.s; S.dead = true; stopBot(); engine('analysis').stop(); window.removeEventListener('keydown', this.keys); S.board.destroy(); },

  tabs(active) {
    return el('div.seg.free-tabs', [['🧪 Sandbox', 'sandbox'], ['🎲 Variants', 'variants'], ['🛠 Make a variant', 'maker']].map(([l, id]) =>
      el('button' + (active === id ? '.on' : ''), { onclick: () => id === 'sandbox' ? this.sandbox() : id === 'variants' ? this.variants() : this.maker() }, l)));
  },
  palette(defs, types, sel, onPick, { eraser = true } = {}) {
    const row = c => el('div.palette-row', types.map(t => el('button.pal-btn' + (sel === c + t ? '.on' : ''), { title: (c === 'w' ? 'White ' : 'Black ') + (defs[t]?.name || t), onclick: () => onPick(sel === c + t ? null : c + t) }, vPieceNode(defs, c + t, 'pal-pc'))));
    return el('div.palette', row('w'), row('b'), eraser ? el('div.palette-row', el('button.pal-btn.eraser' + (sel === 'x' ? '.on' : ''), { title: 'Eraser', onclick: () => onPick(sel === 'x' ? null : 'x') }, '🧽'), el('span.muted.small', sel ? (sel === 'x' ? 'Click pieces to remove them' : 'Click squares to place — click the piece again to stop') : 'Pick a piece to place it, or drag pieces around')) : '');
  },

  // ================= SANDBOX =================
  sandbox() {
    const S = this.s; stopBot(); S.mode = 'sandbox';
    S.sbV = E.compile({ id: 'sandbox', w: 8, h: 8, setup: STD });
    S.sb = S.sb || { board: E.parseSetup(S.sbV, STD), turn: 'w', undo: [], redo: [], auto: true, fairy: false, pal: null, last: null };
    S.board.setVariant(S.sbV); S.board.setArrows([]);
    this.sbPanel();
  },
  sbPanel() {
    const S = this.s, sb = S.sb, defs = S.sbV.defs;
    const types = ['K', 'Q', 'R', 'B', 'N', 'P', ...(sb.fairy ? FAIRY : [])];
    S.sbEngine = el('div.sb-engine');
    S.sbFen = el('input.mono', { value: '', spellcheck: false, onkeydown: e => e.key === 'Enter' && this.sbLoad(S.sbFen.value) });
    const saved = store.get('sandboxBoards', []);
    S.panel.replaceChildren(
      el('div.panel-head', el('h2', '🧪 Free'), this.tabs('sandbox')),
      el('div.panel-scroll',
        el('p.muted.small', 'No rules here: drag any piece anywhere, either side, as many times as you like. Drag a piece off the board or right-click it to remove it. ⌘Z undoes.'),
        this.palette(defs, types, sb.pal, v => { sb.pal = v; this.sbPanel(); this.sbArm(); }),
        el('label.check', el('input', { type: 'checkbox', checked: sb.fairy, onchange: e => { sb.fairy = e.target.checked; this.sbPanel(); } }), ' Show fairy pieces (Archbishop, Amazon, Camel…)'),
        el('div.field', el('label', 'Turn'), el('div.row',
          el('div.seg.small', [['White to move', 'w'], ['Black to move', 'b']].map(([l, v]) => el('button' + (sb.turn === v ? '.on' : ''), { onclick: () => { sb.turn = v; this.sbPanel(); } }, l))),
          el('label.check.small', el('input', { type: 'checkbox', checked: sb.auto, onchange: e => sb.auto = e.target.checked }), ' switch after each move'))),
        el('h4', '🔬 Engine'), S.sbEngine,
        el('h4', 'Position'), el('div.row', S.sbFen, el('button.btn.small', { onclick: () => this.sbLoad(S.sbFen.value) }, 'Load'), el('button.btn.small', { onclick: () => copyText(S.sbFen.value) }, 'Copy')),
        el('h4', '💾 Saved boards'),
        el('div.row', el('button.btn.small', { onclick: async () => {
          const name = (await this.ask('Save board', 'Name for this board:', `Board ${saved.length + 1}`)); if (!name) return;
          store.update('sandboxBoards', [], l => { l.unshift({ id: uid(), name, board: sb.board, turn: sb.turn }); }); toast('Saved'); this.sbPanel();
        } }, '+ Save this board')),
        saved.length ? saved.map(x => el('div.op-row', el('div.grow', { onclick: () => this.sbSet(x.board, x.turn) }, el('b', x.name), el('span.muted.small', ` · ${x.board.filter(Boolean).length} pieces`)),
          el('button.icon-btn', { title: 'Delete', onclick: () => { store.update('sandboxBoards', [], l => { l.splice(l.findIndex(y => y.id === x.id), 1); }); this.sbPanel(); } }, '🗑'))) : el('div.muted.small', 'Nothing saved yet.')),
      el('div.panel-foot',
        el('button.btn', { onclick: () => this.sbUndo(), title: '⌘Z' }, '↶ Undo'), el('button.btn', { onclick: () => this.sbRedo(), title: '⇧⌘Z' }, '↷ Redo'),
        el('button.btn', { onclick: () => this.sbSet(E.parseSetup(S.sbV, STD), 'w') }, '♟ Start'), el('button.btn', { onclick: () => this.sbSet(new Array(64).fill(null), sb.turn) }, '🧹 Clear'),
        el('button.btn', { onclick: () => { S.board.flip(); this.sbRefresh(); } }, '⇅ Flip')));
    this.sbRefresh();
  },
  sbArm() { const S = this.s; if (S.sb.pal) S.board.startDrop(S.sb.pal, S.sb.pal === 'x' ? S.sb.board.map((p, i) => p ? i : -1).filter(i => i >= 0) : [...Array(64).keys()]); else S.board.clearSel(); },
  sbChange(fn, panel = false) { const sb = this.s.sb; sb.undo.push({ board: sb.board.slice(), turn: sb.turn, last: sb.last }); if (sb.undo.length > 300) sb.undo.shift(); sb.redo = []; fn(sb); panel ? this.sbPanel() : this.sbRefresh(); },
  sbSet(board, turn) { this.sbChange(sb => { sb.board = board.slice(); sb.turn = turn; sb.last = null; }, true); },
  sbUndo() { const sb = this.s.sb; const x = sb.undo.pop(); if (!x) return; sb.redo.push({ board: sb.board.slice(), turn: sb.turn, last: sb.last }); Object.assign(sb, x); this.sbPanel(); },
  sbRedo() { const sb = this.s.sb; const x = sb.redo.pop(); if (!x) return; sb.undo.push({ board: sb.board.slice(), turn: sb.turn, last: sb.last }); Object.assign(sb, x); this.sbPanel(); },
  sbMove(from, to) {
    const sb = this.s.sb; const p = sb.board[from]; if (!p) return;
    this.sbChange(sb => {
      const cap = to >= 0 && sb.board[to];
      sb.board[from] = null;
      if (to >= 0) { sb.board[to] = p[1] === 'P' && ((p[0] === 'w' && to >= 56) || (p[0] === 'b' && to < 8)) ? p[0] + 'Q' : p; sb.last = [from, to]; if (sb.auto && p[0] === sb.turn) sb.turn = opp(sb.turn); }
      sfx(to < 0 ? 'illegal' : cap ? 'capture' : 'move');
    }, sb.auto);
  },
  sbPlace(code, to) {
    this.sbChange(sb => { if (code === 'x') sb.board[to] = null; else sb.board[to] = code; sb.last = null; });
    sfx(code === 'x' ? 'capture' : 'move'); this.sbArm();
  },
  sbLoad(text) {
    const t = (text || '').trim(); if (!t) return;
    const parts = t.split(/\s+/); const V = this.s.sbV;
    try { const b = E.parseSetup(V, parts[0]); if (parts[0].split('/').length !== 8) throw 0; this.sbSet(b, parts[1] === 'b' ? 'b' : 'w'); toast('Position loaded'); }
    catch { toast('That doesn\'t look like a FEN', 'bad'); }
  },
  async sbRefresh() {
    const S = this.s, sb = S.sb; if (S.mode !== 'sandbox') return;
    S.board.set(sb.board, { last: sb.last }); if (sb.pal) this.sbArm();
    const r = toFen(sb.board, sb.turn);
    S.sbFen.value = r.fen || `${E.boardToSetup(S.sbV, sb.board)} ${sb.turn}`;
    const box = S.sbEngine; S.board.setArrows([]);
    if (!r.fen) { box.replaceChildren(el('div.muted.small', '⏸ ' + r.why + ' Analysis comes back as soon as the position is legal chess.')); return; }
    const chess = new Chess(r.fen);
    if (chess.isGameOver()) { box.replaceChildren(el('div.engine-res', chess.isCheckmate() ? `Checkmate — ${sb.turn === 'w' ? 'Black' : 'White'} wins.` : 'Draw (stalemate or insufficient material).')); return; }
    box.replaceChildren(el('div.muted.small', 'Thinking…'));
    const my = S.sbTick = (S.sbTick || 0) + 1;
    const res = await engine('analysis').analyse(r.fen, { depth: 16, multipv: 3 });
    if (S.dead || my !== S.sbTick || S.mode !== 'sandbox' || res.cancelled || !res.lines?.length) return;
    const t = sb.turn === 'w' ? 1 : -1;
    const ev = l => evalText(l.cp != null ? l.cp * t : null, l.mate != null ? l.mate * t : null);
    const best = res.lines[0].pv[0];
    S.board.setArrows([{ from: E.sqIdx(S.sbV, best.slice(0, 2)), to: E.sqIdx(S.sbV, best.slice(2, 4)), color: '#15781B' }]);
    box.replaceChildren(
      el('div.engine-res', el('b.big-eval', ev(res.lines[0])), el('span.muted.small', ` depth ${res.lines[0].depth}`)),
      ...res.lines.map(l => el('div.engine-line', el('b', ev(l)), ' ', pvToSan(r.fen, l.pv.slice(0, 8)).join(' '))),
      el('div.row', el('button.btn.small.explain-btn', { onclick: () => openExplainer({ fen: r.fen, title: 'sandbox', orientation: S.board.orientation }) }, '🎓 Explain'),
        el('button.btn.small', { onclick: () => go('analysis', { fen: r.fen }) }, '🔬 Open in Analysis')));
  },

  // ================= VARIANT LIST =================
  variants() {
    const S = this.s; stopBot(); S.mode = 'list'; S.board.setArrows([]);
    const mine = store.get('customVariants', []);
    const card = (v, custom) => el('div.var-card', { onclick: () => this.setup(v), onmouseenter: () => this.preview(v) },
      el('div.var-icon', v.icon || '✨'), el('div.grow', el('div', el('b', v.name), v.tag ? el('span.chip', v.tag) : '', el('span.muted.small', ` ${v.w}×${v.h}`)), el('div.muted.small', (v.desc || describeRules(E.compile(v))[0] || '').split('. ')[0].slice(0, 110))),
      custom ? el('div.var-actions', { onclick: e => e.stopPropagation() },
        el('button.icon-btn', { title: 'Edit', onclick: () => this.maker(v) }, '✏️'),
        el('button.icon-btn', { title: 'Copy share code', onclick: () => copyText(shareCode(v)) }, '🔗'),
        el('button.icon-btn', { title: 'Delete', onclick: async () => { if (await modal('Delete variant?', `"${v.name}" will be removed.`, [{ label: 'Cancel' }, { label: 'Delete', primary: true, value: 'y' }]) === 'y') { store.update('customVariants', [], l => { l.splice(l.findIndex(x => x.id === v.id), 1); }); this.variants(); } } }, '🗑')) : '');
    S.panel.replaceChildren(
      el('div.panel-head', el('h2', '🧪 Free'), this.tabs('variants')),
      el('div.panel-scroll',
        el('h4', 'My variants'),
        mine.length ? mine.map(v => card(v, true)) : el('div.muted.small', 'You haven\'t made any yet — try "Make a variant".'),
        el('div.row', el('button.btn.small', { onclick: () => this.maker() }, '+ New variant'), el('button.btn.small', { onclick: () => this.importCode() }, '📥 Import share code')),
        el('h4', 'Built-in variants'), BUILTINS.map(v => card(v, false))));
    this.preview(BUILTINS[0]);
  },
  preview(def) { const S = this.s; const V = E.compile(def); const st = E.initial(V); S.board.setVariant(V); S.board.set(st.board, { zone: V.zoneSet }); },
  async importCode() {
    const code = await this.ask('Import a variant', 'Paste a share code:', '', true); if (!code) return;
    try { const v = parseCode(code); v.id = 'custom-' + uid(); store.update('customVariants', [], l => { l.unshift(v); }); toast(`Added "${v.name}"`, 'good'); this.variants(); }
    catch { toast('That share code didn\'t work', 'bad'); }
  },

  // ================= GAME SETUP =================
  setup(def) {
    const S = this.s; stopBot(); S.mode = 'setup'; this.preview(def);
    const V = E.compile(def);
    const cfg = S.cfg = { opponent: 'bot', level: 'medium', color: 'w', ...store.get('variantCfg', {}) };
    const save = () => store.set('variantCfg', { opponent: cfg.opponent, level: cfg.level, color: cfg.color });
    const seg = (opts, key) => el('div.seg', opts.map(([l, v]) => el('button' + (cfg[key] === v ? '.on' : ''), { onclick: () => { cfg[key] = v; save(); this.setup(def); } }, l)));
    const fairy = usedTypes(V, def.is960 ? STD : def.setup).filter(t => !V.defs[t]?.img);
    S.panel.replaceChildren(
      el('div.panel-head', el('button.link', { onclick: () => this.variants() }, '⟵ Variants'), el('h2', `${def.icon || '✨'} ${def.name}`)),
      el('div.panel-scroll',
        def.desc ? el('p', def.desc) : '',
        el('ul.rules-list', describeRules(V).map(r => el('li', r))),
        fairy.length ? [el('h4', 'Special pieces'), ...fairy.map(t => el('div.piece-legend', el('div.legend-pc', { style: { '--vsq': '38px' } }, vPieceNode(V.defs, 'w' + t, 'pal-pc')), el('div', el('b', V.defs[t].name), el('div.small.muted', pieceMoveText(V.defs[t])))))] : '',
        el('div.field', el('label', 'Opponent'), seg([['🤖 Computer', 'bot'], ['👥 Friend (same Mac)', 'friend']], 'opponent')),
        cfg.opponent === 'bot' ? el('div.field', el('label', 'Computer strength'), seg(Object.entries(LEVELS).map(([k, l]) => [l.label, k]), 'level')) : '',
        cfg.opponent === 'bot' ? el('div.field', el('label', 'I play'), seg([['♔ White', 'w'], ['🎲 Random', 'r'], ['♚ Black', 'b']], 'color')) : '',
        cfg.opponent === 'bot' ? el('p.muted.small', 'The variant computer is a custom engine that understands any rules — it is not Stockfish strength, but Hard puts up a real fight.') : ''),
      el('div.panel-foot', el('button.btn.primary.big.grow', { onclick: () => this.start(def) }, '▶ Play')));
  },

  // ================= PLAY =================
  start(def) {
    const S = this.s; stopBot();
    const V = E.compile(def); const st = E.initial(V); const cfg = S.cfg;
    const user = cfg.opponent === 'friend' ? 'both' : cfg.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : cfg.color;
    S.g = { def: { ...def, is960: false, setup: st.setup }, V, st, hist: [], keys: [E.positionKey(st)], moves: E.legalMoves(V, st), over: null, user, level: cfg.level, last: null };
    S.mode = 'play'; S.board.setVariant(V); S.board.setOrientation(user === 'b' ? 'black' : 'white'); S.board.setArrows([]);
    sfx('start'); this.gamePanel(); this.renderGame(); this.maybeBot();
  },
  myTurn() { const g = this.s.g; return g && !g.over && !g.thinking && (g.user === 'both' || g.user === g.st.turn); },
  dests(i) {
    const S = this.s, g = S.g; if (S.mode !== 'play' || !this.myTurn()) return null;
    const p = g.st.board[i]; if (!p || p[0] !== g.st.turn) return null;
    const out = new Set(); for (const m of g.moves) if (m.from === i) { out.add(m.to); if (m.castle != null) out.add(m.castle); }
    return out.size ? [...out] : null;
  },
  async userMove(from, to) {
    const g = this.s.g; if (!this.myTurn()) return;
    let c = g.moves.filter(m => m.from === from && (m.to === to || m.castle === to));
    if (c.length > 1 && c.some(m => m.castle != null) && c.some(m => m.castle == null)) c = to === c.find(m => m.castle != null).castle ? c.filter(m => m.castle != null) : c.filter(m => m.castle == null);
    if (!c.length) { sfx('illegal'); return; }
    let m = c[0];
    if (c.length > 1 && c[0].promo) {
      const pick = await modal('Promote to…', el('div.promo-pick', c.map(x => el('div', { style: { '--vsq': '54px' } }, vPieceNode(g.V.defs, g.st.turn + x.promo, 'pal-pc'), el('div.small.muted', g.V.defs[x.promo]?.name)))), c.map(x => ({ label: g.V.defs[x.promo]?.name || x.promo, value: x.promo })));
      if (!pick) return; m = c.find(x => x.promo === pick);
    }
    this.playMove(m);
  },
  userDrop(type, to) {
    const g = this.s.g; if (!this.myTurn()) return;
    const m = g.moves.find(x => x.drop === type && x.to === to); if (!m) { sfx('illegal'); return; } this.playMove(m);
  },
  playMove(m) {
    const S = this.s, g = S.g, V = g.V;
    const text = E.moveText(V, g.st, m, g.moves);
    const before = g.st, ns = E.make(V, before, m);
    const moves = E.legalMoves(V, ns);
    let over = E.result(V, ns, moves);
    const chk = E.inCheck(V, ns, ns.turn);
    const key = E.positionKey(ns);
    g.hist.push({ st: before, m, text: text + (chk ? (over?.reason === 'checkmate' ? '#' : '+') : ''), keys: g.keys.length });
    g.keys.push(key); if (!over && g.keys.filter(k => k === key).length >= 3) over = { winner: null, reason: 'threefold repetition' };
    g.st = ns; g.moves = moves; g.over = over; g.last = m.from >= 0 ? [m.from, m.to] : [m.to];
    sfx(chk ? 'check' : m.cap ? 'capture' : m.castle != null ? 'castle' : m.promo ? 'promote' : 'move');
    this.renderGame();
    if (over) return this.finish();
    this.maybeBot();
  },
  async maybeBot() {
    const S = this.s, g = S.g; if (!g || g.over || g.user === 'both' || g.st.turn === g.user) return;
    g.thinking = true; this.renderGame(); const ply = g.hist.length;
    const t0 = Date.now();
    let r; try { r = await botThink(g.def, g.st, g.level); } catch (e) { console.error(e); g.thinking = false; this.renderGame(); return toast('The computer got confused: ' + e.message, 'bad'); }
    if (S.dead || S.g !== g || g.hist.length !== ply) return;
    if (Date.now() - t0 < 350) await new Promise(res => setTimeout(res, 350 - (Date.now() - t0)));
    g.thinking = false;
    if (!r || !r.move) return this.renderGame();
    const m = g.moves.find(x => x.from === r.move.from && x.to === r.move.to && x.promo === r.move.promo && x.drop === r.move.drop && x.castle === r.move.castle) || g.moves[0];
    this.playMove(m);
  },
  takeback() {
    const S = this.s, g = S.g; if (!g || g.thinking || !g.hist.length) return;
    const n = g.user === 'both' ? 1 : (g.st.turn === g.user ? 2 : 1);
    for (let i = 0; i < n && g.hist.length; i++) { const h = g.hist.pop(); g.st = h.st; g.keys.length = h.keys; }
    if (g.user !== 'both' && g.st.turn !== g.user && g.hist.length) { const h = g.hist.pop(); g.st = h.st; g.keys.length = h.keys; }
    g.moves = E.legalMoves(g.V, g.st); g.over = null; const lm = g.hist.at(-1)?.m; g.last = lm ? (lm.from >= 0 ? [lm.from, lm.to] : [lm.to]) : null;
    this.renderGame(); this.maybeBot();
  },
  gamePanel() {
    const S = this.s, g = S.g, V = g.V;
    S.gStatus = el('div.pz-status'); S.gExtra = el('div'); S.gList = el('div.vmovelist');
    S.panel.replaceChildren(
      el('div.panel-head', el('button.link', { onclick: () => { stopBot(); this.setup(g.def.id?.startsWith('custom') ? store.get('customVariants', []).find(v => v.id === g.def.id) || g.def : BUILTINS.find(b => b.id === g.def.id) || g.def); } }, '⟵ Setup'),
        el('h2', `${g.def.icon || '✨'} ${g.def.name}`),
        el('div.muted.small', g.user === 'both' ? 'Friend game on this Mac' : `vs Computer (${LEVELS[g.level].label}) · you play ${g.user === 'w' ? 'White' : 'Black'}`)),
      el('div.panel-scroll', S.gStatus, S.gExtra, S.gList,
        el('details.rules-box', el('summary', 'Rules'), el('ul.rules-list', describeRules(V).map(r => el('li', r))))),
      el('div.panel-foot',
        el('button.btn', { onclick: () => this.takeback() }, '↶ Undo'),
        el('button.btn', { onclick: () => { S.board.flip(); this.renderGame(); } }, '⇅ Flip'),
        g.def.id === 'standard' ? el('button.btn', { onclick: () => { const f = toFen(g.st.board, g.st.turn); f.fen ? go('analysis', { fen: f.fen }) : toast(f.why, 'bad'); } }, '🔬 Analyze') : '',
        el('button.btn', { onclick: async () => { if (g.over) return; if (await modal('Resign?', 'Give up this game?', [{ label: 'Keep playing' }, { label: 'Resign', primary: true, value: 'y' }]) === 'y') { g.over = { winner: g.user === 'both' ? opp(g.st.turn) : opp(g.user), reason: 'resignation' }; stopBot(); g.thinking = false; this.renderGame(); this.finish(); } } }, '🏳 Resign'),
        el('button.btn.primary', { onclick: () => this.start(g.def) }, '↻ New')));
  },
  renderGame() {
    const S = this.s, g = S.g, V = g.V, st = g.st; if (S.mode !== 'play') return;
    const chk = E.inCheck(V, st, st.turn) ? st.board.indexOf(st.turn + V.rules.royal) : -1;
    S.board.set(st.board, { last: g.last, check: chk, zone: V.zoneSet });
    const side = c => (c === 'w' ? 'White' : 'Black');
    if (g.over) S.gStatus.className = 'pz-status ' + (g.over.winner == null ? '' : (g.user === 'both' || g.over.winner === g.user) ? 'good' : 'bad'), S.gStatus.textContent = g.over.winner == null ? `Draw — ${g.over.reason}` : `${side(g.over.winner)} wins — ${g.over.reason}`;
    else S.gStatus.className = 'pz-status turn-' + st.turn, S.gStatus.textContent = g.thinking ? '🤔 Computer is thinking…' : `${side(st.turn)} to move${chk >= 0 ? ' — check!' : ''}${V.rules.forcedCapture && g.moves.some(m => m.cap) ? ' (must capture)' : ''}`;
    const extra = [];
    if (V.rules.checks) extra.push(el('div.check-count', ['w', 'b'].map(c => el('span', `${side(c)}: ${'✔️'.repeat(st.checks[c])}${'▫️'.repeat(Math.max(0, V.rules.checks - st.checks[c]))}`))));
    if (st.hands) for (const c of ['b', 'w']) {
      const items = Object.entries(st.hands[c]).filter(([, n]) => n > 0);
      extra.push(el('div.pocket', el('span.muted.small', `${side(c)}'s pocket`), items.length ? items.map(([t, n]) => el('button.pocket-btn', {
        style: { '--vsq': '34px' }, disabled: !(this.myTurn() && st.turn === c),
        onclick: () => { const d = g.moves.filter(m => m.drop === t).map(m => m.to); if (d.length) S.board.startDrop(t, d); else sfx('illegal'); },
      }, vPieceNode(V.defs, c + t, 'pal-pc'), n > 1 ? el('span.pocket-n', n) : '')) : el('span.muted.small', ' empty')));
    }
    S.gExtra.replaceChildren(...extra);
    const rows = [];
    for (let i = 0; i < g.hist.length; i += 2) rows.push(el('div.vml-row', el('span.vml-n', (i / 2 + 1) + '.'), el('span', g.hist[i].text), el('span', g.hist[i + 1]?.text || '')));
    S.gList.replaceChildren(...rows); S.gList.scrollTop = S.gList.scrollHeight;
  },
  async finish() {
    const S = this.s, g = S.g; const w = g.over.winner;
    const youWon = g.user !== 'both' && w === g.user, youLost = g.user !== 'both' && w && w !== g.user;
    sfx(youWon ? 'win' : 'end');
    const title = w == null ? '½–½ Draw' : g.user === 'both' ? `${w === 'w' ? 'White' : 'Black'} wins!` : youWon ? '🏆 You win!' : 'You lost';
    const v = await modal(title, el('p', w == null ? `Draw — ${g.over.reason}.` : `${w === 'w' ? 'White' : 'Black'} wins — ${g.over.reason}.`), [{ label: 'Look at the board' }, { label: 'Variants', value: 'list' }, { label: 'Play again', primary: true, value: 'again' }]);
    if (S.dead) return;
    if (v === 'again') this.start(g.def); else if (v === 'list') this.variants();
    void youLost;
  },

  // ================= VARIANT MAKER =================
  maker(existing) {
    const S = this.s; stopBot(); S.mode = 'maker';
    S.draft = existing ? clone(existing) : S.draft && !S.draft.saved ? S.draft : { id: 'custom-' + uid(), name: 'My variant', icon: '✨', w: 8, h: 8, setup: STD, custom: {}, rules: { win: 'checkmate', castling: true, pawnDouble: true, enPassant: true, promoteTo: ['Q', 'R', 'B', 'N'] }, desc: '' };
    S.mkPal = S.mkPal ?? null; S.mkColor = S.mkColor || 'w';
    this.mkPanel();
  },
  mkV() { const S = this.s; return E.compile(S.draft); },
  mkRefreshBoard() {
    const S = this.s, V = this.mkV(); S.board.setVariant(V); S.board.setArrows([]);
    S.mkBoard = E.parseSetup(V, S.draft.setup); S.board.set(S.mkBoard, { zone: V.zoneSet });
    if (S.mkPal) S.board.startDrop(S.mkPal, S.mkPal === 'x' ? S.mkBoard.map((p, i) => p ? i : -1).filter(i => i >= 0) : [...Array(V.w * V.h).keys()]);
  },
  mkCommit(b) { const S = this.s; S.draft.setup = E.boardToSetup(this.mkV(), b); this.mkRefreshBoard(); },
  mkMove(from, to) { const b = this.s.mkBoard.slice(); const p = b[from]; b[from] = null; if (to >= 0) b[to] = p; sfx(to < 0 ? 'capture' : 'move'); this.mkCommit(b); },
  mkPlace(code, to) { const b = this.s.mkBoard.slice(); b[to] = code === 'x' ? null : code; this.mkCommit(b); },
  mkPanel() {
    const S = this.s, d = S.draft, R = d.rules; const V = this.mkV();
    const upd = (fn, panel = true) => { fn(); if (panel) this.mkPanel(); else this.mkRefreshBoard(); };
    const sizes = [5, 6, 7, 8, 9, 10, 11, 12];
    const resize = (w, h) => upd(() => {
      const old = this.mkV(), b = E.parseSetup(old, d.setup); const nb = new Array(w * h).fill(null);
      for (let i = 0; i < b.length; i++) if (b[i]) { const x = i % old.w, y = (i / old.w) | 0; if (x < w && y < h) nb[y * w + x] = b[i]; }
      d.w = w; d.h = h; d.setup = E.boardToSetup({ w, h }, nb);
    });
    const types = ['K', 'Q', 'R', 'B', 'N', 'P', ...FAIRY, ...Object.keys(d.custom || {})];
    const sel = (opts, val, onch) => el('select', { onchange: e => onch(e.target.value) }, opts.map(([v, l]) => el('option', { value: v, selected: String(val) === String(v) }, l)));
    const chk = (label, key) => el('label.check', el('input', { type: 'checkbox', checked: !!R[key], onchange: e => upd(() => R[key] = e.target.checked) }), ' ' + label);
    const promoTypes = types.filter(t => t !== 'K' && t !== 'P' || (t === 'K' && R.win === 'antichess'));
    const zoneOf = () => R.zone ? (R.zone.length <= 4 ? 'centre' : 'top') : 'none';
    const setZone = v => { if (v === 'none') { R.zone = null; R.zoneName = ''; R.zoneDrawChance = false; } else if (v === 'centre') { const xs = d.w % 2 ? [(d.w - 1) / 2] : [d.w / 2 - 1, d.w / 2], ys = d.h % 2 ? [(d.h - 1) / 2] : [d.h / 2 - 1, d.h / 2]; R.zone = xs.flatMap(x => ys.map(y => E.FILES[x] + (y + 1))); R.zoneName = 'reached the centre'; } else { R.zone = [...Array(d.w).keys()].map(x => E.FILES[x] + d.h); R.zoneName = 'won the race'; R.zoneDrawChance = true; } };
    S.panel.replaceChildren(
      el('div.panel-head', el('h2', '🧪 Free'), this.tabs('maker')),
      el('div.panel-scroll',
        el('div.row', el('input.icon-input', { value: d.icon, maxlength: 4, title: 'Icon (any emoji)', onchange: e => d.icon = e.target.value || '✨' }), el('input.grow', { value: d.name, placeholder: 'Variant name', onchange: e => d.name = e.target.value })),
        el('h4', '1 · Board'),
        el('div.row', el('span', 'Width'), sel(sizes.map(n => [n, n]), d.w, v => resize(+v, d.h)), el('span', 'Height'), sel(sizes.map(n => [n, n]), d.h, v => resize(d.w, +v))),
        el('h4', '2 · Starting position'),
        el('p.muted.small', 'Pick a piece and click squares to place it. Drag pieces to move them; drag off the board or right-click to remove.'),
        this.palette(V.defs, types, S.mkPal, v => { S.mkPal = v; this.mkPanel(); }),
        el('div.row.wrap',
          el('button.btn.small', { onclick: () => upd(() => d.setup = defaultSetup(d.w, d.h)) }, '♟ Standard-style'),
          el('button.btn.small', { onclick: () => upd(() => { const b = E.parseSetup(V, d.setup); for (let i = 0; i < b.length; i++) if (b[i]?.[0] === 'b') b[i] = null; for (let i = 0; i < b.length; i++) if (b[i]?.[0] === 'w') { const x = i % d.w, y = (i / d.w) | 0; b[(d.h - 1 - y) * d.w + x] = 'b' + b[i][1]; } d.setup = E.boardToSetup(V, b); }) }, '🪞 Mirror White → Black'),
          el('button.btn.small', { onclick: () => upd(() => d.setup = E.boardToSetup(V, new Array(d.w * d.h).fill(null))) }, '🧹 Clear')),
        el('h4', '3 · Your own pieces'),
        Object.entries(d.custom || {}).map(([t, p]) => el('div.piece-legend', el('div.legend-pc', { style: { '--vsq': '38px' } }, vPieceNode(V.defs, 'w' + t, 'pal-pc')), el('div.grow', el('b', p.name), el('div.small.muted', pieceMoveText(p) + ` Worth ≈ ${(E.pieceValue(p) / 100).toFixed(1)} pawns.`)),
          el('button.icon-btn', { onclick: () => this.pieceEditor(t) }, '✏️'), el('button.icon-btn', { onclick: () => upd(() => { delete d.custom[t]; const b = E.parseSetup(V, d.setup).map(p => p && p[1] === t ? null : p); d.setup = E.boardToSetup(V, b); R.promoteTo = (R.promoteTo || []).filter(x => x !== t); }) }, '🗑'))),
        el('button.btn.small', { onclick: () => this.pieceEditor(null) }, '+ Design a new piece'),
        el('p.muted.small', 'Ready-made fairy pieces are in the palette above: 🧙 Archbishop, 🛡️ Chancellor, 👸 Amazon, 🐫 Camel, 🦓 Zebra, ✦ Ferz, ✚ Wazir, 🐘 Elephant, 💂 Guard.'),
        el('h4', '4 · Rules'),
        el('div.field', el('label', 'How do you win?'), sel([['checkmate', 'Checkmate the king'], ['captureKing', 'Capture the king'], ['captureAll', 'Capture every enemy piece'], ['antichess', 'Lose all your pieces (antichess)']], R.win, v => upd(() => { R.win = v; if (v === 'antichess') { R.forcedCapture = true; R.stalemate = 'win'; R.castling = false; } }))),
        el('div.field', el('label', 'Extra way to win'), el('div.row',
          el('span.small', 'Checks:'), sel([[0, 'off'], [1, '1 check'], [2, '2 checks'], [3, '3 checks'], [5, '5 checks']], R.checks || 0, v => upd(() => R.checks = +v)),
          el('span.small', 'King goal:'), sel([['none', 'none'], ['centre', 'centre squares'], ['top', 'race to the top']], zoneOf(), v => upd(() => setZone(v))))),
        chk('Castling', 'castling'), chk('Pawns can move two squares at first', 'pawnDouble'), chk('En passant', 'enPassant'),
        chk('🎒 Drops (captured pieces join your army)', 'drops'), chk('💥 Atomic explosions', 'atomic'), chk('⚠️ Captures are compulsory', 'forcedCapture'), chk('🚫 Giving check is not allowed', 'noGivingCheck'),
        el('div.field', el('label', 'Stalemate'), sel([['draw', 'is a draw'], ['win', 'wins for the stalemated side'], ['loss', 'loses for the stalemated side']], R.stalemate || 'draw', v => upd(() => R.stalemate = v))),
        el('div.field', el('label', 'Pawns promote to'), el('div.row.wrap', promoTypes.map(t => el('label.check.small', el('input', { type: 'checkbox', checked: (R.promoteTo || []).includes(t), onchange: e => upd(() => { R.promoteTo = e.target.checked ? [...new Set([...(R.promoteTo || []), t])] : (R.promoteTo || []).filter(x => x !== t); if (!R.promoteTo.length) R.promoteTo = ['Q']; }, false) }), ' ' + (V.defs[t]?.glyph || '') + V.defs[t]?.name)))),
        el('h4', '5 · Description (optional)'),
        el('textarea', { rows: 3, placeholder: 'Explain your variant to friends…', value: d.desc || '', onchange: e => d.desc = e.target.value }),
        el('div.muted.small', ...this.mkWarnings(V).map(w => el('div', '⚠️ ' + w)))),
      el('div.panel-foot',
        el('button.btn', { onclick: () => { this.mkSave(); } }, '💾 Save'),
        el('button.btn', { onclick: () => copyText(shareCode(d)) }, '🔗 Share code'),
        el('button.btn.primary.grow', { onclick: () => { if (this.mkSave()) this.setup(S.draft); } }, '▶ Save & play')));
    this.mkRefreshBoard();
  },
  mkWarnings(V) {
    const d = this.s.draft, b = E.parseSetup(V, d.setup), w = [];
    for (const c of ['w', 'b']) if (!b.some(p => p?.[0] === c)) w.push(`${c === 'w' ? 'White' : 'Black'} has no pieces.`);
    if (['checkmate', 'captureKing'].includes(d.rules.win)) for (const c of ['w', 'b']) if (b.filter(p => p === c + 'K').length > 1) w.push(`${c === 'w' ? 'White' : 'Black'} has more than one king — only the first counts as royal.`);
    if (['checkmate', 'captureKing'].includes(d.rules.win) && !b.some(p => p?.[1] === 'K')) w.push('No kings on the board, so nobody can be checkmated — capture everything to win.');
    return w;
  },
  mkSave() {
    const S = this.s, d = S.draft;
    if (!d.name.trim()) { toast('Give your variant a name', 'bad'); return false; }
    const V = this.mkV(); const b = E.parseSetup(V, d.setup);
    if (!b.some(p => p?.[0] === 'w') || !b.some(p => p?.[0] === 'b')) { toast('Both sides need at least one piece', 'bad'); return false; }
    store.update('customVariants', [], l => { const i = l.findIndex(x => x.id === d.id); const v = clone(d); delete v.saved; if (i >= 0) l[i] = v; else l.unshift(v); });
    toast(`Saved "${d.name}"`, 'good'); return true;
  },
  pieceEditor(letter) {
    const S = this.s, d = S.draft; d.custom = d.custom || {};
    const used = new Set([...'KQRBNP', ...FAIRY, ...Object.keys(d.custom)]);
    const t = letter || [...NEW_LETTERS].find(x => !used.has(x));
    if (!t) return toast('You can make up to 11 custom pieces', 'bad');
    const p = S.pDraft = letter ? clone(d.custom[letter]) : { name: 'New piece', glyph: '⭐', moves: [{ g: 'orth', range: 2 }] };
    const preview = () => {
      const w = 9, h = 9, c = 40; const V = E.compile({ w, h, setup: '9/9/9/9/9/9/9/9/9', custom: { [t]: p } });
      const b = new Array(81).fill(null); b[c] = 'w' + t; const hl = {};
      for (const P of V.pat[t]) for (const [vx, vy] of P.vecs) for (let s = 1; s <= Math.min(P.max, 8); s++) { const x = 4 + vx * s, y = 4 + vy * s; if (x < 0 || y < 0 || x >= w || y >= h) break; const i = y * w + x; hl[i] = hl[i] && hl[i] !== P.mode ? 'both' : P.mode; }
      S.board.setVariant(V); S.board.setArrows([]); S.board.set(b, { hl });
      val.textContent = `Worth about ${(E.pieceValue(p) / 100).toFixed(1)} pawns (the computer uses this value).`;
      desc.textContent = pieceMoveText(p);
    };
    const val = el('div.muted.small'), desc = el('div.small');
    const groupRow = ([g, G]) => {
      const m = p.moves.find(x => x.g === g);
      return el('div.group-row' + (m ? '.on' : ''),
        el('label.check', el('input', { type: 'checkbox', checked: !!m, onchange: e => { if (e.target.checked) p.moves.push({ g, ...(G.slide ? { range: 0 } : {}) }); else p.moves = p.moves.filter(x => x.g !== g); this._pe(); } }), ' ' + G.label),
        m && G.slide ? el('select', { onchange: e => { m.range = +e.target.value; preview(); } }, [[1, '1 square'], [2, 'up to 2'], [3, 'up to 3'], [4, 'up to 4'], [0, 'any distance']].map(([v, l]) => el('option', { value: v, selected: (m.range || 0) === v }, l))) : '',
        m ? el('select', { onchange: e => { m.mode = e.target.value; preview(); } }, [['both', 'move & capture'], ['move', 'move only'], ['capture', 'capture only']].map(([v, l]) => el('option', { value: v, selected: (m.mode || 'both') === v }, l))) : '');
    };
    this._pe = () => {
      S.mode = 'piece';
      S.panel.replaceChildren(
        el('div.panel-head', el('button.link', { onclick: () => { S.mode = 'maker'; this.mkPanel(); } }, '⟵ Back to variant'), el('h2', '🎨 Design a piece')),
        el('div.panel-scroll',
          el('div.row', el('input.icon-input', { value: p.glyph, maxlength: 4, title: 'Icon: an emoji or a letter', oninput: e => { p.glyph = e.target.value || t; preview(); } }), el('input.grow', { value: p.name, placeholder: 'Piece name', oninput: e => p.name = e.target.value })),
          el('p.muted.small', 'Tick how it moves. The board shows every square it can reach from the middle: green = move or capture, blue = move only, red = capture only.'),
          ...Object.entries(E.GROUPS).map(groupRow),
          desc, val),
        el('div.panel-foot', el('button.btn', { onclick: () => { S.mode = 'maker'; this.mkPanel(); } }, 'Cancel'),
          el('button.btn.primary.grow', { onclick: () => { if (!p.moves.length) return toast('Give it at least one way to move', 'bad'); d.custom[t] = clone(p); d.rules.promoteTo = [...new Set([...(d.rules.promoteTo || []), t])]; S.mode = 'maker'; S.mkPal = 'w' + t; this.mkPanel(); toast(`${p.name} is in the palette — place it on the board`); } }, '✓ Save piece')));
      preview();
    };
    this._pe();
  },

  ask(title, label, value = '', area = false) {
    const inp = area ? el('textarea', { rows: 4, value }) : el('input', { value });
    setTimeout(() => inp.focus(), 50);
    return modal(title, el('div', el('div.small.muted', label), inp), [{ label: 'Cancel' }, { label: 'OK', primary: true, value: 'ok' }]).then(v => v === 'ok' ? inp.value.trim() : null);
  },
};

function defaultSetup(w, h) {
  const back = { 5: 'RNBQK', 6: 'RNQKNR', 7: 'RNBKBNR', 8: 'RNBQKBNR', 9: 'RNBQKBBNR', 10: 'RNABQKBCNR', 11: 'RNABQKQBCNR', 12: 'RNLABQKCMZNR' }[w];
  const b = new Array(w * h).fill(null);
  for (let x = 0; x < w; x++) { b[x] = 'w' + back[x]; b[(h - 1) * w + x] = 'b' + back[x]; if (h >= 5) { b[w + x] = 'wP'; b[(h - 2) * w + x] = 'bP'; } }
  return E.boardToSetup({ w, h }, b);
}
function shareCode(v) { const o = clone(v); delete o.id; delete o.saved; return 'CHESSVAR1:' + btoa(unescape(encodeURIComponent(JSON.stringify(o)))); }
function parseCode(code) {
  const raw = code.trim().replace(/^CHESSVAR1:/, '');
  const o = JSON.parse(decodeURIComponent(escape(atob(raw))));
  if (!o || typeof o !== 'object' || !(o.w >= 5 && o.w <= 12 && o.h >= 5 && o.h <= 12) || typeof o.setup !== 'string') throw new Error('bad');
  o.name = String(o.name || 'Imported variant').slice(0, 60); o.icon = String(o.icon || '✨').slice(0, 4); o.desc = String(o.desc || '').slice(0, 2000);
  o.custom = o.custom && typeof o.custom === 'object' ? o.custom : {};
  for (const [k, p] of Object.entries(o.custom)) { if (!/^[A-Z]$/.test(k) || !Array.isArray(p.moves)) delete o.custom[k]; else { p.name = String(p.name || k).slice(0, 30); p.glyph = String(p.glyph || k).slice(0, 4); p.moves = p.moves.filter(m => E.GROUPS[m.g]).map(m => ({ g: m.g, range: +m.range || 0, mode: ['both', 'move', 'capture'].includes(m.mode) ? m.mode : 'both' })); } }
  E.initial(E.compile(o)); // throws if broken
  return o;
}
