// Analysis board: live multi-line Stockfish, coach, board editor, FEN/PGN import/export.
import { el, toast, copyText, download } from '../util.js';
import { GameView, GameModel, MoveList, navBar, bindKeys, figSan } from '../gameview.js';
import { Coach } from '../coach.js';
import { engine, builtinName } from '../engine.js';
import { evalText, pvToSan, loadOpenings, openingFor } from '../analysis.js';
import { playMove } from '../sound.js';
import { pieceNode } from '../board.js';
import { Chess } from '../vendor/chess.js';
import { go } from '../app.js';
import { openExplainer } from '../explainer.js';
import { openSecondOpinion } from '../secondopinion.js';

export default {
  id: 'analysis', title: 'Analysis', icon: '🔬',
  mount(main, params = {}) {
    const S = this.s = { mode: 'engine', lines: 3 };
    loadOpenings();
    const layout = el('div.view.split'); main.append(layout);
    S.model = new GameModel(params.fen);
    if (params.pgn) { try { S.model = GameModel.fromPgn(params.pgn); } catch {} }
    S.gv = new GameView(layout, { getDests: () => S.editing ? null : S.model.dests(), onMove: (f, t, p) => this.move(f + t + (p || '')) });
    S.panel = el('div.panel'); layout.append(S.panel);
    S.unkeys = bindKeys(S.model, () => this.refresh(false), { f: () => S.gv.flip() });
    this.render(); this.refresh(false);
  },
  unmount() { const S = this.s; S.dead = true; S.unkeys(); S.gv.destroy(); engine('coach').stop(); engine('analysis').stop(); },

  render() {
    const S = this.s;
    const tabs = el('div.tabs', [['engine', '🐟 Engine'], ['coach', '🎓 Coach'], ['edit', '✏️ Setup'], ['io', '⇅ FEN/PGN']].map(([k, l]) => el('button' + (S.mode === k ? '.on' : ''), { onclick: () => { S.mode = k; S.editing = k === 'edit'; this.render(); this.refresh(false); } }, l)));
    S.body = el('div.panel-scroll.grow'); const listHost = el('div.list-host');
    S.panel.replaceChildren(el('div.panel-head', el('h2', '🔬 Analysis'), S.opEl = el('div.opening-name'), tabs), S.body, listHost,
      el('div.panel-foot.actions', el('button.btn.explain-btn', { onclick: () => openExplainer({ fen: S.model.fen, played: null, title: 'this position', orientation: S.gv.orientation }) }, '🎓 Explain'), el('button.btn', { onclick: () => openSecondOpinion(S.model.fen) }, '🧠 Second opinion'), el('button.btn', { onclick: () => S.gv.flip() }, '⇅ Flip'), el('button.btn', { onclick: () => { S.model.reset(); this.refresh(); } }, 'Reset'),
        el('button.btn', { onclick: () => go('review', { pgn: S.model.pgn() }) }, '🔍 Review'), el('button.btn', { onclick: () => go('play', { pgn: S.model.pgn() }) }, '▶ Play vs bot')));
    S.list = new MoveList(listHost, { onJump: p => { S.model.go(p); this.refresh(false); } });
    listHost.append(navBar(S.model, () => this.refresh(false)));
    S.coach = null;
    if (S.mode === 'engine') {
      S.linesEl = el('div.lines');
      S.body.replaceChildren(el('div.row', el('span.muted', 'Lines'), el('div.seg.small', [1, 2, 3, 5].map(n => el('button' + (S.lines === n ? '.on' : ''), { onclick: () => { S.lines = n; this.render(); this.refresh(false); } }, n)))), S.depthEl = el('div.muted.small'), S.linesEl);
    } else if (S.mode === 'coach') {
      S.coach = new Coach(S.body, S.gv, { onPlay: u => this.move(u), title: 'Coach' });
      S.coach.onEval = best => { const t = S.coach.fen.split(' ')[1] === 'w' ? 1 : -1; S.gv.setEval(best.cp != null ? best.cp * t : null, best.mate != null ? best.mate * t : null); };
    } else if (S.mode === 'edit') this.editor();
    else this.io();
  },
  move(uci) {
    const S = this.s; const m = S.model.play(uci); if (!m) return; playMove(m, m.check); this.refresh();
  },
  refresh(animate = true) {
    const S = this.s; if (S.editing) return;
    S.gv.show(S.model, { animate }); S.list.render(S.model);
    const op = openingFor(S.model.sans.slice(0, S.model.cursor)); S.opEl.textContent = op ? `${op.eco} · ${op.name}` : '';
    if (S.mode === 'coach') return S.coach.update(S.model.fen, { active: true });
    if (S.mode !== 'engine') return;
    const fen = S.model.fen; const c = new Chess(fen);
    S.gv.board.setArrows([]);
    if (c.isGameOver()) { S.linesEl.replaceChildren(el('div.muted', c.isCheckmate() ? 'Checkmate' : 'Draw')); return; }
    engine('analysis').analyse(fen, { depth: 24, multipv: S.lines, onInfo: (lines, info) => { if (S.model.fen !== fen) return; this.drawLines(fen, lines, info.depth); } });
  },
  drawLines(fen, lines, depth) {
    const S = this.s; const t = fen.split(' ')[1] === 'w' ? 1 : -1;
    S.depthEl.textContent = `${builtinName()} · depth ${depth}`;
    S.gv.setEval(lines[0].cp != null ? lines[0].cp * t : null, lines[0].mate != null ? lines[0].mate * t : null);
    S.linesEl.replaceChildren(...lines.map(l => el('div.eline', { onclick: () => this.move(l.pv[0]) }, el('span.eval-chip' + ((l.cp ?? 0) * t < 0 || (l.mate ?? 0) * t < 0 ? '.neg' : ''), evalText(l.cp != null ? l.cp * t : null, l.mate != null ? l.mate * t : null)), ' ', pvToSan(fen, l.pv, 12).map(figSan).join(' '))));
    S.gv.board.setArrows(lines.map((l, i) => ({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), color: 'engine', opacity: 1 - i * 0.25, width: 0.17 - i * 0.03 })));
  },

  // ---------- board editor ----------
  editor() {
    const S = this.s; engine('analysis').stop();
    const pos = {}; const c = new Chess(S.model.fen); for (const row of c.board()) for (const p of row) if (p) pos[p.square] = p.color + p.type.toUpperCase();
    S.edit = { pos, tool: 'wP', turn: c.turn(), castle: c.fen().split(' ')[2] };
    const palette = el('div.palette', ['w', 'b'].map(col => el('div.pal-row', ['K', 'Q', 'R', 'B', 'N', 'P'].map(t => { const code = col + t; return el('div.pal' + (S.edit.tool === code ? '.on' : ''), { onclick: e => { S.edit.tool = code; palette.querySelectorAll('.pal').forEach(x => x.classList.remove('on')); e.currentTarget.classList.add('on'); } }, pieceNode(code, 'pp')); }))),
      el('div.pal-row', el('div.pal', { onclick: e => { S.edit.tool = 'x'; palette.querySelectorAll('.pal').forEach(x => x.classList.remove('on')); e.currentTarget.classList.add('on'); }, title: 'Eraser' }, '🧽')));
    const sync = () => S.gv.board.setFen(this.editFen(), { animate: false });
    S.gv.board.opts.onSquareClick = sq => { if (!S.editing) return; const cur = S.edit.pos[sq]; if (S.edit.tool === 'x' || cur === S.edit.tool) delete S.edit.pos[sq]; else S.edit.pos[sq] = S.edit.tool; sync(); };
    S.body.replaceChildren(el('p.muted.small', 'Pick a piece, then click squares to place it (click again to remove).'), palette,
      el('div.field', el('label', 'Side to move'), el('div.seg', [['White', 'w'], ['Black', 'b']].map(([l, v]) => el('button' + (S.edit.turn === v ? '.on' : ''), { onclick: e => { S.edit.turn = v; e.target.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e.target)); } }, l)))),
      el('div.row', el('button.btn', { onclick: () => { S.edit.pos = {}; sync(); } }, 'Clear'), el('button.btn', { onclick: () => { const s = new Chess(); S.edit.pos = {}; for (const r of s.board()) for (const p of r) if (p) S.edit.pos[p.square] = p.color + p.type.toUpperCase(); sync(); } }, 'Start position')),
      el('button.btn.primary', { onclick: () => { const f = this.editFen(); try { new Chess(f); } catch (e) { return toast('Invalid position: ' + e.message.replace(/^.*?:/, ''), 'bad'); } S.model.reset(f); S.editing = false; S.gv.board.opts.onSquareClick = null; S.mode = 'engine'; this.render(); this.refresh(false); } }, '✓ Done — analyze'));
    sync();
  },
  editFen() {
    const S = this.s; const p = S.edit.pos; let rows = [];
    for (let r = 8; r >= 1; r--) { let row = '', e = 0; for (const f of 'abcdefgh') { const x = p[f + r]; if (!x) e++; else { if (e) { row += e; e = 0; } row += x[0] === 'w' ? x[1] : x[1].toLowerCase(); } } if (e) row += e; rows.push(row); }
    let cs = ''; if (p.e1 === 'wK') { if (p.h1 === 'wR') cs += 'K'; if (p.a1 === 'wR') cs += 'Q'; } if (p.e8 === 'bK') { if (p.h8 === 'bR') cs += 'k'; if (p.a8 === 'bR') cs += 'q'; }
    return `${rows.join('/')} ${S.edit.turn} ${cs || '-'} - 0 1`;
  },
  io() {
    const S = this.s; const fen = el('input.grow', { value: S.model.fen }); const pgn = el('textarea.pgn-in', { rows: 10, value: S.model.pgn() });
    S.body.replaceChildren(el('label', 'FEN'), el('div.row', fen, el('button.btn.small', { onclick: () => copyText(fen.value) }, 'Copy'), el('button.btn.small', { onclick: () => { try { new Chess(fen.value.trim()); S.model.reset(fen.value.trim()); this.refresh(false); toast('Position loaded'); } catch { toast('Invalid FEN', 'bad'); } } }, 'Load')),
      el('label', 'PGN'), pgn, el('div.row', el('button.btn.small', { onclick: () => copyText(pgn.value) }, 'Copy'), el('button.btn.small', { onclick: () => download('game.pgn', pgn.value) }, 'Save…'),
        el('button.btn.small', { onclick: () => { try { const g = GameModel.fromPgn(pgn.value); S.model.reset(g.startFen); g.moves.forEach(m => S.model.play(m.san)); S.model.headers = g.headers; this.refresh(false); toast('Game loaded'); } catch { toast('Could not read PGN', 'bad'); } } }, 'Load')));
  },
};
