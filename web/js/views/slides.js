// 🎬 Slideshow: record moves live into a deck of steps, present them (presenter + audience window,
// fullscreen, stream-friendly window), export (video, GIF, PNG, PDF, deck file) and record the screen.
import { el, store, toast, modal, uid, isNative, native, download } from '../util.js';
import { play as sfx } from '../sound.js';
import { go, markRecLoaded } from '../app.js';
import * as E from '../variants/vengine.js';
import { VBoard, vPieceNode } from '../variants/vboard.js';
import { Stage } from '../slides/stage.js';
import { audience } from '../slides/channel.js';
import { drawSlide, loadPieces } from '../slides/render.js';
import { encodeGif } from '../slides/gif.js';
import { makePdf } from '../slides/pdf.js';
import * as REC from '../recorder.js';

const STD = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
const V = E.compile({ id: 'slides', w: 8, h: 8, setup: STD });
const COLORS = { green: '#15781B', red: '#d9302c', blue: '#2b6fd6', yellow: '#e6a700' };
const TABS = [['home', 'Home'], ['play', 'Play'], ['puzzles', 'Puzzles'], ['learn', 'Learn'], ['openings', 'Openings'], ['endgames', 'Endgames'], ['free', 'Free'], ['analysis', 'Analysis'], ['review', 'Review'], ['history', 'My games'], ...(window.__store ? [] : [['chesscom', 'Chess.com tab'], ['chesskid', 'ChessKid tab']]), ['slides', 'Slideshow']];
const clone = o => JSON.parse(JSON.stringify(o));
const opp = c => (c === 'w' ? 'b' : 'w');
const startSt = () => { const st = E.initial(V); return st; };
const newDeck = () => ({ id: uid(), title: 'New slideshow', mode: 'legal', orientation: 'white', steps: [{ st: startSt(), last: null, text: 'Start', caption: '', notes: '', annots: [] }], view: { bg: 'dark', showCaption: true, showTitle: true, showCount: true, coords: true, stepSec: 3 }, updated: Date.now() });
const decks = () => { const v = store.get('decks', []); if (Array.isArray(v)) return v; store.set('decks', []); return store.get('decks', []); };
async function blobToB64(blob) { return new Promise(res => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.readAsDataURL(blob); }); }
const u8ToB64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
async function saveBinary(name, b64, mime) {
  if (isNative) { const p = await native('saveData', { name, base64: b64 }); if (p) toast('Saved ' + p.split('/').pop(), 'good'); return p; }
  const a = el('a', { href: `data:${mime};base64,${b64}`, download: name }); document.body.append(a); a.click(); a.remove(); return name;
}

