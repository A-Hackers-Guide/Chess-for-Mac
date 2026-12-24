// "🎓 Explain" — a step-by-step sub-lesson for one position/move:
// the position → guess the best move → why the best move works (line playback with narration)
// → why each alternative is worse (refutation playback) → the key idea, linked to lessons & puzzles.
import { el, $, toast } from './util.js';
import { GameView, GameModel, figSan } from './gameview.js';
import { engine } from './engine.js';
import { Chess } from './vendor/chess.js';
import { lineCp, winPct, evalText, explainMove, uciToSan, sqOf, positionSummary, conceptOf, CONCEPTS, CLASS } from './analysis.js';
import { play as sfx, playMove } from './sound.js';
import { go } from './app.js';

const GENERIC = /^(Keeps the position under control|Improves the position|Playable, but a bit passive|Lets your advantage slip)$/;
function tier(drop) { return drop <= 0.5 ? 'best' : drop < 2 ? 'excellent' : drop < 5 ? 'good' : drop < 10 ? 'inaccuracy' : drop < 20 ? 'mistake' : 'blunder'; }
const evStr = (fen, l) => { const t = fen.split(' ')[1] === 'w' ? 1 : -1; return evalText(l.cp != null ? l.cp * t : null, l.mate != null ? l.mate * t : null); };

/** narrate an engine line ply by ply */
function narrate(fen, pv, n = 8) {
  const c = new Chess(fen); const out = [];
  for (let i = 0; i < Math.min(n, pv.length); i++) {
    const f = c.fen(); const u = pv[i];
    const rs = explainMove(f, u, { pv: pv.slice(i), cp: null, mate: null }, null).filter(r => !GENERIC.test(r) && !/^Opponent can reply|^After /.test(r));
    let m; try { m = c.move(sqOf(u)); } catch { break; } if (!m) break;
    out.push({ san: m.san, color: m.color, num: Math.ceil((+f.split(' ')[5] * 2 - (m.color === 'w' ? 1 : 0)) / 2), fenAfter: c.fen(), uci: u, why: rs[0] || '' });
  }
  return out;
}

