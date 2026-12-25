// Openings: explorer (book tree + engine), opening library, and a line trainer with progress.
import { el, store, toast } from '../util.js';
import { GameView, GameModel, MoveList, navBar, bindKeys, figSan } from '../gameview.js';
import { loadOpenings, openingFor, evalText, pvToSan } from '../analysis.js';
import { engine } from '../engine.js';
import { play as sfx, playMove } from '../sound.js';
import { logActivity } from '../history.js';
import { go } from '../app.js';

export default {
  id: 'openings', title: 'Openings', icon: '📖',
  async mount(main, params = {}) {
    const S = this.s = { tab: params.tab || 'explore', q: '', cat: 'All' };
    const layout = el('div.view.split'); main.append(layout);
    S.model = new GameModel();
    S.gv = new GameView(layout, { getDests: () => (S.tab === 'explore' || (S.train && S.active)) && S.model.atEnd ? S.model.dests() : null, onMove: (f, t, p) => this.move(f + t + (p || '')) });
    S.panel = el('div.panel'); layout.append(S.panel);
    S.unkeys = bindKeys(S.model, () => this.refresh(false), { f: () => S.gv.flip() });
    S.open = await loadOpenings();
    this.render();
    if (params.train) { const o = S.open.find(x => x.name === params.train); if (o) this.startTrain(o); }
    if (params.preview) { const o = S.open.find(x => x.name === params.preview); if (o) { this.preview(o); this.refresh(false); } }
  },
  unmount() { const S = this.s; S.dead = true; S.unkeys(); S.gv.destroy(); engine('coach').stop(); },

  render() {
    const S = this.s;
    const tabs = el('div.tabs', [['explore', '🧭 Explorer'], ['library', '📚 Library'], ['train', '🏋️ Trainer']].map(([k, l]) => el('button' + (S.tab === k ? '.on' : ''), { onclick: () => { S.tab = k; S.train = null; this.render(); } }, l)));
    S.body = el('div.panel-scroll.grow');
    S.panel.replaceChildren(el('div.panel-head', el('h2', '📖 Openings'), tabs), S.body);
    if (S.tab === 'explore') this.explorer(); else if (S.tab === 'library') this.library(); else this.trainerHome();
  },

  // ---------- explorer ----------
  explorer() {
    const S = this.s; S.nameEl = el('div.op-name'); S.bookEl = el('div.book'); S.engEl = el('div.lines');
    const listHost = el('div.list-host');
    S.body.replaceChildren(S.nameEl, el('h4', 'Book moves'), S.bookEl, el('h4', 'Stockfish'), S.engEl, listHost,
      el('div.row', el('button.btn.small', { onclick: () => { S.model.reset(); this.refresh(); } }, 'Reset'), el('button.btn.small', { onclick: () => go('play', { pgn: S.model.pgn() }) }, '▶ Play from here'), el('button.btn.small', { onclick: () => go('analysis', { pgn: S.model.pgn() }) }, 'Analyze')));
    S.list = new MoveList(listHost, { onJump: p => { S.model.go(p); this.refresh(false); } });
    listHost.append(navBar(S.model, () => this.refresh(false)));
    this.refresh(false);
  },
  refresh(animate = true) {
    const S = this.s; S.gv.show(S.model, { animate });
    if (S.tab !== 'explore') return;
    S.list.render(S.model);
    const sans = S.model.sans.slice(0, S.model.cursor);
    const op = openingFor(sans);
    S.nameEl.replaceChildren(op ? el('div', el('b', `${op.eco} · ${op.name}`), el('div.muted.small', op.idea || '')) : el('div.muted', sans.length ? 'Out of book' : 'Starting position — make a move or pick one below'));
    // next book moves
    const next = new Map();
    for (const o of S.open) if (o.list.length > sans.length && sans.every((s, i) => o.list[i] === s)) { const mv = o.list[sans.length]; const cur = next.get(mv); if (!cur || o.list.length < cur.list.length) next.set(mv, o); }
    S.bookEl.replaceChildren(...[...next.entries()].map(([san, o]) => el('div.book-row', { onclick: () => this.move(san) }, el('b', figSan(san)), el('span.muted', ' ' + o.name))));
    if (!next.size) S.bookEl.append(el('div.muted.small', 'No more book moves.'));
    const fen = S.model.fen; S.engEl.replaceChildren(el('div.muted', 'Thinking…'));
    engine('coach').analyse(fen, { depth: 16, multipv: 3, onInfo: l => S.model.fen === fen && this.lines(fen, l) }).then(r => S.model.fen === fen && r.lines.length && this.lines(fen, r.lines));
  },
  lines(fen, lines) {
    const S = this.s; const t = fen.split(' ')[1] === 'w' ? 1 : -1;
    S.gv.setEval(lines[0].cp != null ? lines[0].cp * t : null, lines[0].mate != null ? lines[0].mate * t : null);
    S.engEl.replaceChildren(...lines.map(l => el('div.eline', { onclick: () => this.move(l.pv[0]) }, el('span.eval-chip', evalText(l.cp != null ? l.cp * t : null, l.mate != null ? l.mate * t : null)), ' ' + pvToSan(fen, l.pv, 7).map(figSan).join(' '))));
  },
  move(mv) {
    const S = this.s;
    if (S.train) return this.trainMove(mv);
    if (!S.model.atEnd) S.model.moves.length = S.model.cursor;
    const m = S.model.play(mv); if (!m) return; playMove(m, m.check); this.refresh();
  },

  // ---------- library ----------
  library() {
    const S = this.s;
    const cats = ['All', ...new Set(S.open.map(o => o.category).filter(Boolean))];
    const search = el('input.grow', { placeholder: 'Search openings…', value: S.q, oninput: e => { S.q = e.target.value; draw(); } });
    const listEl = el('div.op-list');
    const draw = () => {
      const q = S.q.toLowerCase();
      const items = S.open.filter(o => (S.cat === 'All' || o.category === S.cat) && (!q || o.name.toLowerCase().includes(q) || o.eco.toLowerCase().includes(q))).sort((a, b) => a.eco.localeCompare(b.eco) || a.list.length - b.list.length);
      listEl.replaceChildren(...items.slice(0, 250).map(o => el('div.op-row', { onclick: () => this.preview(o) }, el('span.eco', o.eco), el('div.grow', el('b', o.name), el('div.muted.small', o.moves)),
        el('button.btn.small', { onclick: e => { e.stopPropagation(); this.startTrain(o); } }, 'Train'))));
    };
    S.body.replaceChildren(el('div.row', search), el('div.seg.wrap.small', cats.map(c => el('button' + (S.cat === c ? '.on' : ''), { onclick: () => { S.cat = c; this.library(); } }, c))), listEl);
    draw();
  },
  preview(o) {
    const S = this.s; S.model.reset(); o.list.forEach(s => S.model.play(s)); S.gv.show(S.model);
    toast(`${o.name}: ${o.idea || ''}`);
  },

  // ---------- trainer ----------
  trainerHome() {
    const S = this.s; const prog = store.get('openingProgress', {});
    const rep = store.get('repertoire', []);
    const mine = S.open.filter(o => rep.includes(o.name));
    const popular = ['Italian Game', 'Ruy Lopez', 'Sicilian Defense', 'French Defense', 'Caro-Kann Defense', "Queen's Gambit", 'London System', "King's Indian Defense", 'Scandinavian Defense', 'English Opening'];
    const pop = popular.map(n => S.open.find(o => o.name === n)).filter(Boolean);
    const row = o => { const p = prog[o.name] || { ok: 0, tries: 0 }; return el('div.op-row', { onclick: () => this.startTrain(o) }, el('span.eco', o.eco), el('div.grow', el('b', o.name), el('div.muted.small', `${o.list.length} moves · mastered ${p.ok}×`)), el('span', p.ok >= 3 ? '⭐' : '')); };
    S.body.replaceChildren(el('p.muted', 'Play the moves of an opening from memory. The trainer plays the other side. Get it right 3 times to master a line.'),
      mine.length ? [el('h4', 'My repertoire'), ...mine.map(row)] : '',
      el('h4', 'Popular'), ...pop.map(row), el('button.btn', { onclick: () => { S.tab = 'library'; this.render(); } }, 'Browse all openings ⟶'));
  },
  startTrain(o) {
    const S = this.s; S.tab = 'train';
    const side = o.side || (o.list.length % 2 === 1 ? 'w' : 'b');
    S.train = { o, side, ply: 0, errors: 0 }; S.model.reset(); S.gv.setOrientation(side === 'w' ? 'white' : 'black'); S.gv.show(S.model, { animate: false });
    const rep = store.get('repertoire', []);
    S.panel.replaceChildren(el('div.panel-head', el('button.link', { onclick: () => { S.train = null; S.tab = 'train'; this.render(); } }, '⟵ Trainer'), el('h2', '🏋️ ' + o.name), el('div.muted', `${o.eco} · you play ${side === 'w' ? 'White' : 'Black'}`)),
      el('div.panel-scroll.grow', el('p', o.idea || ''), S.tStatus = el('div.pz-status'), S.tMoves = el('div.train-moves')),
      el('div.panel-foot.actions',
        el('button.btn', { onclick: () => { const u = o.list[S.train.ply]; if (u) { const m = new GameModel(S.model.fen).play(u); S.gv.board.setHighlights({ [m.from]: 'hint' }); S.train.errors++; } } }, '💡 Hint'),
        el('button.btn', { onclick: () => { S.train.side = S.train.side === 'w' ? 'b' : 'w'; this.startTrain({ ...o, side: S.train.side }); } }, '⇄ Switch side'),
        el('button.btn', { onclick: () => { store.update('repertoire', [], r => { const i = r.indexOf(o.name); i >= 0 ? r.splice(i, 1) : r.push(o.name); }); toast(rep.includes(o.name) ? 'Removed from repertoire' : 'Added to repertoire'); } }, rep.includes(o.name) ? '★ In repertoire' : '☆ Repertoire'),
        el('button.btn.primary', { onclick: () => this.startTrain(o) }, '↻ Restart')));
    this.trainStep();
  },
  trainStep() {
    const S = this.s; const t = S.train; S.active = false;
    S.tMoves.replaceChildren(...S.model.moves.map(m => el('span.chip', figSan(m.san))));
    if (t.ply >= t.o.list.length) {
      sfx('correct'); logActivity('openings');
      store.update('openingProgress', {}, p => { const x = p[t.o.name] = p[t.o.name] || { ok: 0, tries: 0 }; x.tries++; if (!t.errors) x.ok++; });
      S.tStatus.className = 'pz-status good'; S.tStatus.textContent = t.errors ? `Line complete (${t.errors} slip${t.errors > 1 ? 's' : ''}). Try again for a clean run!` : '🎉 Perfect! Line complete.';
      S.tMoves.append(el('div.row', el('button.btn.small', { onclick: () => go('play', { pgn: S.model.pgn() }) }, '▶ Play on vs a bot from here')));
      return;
    }
    if (S.model.turn !== t.side) { setTimeout(() => { if (S.dead || S.train !== t) return; const m = S.model.play(t.o.list[t.ply]); t.ply++; playMove(m, m?.check); S.gv.show(S.model); this.trainStep(); }, 400); S.tStatus.className = 'pz-status'; S.tStatus.textContent = 'Opponent is moving…'; return; }
    S.active = true; S.tStatus.className = 'pz-status turn-' + t.side; S.tStatus.textContent = 'Your move';
  },
  trainMove(mv) {
    const S = this.s; const t = S.train; if (!S.active) return;
    const m = S.model.play(mv); if (!m) return;
    if (m.san !== t.o.list[t.ply]) {
      sfx('wrong'); t.errors++; S.tStatus.className = 'pz-status bad'; S.tStatus.textContent = `✗ ${figSan(m.san)} isn't the book move. Try again.`;
      S.active = false; S.gv.show(S.model); setTimeout(() => { S.model.undo(); S.gv.show(S.model); S.active = true; }, 600); return;
    }
    playMove(m, m.check); t.ply++; S.gv.board.setHighlights({}); S.gv.show(S.model); this.trainStep();
  },
};