export default {
  id: 'slides', title: 'Slideshow', icon: '🎬',
  async mount(main, params = {}) {
    const S = this.s = { main };
    markRecLoaded();
    const layout = el('div.view.split'); main.append(layout);
    S.host = el('div.vhost'); S.panel = el('div.panel');
    layout.append(S.host, S.panel);
    S.board = new VBoard(S.host, {
      annotate: true,
      free: () => S.mode === 'edit' && (!S.rec || S.deck.mode === 'free'),
      getDests: i => this.dests(i),
      onMove: (f, t) => this.onMove(f, t),
      onDrop: (code, t) => this.onPlace(code, t),
      onAnnot: (a, b, e) => this.onAnnot(a, b, e),
    });
    S.board.setVariant(V);
    this.keys = e => this.key(e); window.addEventListener('keydown', this.keys);
    S.offAud = audience.on(ev => { if (ev.event === 'key' && S.mode === 'present') ({ next: () => this.step(1), prev: () => this.step(-1), first: () => this.goto(0), last: () => this.goto(S.deck.steps.length - 1) })[ev.key]?.(); if (ev.event === 'closed') { S.audOpen = false; if (S.mode === 'present') this.presentPanel(); } });
    S.offRec = REC.onRecChange(() => { if (S.recCard) this.renderRecCard(); });
    if (params.deck) this.edit(params.deck); else this.home();
  },
  unmount() { const S = this.s; S.dead = true; this.stopAuto(); this.save(); window.removeEventListener('keydown', this.keys); S.offAud?.(); S.offRec?.(); S.board.destroy(); this.exitFullscreen(); },

  // ================= HOME =================
  home() {
    const S = this.s; this.save(); S.mode = 'home'; S.deck = null; this.stopAuto();
    S.board.set(E.parseSetup(V, STD), {}); S.board.setArrows([]);
    const list = decks();
    S.recCard = el('div.card.rec-card');
    S.panel.replaceChildren(
      el('div.panel-head', el('h2', '🎬 Slideshow'), el('div.muted.small', 'Record moves into a slideshow, present it on another screen, export it — or record any part of the app.')),
      el('div.panel-scroll',
        el('div.row', el('button.btn.primary', { onclick: () => { const d = newDeck(); store.update('decks', [], l => { l.unshift(d); }); this.edit(d.id); } }, '+ New slideshow'),
          el('button.btn', { onclick: () => this.openFile() }, '📂 Open deck file')),
        el('h4', 'My slideshows'),
        list.length ? list.map(d => el('div.op-row', el('div.grow', { onclick: () => this.edit(d.id) }, el('b', d.title), el('div.muted.small', `${d.steps.length} step${d.steps.length > 1 ? 's' : ''} · ${d.mode === 'free' ? 'free moves' : 'legal moves'}`)),
          el('button.icon-btn', { title: 'Present', onclick: () => { this.edit(d.id); this.present(); } }, '▶'),
          el('button.icon-btn', { title: 'Delete', onclick: async () => { if (await modal('Delete slideshow?', `"${d.title}" will be removed.`, [{ label: 'Cancel' }, { label: 'Delete', primary: true, value: 'y' }]) === 'y') { store.update('decks', [], l => { l.splice(l.findIndex(x => x.id === d.id), 1); }); this.home(); } } }, '🗑'))) : el('div.muted.small', 'No slideshows yet. Make one, press ● Record and play moves — each move becomes a step.'),
        el('h4', '⏺ Screen recorder'), S.recCard));
    this.renderRecCard();
  },

  // ================= RECORDER CARD =================
  renderRecCard() {
    const S = this.s, box = S.recCard; if (!box || !box.isConnected) return;
    const st = REC.recSettings(), state = REC.recState();
    const set = patch => { REC.setRecSettings(patch); this.renderRecCard(); };
    const chk = (k, l) => el('label.check.small', el('input', { type: 'checkbox', checked: !!st[k], onchange: e => set({ [k]: e.target.checked }) }), ' ' + l);
    const recs = store.get('recordings', []);
    box.replaceChildren(
      state !== 'idle' ? el('div.pz-status.bad', state === 'paused' ? '⏸ Recording paused' : '⏺ Recording…', el('div.row', state === 'paused' ? el('button.btn.small', { onclick: () => REC.resumeRecording() }, 'Resume') : el('button.btn.small', { onclick: () => REC.pauseRecording() }, 'Pause'), el('button.btn.small.danger', { onclick: () => REC.stopRecording() }, '■ Stop'))) : '',
      el('div.rec-targets', REC.TARGETS.map(([id, label, desc]) => el('label.rec-target' + (st.target === id ? '.on' : ''), el('input', { type: 'radio', name: 'rt', checked: st.target === id, onchange: () => set({ target: id }) }), el('div', el('b', label), el('div.muted.small', desc))))),
      st.target === 'tab' ? el('div.field', el('label', 'Which tab?'), el('select', { onchange: e => set({ tab: e.target.value }) }, TABS.map(([v, l]) => el('option', { value: v, selected: st.tab === v }, l)))) : '',
      st.target === 'region' ? el('div.field', el('label', 'Area'), el('div.row.wrap',
        el('select', { onchange: e => set({ regionTab: e.target.value, region: null, regionLabel: '' }) }, TABS.map(([v, l]) => el('option', { value: v, selected: (st.regionTab || 'play') === v }, 'In ' + l))),
        el('button.btn.small', { onclick: () => this.chooseRegion(st.regionTab || 'play') }, st.region ? '✂️ Change area' : '✂️ Choose area…'),
        st.region ? el('span.muted.small', `${st.regionLabel || 'Custom'} · ${st.region.w}×${st.region.h}`) : el('span.muted.small', 'none chosen yet'))) : '',
      el('div.row.wrap', chk('mic', '🎙 Microphone narration'), chk('audio', '🔊 App sounds'), chk('clicks', '👆 Show clicks'), chk('cursor', '🖱 Show cursor'), chk('countdown', '3-2-1 countdown')),
      el('div.row', el('span.small', 'Frame rate'), el('div.seg.small', [[30, '30 fps'], [60, '60 fps']].map(([v, l]) => el('button' + (st.fps === v ? '.on' : ''), { onclick: () => set({ fps: v }) }, l)))),
      el('div.row', el('button.btn.primary.grow', { disabled: state !== 'idle', onclick: () => REC.startRecording() }, '⏺ Start recording'), el('span.muted.small', '⇧⌘R starts / stops from anywhere')),
      !isNative ? el('div.muted.small', '⚠️ Screen recording works in the Mac app. This browser preview can still export slideshows as video / GIF / PDF.') : '',
      recs.length ? [el('div.small.muted', { style: { marginTop: '8px' } }, 'Recent recordings'), ...recs.slice(0, 6).map(r => el('div.op-row.small', el('div.grow', { onclick: () => native('openPath', { path: r.path }) }, r.path.split('/').pop(), el('span.muted', ` · ${REC.fmtDur(r.seconds)}`)),
        el('button.icon-btn', { title: 'Show in Finder', onclick: () => native('reveal', { path: r.path }) }, '📁'), el('button.icon-btn', { title: 'Make GIF', onclick: () => REC.makeGif(r.path) }, 'GIF')))] : '');
  },
  async chooseRegion(tab) {
    await go(tab); await new Promise(r => setTimeout(r, 400));
    const r = await REC.pickRegion();
    if (r) REC.setRecSettings({ region: r.rect, regionLabel: r.label, regionTab: tab, target: 'region' });
    await go('slides');
    if (r) toast(`Area set: ${r.label}`, 'good');
  },

  // ================= EDITOR =================
  edit(id) {
    const S = this.s; const d = decks().find(x => x.id === id); if (!d) return this.home();
    S.deck = clone(d); S.i = 0; S.mode = 'edit'; S.rec = false; S.pal = null; S.color = S.color || 'green';
    S.board.setOrientation(S.deck.orientation || 'white');
    this.editPanel(); this.show();
  },
  save() { const S = this.s; if (!S.deck) return; S.deck.updated = Date.now(); const d = clone(S.deck); store.update('decks', [], l => { const i = l.findIndex(x => x.id === d.id); if (i >= 0) l[i] = d; else l.unshift(d); }); },
  cur() { const S = this.s; return S.deck.steps[S.i]; },
  stateFor(i, anim = false) {
    const S = this.s, d = S.deck, s = d.steps[i], v = d.view || {};
    const chk = E.inCheck(V, { ...s.st, royalSides: { w: true, b: true } }, s.st.turn) ? s.st.board.indexOf(s.st.turn + 'K') : -1;
    const cs = getComputedStyle(document.documentElement);
    return { board: s.st.board, last: s.last, check: chk, annots: s.annots || [], caption: s.caption, moveText: i > 0 && v.showMoves !== false ? this.moveLabel(i) : '', title: d.title, index: i, total: d.steps.length,
      bg: v.bg || 'dark', orientation: d.orientation || 'white', coords: v.coords !== false, showCaption: v.showCaption !== false, showTitle: v.showTitle !== false, showCount: v.showCount !== false,
      colors: [cs.getPropertyValue('--sq-light').trim(), cs.getPropertyValue('--sq-dark').trim()], anim: anim && s.last && s.last.length === 2 ? { from: s.last[0], to: s.last[1] } : null };
  },
  moveLabel(i) { const s = this.s.deck.steps[i]; if (!s.text || s.text === 'Start') return ''; const ply = s.ply ?? i; const n = Math.ceil(ply / 2); return s.mover === 'b' ? `${n}… ${s.text}` : `${n}. ${s.text}`; },
  show(anim = false) {
    const S = this.s, st = this.stateFor(S.i, anim);
    S.board.set(st.board, { last: st.last, check: st.check, anim: st.anim }); S.board.setArrows(st.annots);
    if (S.pal) this.arm();
    if (S.mode === 'edit') this.renderSteps(); else if (S.mode === 'present') { this.presentInfo(); }
    audience.show(st); if (S.full) S.full.show(st);
  },
  dests(i) {
    const S = this.s; if (S.mode !== 'edit' || !S.rec || S.deck.mode !== 'legal') return null;
    const st = this.cur().st; const p = st.board[i]; if (!p || p[0] !== st.turn) return null;
    const moves = E.legalMoves(V, st).filter(m => m.from === i); const out = new Set(); moves.forEach(m => { out.add(m.to); if (m.castle != null) out.add(m.castle); });
    return out.size ? [...out] : null;
  },
  async onMove(from, to) {
    const S = this.s; if (S.mode !== 'edit') return;
    const cur = this.cur(); const st = cur.st;
    if (S.rec) {
      let ns, text, last = [from, to], mover = st.turn;
      if (S.deck.mode === 'legal') {
        const all = E.legalMoves(V, st); let c = all.filter(m => m.from === from && (m.to === to || m.castle === to));
        if (c.length > 1 && c.some(m => m.castle != null) && c.some(m => m.castle == null)) c = c.filter(m => (m.castle === to) === (m.castle != null));
        if (!c.length) return sfx('illegal');
        let m = c[0];
        if (c.length > 1 && c[0].promo) { const pick = await modal('Promote to…', '', c.map(x => ({ label: V.defs[x.promo].name, value: x.promo }))); if (!pick) return; m = c.find(x => x.promo === pick); }
        text = E.moveText(V, st, m, all); ns = E.make(V, st, m); last = [m.from, m.to];
        const nm = E.legalMoves(V, ns); const r = E.result(V, ns, nm); if (E.inCheck(V, ns, ns.turn)) text += r?.reason === 'checkmate' ? '#' : '+';
        sfx(E.inCheck(V, ns, ns.turn) ? 'check' : m.cap ? 'capture' : m.castle != null ? 'castle' : 'move');
      } else {
        const b = st.board.slice(); const p = b[from]; const cap = to >= 0 && b[to]; b[from] = null; if (to >= 0) b[to] = p;
        ns = { ...clone(st), board: b, turn: opp(p[0]), ep: -1 }; text = to < 0 ? `${p[1]}${E.sqName(V, from)} removed` : `${p[1] === 'P' ? '' : p[1]}${E.sqName(V, from)}${cap ? 'x' : '-'}${E.sqName(V, to)}`; mover = p[0];
        if (to < 0) last = [from]; sfx(cap ? 'capture' : 'move');
      }
      const ply = (cur.ply ?? S.i) + 1;
      S.deck.steps.splice(S.i + 1, S.deck.steps.length, { st: ns, last, text, mover, ply, caption: '', notes: '', annots: [] });
      S.i++; this.save(); this.show(true);
      return;
    }
    // editing (not recording): change this step's position freely
    const b = st.board.slice(); const p = b[from]; if (!p) return; const cap = to >= 0 && b[to];
    b[from] = null; if (to >= 0) b[to] = p; cur.st = { ...st, board: b, castle: { w: [], b: [] }, ep: -1 }; this.fixCastle(cur.st);
    sfx(to < 0 ? 'capture' : cap ? 'capture' : 'move'); this.save(); this.show();
  },
  fixCastle(st) { const b = st.board; st.castle = { w: [], b: [] }; if (b[4] === 'wK') { if (b[0] === 'wR') st.castle.w.push(0); if (b[7] === 'wR') st.castle.w.push(7); } if (b[60] === 'bK') { if (b[56] === 'bR') st.castle.b.push(56); if (b[63] === 'bR') st.castle.b.push(63); } },
  onPlace(code, to) {
    const S = this.s; if (S.mode !== 'edit') return; const cur = this.cur();
    const b = cur.st.board.slice(); b[to] = code === 'x' ? null : code; cur.st = { ...cur.st, board: b }; this.fixCastle(cur.st);
    this.save(); this.show();
  },
  onAnnot(a, b, e) {
    const S = this.s; if (S.mode !== 'edit') return;
    const color = e.shiftKey ? COLORS.red : e.altKey ? COLORS.blue : (e.metaKey || e.ctrlKey) ? COLORS.yellow : COLORS[S.color];
    const list = this.cur().annots = this.cur().annots || [];
    const k = a === b ? list.findIndex(x => x.circle && x.at === a) : list.findIndex(x => !x.circle && x.from === a && x.to === b);
    if (k >= 0) list.splice(k, 1); else list.push(a === b ? { circle: true, at: a, color } : { from: a, to: b, color });
    this.save(); this.show();
  },
  arm() { const S = this.s; if (!S.pal) return S.board.clearSel(); const b = this.cur().st.board; S.board.startDrop(S.pal, S.pal === 'x' ? b.map((p, i) => p ? i : -1).filter(i => i >= 0) : [...Array(64).keys()]); },
  toggleRec() {
    const S = this.s; S.rec = !S.rec; S.pal = null;
    if (S.rec && S.i < S.deck.steps.length - 1) toast(`Recording from step ${S.i + 1} — new moves replace the ${S.deck.steps.length - 1 - S.i} later step(s)`);
    sfx(S.rec ? 'start' : 'end'); this.editPanel(); this.show();
  },
  editPanel() {
    const S = this.s, d = S.deck;
    S.stepsEl = el('div.steps-list'); S.stepEditor = el('div');
    S.panel.replaceChildren(
      el('div.panel-head', el('button.link', { onclick: () => this.home() }, '⟵ Slideshows'),
        el('input.deck-title', { value: d.title, onchange: e => { d.title = e.target.value || 'Untitled'; this.save(); } }),
        el('div.row', el('div.seg.small', [['♟ Legal moves', 'legal'], ['🧪 Free moves', 'free']].map(([l, v]) => el('button' + (d.mode === v ? '.on' : ''), { onclick: () => { d.mode = v; this.save(); this.editPanel(); } }, l))),
          el('button.btn.small', { onclick: () => { d.orientation = d.orientation === 'black' ? 'white' : 'black'; S.board.setOrientation(d.orientation); this.save(); this.show(); } }, '⇅'))),
      el('div.rec-strip' + (S.rec ? '.on' : ''), el('button.btn.rec-btn' + (S.rec ? '.on' : ''), { onclick: () => this.toggleRec() }, S.rec ? '■ Stop recording moves' : '● Record moves'),
        el('div.small', S.rec ? (d.mode === 'legal' ? 'Play moves — each one becomes a new step.' : 'Drag any piece anywhere — each move becomes a new step.') : 'Not recording: drags edit this step\'s board. Right-drag draws arrows (⇧ red, ⌥ blue, ⌘ yellow), right-click circles.')),
      el('div.panel-scroll', S.stepsEl, S.stepEditor),
      el('div.panel-foot',
        el('button.btn', { onclick: () => this.step(-1) }, '◀'), el('button.btn', { onclick: () => this.step(1) }, '▶'),
        el('button.btn.primary', { onclick: () => this.present() }, '▶ Present'),
        el('button.btn', { onclick: () => this.exportMenu() }, '⬇ Export'),
        el('button.btn', { onclick: () => this.saveFile() }, '💾 Save file')));
    this.renderSteps();
  },
  renderSteps() {
    const S = this.s, d = S.deck; if (!S.stepsEl) return;
    S.stepsEl.replaceChildren(...d.steps.map((s, i) => el('div.step-row' + (i === S.i ? '.on' : ''), { onclick: () => this.goto(i) },
      el('span.step-n', i + 1), el('div.grow', el('b', i === 0 ? 'Start' : this.moveLabel(i) || s.text), s.caption ? el('div.muted.small.step-cap', s.caption) : ''),
      (s.annots || []).length ? el('span.muted.small', '↗' + s.annots.length) : '',
      el('button.icon-btn.small', { title: 'Duplicate step', onclick: e => { e.stopPropagation(); d.steps.splice(i + 1, 0, { ...clone(s), last: null, text: s.text }); S.i = i + 1; this.save(); this.show(); } }, '⧉'),
      i > 0 ? el('button.icon-btn.small', { title: 'Delete step', onclick: e => { e.stopPropagation(); d.steps.splice(i, 1); S.i = Math.min(S.i, d.steps.length - 1); this.save(); this.show(); } }, '🗑') : '')));
    S.stepsEl.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
    // step editor
    const s = this.cur();
    const types = ['K', 'Q', 'R', 'B', 'N', 'P'];
    const pal = el('div.palette', ['w', 'b'].map(c => el('div.palette-row', types.map(t => el('button.pal-btn' + (S.pal === c + t ? '.on' : ''), { onclick: () => { S.pal = S.pal === c + t ? null : c + t; this.renderSteps(); this.arm(); } }, vPieceNode(V.defs, c + t, 'pal-pc'))))),
      el('div.palette-row', el('button.pal-btn' + (S.pal === 'x' ? '.on' : ''), { onclick: () => { S.pal = S.pal === 'x' ? null : 'x'; this.renderSteps(); this.arm(); } }, '🧽'), el('span.muted.small', S.pal ? 'Click squares to place / erase' : 'Add pieces to this step')));
    S.stepEditor.replaceChildren(
      el('h4', `Step ${S.i + 1}`),
      el('textarea.cap-input', { rows: 3, placeholder: 'Caption shown to the audience…', value: s.caption || '', oninput: e => { s.caption = e.target.value; this.save(); audience.show(this.stateFor(S.i)); }, onchange: () => this.renderSteps() }),
      el('textarea', { rows: 2, placeholder: 'Speaker notes (only you see these)…', value: s.notes || '', oninput: e => { s.notes = e.target.value; this.save(); } }),
      el('div.row', el('span.small', 'Arrow colour'), ...Object.entries(COLORS).map(([k, c]) => el('button.color-dot' + (S.color === k ? '.on' : ''), { style: { background: c }, onclick: () => { S.color = k; this.renderSteps(); } })),
        el('button.btn.small', { onclick: () => { s.annots = []; this.save(); this.show(); } }, 'Clear arrows')),
      !S.rec ? [pal, el('div.row.wrap',
        el('div.seg.small', [['White to move', 'w'], ['Black to move', 'b']].map(([l, v]) => el('button' + (s.st.turn === v ? '.on' : ''), { onclick: () => { s.st = { ...s.st, turn: v }; this.save(); this.show(); } }, l))),
        el('button.btn.small', { onclick: () => { s.st = startSt(); this.save(); this.show(); } }, '♟ Start position'),
        el('button.btn.small', { onclick: () => { s.st = { ...s.st, board: new Array(64).fill(null), castle: { w: [], b: [] } }; this.save(); this.show(); } }, '🧹 Empty'),
        el('button.btn.small', { onclick: async () => { const f = await this.ask('Load a position', 'Paste a FEN:'); if (!f) return; try { const parts = f.trim().split(/\s+/); const b = E.parseSetup(V, parts[0]); s.st = { ...startSt(), board: b, turn: parts[1] === 'b' ? 'b' : 'w' }; this.fixCastle(s.st); this.save(); this.show(); } catch { toast('Not a FEN', 'bad'); } } }, 'FEN…'))] : '');
  },
  goto(i) { const S = this.s; const prev = S.i; S.i = Math.max(0, Math.min(S.deck.steps.length - 1, i)); this.show(S.i === prev + 1); },
  step(n) { this.goto(this.s.i + n); },
  key(e) {
    const S = this.s; if (e.target.closest('input,textarea,select')) return;
    if (S.mode === 'present' || S.mode === 'edit') {
      if (['ArrowRight', 'ArrowDown', ' ', 'PageDown'].includes(e.key)) { e.preventDefault(); this.step(1); }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); this.step(-1); }
      else if (e.key === 'Home') this.goto(0); else if (e.key === 'End') this.goto(S.deck.steps.length - 1);
      else if (e.key === 'Escape' && S.full) this.exitFullscreen();
      else if (e.key === 'Escape' && S.mode === 'present') this.backToEdit();
      else if (e.key.toLowerCase() === 'r' && S.mode === 'edit' && !e.metaKey) this.toggleRec();
    }
  },

  // ================= PRESENT =================
  present() {
    const S = this.s; S.mode = 'present'; S.rec = false; S.pal = null; S.t0 = Date.now();
    this.presentPanel(); this.show();
    clearInterval(S.clock); S.clock = setInterval(() => { if (S.timerEl) { const t = Math.floor((Date.now() - S.t0) / 1000); S.timerEl.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; } }, 1000);
  },
  backToEdit() { const S = this.s; clearInterval(S.clock); this.stopAuto(); this.exitFullscreen(); S.mode = 'edit'; this.editPanel(); this.show(); },
  presentPanel() {
    const S = this.s, d = S.deck, v = d.view = d.view || {};
    const setV = patch => { Object.assign(v, patch); this.save(); this.presentPanel(); this.show(); };
    const seg = (key, opts) => el('div.seg.small.wrap', opts.map(([val, l]) => el('button' + ((v[key] ?? opts[0][0]) === val ? '.on' : ''), { onclick: () => setV({ [key]: val }) }, l)));
    S.curCap = el('div.pres-cap'); S.notesEl = el('div.pres-notes'); S.nextCv = el('canvas.next-prev', { width: 320, height: 180 }); S.countEl = el('b'); S.timerEl = el('span.mono', '0:00');
    S.screens = S.screens || [];
    if (isNative && !S.screensLoaded) { S.screensLoaded = true; native('screens').then(l => { S.screens = l || []; if (S.mode === 'present') this.presentPanel(); }).catch(() => {}); }
    S.recCard = null;
    S.panel.replaceChildren(
      el('div.panel-head', el('button.link', { onclick: () => this.backToEdit() }, '⟵ Edit'), el('h2', '▶ ' + d.title),
        el('div.row', S.countEl, el('span.muted', '·'), S.timerEl, el('div.grow'), el('button.btn.small', { onclick: () => this.step(-1) }, '◀'), el('button.btn.small.primary', { onclick: () => this.step(1) }, 'Next ▶'))),
      el('div.panel-scroll',
        S.curCap, S.notesEl, el('div.small.muted', 'Next'), S.nextCv,
        el('h4', '⏱ Auto-advance'),
        el('div.row', el('div.seg.small', [[0, 'Off'], [2, '2s'], [3, '3s'], [5, '5s'], [8, '8s']].map(([n, l]) => el('button' + ((S.auto || 0) === n ? '.on' : ''), { onclick: () => { S.auto = n; this.startAuto(); this.presentPanel(); this.presentInfo(); } }, l)))),
        el('h4', '📺 Show it on another screen'),
        el('div.row.wrap',
          el('button.btn' + (S.audOpen ? '' : '.primary'), { onclick: () => this.openAudience() }, S.audOpen ? '↻ Re-open audience window' : '📺 Open audience window'),
          S.audOpen ? el('button.btn', { onclick: () => { audience.close(); S.audOpen = false; this.presentPanel(); } }, 'Close it') : '',
          el('button.btn', { onclick: () => this.fullscreen() }, '⛶ Fullscreen here')),
        S.screens.length > 1 ? el('div.field', el('label', 'Audience screen'), el('div.row', el('select', { onchange: e => { S.screen = +e.target.value; } }, S.screens.map(sc => el('option', { value: sc.index, selected: (S.screen ?? S.screens.find(x => !x.main)?.index ?? 0) === sc.index }, `${sc.name} (${sc.w}×${sc.h})${sc.main ? ' — this screen' : ''}`))),
          el('label.check.small', el('input', { type: 'checkbox', checked: S.audFull ?? true, onchange: e => S.audFull = e.target.checked }), ' fullscreen'))) : el('div.muted.small', 'Tip: drag the audience window onto a projector, TV or second monitor (or AirPlay display) and press ⌃⌘F there.'),
        el('div.field', el('label', 'Window style'), seg('layout', [['window', 'Normal window'], ['stream', '🎥 Stream 16:9 (1280×720)'], ['stream1080', 'Stream 1920×1080'], ['square', 'Square 1080×1080']])),
        el('div.field', el('label', 'Background'), seg('bg', [['dark', 'Dark'], ['black', 'Black'], ['blue', 'Navy'], ['white', 'White'], ['green', '🟩 Green screen'], ['transparent', 'Transparent']])),
        el('div.row.wrap', ...[['showCaption', 'Caption'], ['showMoves', 'Move'], ['showTitle', 'Title'], ['showCount', 'Step count'], ['coords', 'Coordinates']].map(([k, l]) => el('label.check.small', el('input', { type: 'checkbox', checked: v[k] !== false, onchange: e => setV({ [k]: e.target.checked }) }), ' ' + l))),
        el('div.muted.small', 'Changes apply to the audience window straight away. For OBS / Zoom, share or capture the audience window (green screen or transparent background for overlays).'),
        el('h4', '⏺ Record this presentation'),
        el('div.row.wrap', el('label.check.small', el('input', { type: 'checkbox', checked: REC.recSettings().mic, onchange: e => REC.setRecSettings({ mic: e.target.checked }) }), ' 🎙 Narrate with microphone'),
          el('button.btn.primary', { onclick: () => this.recordPresentation() }, '⏺ Record presentation')),
        el('div.muted.small', 'Opens the audience window and records it to a video. Use ◀ ▶ (or auto-advance) while you talk; stop with the floating bar or ⇧⌘R.')),
      el('div.panel-foot', el('button.btn', { onclick: () => this.exportMenu() }, '⬇ Export'), el('button.btn', { onclick: () => this.backToEdit() }, 'Done')));
    this.presentInfo();
  },
  async presentInfo() {
    const S = this.s; if (S.mode !== 'present' || !S.curCap) return;
    const s = this.cur(); S.countEl.textContent = `Step ${S.i + 1} / ${S.deck.steps.length}`;
    S.curCap.replaceChildren(S.i > 0 ? el('div.pres-move', this.moveLabel(S.i)) : '', el('div', s.caption || el('span.muted', '(no caption)')));
    S.notesEl.replaceChildren(s.notes ? el('div', '📝 ' + s.notes) : '');
    await loadPieces();
    const ctx = S.nextCv.getContext('2d'); const n = S.i + 1;
    if (n < S.deck.steps.length) drawSlide(ctx, 320, 180, { ...this.stateFor(n), showTitle: false, showCount: false });
    else { ctx.fillStyle = '#222'; ctx.fillRect(0, 0, 320, 180); ctx.fillStyle = '#999'; ctx.font = '16px system-ui'; ctx.textAlign = 'center'; ctx.fillText('End of slideshow', 160, 95); }
  },
  layoutSize() { const l = this.s.deck.view?.layout || 'window'; return l === 'stream' ? [1280, 720] : l === 'stream1080' ? [1920, 1080] : l === 'square' ? [1080, 1080] : [0, 0]; },
  async openAudience() {
    const S = this.s, v = S.deck.view || {}; const [w, h] = this.layoutSize();
    const opts = { width: w || 1280, height: h || 720, transparent: v.bg === 'transparent' };
    if (!w) { delete opts.width; delete opts.height; }
    if (S.screens.length > 1) { opts.screen = S.screen ?? S.screens.find(x => !x.main)?.index ?? 0; opts.fullscreen = S.audFull ?? true; }
    try { await audience.open(opts); S.audOpen = true; audience.show(this.stateFor(S.i)); } catch (e) { toast(e.message, 'bad'); }
    this.presentPanel();
  },
  startAuto() {
    const S = this.s; this.stopAuto(); if (!S.auto) return;
    S.autoT = setInterval(() => { if (S.i >= S.deck.steps.length - 1) { this.stopAuto(); S.auto = 0; if (S.mode === 'present') this.presentPanel(); return; } this.step(1); }, S.auto * 1000);
  },
  stopAuto() { clearInterval(this.s.autoT); },
  fullscreen() {
    const S = this.s; if (S.full) return;
    const ov = el('div.present-overlay', el('div.exit-hint', '← → to move · Esc to exit')); document.body.append(ov);
    S.full = new Stage(ov); S.fullEl = ov; S.full.show(this.stateFor(S.i));
    ov.addEventListener('click', () => this.step(1));
    if (isNative) native('fullscreen').catch(() => {}); else document.documentElement.requestFullscreen?.().catch(() => {});
    S.nativeFull = isNative;
  },
  exitFullscreen() {
    const S = this.s; if (!S.full) return;
    S.full.destroy(); S.fullEl.remove(); S.full = null;
    if (S.nativeFull) native('fullscreen').catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  },
  async recordPresentation() {
    const S = this.s;
    if (!isNative) return toast('Recording the presentation works in the Mac app. In a browser use Export → Video.', 'bad');
    if (!S.audOpen) await this.openAudience();
    await new Promise(r => setTimeout(r, 700));
    this.goto(0);
    const ok = await REC.startRecording({ target: 'audience', clicks: false });
    if (ok && S.auto) this.startAuto();
  },

  // ================= EXPORT =================
  async exportMenu() {
    const S = this.s, d = S.deck;
    const opt = { kind: 'video', size: '1280x720', sec: d.view?.stepSec || 3 };
    const sizes = [['1280x720', '1280×720 (16:9)'], ['1920x1080', '1920×1080 (16:9)'], ['1080x1080', '1080×1080 (square)'], ['720x1280', '720×1280 (phone)'], ['640x360', '640×360 (small)']];
    const body = el('div.export-box',
      el('div.rec-targets', [['video', '🎞 Video', 'Plays every step with move animation (MP4 or WebM).'], ['gif', '🌀 Animated GIF', 'Loops forever — great for sharing.'], ['png', '🖼 Images (PNG)', 'One picture per step.'], ['pdf', '📄 PDF handout', 'One page per step, with captions.'], ['deck', '💾 Deck file', 'Save the slideshow to open or share later.']].map(([k, l, dsc]) =>
        el('label.rec-target', el('input', { type: 'radio', name: 'ex', checked: k === 'video', onchange: () => opt.kind = k }), el('div', el('b', l), el('div.muted.small', dsc))))),
      el('div.row', el('span.small', 'Size'), el('select', { onchange: e => opt.size = e.target.value }, sizes.map(([v, l]) => el('option', { value: v }, l))),
        el('span.small', 'Seconds per step'), el('input', { type: 'number', min: 0.5, max: 30, step: 0.5, value: opt.sec, style: { width: '64px' }, onchange: e => opt.sec = +e.target.value || 3 })));
    const go2 = await modal('Export slideshow', body, [{ label: 'Cancel' }, { label: 'Export', primary: true, value: 'x' }]);
    if (go2 !== 'x') return;
    d.view = { ...(d.view || {}), stepSec: opt.sec }; this.save();
    const [W, H] = opt.size.split('x').map(Number);
    try {
      if (opt.kind === 'deck') return this.saveFile();
      await loadPieces();
      if (opt.kind === 'png') return this.exportPng(W, H);
      if (opt.kind === 'pdf') return this.exportPdf(W, H);
      if (opt.kind === 'gif') return this.exportGif(Math.min(W, 960), Math.round(Math.min(W, 960) * H / W), opt.sec);
      if (opt.kind === 'video') return this.exportVideo(W, H, opt.sec);
    } catch (e) { console.error(e); toast('Export failed: ' + e.message, 'bad'); }
  },
  fname(ext) { return (this.s.deck.title || 'slideshow').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') + '.' + ext; },
  canvas(W, H) { const c = el('canvas', { width: W, height: H }); return [c, c.getContext('2d')]; },
  async exportPng(W, H) {
    const S = this.s, [c, ctx] = this.canvas(W, H); const files = [];
    for (let i = 0; i < S.deck.steps.length; i++) { drawSlide(ctx, W, H, this.stateFor(i)); files.push({ name: this.fname('').replace(/\.$/, '') + `-${String(i + 1).padStart(2, '0')}.png`, base64: c.toDataURL('image/png').split(',')[1] }); }
    if (isNative) { const dir = await native('saveFolder', { files }); if (dir) toast(`Saved ${files.length} images`, 'good'); }
    else files.forEach(f => { const a = el('a', { href: 'data:image/png;base64,' + f.base64, download: f.name }); document.body.append(a); a.click(); a.remove(); });
  },
  async exportPdf(W, H) {
    const S = this.s, [c, ctx] = this.canvas(W, H); const pages = [];
    for (let i = 0; i < S.deck.steps.length; i++) {
      drawSlide(ctx, W, H, { ...this.stateFor(i), bg: (S.deck.view?.bg === 'transparent' ? 'dark' : S.deck.view?.bg) || 'dark' });
      const b64 = c.toDataURL('image/jpeg', 0.9).split(',')[1]; const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
      pages.push({ jpeg: u8, w: W, h: H });
    }
    await saveBinary(this.fname('pdf'), u8ToB64(makePdf(pages, S.deck.title)), 'application/pdf');
  },
  async exportGif(W, H, sec) {
    const S = this.s, [c, ctx] = this.canvas(W, H); const frames = [];
    const prog = this.progress('Making GIF…');
    for (let i = 0; i < S.deck.steps.length; i++) {
      const st = this.stateFor(i, true);
      if (st.anim && i > 0) for (let f = 1; f <= 5; f++) { drawSlide(ctx, W, H, { ...st, last: null }, { ...st.anim, t: f / 5 }); frames.push({ data: ctx.getImageData(0, 0, W, H).data, delay: 5 }); }
      drawSlide(ctx, W, H, st); frames.push({ data: ctx.getImageData(0, 0, W, H).data, delay: Math.round(sec * 100) });
      prog.set((i + 1) / S.deck.steps.length * 0.6); await new Promise(r => setTimeout(r, 0));
    }
    const gif = encodeGif(frames, W, H); prog.done();
    await saveBinary(this.fname('gif'), u8ToB64(gif), 'image/gif');
  },
  async exportVideo(W, H, sec) {
    const S = this.s, [c, ctx] = this.canvas(W, H);
    const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
    const type = types.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
    if (!type) return toast('Video export isn\'t supported here — try GIF', 'bad');
    const stream = c.captureStream(30); const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6_000_000 }); const chunks = [];
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    const prog = this.progress('Recording video… (plays in real time)'); let cancelled = false; prog.onCancel = () => cancelled = true;
    const n = S.deck.steps.length, animMs = 450, holdMs = sec * 1000;
    drawSlide(ctx, W, H, this.stateFor(0)); rec.start(200);
    const t0 = performance.now(); const total = n * holdMs + (n - 1) * animMs;
    await new Promise(res => {
      const tick = () => {
        if (cancelled) return res();
        const t = performance.now() - t0; if (t >= total) return res();
        let acc = 0, i = 0, anim = null;
        for (i = 0; i < n; i++) { const a = i > 0 ? animMs : 0; if (t < acc + a) { anim = (t - acc) / a; break; } acc += a; if (t < acc + holdMs) break; acc += holdMs; }
        i = Math.min(i, n - 1); const st = this.stateFor(i, true);
        if (anim != null && st.anim) drawSlide(ctx, W, H, { ...st, last: null }, { ...st.anim, t: anim }); else drawSlide(ctx, W, H, st);
        prog.set(t / total); requestAnimationFrame(tick);
      };
      tick();
    });
    await new Promise(r => { rec.onstop = r; rec.stop(); }); prog.done();
    if (cancelled) return;
    const blob = new Blob(chunks, { type }); const ext = type.includes('mp4') ? 'mp4' : 'webm';
    await saveBinary(this.fname(ext), await blobToB64(blob), type.split(';')[0]);
  },
  progress(title) {
    const bar = el('div.progress', el('div.progress-fill', { style: { width: '0%' } }));
    const box = el('div.modal-wrap', el('div.modal', el('h2', title), bar, el('div.modal-btns', el('button.btn', { onclick: () => { p.onCancel?.(); box.remove(); } }, 'Cancel'))));
    document.body.append(box);
    const p = { set: f => bar.firstChild.style.width = Math.round(f * 100) + '%', done: () => box.remove(), onCancel: null }; return p;
  },
  async saveFile() {
    const S = this.s; const text = JSON.stringify({ format: 'chess-slideshow', version: 1, deck: S.deck });
    if (isNative) { const n = await native('saveFile', { name: this.fname('chessdeck'), text }); if (n) toast('Saved ' + n, 'good'); }
    else download(this.fname('chessdeck'), text);
  },
  async openFile() {
    let text = null;
    if (isNative) { const r = await native('openFile'); text = r?.text; }
    else text = await new Promise(res => { const i = el('input', { type: 'file', accept: '.chessdeck,.json', onchange: async () => res(i.files[0] ? await i.files[0].text() : null) }); i.click(); });
    if (!text) return;
    try {
      const o = JSON.parse(text); const d = o.deck || o;
      if (!Array.isArray(d.steps) || !d.steps.length || !d.steps.every(s => s.st && Array.isArray(s.st.board) && s.st.board.length === 64)) throw new Error('bad');
      d.id = uid(); d.title = String(d.title || 'Imported slideshow').slice(0, 80);
      store.update('decks', [], l => { l.unshift(d); }); toast(`Opened "${d.title}"`, 'good'); this.edit(d.id);
    } catch { toast('That file isn\'t a Chess slideshow', 'bad'); }
  },
  ask(title, label) {
    const inp = el('input'); setTimeout(() => inp.focus(), 50);
    return modal(title, el('div', el('div.small.muted', label), inp), [{ label: 'Cancel' }, { label: 'OK', primary: true, value: 'ok' }]).then(v => v === 'ok' ? inp.value.trim() : null);
  },
};
