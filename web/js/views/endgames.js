// Endgame drills: play key endgames against full-strength Stockfish.
import { el, store, toast } from '../util.js';
import { GameView, GameModel, MoveList } from '../gameview.js';
import { engine, builtinName } from '../engine.js';
import { play as sfx, playMove } from '../sound.js';
import { lineCp } from '../analysis.js';
import { logActivity } from '../history.js';

let EG = null;
async function load() { if (EG) return EG; try { EG = (await import('../data/endgames.js')).ENDGAMES; } catch { EG = []; } return EG; }

export default {
  id: 'endgames', title: 'Endgames', icon: '♔',
  async mount(main) {
    const S = this.s = {};
    const layout = el('div.view.split'); main.append(layout);
    S.model = new GameModel();
    S.gv = new GameView(layout, { getDests: () => S.d && S.active && S.model.turn === S.d.side && S.model.atEnd ? S.model.dests() : null, onMove: (f, t, p) => this.move(f + t + (p || '')) });
    S.panel = el('div.panel'); layout.append(S.panel);
    await load(); this.home();
  },
  unmount() { this.s.dead = true; this.s.gv.destroy(); engine('bot').stop(); },
  home() {
    const S = this.s; S.d = null; const prog = store.get('endgameProgress', {});
    S.model.reset(); S.gv.show(S.model, { animate: false });
    const levels = [...new Set(EG.map(e => e.level))];
    S.panel.replaceChildren(el('div.panel-head', el('h2', '♔ Endgame drills'), el('div.muted', `Practise the endgames every player must know, against ${builtinName()} at full strength.`)),
      el('div.panel-scroll', levels.map(lv => [el('h4', lv), ...EG.filter(e => e.level === lv).map(e => el('div.op-row', { onclick: () => this.start(e) },
        el('span', prog[e.id] ? '✅' : '○'), el('div.grow', el('b', e.title), el('div.muted.small', ({ mate: 'Checkmate', win: 'Win', draw: 'Hold the draw', promote: 'Promote' })[e.goal] + ` as ${e.side === 'w' ? 'White' : 'Black'}`))))])));
  },
  start(d) {
    const S = this.s; S.d = d; S.model.reset(d.fen); S.active = true; S.gv.setOrientation(d.side === 'w' ? 'white' : 'black');
    S.gv.setPlayers({ name: d.side === 'w' ? 'You' : builtinName() }, { name: d.side === 'b' ? 'You' : builtinName() });
    S.gv.show(S.model, { animate: false }); engine('bot').newGame();
    S.status = el('div.pz-status.turn-' + d.side, 'Your move');
    const listHost = el('div.list-host');
    S.panel.replaceChildren(el('div.panel-head', el('button.link', { onclick: () => this.home() }, '⟵ Drills'), el('h2', d.title)),
      el('div.panel-scroll.grow', el('p', d.explain || ''), d.tip ? el('p.muted', '💡 ' + d.tip) : '', S.status, listHost),
      el('div.panel-foot.actions', el('button.btn', { onclick: () => this.hint() }, '💡 Hint'), el('button.btn', { onclick: () => { if (S.model.moves.length >= 2) { S.model.undo(); S.model.undo(); S.gv.show(S.model); S.list.render(S.model); S.active = true; } } }, '↶ Undo'), el('button.btn.primary', { onclick: () => this.start(d) }, '↻ Restart')));
    S.list = new MoveList(listHost, {}); S.list.render(S.model);
    if (S.model.turn !== d.side) this.reply();
  },
  async hint() { const S = this.s; const r = await engine('coach').analyse(S.model.fen, { depth: 18 }); if (r.bestmove) S.gv.board.setArrows([{ from: r.bestmove.slice(0, 2), to: r.bestmove.slice(2, 4), color: 'best' }]); },
  move(uci) {
    const S = this.s; const m = S.model.play(uci); if (!m) return; playMove(m, m.check); S.gv.board.setArrows([]); S.gv.show(S.model); S.list.render(S.model);
    if (this.check()) return; this.reply();
  },
  async reply() {
    const S = this.s; S.active = false; S.status.textContent = 'The engine is thinking…';
    const fen = S.model.fen; const r = await engine('bot').analyse(fen, { movetime: 600 });
    if (S.dead || S.model.fen !== fen || !r.bestmove) return;
    const m = S.model.play(r.bestmove); playMove(m, m?.check); S.gv.show(S.model); S.list.render(S.model);
    if (this.check()) return;
    S.active = true; S.status.textContent = 'Your move';
    // goal check for win/draw drills after a number of moves
    if (S.d.goal === 'draw' && S.model.moves.length >= 40) this.success('You held the draw! 🎉');
  },
  check() {
    const S = this.s; const st = S.model.status(); const d = S.d;
    const promoted = S.model.moves.at(-1)?.promotion && S.model.moves.at(-1).color === d.side;
    if (d.goal === 'promote' && promoted) { this.success('Promoted! 🎉'); return true; }
    if (!st.over) return false;
    const won = (st.result === '1-0') === (d.side === 'w') && st.result !== '1/2-1/2';
    if (won && (d.goal === 'mate' || d.goal === 'win' || d.goal === 'promote')) this.success('Checkmate! 🎉');
    else if (st.result === '1/2-1/2' && d.goal === 'draw') this.success(`Draw by ${st.reason}. You held it! 🎉`);
    else { sfx('wrong'); S.active = false; S.status.className = 'pz-status bad'; S.status.textContent = st.result === '1/2-1/2' ? `Draw by ${st.reason} — that's not enough here. Restart and try again.` : 'You lost this one. Restart and try again.'; }
    return true;
  },
  success(text) { const S = this.s; S.active = false; sfx('win'); S.status.className = 'pz-status good'; S.status.textContent = text; store.update('endgameProgress', {}, p => { p[S.d.id] = Date.now(); }); logActivity('endgames'); },
};