export async function openExplainer({ fen, played = null, title = '', orientation } = {}) {
  const main = $('#main');
  const ov = el('div.explainer');
  const layout = el('div.view.split'); ov.append(layout); main.append(ov);
  const turn = fen.split(' ')[1];
  const gv = new GameView(layout, { orientation: orientation || (turn === 'w' ? 'white' : 'black') });
  gv.setPlayers({ name: 'White' }, { name: 'Black' });
  const panel = el('div.panel.explain-panel'); layout.append(panel);
  const model = new GameModel(fen); gv.show(model, { animate: false });
  let closed = false;
  const close = () => { if (closed) return; closed = true; window.removeEventListener('keydown', keys, true); engine('explain').stop(); gv.destroy(); ov.remove(); };
  let step = 0, steps = [], player = null;
  const keys = e => {
    if (e.key === 'Escape') { close(); } else if (e.key === 'ArrowRight' && player) player.fwd(); else if (e.key === 'ArrowLeft' && player) player.back(); else return;
    e.preventDefault(); e.stopImmediatePropagation();
  };
  window.addEventListener('keydown', keys, true);
  panel.replaceChildren(el('div.panel-head', el('h2', '🎓 Explain' + (title ? ': ' + title : ''))), el('div.panel-scroll', el('div.review-loading', el('div.big-icon', '🧠'), el('div.muted', 'Stockfish is studying this position…'))),
    el('div.panel-foot', el('button.btn.grow', { onclick: close }, 'Close')));

  // ---------- analysis ----------
  const E = engine('explain'); const c = new Chess(fen);
  if (c.isGameOver()) { toast('The game is over in this position'); return close(); }
  const legal = c.moves({ verbose: true });
  const top = (await E.analyse(fen, { depth: 15, multipv: Math.min(4, legal.length) })).lines; if (closed) return;
  const byUci = new Map(top.map(l => [l.pv[0], l]));
  const need = async uci => { if (byUci.has(uci)) return byUci.get(uci); const r = await E.analyse(fen, { depth: 14, searchmoves: [uci] }); const l = r.lines[0]; if (l) byUci.set(uci, l); return l; };
  if (played) await need(played);
  // a "tempting" move: a capture or check that looks natural but is bad
  let tempting = null;
  const forcing = legal.filter(m => (m.captured || m.san.includes('+')) && !byUci.has(m.from + m.to + (m.promotion || ''))).map(m => m.from + m.to + (m.promotion || ''));
  if (forcing.length) {
    const r = (await E.analyse(fen, { depth: 9, multipv: Math.min(forcing.length, 12), searchmoves: forcing })).lines;
    const bestCp = lineCp(top[0]);
    const bad = r.filter(l => bestCp - lineCp(l) >= 150).sort((a, b) => lineCp(b) - lineCp(a))[0];
    if (bad && bad.pv[0] !== played) { const l = await need(bad.pv[0]); if (l) tempting = bad.pv[0]; }
  }
  if (closed) return;
  const thr = await threatOf(fen); if (closed) return;
  const best = top[0]; const bestW = winPct(lineCp(best));
  const cand = []; const add = (uci, label) => { if (!uci || cand.some(x => x.uci === uci)) return; const l = byUci.get(uci); if (!l) return; const drop = Math.max(0, bestW - winPct(lineCp(l))); cand.push({ uci, label, line: l, drop, tier: tier(drop), san: uciToSan(fen, uci), reasons: explainMove(fen, uci, l, best) }); };
  add(best.pv[0], 'Best move'); if (played) add(played, 'Your move'); if (top[1]) add(top[1].pv[0], 'Runner-up'); if (tempting) add(tempting, 'Tempting mistake'); if (cand.length < 3 && top[2]) add(top[2].pv[0], 'Also possible');
  const bestC = cand[0];
  const concept = conceptOf(bestC.reasons) || cand.slice(1).map(x => conceptOf(x.reasons)).find(Boolean) || (positionSummary(fen).find(x => x.concept && x.concept !== 'calculation')?.concept) || 'calculation';

  // ---------- rendering helpers ----------
  const arrowsFor = list => list.map((x, i) => ({ from: x.uci.slice(0, 2), to: x.uci.slice(2, 4), color: x.color || 'engine', label: x.label, opacity: x.opacity ?? 1 }));
  const reset = () => { player = null; model.reset(fen); gv.show(model, { animate: false }); gv.board.setArrows([]); gv.board.setHighlights({}); const l = best; gv.setEval(l.cp != null ? l.cp * (turn === 'w' ? 1 : -1) : null, l.mate != null ? l.mate * (turn === 'w' ? 1 : -1) : null); };
  /** line player with narration (step through with ◀ ▶) */
  function linePlayer(startUci, line, intro) {
    const plies = narrate(fen, line.pv, 8);
    const list = el('div.narration', plies.map((p, i) => el('div.nply', { 'data-i': i, onclick: () => goTo(i + 1) }, el('span.nnum', p.color === 'w' ? `${p.num}.` : `${p.num}…`), el('b', figSan(p.san)), p.why ? el('span.muted', ' — ' + p.why) : '')));
    let idx = 0, timer = null;
    const goTo = i => {
      idx = Math.max(0, Math.min(plies.length, i)); model.reset(fen); for (let k = 0; k < idx; k++) model.play(plies[k].uci);
      gv.show(model); const last = plies[idx - 1]; if (last) { playMove(model.moves.at(-1), model.moves.at(-1).check); }
      gv.board.setArrows(idx < plies.length ? [{ from: plies[idx].uci.slice(0, 2), to: plies[idx].uci.slice(2, 4), color: idx === 0 ? 'best' : 'engine', opacity: 0.8 }] : []);
      list.querySelectorAll('.nply').forEach((n, k) => n.classList.toggle('on', k === idx - 1));
    };
    const auto = () => { clearInterval(timer); goTo(0); timer = setInterval(() => { if (closed || idx >= plies.length) return clearInterval(timer); goTo(idx + 1); }, 900); };
    player = { fwd: () => goTo(idx + 1), back: () => goTo(idx - 1) };
    goTo(0);
    return el('div.line-player', intro ? el('div.small.muted', intro) : '',
      el('div.row.small-gap', el('button.btn.small.primary', { onclick: auto }, '▶ Play line'), el('button.btn.small', { onclick: () => goTo(idx - 1) }, '◀'), el('button.btn.small', { onclick: () => goTo(idx + 1) }, '▶'), el('button.btn.small', { onclick: () => { clearInterval(timer); goTo(0); } }, '⟲ Reset')),
      list);
  }
  const candCard = (x, extra) => { const cls = CLASS[x.tier]; return el('div.cand', { style: { borderColor: cls.color } }, el('div.cand-top', el('span.micon', { style: { background: cls.color } }, cls.icon), el('b', figSan(x.san)), el('span.chip', x.label), el('span.ceval', evStr(fen, x.line))), x.reasons.length ? el('div.small', x.reasons.join(' · ')) : '', extra || ''); };

  // ---------- steps ----------
  steps.push({
    title: '1 · What is going on?', render: () => {
      reset();
      if (thr) gv.board.setArrows([{ from: thr.uci.slice(0, 2), to: thr.uci.slice(2, 4), color: 'red' }]);
      return [el('p', `${turn === 'w' ? 'White' : 'Black'} to move. Before choosing a move, a strong player first reads the position:`),
        el('ul.summary', positionSummary(fen).map(s => el('li', el('span.sicon', s.icon), s.text))),
        thr ? el('div.threat', '⚠️ Threat: if it were their move, the opponent would play ', el('b', figSan(thr.san)), ' — ' + thr.why + ' (red arrow).') : el('div.muted.small', '✓ The opponent has no immediate threat.'),
        el('div.muted.small', `Engine evaluation: ${evStr(fen, best)}`)];
    },
  });
  const guessable = [...cand].sort(() => Math.random() - 0.5);
  const letters = 'ABCD';
  steps.push({
    title: '2 · Your turn: which move is best?', render: () => {
      reset();
      gv.board.setArrows(guessable.map((x, i) => ({ from: x.uci.slice(0, 2), to: x.uci.slice(2, 4), color: ['blue', 'yellow', 'green', 'red'][i], label: letters[i], opacity: 0.85 })));
      const res = el('div');
      const btns = el('div.guess-grid', guessable.map((x, i) => el('button.btn.guess', { onclick: () => {
        const ok = x.uci === bestC.uci; sfx(ok ? 'correct' : 'wrong');
        btns.querySelectorAll('button').forEach(b => b.disabled = true);
        res.replaceChildren(el('div.pz-status.' + (ok ? 'good' : 'bad'), ok ? `✓ Correct — ${figSan(x.san)} is the best move!` : `✗ ${figSan(x.san)} isn't best. The ranking:`),
          ...[...cand].sort((a, b) => a.drop - b.drop).map(y => candCard(y)));
      } }, el('b', letters[i] + '  '), figSan(x.san.replace(/[+#]/g, '')))));
      return [el('p', 'Here are the main candidate moves (arrows on the board). Think about each one, then pick the move you would play.'), btns, res];
    },
  });
  steps.push({
    title: `3 · Why ${figSan(bestC.san)} is best`, render: () => {
      reset();
      return [candCard(bestC), el('p', el('b', 'The idea: '), bestC.reasons.join(', ').toLowerCase().replace(/^./, s => s.toUpperCase()) + '.'),
        linePlayer(bestC.uci, bestC.line, 'Step through the engine\'s main line. Each move is explained:')];
    },
  });
  for (const x of cand.slice(1)) {
    steps.push({
      title: `${steps.length + 1} · Why not ${figSan(x.san)}?`, render: () => {
        reset();
        const lost = (lineCp(bestC.line) - lineCp(x.line)) / 100;
        const verdict = x.drop < 2 ? `${figSan(x.san)} is almost as good — a fine alternative.` : x.drop < 10 ? `${figSan(x.san)} is a bit weaker (about ${Math.abs(lost).toFixed(1)} pawns).` : `${figSan(x.san)} is clearly worse${Math.abs(lost) < 50 ? ` — it costs about ${Math.abs(lost).toFixed(1)} pawns of advantage` : ''}.`;
        const after = new Chess(fen); after.move(sqOf(x.uci));
        const refute = x.line.pv[1] ? `After ${figSan(x.san)}, the opponent answers ${figSan(uciToSan(after.fen(), x.line.pv[1]))}.` : '';
        const diff = bestC.reasons.filter(r => !x.reasons.includes(r));
        return [candCard(x), el('p', verdict), refute ? el('p', refute) : '',
          diff.length ? el('div.why-card', el('b', `What ${figSan(bestC.san)} has that ${figSan(x.san)} doesn't: `), diff.join(' · ')) : '',
          linePlayer(x.uci, x.line, x.drop >= 5 ? 'Watch how the opponent punishes it:' : 'Here is how the game might continue:')];
      },
    });
  }
  steps.push({
    title: `${steps.length + 1} · Key idea: ${CONCEPTS[concept].label}`, render: () => {
      reset(); gv.board.setArrows([{ from: bestC.uci.slice(0, 2), to: bestC.uci.slice(2, 4), color: 'best' }]);
      const box = el('div.row');
      import('./data/lessons.js').then(m => {
        const re = CONCEPTS[concept].lesson; let hit = null;
        for (const co of m.COURSES) { for (const l of co.lessons) if (re.test(l.title)) { hit = [co, l]; break; } if (hit) break; }
        if (!hit) for (const co of m.COURSES) if (re.test(co.title)) { hit = [co, co.lessons[0]]; break; }
        if (hit) box.prepend(el('button.btn.primary', { onclick: () => { close(); go('learn', { course: hit[0].id, lesson: hit[1].id }); } }, `📚 Lesson: ${hit[1].title}`));
      }).catch(() => {});
      if (CONCEPTS[concept].theme) box.append(el('button.btn', { onclick: () => { close(); go('puzzles', { mode: 'theme', theme: CONCEPTS[concept].theme }); } }, `🧩 Practice ${CONCEPTS[concept].label.toLowerCase()} puzzles`));
      return [el('div.key-idea', el('div.big-icon', '💡'), el('h3', CONCEPTS[concept].label), el('p', CONCEPTS[concept].tip)),
        el('p', el('b', 'Remember: '), `${figSan(bestC.san)} works because it ${bestC.reasons[0] ? bestC.reasons[0].toLowerCase() : 'improves your position the most'}.`),
        el('div.muted.small', 'Want to go deeper? Study the lesson or solve puzzles with the same idea:'), box];
    },
  });

  const draw = () => {
    player = null; const s = steps[step];
    panel.replaceChildren(
      el('div.panel-head', el('div.row', el('h2.grow', '🎓 Explain' + (title ? ': ' + title : '')), el('button.icon-btn', { onclick: close, title: 'Close (Esc)' }, '✕')),
        el('div.step-dots', steps.map((_, i) => el('span' + (i === step ? '.on' : i < step ? '.past' : ''), { onclick: () => { step = i; draw(); }, style: { cursor: 'pointer' } })))),
      el('div.panel-scroll', el('h3', s.title), ...[s.render()].flat()),
      el('div.panel-foot', el('button.btn', { disabled: step === 0, onclick: () => { step--; draw(); } }, '⟵ Back'),
        step < steps.length - 1 ? el('button.btn.primary.grow', { onclick: () => { step++; draw(); } }, 'Next ⟶') : el('button.btn.primary.grow', { onclick: close }, '✓ Done')));
  };
  draw();
  return { close };
}

async function threatOf(fen) {
  const c = new Chess(fen); if (c.inCheck()) return null;
  const p = fen.split(' '); p[1] = p[1] === 'w' ? 'b' : 'w'; p[3] = '-'; const nf = p.join(' ');
  try { new Chess(nf); } catch { return null; }
  const [a, b] = [await engine('explain').analyse(nf, { depth: 10 }), await engine('explain').analyse(fen, { depth: 10 })];
  const l = a.lines[0], base = b.lines[0]; if (!l || !base) return null;
  if (!(lineCp(l) + lineCp(base) >= 150 || l.mate > 0)) return null;
  const t = new Chess(nf); const m = t.move(sqOf(l.pv[0]));
  const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
  return { uci: l.pv[0], san: m.san, why: l.mate > 0 ? `mate in ${l.mate}` : m.captured ? `winning your ${NAMES[m.captured]}` : 'a strong attack' };
}
