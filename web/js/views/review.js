// Game Recap: classify every move, accuracy, eval graph, key moments, best lines, retry mistakes, explore.
import { el, $, toast, copyText, download, store } from '../util.js';
import { GameView, GameModel, MoveList, navBar, bindKeys, figSan } from '../gameview.js';
import { engine, builtinName } from '../engine.js';
import { settings } from '../settings.js';
import { Chess } from '../vendor/chess.js';
import { CLASS, CLASS_ORDER, classify, lineCp, winPct, moveAccuracy, gameAccuracy, accuracyToRating, explainMove, uciToSan, pvToSan, evalText, loadOpenings, openingFor, isBookMove, phaseOf } from '../analysis.js';
import { updateGame, addMistake } from '../history.js';
import { playMove, play as sfx } from '../sound.js';
import { go } from '../app.js';
import { openExplainer } from '../explainer.js';
import { openSecondOpinion } from '../secondopinion.js';

const cache = new Map(); // pgn -> analysis

export default {
  id: 'review', title: 'Review', icon: '🔍',
  mount(main, params = {}) {
    const S = this.s = { params, marks: {}, explore: null };
    const layout = el('div.view.split'); main.append(layout);
    S.gv = new GameView(layout, {
      getDests: () => (S.model && !S.analyzing) ? (S.explore || S.retry ? S.cur().dests() : S.model.dests()) : null,
      onMove: (f, t, p) => this.boardMove(f + t + (p || '')),
    });
    if (params.gameId) { const g = store.get('games', []).find(x => x.id === params.gameId); if (g?.board) S.gv.setBoard(g.board); }
    S.gv.onBoardPick = (k, sc) => { if (params.gameId) updateGame(params.gameId, { board: sc === 'game' ? k : null }); };
    S.panel = el('div.panel'); layout.append(S.panel);
    S.unkeys = bindKeys({ go: p => S.cur().go(p), get cursor() { return S.cur().cursor; }, get moves() { return S.cur().moves; } }, () => this.refresh(false), { f: () => S.gv.flip() });
    S.cur = () => S.explore || S.model;
    if (params.pgn) this.load(params.pgn, params.userColor); else this.pasteScreen();
  },
  unmount() { const S = this.s; S.dead = true; S.unkeys(); S.gv.destroy(); engine('review').stop(); engine('coach').stop(); },

  pasteScreen() {
    const S = this.s; const ta = el('textarea.pgn-in', { placeholder: 'Paste a PGN here…', rows: 12 });
    S.panel.replaceChildren(el('div.panel-head', el('h2', '🔍 Game Recap')),
      el('div.panel-scroll', el('p.muted', window.__store ? 'Paste any game (PGN), or pick one from My games or your imported games.' : 'Paste any game (PGN), or pick one from your history or Chess.com games.'), ta,
        el('div.row', el('button.btn.primary', { onclick: () => ta.value.trim() && this.load(ta.value.trim()) }, 'Review'),
          el('button.btn', { onclick: () => go('history') }, 'My games'), el('button.btn', { onclick: () => go('chesscom') }, window.__store ? '📥 Import games' : 'Chess.com games'))));
  },

  async load(pgn, userColor) {
    const S = this.s;
    let model; try { model = GameModel.fromPgn(pgn); } catch (e) { toast('Could not read that PGN', 'bad'); return this.pasteScreen(); }
    if (!model.moves.length) { toast('That game has no moves', 'bad'); return this.pasteScreen(); }
    S.model = model; S.pgn = pgn;
    const h = model.headers;
    S.userColor = userColor || (h.White === 'You' ? 'w' : h.Black === 'You' ? 'b' : (this.s.params.username && h.Black?.toLowerCase() === this.s.params.username.toLowerCase()) ? 'b' : 'w');
    S.gv.setPlayers({ name: h.White || 'White', rating: h.WhiteElo || null }, { name: h.Black || 'Black', rating: h.BlackElo || null });
    S.gv.setOrientation(S.userColor === 'b' ? 'black' : 'white');
    model.go(0); S.gv.show(model, { animate: false });
    await loadOpenings();
    const cached = cache.get(pgn);
    if (cached) { S.an = cached; this.ready(); return; }
    await this.analyze();
  },

  async analyze() {
    const S = this.s; const m = S.model; const N = m.moves.length; S.analyzing = true;
    const bar = el('div.progress-fill'); const label = el('div.muted.center', 'Analyzing…');
    S.panel.replaceChildren(el('div.panel-head', el('h2', '🔍 Game Recap')), el('div.panel-scroll', el('div.review-loading', el('div.big-icon', '🐟'), el('div.progress', bar), label,
      el('p.muted.small.center', `${builtinName()} is checking every move. You can browse the game meanwhile.`))));
    const depth = settings().reviewDepth;
    const fens = [m.startFen, ...m.moves.map(x => x.fen)];
    const pos = [];
    for (let i = 0; i <= N; i++) {
      if (S.dead) return;
      const c = new Chess(fens[i]);
      if (c.isGameOver()) { pos.push({ lines: [], over: c.isCheckmate() ? 'mate' : 'draw' }); continue; }
      const r = await engine('review').analyse(fens[i], { depth: i === 0 ? 10 : depth, multipv: 2 });
      pos.push({ lines: r.lines });
      bar.style.width = (i / N * 100) + '%'; label.textContent = `Analyzing move ${Math.ceil(i / 2)} of ${Math.ceil(N / 2)}…`;
    }
    S.analyzing = false;
    // per-move evaluation
    const moves = []; const sans = m.sans;
    for (let i = 0; i < N; i++) {
      const mv = m.moves[i]; const before = pos[i], after = pos[i + 1];
      let playedCp;
      if (after.over === 'mate') playedCp = 100000; else if (after.over === 'draw') playedCp = 0; else playedCp = -lineCp(after.lines[0]);
      const lines = before.lines; const bestCp = lines[0] ? lineCp(lines[0]) : playedCp;
      const prevClass = i ? moves[i - 1].cls : null;
      const book = i < 24 && isBookMove(sans, i);
      const cls = classify({ fenBefore: i ? m.moves[i - 1].fen : m.startFen, uci: mv.uci, lines, playedCp, prevClass, isBook: book });
      const wb = winPct(bestCp), wa = winPct(playedCp);
      const acc = book || cls === 'forced' ? 100 : moveAccuracy(wb, wa);
      // white-pov eval after the move for the graph
      const wcpAfter = after.over === 'mate' ? (mv.color === 'w' ? 100000 : -100000) : after.over === 'draw' ? 0 : lineCp(after.lines[0]) * (mv.color === 'w' ? -1 : 1);
      const wmateAfter = after.lines?.[0]?.mate != null ? after.lines[0].mate * (mv.color === 'w' ? -1 : 1) : (after.over === 'mate' ? 0 : null);
      moves.push({ cls, acc, bestCp, playedCp, color: mv.color, wcp: wcpAfter, wmate: wmateAfter, best: lines[0], second: lines[1], phase: phaseOf(i ? m.moves[i - 1].fen : m.startFen) });
    }
    const side = c => { const ms = moves.filter(x => x.color === c); const counts = {}; ms.forEach(x => counts[x.cls] = (counts[x.cls] || 0) + 1);
      const ph = {}; for (const p of ['Opening', 'Middlegame', 'Endgame']) { const a = ms.filter(x => x.phase === p).map(x => x.acc); ph[p] = a.length ? gameAccuracy(a) : null; }
      const accuracy = gameAccuracy(ms.map(x => x.acc)); return { accuracy, counts, phases: ph, rating: accuracyToRating(accuracy) }; };
    const startWcp = pos[0].lines[0] ? lineCp(pos[0].lines[0]) * (m.startFen.split(' ')[1] === 'w' ? 1 : -1) : 0;
    S.an = { pos, moves, w: side('w'), b: side('b'), startWcp };
    cache.set(S.pgn, S.an);
    if (S.params.gameId) updateGame(S.params.gameId, { accuracy: { w: S.an.w.accuracy, b: S.an.b.accuracy } });
    // remember the user's mistakes for practice
    S.gameMistakes = [];
    moves.forEach((x, i) => { if (x.color === S.userColor && ['mistake', 'blunder', 'miss'].includes(x.cls) && x.best) S.gameMistakes.push({ id: 'g' + i, fen: i ? m.moves[i - 1].fen : m.startFen, best: x.best.pv.slice(0, 3), played: uciToSan(i ? m.moves[i - 1].fen : m.startFen, m.moves[i].uci), cls: x.cls, source: 'this game, move ' + Math.ceil((i + 1) / 2) }); });
    moves.forEach((x, i) => { if (x.color === S.userColor && ['mistake', 'blunder', 'miss'].includes(x.cls) && x.best) addMistake({ fen: i ? m.moves[i - 1].fen : m.startFen, best: x.best.pv.slice(0, 3), played: m.moves[i].uci, cls: x.cls, source: `${m.headers.White || '?'} vs ${m.headers.Black || '?'}` }); });
    sfx('correct');
    this.ready();
  },

  ready() {
    const S = this.s; const an = S.an; const m = S.model;
    an.moves.forEach((x, i) => S.marks[i] = x.cls);
    const h = m.headers;
    const accCard = (c, name) => { const s = an[c]; return el('div.acc-card.' + c, el('div.acc-name', name), el('div.acc-num', s.accuracy != null ? s.accuracy.toFixed(1) : '–'), el('div.acc-label', 'Accuracy'), s.rating ? el('div.acc-rating', `Game rating ≈ ${s.rating}`) : ''); };
    const table = el('table.class-table', el('tr', el('th', h.White || 'White'), el('th', ''), el('th', h.Black || 'Black')),
      ...CLASS_ORDER.map(k => el('tr', { onclick: () => this.jumpTo(k) , title: 'Jump to next ' + CLASS[k].label },
        el('td.cnum', { style: { color: CLASS[k].color } }, an.w.counts[k] || 0),
        el('td.cname', el('span.micon', { style: { background: CLASS[k].color } }, CLASS[k].icon), CLASS[k].label),
        el('td.cnum', { style: { color: CLASS[k].color } }, an.b.counts[k] || 0))));
    const phases = el('table.phase-table', ...['Opening', 'Middlegame', 'Endgame'].map(p => el('tr', el('td', an.w.phases[p] != null ? an.w.phases[p].toFixed(0) : '–'), el('td.cname', p), el('td', an.b.phases[p] != null ? an.b.phases[p].toFixed(0) : '–'))));
    S.graph = el('canvas.evalgraph', { width: 600, height: 110, onclick: e => { const r = e.target.getBoundingClientRect(); const ply = Math.round((e.clientX - r.left) / r.width * m.moves.length); m.go(ply); S.explore = null; this.refresh(false); } });
    S.explainEl = el('div.explain');
    const listHost = el('div.list-host');
    const op = openingFor(m.sans);
    if (!S.gameMistakes) { S.gameMistakes = []; an.moves.forEach((x, i) => { if (x.color === S.userColor && ['mistake', 'blunder', 'miss'].includes(x.cls) && x.best) { const f = i ? m.moves[i - 1].fen : m.startFen; S.gameMistakes.push({ id: 'g' + i, fen: f, best: x.best.pv.slice(0, 3), played: uciToSan(f, m.moves[i].uci), cls: x.cls, source: 'this game, move ' + Math.ceil((i + 1) / 2) }); } }); }
    const practice = () => S.gameMistakes.length
      ? el('div.practice-card', el('div', el('b', `🧩 ${S.gameMistakes.length} puzzle${S.gameMistakes.length > 1 ? 's' : ''} from your mistakes`), el('div.muted.small', 'The engine turned the moments you went wrong into puzzles. Find the move you missed.')),
          el('button.btn.primary', { onclick: () => go('puzzles', { mode: 'mistakes', list: S.gameMistakes }) }, 'Practice'))
      : el('div.practice-card.good', el('b', '🎉 No mistakes by you in this game!'));
    S.panel.replaceChildren(
      el('div.panel-head', el('h2', '🔍 Game Recap'), el('div.muted.small', `${h.White || '?'} vs ${h.Black || '?'} · ${h.Result || ''}${op ? ' · ' + op.name : ''}`)),
      el('div.panel-scroll.grow',
        S.graph, S.explainEl,
        practice(),
        el('details.review-summary', { open: true }, el('summary', 'Summary'),
          el('div.acc-row', accCard('w', h.White || 'White'), accCard('b', h.Black || 'Black')), table, el('div.small.muted.center', 'Accuracy by phase'), phases)),
      listHost,
      el('div.panel-foot.actions',
        el('button.btn', { onclick: () => this.jumpMistake(-1), title: 'Previous mistake' }, '⟵ ?'),
        el('button.btn', { onclick: () => this.jumpMistake(1), title: 'Next mistake' }, '? ⟶'),
        el('button.btn', { onclick: () => this.playFromHere() }, '▶ Play from here'),
        el('button.btn', { onclick: () => copyText(S.pgn) }, '📋 PGN'),
        el('button.btn', { onclick: () => S.gv.flip() }, '⇅')));
    S.list = new MoveList(listHost, { onJump: p => { S.explore = null; m.go(p); this.refresh(false); } });
    listHost.append(navBar({ go: p => S.cur().go(p), get cursor() { return S.cur().cursor; }, get moves() { return S.cur().moves; } }, () => this.refresh(false)));
    m.go(0); this.refresh(false);
  },

  drawGraph() {
    const S = this.s; const cv = S.graph; if (!cv) return; const g = cv.getContext('2d'); const an = S.an; const m = S.model;
    const W = cv.width = cv.clientWidth * 2 || 600, H = cv.height = 220; const N = an.moves.length;
    g.fillStyle = '#403d39'; g.fillRect(0, 0, W, H);
    const y = mv => { const p = mv.wmate != null ? (mv.wmate > 0 || (mv.wmate === 0 && mv.wcp > 0) ? 100 : 0) : winPct(mv.wcp); return H - p / 100 * H; };
    const pts = [[0, H - winPct(an.startWcp) / 100 * H], ...an.moves.map((mv, i) => [(i + 1) / N * W, y(mv)])];
    g.beginPath(); g.moveTo(0, H); pts.forEach(([x, yy]) => g.lineTo(x, yy)); g.lineTo(W, H); g.closePath(); g.fillStyle = '#f0f0f0'; g.fill();
    g.strokeStyle = '#8b8987'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
    an.moves.forEach((mv, i) => { if (['blunder', 'mistake', 'miss', 'brilliant', 'great', 'inaccuracy'].includes(mv.cls)) { const [x, yy] = pts[i + 1]; g.fillStyle = CLASS[mv.cls].color; g.beginPath(); g.arc(x, yy, mv.cls === 'inaccuracy' ? 4 : 6, 0, 7); g.fill(); } });
    const cx = m.cursor / N * W; g.strokeStyle = '#81b64c'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, H); g.stroke();
  },

  refresh(animate = true) {
    const S = this.s; const model = S.cur(); if (!model) return;
    S.gv.show(model, { animate });
    if (!S.an) return;
    if (S.explore) return this.exploreInfo();
    const m = S.model; const i = m.cursor - 1; const an = S.an;
    S.list.render(m, S.marks);
    this.drawGraph();
    const marks = {}; const arrows = [];
    if (i >= 0) {
      const mv = m.moves[i]; const x = an.moves[i]; const cls = CLASS[x.cls];
      marks[mv.to] = { icon: cls.icon, color: cls.color, title: cls.label };
      const fenBefore = i ? m.moves[i - 1].fen : m.startFen;
      const good = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'forced'].includes(x.cls);
      if (x.best && x.best.pv[0] !== mv.uci && !['book', 'forced'].includes(x.cls)) arrows.push({ from: x.best.pv[0].slice(0, 2), to: x.best.pv[0].slice(2, 4), color: 'best' });
      const reasons = explainMove(fenBefore, mv.uci, { cp: x.playedCp, mate: null, pv: [mv.uci, ...(an.pos[i + 1].lines[0]?.pv || [])] }, x.best);
      const bestSan = x.best ? uciToSan(fenBefore, x.best.pv[0]) : null;
      const evAfter = evalText(x.wcp > 50000 || x.wcp < -50000 ? null : x.wcp, x.wmate);
      S.gv.setEval(x.wcp > 50000 || x.wcp < -50000 ? null : x.wcp, x.wmate ?? (Math.abs(x.wcp) > 50000 ? Math.sign(x.wcp) : null));
      S.explainEl.replaceChildren(el('div.judge', { style: { borderColor: cls.color } },
        el('div.judge-top', el('span.micon.big', { style: { background: cls.color } }, cls.icon), el('b', `${figSan(mv.san)} is ${/^[aeiou]/i.test(cls.label) ? 'an' : 'a'} ${cls.label.toLowerCase()}`), el('span.ceval', evAfter)),
        el('div.judge-why', x.cls === 'book' ? 'A well-known opening move. ' + (openingFor(m.sans.slice(0, i + 1))?.name || '') : cls.desc + ' ' + reasons.join(' · ')),
        !good && bestSan ? el('div.judge-best', 'Best was ', el('b', figSan(bestSan)), ' — ' + explainMove(fenBefore, x.best.pv[0], x.best, x.best).join(' · '), el('div.cpv.muted', pvToSan(fenBefore, x.best.pv, 8).map(figSan).join(' '))) : '',
        el('div.row.small-gap',
          el('button.btn.small.explain-btn', { onclick: () => openExplainer({ fen: fenBefore, played: mv.uci, title: mv.san, orientation: S.gv.orientation }) }, '🎓 Explain'), el('button.btn.small', { onclick: () => openSecondOpinion(fenBefore) }, '🧠 2nd opinion'),
          !good && x.best ? el('button.btn.small', { onclick: () => this.retry(i) }, '↻ Retry') : '',
          x.best ? el('button.btn.small', { onclick: () => this.showLine(fenBefore, x.best.pv) }, '▶ Best line') : '',
          el('button.btn.small', { onclick: () => this.showLine(mv.fen, an.pos[i + 1].lines[0]?.pv || []) }, '▶ Engine follow-up'))));
    } else {
      S.gv.setEval(an.startWcp, null);
      S.explainEl.replaceChildren(el('div.judge', el('div.judge-top', el('b', 'Start of game')), el('div.judge-why', 'Use → or click a move. Coloured dots on the graph mark the key moments. Move pieces on the board to explore your own ideas.')));
    }
    S.gv.board.setMarks(marks); S.gv.board.setArrows(arrows);
  },

  jumpTo(k) { const S = this.s; const an = S.an; const n = an.moves.length; for (let d = 1; d <= n; d++) { const i = (S.model.cursor - 1 + d) % n; if (an.moves[i].cls === k) { S.explore = null; S.model.go(i + 1); return this.refresh(false); } } toast('None of those in this game'); },
  jumpMistake(dir) {
    const S = this.s; const an = S.an; const bad = ['inaccuracy', 'mistake', 'blunder', 'miss'];
    let i = S.model.cursor - 1 + dir;
    while (i >= 0 && i < an.moves.length) { if (bad.includes(an.moves[i].cls) && an.moves[i].color === S.userColor) { S.explore = null; S.model.go(i + 1); return this.refresh(false); } i += dir; }
    toast(dir > 0 ? 'No more mistakes after this 🎉' : 'No earlier mistakes');
  },
  async showLine(fen, pv) {
    const S = this.s; if (!pv.length) return;
    const e = new GameModel(fen); S.explore = e; S.exploreLabel = 'Engine line';
    for (const u of pv.slice(0, 10)) { if (S.dead || S.explore !== e) return; const mv = e.play(u); if (!mv) break; playMove(mv, mv.check); this.refresh(true); await new Promise(r => setTimeout(r, 650)); }
  },
  retry(i) {
    const S = this.s; const m = S.model; const fen = i ? m.moves[i - 1].fen : m.startFen;
    S.explore = null; S.retry = { i, fen, model: new GameModel(fen), tries: 0 }; m.go(i);
    S.cur = () => S.retry?.model || S.explore || S.model;
    S.gv.show(S.retry.model); S.gv.board.setArrows([]); S.gv.board.setMarks({});
    S.explainEl.replaceChildren(el('div.judge.retry', el('div.judge-top', el('b', '↻ Find a better move')), el('div.judge-why', `It's ${fen.split(' ')[1] === 'w' ? 'White' : 'Black'} to move. Can you find the best move?`),
      el('div.row.small-gap', el('button.btn.small', { onclick: () => { S.gv.board.setHighlights({ [S.an.moves[i].best.pv[0].slice(0, 2)]: 'hint' }); } }, '💡 Hint'), el('button.btn.small', { onclick: () => this.endRetry() }, 'Cancel'))));
  },
  endRetry() { const S = this.s; S.retry = null; S.cur = () => S.explore || S.model; S.gv.board.setHighlights({}); this.refresh(false); },

  async boardMove(uci) {
    const S = this.s;
    if (S.retry) {
      const r = S.retry; const x = S.an.moves[r.i]; const fen = r.fen;
      const res = await engine('coach').analyse(fen, { depth: 12, searchmoves: [uci] });
      const cp = res.lines[0] ? lineCp(res.lines[0]) : -9999; const drop = winPct(x.bestCp) - winPct(cp);
      const mv = r.model.play(uci); playMove(mv, mv?.check); S.gv.show(r.model);
      if (drop <= 2.5) { sfx('correct'); S.explainEl.replaceChildren(el('div.judge.good', el('div.judge-top', el('b', `✅ ${figSan(mv.san)} — correct!`)), el('div.judge-why', explainMove(fen, uci, res.lines[0], x.best).join(' · ')), el('button.btn.small', { onclick: () => { this.endRetry(); } }, 'Back to game'))); S.retry = null; S.cur = () => S.explore || S.model; }
      else { sfx('wrong'); r.tries++; setTimeout(() => { if (S.retry === r) { r.model = new GameModel(fen); S.gv.show(r.model); } }, 700); toast(r.tries >= 2 ? `Not quite. Best was ${uciToSan(fen, x.best.pv[0])}` : 'Not the best — try again', 'bad'); }
      return;
    }
    // explore a side line
    if (!S.explore) { S.explore = new GameModel(S.model.fen); S.exploreLabel = 'Your line'; }
    const mv = S.explore.play(uci); if (!mv) return; playMove(mv, mv.check); this.refresh(true);
  },
  exploreInfo() {
    const S = this.s; const e = S.explore;
    S.gv.board.setMarks({});
    S.explainEl.replaceChildren(el('div.judge.explore', el('div.judge-top', el('b', '🧭 ' + S.exploreLabel), el('span.muted', ' ' + e.moves.map(m => figSan(m.san)).join(' '))),
      S.lineBox = el('div.lines', el('div.muted', 'Thinking…')),
      el('button.btn.small', { onclick: () => { S.explore = null; this.refresh(false); } }, '⟵ Back to game')));
    const fen = e.fen; const c = new Chess(fen); if (c.isGameOver()) { S.lineBox.replaceChildren(el('div', 'Game over')); return; }
    engine('coach').analyse(fen, { depth: 16, multipv: 3, onInfo: lines => { if (S.explore?.fen === fen) this.drawLines(fen, lines); } }).then(r => { if (S.explore?.fen === fen && r.lines.length) this.drawLines(fen, r.lines); });
  },
  drawLines(fen, lines) {
    const S = this.s; const t = fen.split(' ')[1] === 'w' ? 1 : -1;
    S.gv.setEval(lines[0].cp != null ? lines[0].cp * t : null, lines[0].mate != null ? lines[0].mate * t : null);
    S.lineBox.replaceChildren(...lines.map(l => el('div.eline', { onclick: () => this.boardMove(l.pv[0]) }, el('span.eval-chip', evalText(l.cp != null ? l.cp * t : null, l.mate != null ? l.mate * t : null)), ' ', pvToSan(fen, l.pv, 8).map(figSan).join(' '))));
    S.gv.board.setArrows(lines.slice(0, 3).map((l, i) => ({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), color: 'engine', opacity: 1 - i * 0.3 })));
  },
  playFromHere() { const S = this.s; const m = S.cur(); const g = new GameModel(m.startFen); m.moves.slice(0, m.cursor).forEach(x => g.play(x.san)); go('play', { pgn: g.pgn(), cfg: { color: m.turn } }); },
};
