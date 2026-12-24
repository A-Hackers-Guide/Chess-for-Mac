// Lessons: interactive courses with explanations and exercises.
import { el, store, md, toast } from '../util.js';
import { GameView, GameModel } from '../gameview.js';
import { play as sfx, playMove } from '../sound.js';
import { logActivity } from '../history.js';
import { Chess } from '../vendor/chess.js';
import { engine } from '../engine.js';
import { explainMove, lineCp, uciToSan, evalText } from '../analysis.js';
import { figSan } from '../gameview.js';
import { openExplainer } from '../explainer.js';
import { mistakes } from '../history.js';
import { CONCEPTS, conceptOf, explainMove as explain2, lineCp as lc } from '../analysis.js';
import { go } from '../app.js';
import { GLOSSARY } from '../data/glossary.js';

let COURSES = null;
async function loadCourses() { if (COURSES) return COURSES; try { COURSES = (await import('../data/lessons.js')).COURSES; } catch { COURSES = []; }
  try { COURSES = [...COURSES, ...await (await import('../data/gencourses.js')).generatedCourses()]; } catch (e) { console.warn('generated courses', e); } return COURSES; }
const done = () => store.get('lessonsDone', {});

export default {
  id: 'learn', title: 'Learn', icon: '🎓',
  async mount(main, params = {}) {
    const S = this.s = {};
    const layout = el('div.view.split'); main.append(layout);
    S.gv = new GameView(layout, { getDests: () => S.exercise && S.active ? S.model.dests() : null, onMove: (f, t, p) => this.move(f + t + (p || '')) });
    S.gv.showEval(false); S.gv.setPlayers({ name: 'White' }, { name: 'Black' });
    S.panel = el('div.panel'); layout.append(S.panel);
    await loadCourses();
    const co = params.course && COURSES.find(c => c.id === params.course);
    if (co && params.lesson && co.lessons.find(l => l.id === params.lesson)) this.lesson(co, co.lessons.find(l => l.id === params.lesson)); else if (co) this.course(co); else this.home();
  },
  unmount() { this.s.dead = true; this.s.gv.destroy(); },

  home() {
    const S = this.s; S.exercise = null; S.model = new GameModel(); S.gv.show(S.model, { animate: false }); S.gv.board.setArrows([]); S.gv.board.setHighlights({});
    const d = done();
    const total = COURSES.reduce((a, c) => a + c.lessons.length, 0), finished = COURSES.reduce((a, c) => a + c.lessons.filter(l => d[c.id + '/' + l.id]).length, 0);
    S.panel.replaceChildren(el('div.panel-head', el('h2', '🎓 Lessons'), el('div.muted', `${finished} / ${total} lessons complete`), el('div.progress', el('div.progress-fill', { style: { width: (total ? finished / total * 100 : 0) + '%' } }))),
      el('div.panel-scroll', this.recommend(), el('div.row', el('button.btn.grow', { onclick: () => this.quiz() }, '🤔 Which move is better? (quiz)'), el('button.btn', { onclick: () => this.glossary() }, '📖 Glossary')), el('h4', 'Courses'), COURSES.length ? [...COURSES.filter(c => !c.generated), COURSES.some(c => c.generated) ? el('h3', `📚 Libraries · ${COURSES.filter(c => c.generated).reduce((a, c) => a + c.lessons.length, 0)} more lessons`) : '', ...COURSES.filter(c => c.generated)].map(c => { if (!c.lessons) return c;
        const n = c.lessons.filter(l => d[c.id + '/' + l.id]).length;
        return el('div.course-card', { onclick: () => this.course(c) }, el('div.course-icon', c.icon), el('div.grow', el('b', c.title), el('div.muted.small', `${c.level} · ${c.lessons.length} lessons`), el('div.small', c.blurb || '')),
          el('div.course-prog', n === c.lessons.length ? '✅' : `${n}/${c.lessons.length}`));
      }) : el('div.muted.pad', 'Lessons are being prepared.')));
  },
  recommend() {
    const counts = {};
    for (const m of mistakes().slice(0, 150)) { try { const k = conceptOf(explain2(m.fen, m.best[0], { pv: m.best, cp: null, mate: null }, null)); if (k) counts[k] = (counts[k] || 0) + 1; } catch {} }
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 2);
    if (!top.length) return el('div.card.rec', el('b', '🎯 Recommended for you'), el('div.muted.small', 'Play or review a few games — I\'ll find your weak spots and suggest what to study.'));
    const find = k => { const re = CONCEPTS[k].lesson; for (const co of COURSES) for (const l of co.lessons) if (re.test(l.title)) return [co, l]; for (const co of COURSES) if (re.test(co.title)) return [co, co.lessons[0]]; return null; };
    return el('div.card.rec', el('b', '🎯 Recommended for you'), el('div.muted.small', 'Based on the moves you missed in your games:'),
      ...top.map(([k, n]) => { const hit = find(k); return el('div.rec-row', el('div.grow', el('b', CONCEPTS[k].label), el('span.muted', ` — missed ${n}×`), el('div.small.muted', CONCEPTS[k].tip)),
        hit ? el('button.btn.small.primary', { onclick: () => this.lesson(hit[0], hit[1]) }, 'Lesson') : '', CONCEPTS[k].theme ? el('button.btn.small', { onclick: () => go('puzzles', { mode: 'theme', theme: CONCEPTS[k].theme }) }, 'Puzzles') : ''); }));
  },
  glossary() {
    const S = this.s; const q = el('input', { placeholder: 'Search terms…', oninput: () => draw() }); const list = el('div');
    const draw = () => list.replaceChildren(...GLOSSARY.filter(([t, d]) => (t + d).toLowerCase().includes(q.value.toLowerCase())).map(([t, d]) => el('div.gloss', el('b', t), el('div.small', d))));
    S.panel.replaceChildren(el('div.panel-head', el('button.link', { onclick: () => this.home() }, '⟵ Lessons'), el('h2', '📖 Glossary')), el('div.panel-scroll', q, list)); draw();
  },
  /** "Which move is better?" — two candidate moves, pick one, then see why */
  async quiz() {
    const S = this.s; S.exercise = null;
    let PZ = []; try { PZ = (await import('../data/puzzles.js')).PUZZLES; } catch {}
    if (!PZ.length) return toast('Puzzles are not available yet');
    S.quizScore = S.quizScore || { right: 0, total: 0 };
    const p = PZ[Math.floor(Math.random() * PZ.length)];
    const m = new GameModel(p.fen); m.play(p.moves[0]); const fen = m.fen; const best = p.moves[1];
    S.model = m; S.gv.setOrientation(fen.split(' ')[1] === 'w' ? 'white' : 'black'); S.gv.show(m, { animate: false }); S.gv.board.setHighlights({});
    S.panel.replaceChildren(el('div.panel-head', el('button.link', { onclick: () => this.home() }, '⟵ Lessons'), el('h2', '🤔 Which move is better?'), el('div.muted.qscore', `Score ${S.quizScore.right} / ${S.quizScore.total}`)), el('div.panel-scroll', el('div.muted.pad', 'Finding two good-looking moves…')));
    const r = await engine('coach').analyse(fen, { depth: 10, multipv: 6 }); if (S.dead) return;
    const alts = r.lines.filter(l => l.pv[0] !== best && lc(r.lines[0]) - lc(l) >= 120);
    const alt = alts[Math.floor(Math.random() * Math.min(3, alts.length))]?.pv[0] || r.lines.find(l => l.pv[0] !== best)?.pv[0];
    if (!alt) return this.quiz();
    const opts = Math.random() < 0.5 ? [best, alt] : [alt, best];
    S.gv.board.setArrows(opts.map((u, i) => ({ from: u.slice(0, 2), to: u.slice(2, 4), color: i ? 'yellow' : 'blue', label: 'AB'[i] })));
    const res = el('div');
    const pickBtn = (u, i) => el('button.btn.guess', { onclick: e => {
      const ok = u === best; S.quizScore.total++; if (ok) S.quizScore.right++; S.panel.querySelector('.qscore').textContent = `Score ${S.quizScore.right} / ${S.quizScore.total}`; sfx(ok ? 'correct' : 'wrong');
      e.target.closest('.guess-grid').querySelectorAll('button').forEach(b => b.disabled = true);
      const bl = r.lines.find(l => l.pv[0] === best) || { pv: [best], cp: null, mate: null }; const al = r.lines.find(l => l.pv[0] === alt);
      res.replaceChildren(el('div.pz-status.' + (ok ? 'good' : 'bad'), ok ? '✓ Right!' : `✗ The better move was ${figSan(uciToSan(fen, best))}.`),
        el('div.why-card', el('b', figSan(uciToSan(fen, best)) + ': '), explainMove(fen, best, bl, r.lines[0]).join(' · ')),
        el('div.why-card.bad-card', el('b', figSan(uciToSan(fen, alt)) + ': '), explainMove(fen, alt, al, r.lines[0]).join(' · ')),
        el('div.row', el('button.btn.explain-btn', { onclick: () => openExplainer({ fen, played: alt, title: 'quiz', orientation: S.gv.orientation }) }, '🎓 Full explanation'), el('button.btn.primary', { onclick: () => this.quiz() }, 'Next ⟶')));
      S.gv.board.setArrows([{ from: best.slice(0, 2), to: best.slice(2, 4), color: 'best' }]);
    } }, el('b', 'AB'[i] + '  '), figSan(uciToSan(fen, u).replace(/[+#]/g, '')));
    S.panel.querySelector('.panel-scroll').replaceChildren(el('p', `${fen.split(' ')[1] === 'w' ? 'White' : 'Black'} to move. Two moves are shown on the board — which one is better?`), el('div.guess-grid', opts.map(pickBtn)), res);
  },
  course(c) {
    const S = this.s; if (!c) return this.home(); S.courseObj = c; const d = done();
    S.panel.replaceChildren(el('div.panel-head', el('button.link', { onclick: () => this.home() }, '⟵ All courses'), el('h2', c.icon + ' ' + c.title), el('div.muted', c.blurb || '')),
      el('div.panel-scroll', c.lessons.map((l, i) => el('div.lesson-row' + (d[c.id + '/' + l.id] ? '.done' : ''), { onclick: () => this.lesson(c, l) },
        el('span.lnum', d[c.id + '/' + l.id] ? '✓' : i + 1), el('span.grow', l.title), el('span.muted.small', l.steps ? `${l.steps.length} steps` : l.generated ? 'practice' : '')))));
  },
  async lesson(c, l, step = 0) {
    const S = this.s;
    if (!l.steps && l.load) { S.panel.replaceChildren(el('div.pad.muted', 'Preparing lesson…')); await l.load(); if (S.dead) return; if (!l.steps?.length) return toast('No positions for this lesson yet', 'bad'); }
    S.c = c; S.l = l; S.step = step; this.show();
  },
  show() {
    const S = this.s; const st = S.l.steps[S.step]; const last = S.step === S.l.steps.length - 1;
    S.exercise = st.type === 'exercise' ? st : null; S.active = false; S.ply = 0; S.wrongs = 0;
    const fen = st.fen || (S.prevFen) || new Chess().fen(); S.prevFen = fen;
    S.model = new GameModel(fen);
    S.gv.setOrientation(S.l.orient || (fen.split(' ')[1] === 'b' && S.exercise ? 'black' : (S.exercise ? 'white' : S.gv.orientation)));
    S.gv.show(S.model, { animate: false });
    S.gv.board.setArrows((st.arrows || []).map(([f, t, c]) => ({ from: f, to: t, color: c || 'green' })));
    S.gv.board.setHighlights(Object.fromEntries((st.highlights || []).map(q => [q, 'hint'])));
    S.feedback = el('div.lesson-feedback');
    const dots = el('div.step-dots', S.l.steps.map((_, i) => el('span' + (i === S.step ? '.on' : i < S.step ? '.past' : ''))));
    S.panel.replaceChildren(el('div.panel-head', el('button.link', { onclick: () => this.course(S.c) }, '⟵ ' + S.c.title), el('h2', S.l.title), dots),
      el('div.panel-scroll',
        st.title ? el('h3', st.title) : '',
        el('div.lesson-text', { html: md(st.type === 'exercise' ? st.prompt : st.md) }),
        S.exercise ? el('div.ex-turn.turn-' + fen.split(' ')[1], `${fen.split(' ')[1] === 'w' ? 'White' : 'Black'} to move`) : '',
        S.feedback),
      el('div.panel-foot.actions',
        el('button.btn', { disabled: S.step === 0, onclick: () => { S.step--; this.show(); } }, '⟵ Back'),
        S.exercise ? el('button.btn', { onclick: () => this.hint() }, '💡 Hint') : '',
        S.exercise ? el('button.btn', { onclick: () => this.solve() }, '👁 Show') : '',
        S.nextBtn = el('button.btn.primary', { disabled: !!S.exercise, onclick: () => last ? this.finish() : (S.step++, this.show()) }, last ? 'Finish ✓' : 'Next ⟶')));
    if (S.exercise) S.active = true;
  },
  move(uci) {
    const S = this.s; const ex = S.exercise; if (!ex || !S.active) return;
    const want = ex.solution[S.ply];
    const fenBefore = S.model.fen;
    const m = S.model.play(uci); if (!m) return;
    playMove(m, m.check); S.gv.show(S.model);
    const ok = uci === want || uci.slice(0, 4) === want.slice(0, 4) && !want[4] || (m.mate && S.ply === ex.solution.length - 1);
    if (!ok) {
      sfx('wrong'); S.wrongs++; S.active = false;
      const why = el('div.why.muted', 'Checking why…');
      S.feedback.replaceChildren(el('div.bad', '✗ ' + figSan(m.san) + ' is not the best move. ' + (S.wrongs >= 2 && ex.hint ? 'Hint: ' + ex.hint : 'Try again.')), why);
      this.whyNot(fenBefore, uci, why);
      setTimeout(() => { if (S.dead) return; S.model.undo(); S.gv.show(S.model); S.active = true; }, 650); return;
    }
    S.ply++;
    const why = el('div.why');
    this.whyBest(fenBefore, uci, why);
    if (S.ply >= ex.solution.length) {
      sfx('correct'); S.active = false;
      S.feedback.replaceChildren(el('div.good', '✓ Correct! ', el('span', { html: md(ex.explain || '') })), why);
      S.nextBtn.disabled = false; return;
    }
    S.active = false; S.feedback.replaceChildren(el('div.good', '✓ Good — keep going'), why);
    setTimeout(() => { if (S.dead) return; const r = S.model.play(ex.solution[S.ply]); S.ply++; playMove(r, r?.check); S.gv.show(S.model); S.active = true; }, 500);
  },
  /** explain in plain words why the played (correct) move is best */
  async whyBest(fen, uci, box) {
    const r = await engine('coach').analyse(fen, { depth: 14, multipv: 2 });
    if (this.s.dead || !r.lines.length) return;
    const mine = r.lines.find(l => l.pv[0] === uci) || (await engine('coach').analyse(fen, { depth: 14, searchmoves: [uci] })).lines[0];
    const reasons = explainMove(fen, uci, mine, r.lines[0]);
    const t = fen.split(' ')[1] === 'w' ? 1 : -1;
    const second = r.lines.find(l => l.pv[0] !== uci);
    box.replaceChildren(el('div.why-card', el('button.btn.small.explain-btn', { style: { float: 'right' }, onclick: () => openExplainer({ fen, played: uci, title: uciToSan(fen, uci), orientation: this.s.gv.orientation }) }, '🎓 Compare moves'), el('b', `Why ${figSan(uciToSan(fen, uci))} is best: `), reasons.join(' · ').replace(/([^!.])$/, '$1.'),
      el('div.muted.small', `Engine: ${evalText(mine?.cp != null ? mine.cp * t : null, mine?.mate != null ? mine.mate * t : null)}` + (second ? ` · next best ${figSan(uciToSan(fen, second.pv[0]))} is ${evalText(second.cp != null ? second.cp * t : null, second.mate != null ? second.mate * t : null)}` : ''))));
  },
  /** explain what goes wrong with a wrong move, without revealing the answer */
  async whyNot(fen, uci, box) {
    const b = await engine('coach').analyse(fen, { depth: 12 });
    const w = await engine('coach').analyse(fen, { depth: 12, searchmoves: [uci] });
    if (this.s.dead || !w.lines.length || !b.lines.length) return box.replaceChildren();
    const reasons = explainMove(fen, uci, w.lines[0], b.lines[0]);
    const loss = lineCp(b.lines[0]) - lineCp(w.lines[0]);
    box.replaceChildren(el('div.why-card.bad-card', el('b', `Why not ${figSan(uciToSan(fen, uci))}? `), reasons.join(' · ').replace(/([^!.])$/, '$1.'),
      loss > 30 && loss < 5000 ? el('div.muted.small', `It's about ${(loss / 100).toFixed(1)} pawns worse than the best move.`) : ''));
  },
  hint() { const S = this.s; const ex = S.exercise; const u = ex.solution[S.ply]; S.gv.board.setHighlights({ [u.slice(0, 2)]: 'hint' }); if (ex.hint) S.feedback.replaceChildren(el('div.muted', '💡 ' + ex.hint)); },
  async solve() {
    const S = this.s; const ex = S.exercise; S.active = false;
    while (S.ply < ex.solution.length && !S.dead) { const m = S.model.play(ex.solution[S.ply++]); playMove(m, m?.check); S.gv.show(S.model); if (m) S.gv.board.setArrows([{ from: m.from, to: m.to, color: 'best' }]); await new Promise(r => setTimeout(r, 650)); }
    S.feedback.replaceChildren(el('div', { html: md(ex.explain || '') })); S.nextBtn.disabled = false;
  },
  finish() {
    const S = this.s; store.update('lessonsDone', {}, d => { d[S.c.id + '/' + S.l.id] = Date.now(); }); logActivity('lessons'); sfx('win');
    toast('Lesson complete! 🎓', 'good');
    const i = S.c.lessons.indexOf(S.l); if (i < S.c.lessons.length - 1) this.lesson(S.c, S.c.lessons[i + 1]); else this.course(S.c);
  },
};
