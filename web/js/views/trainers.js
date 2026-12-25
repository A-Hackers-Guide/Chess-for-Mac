// 🎯 Trainers: Vision (find / name squares against the clock) and Guess the Move (classic games).
import { el, store, toast } from '../util.js';
import { Board } from '../board.js';
import { GameView, GameModel, MoveList } from '../gameview.js';
import { Chess } from '../vendor/chess.js';
import { engine } from '../engine.js';
import { lineCp } from '../analysis.js';
import { play as sfx } from '../sound.js';
import { confetti, resultBanner } from '../fx.js';
import { CLASSICS } from '../data/classics.js';
import { unlock } from '../achievements.js';
import { MATES, variants } from '../data/mates.js';

const FILES = 'abcdefgh';
const randSq = () => FILES[Math.floor(Math.random() * 8)] + (1 + Math.floor(Math.random() * 8));

const sqXY = q => [FILES.indexOf(q[0]), +q[1] - 1], xySq = (x, y) => FILES[x] + (y + 1);
function knightMoves(q) { const [x, y] = sqXY(q); return [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]].map(([dx, dy]) => [x + dx, y + dy]).filter(([a, b]) => a >= 0 && a < 8 && b >= 0 && b < 8).map(([a, b]) => xySq(a, b)); }
function knightRoute(a, b) { const prev = { [a]: null }; const q = [a]; while (q.length) { const c = q.shift(); if (c === b) break; for (const n of knightMoves(c)) if (!(n in prev)) { prev[n] = c; q.push(n); } } const r = []; for (let c = b; c; c = prev[c]) r.unshift(c); return r; }
const knightDist = (a, b) => knightRoute(a, b).length - 1;
function fenWith(kn) { const rows = []; for (let r = 8; r >= 1; r--) { let row = '', e = 0; for (const f of FILES) { if (f + r === kn) { if (e) row += e; e = 0; row += 'N'; } else e++; } if (e) row += e; rows.push(row); } return rows.join('/') + ' w - - 0 1'; }

export default {
  id: 'trainers', title: 'Trainers', icon: '🎯',
  async mount(main, params = {}) {
    const S = this.s = { main };
    this.layout = el('div.view.split'); main.append(this.layout);
    this.stage = el('div.stage'); this.panel = el('div.panel'); this.layout.append(this.stage, this.panel);
    if (params.mode === 'mates') this.matesHome(); else if (params.mode === 'guess') this.guessHome(); else if (params.mode === 'vision') this.visionHome(); else this.home();
  },
  unmount() { this.stop(); },
  stop() { const S = this.s; clearInterval(S.timer); S.timer = null; S.board?.destroy(); S.board = null; if (S.gv) { S.gv.destroy(); S.gv.root.remove(); } S.gv = null; S.dead = true; engine('analysis').stop?.(); },
  reset() { this.stop(); this.s.dead = false; this.stage.replaceChildren(); this.stage.style.display = ''; },

  home() {
    this.reset();
    const v = store.get('vision', {}), g = store.get('guess', {});
    this.stage.append(el('div.trainer-hero', el('div.trainer-big', '🎯'), el('div.muted', 'Quick drills that build board sight and intuition.')));
    this.panel.replaceChildren(el('div.panel-head', el('h2', '🎯 Trainers')),
      el('div.panel-scroll',
        el('div.op-row', { onclick: () => this.visionHome() }, el('span.big-ic', '👁'), el('div.grow', el('b', 'Vision'), el('div.muted.small', `Find squares in 30 seconds · best ${v.bestFind || 0} (white) · ${v.bestFindB || 0} (black)`)), '›'),
        el('div.op-row', { onclick: () => this.matesHome() }, el('span.big-ic', '♚'), el('div.grow', el('b', 'Checkmate Patterns'), el('div.muted.small', `Learn ${MATES.length} classic mates, then find them yourself · ${Object.values(store.get('mates', {})).filter(n => n >= 5).length}/${MATES.length} mastered`)), '›'),
        el('div.op-row', { onclick: () => this.knightStart() }, el('span.big-ic', '♞'), el('div.grow', el('b', 'Knight Moves'), el('div.muted.small', `Route the knight to the ⭐ in the fewest moves · best ${store.get('knightBest', 0)} pts`)), '›'),
        el('div.op-row', { onclick: () => this.guessHome() }, el('span.big-ic', '🔮'), el('div.grow', el('b', 'Guess the Move'), el('div.muted.small', `Play through ${CLASSICS.length} classic games and guess each move · ${Object.keys(g).length} played`)), '›')));
  },

  // ───────── Vision ─────────
  visionHome() {
    this.reset(); const S = this.s; const v = store.get('vision', {});
    S.vOpts = S.vOpts || { side: 'white', mode: 'find', coords: false };
    const host = el('div.vision-host'); this.stage.append(host);
    S.board = new Board(host, { orientation: S.vOpts.side, onSquareClick: sq => this.visionClick(sq) });
    S.board.setFen('8/8/8/8/8/8/8/8 w - - 0 1', { animate: false });
    const seg = (key, opts) => el('div.seg', opts.map(([val, label]) => el('button' + (S.vOpts[key] === val ? '.on' : ''), { onclick: () => { S.vOpts[key] = val; this.visionHome(); } }, label)));
    this.panel.replaceChildren(el('div.panel-head', el('button.link', { onclick: () => this.home() }, '⟵ Trainers'), el('h2', '👁 Vision')),
      el('div.panel-scroll',
        el('p.muted', 'A square name appears — tap it on the board as fast as you can. 30 seconds. Knowing squares instantly makes reading moves, notation and lessons much easier.'),
        el('div.field', el('label', 'Mode'), seg('mode', [['find', 'Find the square'], ['name', 'Name the square']])),
        el('div.field', el('label', 'Board side'), seg('side', [['white', '♔ White'], ['black', '♚ Black']])),
        el('div.field', el('label', 'Help'), seg('coords', [[false, 'No coordinates'], [true, 'Show coordinates']])),
        el('div.muted', `Best: ${v.bestFind || 0} (white) · ${v.bestFindB || 0} (black) · ${v.bestName || 0} (naming)`)),
      el('div.panel-foot', el('button.btn.primary.big', { onclick: () => this.visionStart() }, '▶ Start')));
    host.classList.toggle('no-coords', !S.vOpts.coords);
  },
  visionStart() {
    const S = this.s; Object.assign(S, { score: 0, miss: 0, left: 30, target: null });
    S.target = randSq();
    S.prompt = el('div.vision-prompt'); S.clock = el('div.vision-clock', '30');
    const host = this.stage.querySelector('.vision-host'); host.append(S.prompt);
    if (S.vOpts.mode === 'name') {
      S.answers = el('div.vision-answers');
      this.panel.replaceChildren(el('div.panel-head', el('h2', 'Which square is lit?'), S.clock), el('div.panel-scroll', S.answers, el('div.muted', 'Tap the right name.')));
    } else this.panel.replaceChildren(el('div.panel-head', el('h2', 'Tap the square'), S.clock), el('div.panel-scroll', el('div.muted', 'Find each square shown on the board.')));
    this.visionNext(true);
    S.timer = setInterval(() => { S.left--; S.clock.textContent = S.left; if (S.left <= 0) this.visionEnd(); }, 1000);
  },
  visionNext(first) {
    const S = this.s; let t; do t = randSq(); while (t === S.target && !first); S.target = t;
    if (S.vOpts.mode === 'name') {
      S.prompt.textContent = ''; S.board.setHighlights({ [t]: 'hint' });
      const opts = new Set([t]); while (opts.size < 4) opts.add(randSq());
      S.answers.replaceChildren(...[...opts].sort(() => Math.random() - .5).map(o => el('button.btn.big', { onclick: () => this.visionAnswer(o) }, o)));
    } else { S.prompt.textContent = t; S.prompt.classList.remove('fx-pop'); void S.prompt.offsetWidth; S.prompt.classList.add('fx-pop'); }
  },
  visionClick(sq) { const S = this.s; if (!S.timer || S.vOpts.mode !== 'find') return; this.visionAnswer(sq); },
  visionAnswer(sq) {
    const S = this.s; if (!S.timer) return;
    if (sq === S.target) { S.score++; sfx('move'); S.board.setHighlights({ [sq]: 'good' }); }
    else { S.miss++; sfx('illegal'); S.board.setHighlights({ [sq]: 'bad', [S.target]: 'good' }); }
    setTimeout(() => S.board && S.board.setHighlights({}), 250);
    this.visionNext();
  },
  visionEnd() {
    const S = this.s; clearInterval(S.timer); S.timer = null;
    const v = store.get('vision', {}); const k = S.vOpts.mode === 'name' ? 'bestName' : S.vOpts.side === 'white' ? 'bestFind' : 'bestFindB';
    const best = S.score > (v[k] || 0); if (best) { v[k] = S.score; store.set('vision', v); }
    if (best && S.score > 5) { confetti(80); resultBanner(`New best: ${S.score}!`, true); } else resultBanner(`${S.score} squares`, S.score >= 15);
    if (S.score >= 20) unlock('vision20'); if (S.score >= 10) unlock('vision10');
    S.prompt.textContent = '';
    this.panel.replaceChildren(el('div.panel-head', el('h2', `⏱ ${S.score} correct`)),
      el('div.panel-scroll', el('p', `${S.miss} misses · ${Math.round(S.score / Math.max(1, S.score + S.miss) * 100)}% accuracy`), el('p.muted', best ? '🏆 Personal best!' : `Best: ${v[k] || 0}`),
        el('p.muted', S.score < 10 ? 'Tip: learn the long diagonals and the d/e files first — they anchor everything.' : S.score < 20 ? 'Nice! Try it from Black\'s side too.' : 'Excellent board sight!')),
      el('div.panel-foot.actions', el('button.btn.primary', { onclick: () => this.visionStart() }, '↻ Again'), el('button.btn', { onclick: () => this.visionHome() }, 'Options')));
  },

  // ───────── Knight Moves ─────────
  knightStart() {
    this.reset(); const S = this.s; Object.assign(S, { kRound: 0, kPts: 0, kTotal: 10 });
    const host = el('div.vision-host'); this.stage.append(host);
    S.board = new Board(host, { orientation: 'white', getDests: () => S.kn && new Map([[S.kn, knightMoves(S.kn)]]), onMove: (f, t) => this.knightMove(t), onSquareClick: sq => { if (S.kn && knightMoves(S.kn).includes(sq)) this.knightMove(sq); } });
    S.kInfo = el('div.pz-status'); S.kScore = el('b');
    this.panel.replaceChildren(el('div.panel-head', el('button.link', { onclick: () => this.home() }, '⟵ Trainers'), el('h2', '♞ Knight Moves'), S.kScore),
      el('div.panel-scroll', el('p.muted', 'Tap or drag the knight. Reach the ⭐ in the fewest moves possible — the knight is the trickiest piece to see.'), S.kInfo),
      el('div.panel-foot.actions', el('button.btn', { onclick: () => this.knightShow() }, '👀 Show a route'), el('button.btn', { onclick: () => this.knightStart() }, '↻ Restart')));
    this.knightNext();
  },
  knightNext() {
    const S = this.s; if (S.kRound >= S.kTotal) return this.knightEnd();
    S.kRound++; let a, b; do { a = randSq(); b = randSq(); } while (a === b || knightDist(a, b) < 2);
    S.kn = a; S.kGoal = b; S.kMoves = 0; S.kMin = knightDist(a, b); S.kPath = [a];
    this.knightDraw(); S.kScore.textContent = `${S.kPts} pts`;
    S.kInfo.textContent = `Route ${S.kRound}/${S.kTotal}: ${a} → ${b}. Best possible: ${S.kMin} moves.`;
  },
  knightDraw(route) {
    const S = this.s; const fen = fenWith(S.kn);
    S.board.setFen(fen, { animate: true });
    S.board.setHighlights({ [S.kGoal]: 'hint', ...Object.fromEntries(S.kPath.slice(0, -1).map(q => [q, 'move'])) });
    S.board.setMarks({ [S.kGoal]: { icon: '⭐', color: '#e6a817' } });
    S.board.setArrows(route ? route.slice(1).map((q, i) => ({ from: route[i], to: q, color: '#2f6fd6cc' })) : []);
  },
  knightMove(to) {
    const S = this.s; if (!S.kn || !knightMoves(S.kn).includes(to)) return;
    S.kn = to; S.kMoves++; S.kPath.push(to); sfx('move');
    if (to === S.kGoal) {
      const extra = S.kMoves - S.kMin; const pts = extra <= 0 ? 3 : extra <= 2 ? 1 : 0; S.kPts += pts;
      sfx(pts === 3 ? 'correct' : 'move'); toast(pts === 3 ? '⭐ Perfect route! +3' : `Reached in ${S.kMoves} (best ${S.kMin}) +${pts}`, pts === 3 ? 'good' : '');
      const n = (store.get('knightDone', 0) || 0) + 1; store.set('knightDone', n); if (n >= 10) unlock('knight');
      this.knightDraw(); S.kn = null; return setTimeout(() => !S.dead && this.knightNext(), 700);
    }
    this.knightDraw();
    S.kInfo.textContent = `${S.kMoves} move${S.kMoves > 1 ? 's' : ''} so far · ${knightDist(to, S.kGoal)} more needed from here`;
  },
  knightShow() { const S = this.s; if (!S.kn) return; S.kMoves += 2; this.knightDraw(knightRoute(S.kn, S.kGoal)); S.kInfo.textContent = 'Here is one shortest route (costs 2 moves of score).'; },
  knightEnd() {
    const S = this.s; const best = store.get('knightBest', 0); if (S.kPts > best) store.set('knightBest', S.kPts);
    resultBanner(`${S.kPts} / ${S.kTotal * 3}`, S.kPts >= 20); if (S.kPts >= 24) confetti(70);
    S.kInfo.textContent = `Finished! ${S.kPts} of ${S.kTotal * 3} points.${S.kPts > best ? ' 🏆 New best!' : ''}`;
  },

  // ───────── Checkmate Patterns ─────────
  matesHome() {
    this.reset(); const S = this.s; const done = store.get('mates', {});
    this.stage.append(el('div.trainer-hero', el('div.trainer-big', '♚'), el('div.muted', 'Every mate has a shape. Learn the shapes and you will spot them in your games.')));
    this.panel.replaceChildren(el('div.panel-head', el('button.link', { onclick: () => this.home() }, '⟵ Trainers'), el('h2', '♚ Checkmate Patterns')),
      el('div.panel-scroll', el('p.muted', 'Pick a pattern. Read the idea, then find the mate in one move — 5 positions each. Get all 5 right in a row to master it.'),
        ...MATES.map(m => { const n = done[m.id] || 0; return el('div.op-row', { onclick: () => this.mateStart(m) }, el('span.big-ic', m.icon), el('div.grow', el('b', m.name), el('div.muted.small', n >= 5 ? '⭐ Mastered' : n ? `Best streak ${n}/5` : 'New')), n >= 5 ? '⭐' : '›'); }),
        el('div.op-row', { onclick: () => this.mateStart(null) }, el('span.big-ic', '🎲'), el('div.grow', el('b', 'Mixed review'), el('div.muted.small', 'All patterns shuffled — no names given')), '›')));
  },
  mateStart(m) {
    this.reset(); const S = this.s;
    const pool = (m ? [m] : MATES).flatMap(p => p.fens.flatMap(f => variants(f).map(v => ({ p, fen: v })))).sort(() => Math.random() - 0.5);
    Object.assign(S, { mPat: m, mPool: pool, mIdx: 0, mRight: 0, mStreak: 0, mTotal: 5 });
    const host = el('div.vision-host'); this.stage.append(host);
    S.board = new Board(host, { orientation: 'white', getDests: () => S.mDests, onMove: (f, t, pr) => this.mateMove(f, t, pr) });
    S.kInfo = el('div.pz-status'); S.kScore = el('b'); S.mTip = el('div.mate-tip');
    this.panel.replaceChildren(el('div.panel-head', el('button.link', { onclick: () => this.matesHome() }, '⟵ Patterns'), el('h2', m ? m.icon + ' ' + m.name : '🎲 Mixed review'), S.kScore),
      el('div.panel-scroll', S.kInfo, S.mTip),
      el('div.panel-foot.actions', el('button.btn', { onclick: () => this.mateHint() }, '💡 Hint'), el('button.btn', { onclick: () => this.mateShow() }, '👀 Show')));
    this.mateNext();
  },
  mateNext() {
    const S = this.s; if (S.mIdx >= S.mTotal) return this.mateEnd();
    const q = S.mPool[S.mIdx % S.mPool.length]; S.mIdx++; S.mQ = q; S.mMiss = 0; S.mHelped = false;
    S.chess = new Chess(q.fen); const side = S.chess.turn() === 'w' ? 'white' : 'black';
    S.mDests = new Map(); for (const mv of S.chess.moves({ verbose: true })) { if (!S.mDests.has(mv.from)) S.mDests.set(mv.from, []); S.mDests.get(mv.from).push(mv.to); }
    S.mMates = S.chess.moves({ verbose: true }).filter(mv => { const c = new Chess(q.fen); c.move(mv); return c.isCheckmate(); });
    S.board.flip(side); S.board.setFen(q.fen, { animate: false }); S.board.setArrows([]); S.board.setHighlights({});
    S.kInfo.className = 'pz-status turn-' + side[0]; S.kInfo.textContent = `${S.mIdx}/${S.mTotal} · ${side === 'white' ? 'White' : 'Black'} to move — mate in 1`;
    S.kScore.textContent = `${S.mRight}/${S.mIdx - 1}`;
    S.mTip.replaceChildren(...(S.mPat ? [el('b', S.mPat.name), el('p', S.mPat.tip)] : [el('p.muted', 'Which pattern is it? The name appears after you solve it.')]));
  },
  mateMove(from, to, promotion) {
    const S = this.s; if (!S.mQ || S.mSolved) return;
    const c = new Chess(S.mQ.fen); let mv; try { mv = c.move({ from, to, promotion: promotion || 'q' }); } catch { return; }
    S.board.setFen(c.fen(), { lastMove: [from, to] });
    if (c.isCheckmate()) {
      S.mSolved = true; const clean = !S.mMiss && !S.mHelped; if (clean) { S.mRight++; S.mStreak++; } else S.mStreak = 0;
      sfx('correct'); S.kInfo.className = 'pz-status good'; S.kInfo.textContent = `✔ ${mv.san} — checkmate!`;
      if (!S.mPat) S.mTip.replaceChildren(el('b', S.mQ.p.icon + ' ' + S.mQ.p.name), el('p', S.mQ.p.tip));
      return setTimeout(() => { if (S.dead) return; S.mSolved = false; this.mateNext(); }, 1300);
    }
    S.mMiss++; S.mStreak = 0; sfx('wrong');
    S.kInfo.className = 'pz-status bad'; S.kInfo.textContent = c.isCheck() ? `${mv.san} is check, but the king can escape. Try again!` : `${mv.san} is not checkmate. Look for a check first!`;
    setTimeout(() => { if (!S.dead && !S.mSolved) S.board.setFen(S.mQ.fen, { animate: true }); }, 700);
  },
  mateHint() { const S = this.s; if (!S.mMates?.length) return; S.mHelped = true; S.board.setHighlights({ [S.mMates[0].from]: 'hint' }); S.kInfo.textContent = 'Move the highlighted piece.'; },
  mateShow() { const S = this.s; if (!S.mMates?.length) return; S.mHelped = true; const m = S.mMates[0]; S.board.setArrows([{ from: m.from, to: m.to, color: '#2f9e44cc' }]); S.kInfo.textContent = `The mate is ${m.san} — now play it.`; },
  mateEnd() {
    const S = this.s; S.mQ = null; S.kScore.textContent = `${S.mRight}/${S.mTotal}`;
    const all = store.get('mates', {}); if (S.mPat && S.mRight > (all[S.mPat.id] || 0)) { all[S.mPat.id] = S.mRight; store.set('mates', all); }
    if (S.mPat && S.mRight >= 5) toast(`⭐ ${S.mPat.name} mastered!`, 'good');
    if (MATES.every(m => (all[m.id] || 0) >= 5)) unlock('mates');
    resultBanner(`${S.mRight} / ${S.mTotal}`, S.mRight >= 4); if (S.mRight === S.mTotal) confetti(70);
    S.kInfo.className = 'pz-status'; S.kInfo.textContent = `Finished: ${S.mRight} of ${S.mTotal} found without help.`;
    this.panel.querySelector('.panel-foot').replaceChildren(el('button.btn.primary', { onclick: () => this.mateStart(S.mPat) }, '↻ Again'), el('button.btn', { onclick: () => this.matesHome() }, 'All patterns'));
  },

  // ───────── Guess the Move ─────────
  guessHome() {
    this.reset(); const done = store.get('guess', {});
    this.stage.append(el('div.trainer-hero', el('div.trainer-big', '🔮'), el('div.muted', 'Guess each move of a famous game. The engine scores how close you were.')));
    this.panel.replaceChildren(el('div.panel-head', el('button.link', { onclick: () => this.home() }, '⟵ Trainers'), el('h2', '🔮 Guess the Move')),
      el('div.panel-scroll', CLASSICS.map(g => el('div.op-row', { onclick: () => this.guessStart(g) },
        el('span', done[g.id] ? '✅' : '○'), el('div.grow', el('b', g.title), el('div.muted.small', `${g.white} – ${g.black}, ${g.year} · you play ${g.side === 'w' ? 'White' : 'Black'}${done[g.id] ? ` · best ${done[g.id]} pts` : ''}`)), '›'))));
  },
  guessStart(g) {
    this.reset(); const S = this.s;
    const full = new Chess(); full.loadPgn(g.pgn); S.line = full.history({ verbose: true }); S.g = g; S.ply = 0; S.pts = 0; S.max = 0; S.log = [];
    S.model = new GameModel();
    this.stage.style.display = 'none';
    S.gv = new GameView(this.layout, { getDests: () => S.waiting ? S.model.dests() : null, onMove: (f, t, p) => this.guessMove(f + t + (p || '')) });
    this.layout.insertBefore(S.gv.root, this.panel);
    S.gv.setOrientation(g.side === 'w' ? 'white' : 'black');
    S.gv.setPlayers({ name: g.white }, { name: g.black });
    S.status = el('div.pz-status', 'Your move: guess what was played'); S.score = el('b', '0 pts'); const listHost = el('div.list-host');
    this.panel.replaceChildren(el('div.panel-head', el('button.link', { onclick: () => this.guessHome() }, '⟵ Games'), el('h2', g.title), S.score),
      el('div.panel-scroll.grow', el('p.muted', g.about), S.status, listHost),
      el('div.panel-foot.actions', el('button.btn', { onclick: () => this.guessReveal() }, '👀 Show move')));
    S.list = new MoveList(listHost, {});
    this.guessAdvance();
  },
  /** play the opponent's moves until it is the guesser's turn */
  guessAdvance() {
    const S = this.s; if (S.dead) return;
    while (S.ply < S.line.length && S.line[S.ply].color !== S.g.side) { const m = S.line[S.ply++]; S.model.play(m.from + m.to + (m.promotion || '')); }
    S.gv.show(S.model); S.list.render(S.model);
    if (S.ply >= S.line.length) return this.guessEnd();
    S.waiting = true; S.status.textContent = `Move ${Math.floor(S.ply / 2) + 1}: what did ${S.g.side === 'w' ? S.g.white : S.g.black} play?`;
  },
  async guessMove(uci) {
    const S = this.s; if (!S.waiting) return; S.waiting = false;
    const real = S.line[S.ply]; const realUci = real.from + real.to + (real.promotion || ''); const fen = S.model.fen;
    let pts, note;
    if (uci === realUci) { pts = 5; note = `✓ Exactly! ${real.san} was played.`; sfx('correct'); }
    else {
      // engine compares your move with the game move
      S.status.textContent = 'Checking your move…';
      try {
        const e = engine('analysis'); const [a, b] = [await e.analyse(fen, { depth: 12, searchmoves: [uci] }), await e.analyse(fen, { depth: 12, searchmoves: [realUci] })];
        const mine = lineCp(a.lines[0]), theirs = lineCp(b.lines[0]); const diff = theirs - mine;
        pts = diff <= 20 ? 4 : diff <= 60 ? 3 : diff <= 150 ? 1 : 0;
        note = pts >= 3 ? `Good move too! The game went ${real.san}.` : pts ? `Playable, but ${real.san} was stronger.` : `${real.san} was played — yours loses about ${(diff / 100).toFixed(1)} pawns.`;
      } catch { pts = 0; note = `${real.san} was played.`; }
      sfx(pts >= 3 ? 'correct' : 'wrong');
    }
    if (S.dead) return;
    S.pts += pts; S.max += 5; S.score.textContent = `${S.pts} / ${S.max} pts`;
    S.model.play(realUci); S.ply++; S.gv.show(S.model); S.list.render(S.model);
    S.status.textContent = note; toast(`+${pts}`, pts >= 3 ? 'good' : '');
    setTimeout(() => this.guessAdvance(), 900);
  },
  guessReveal() { const S = this.s; if (!S.waiting) return; S.waiting = false; const m = S.line[S.ply]; S.max += 5; S.score.textContent = `${S.pts} / ${S.max} pts`; S.model.play(m.from + m.to + (m.promotion || '')); S.ply++; S.status.textContent = `It was ${m.san}.`; setTimeout(() => this.guessAdvance(), 900); },
  guessEnd() {
    const S = this.s; const pct = Math.round(S.pts / Math.max(1, S.max) * 100); const done = store.get('guess', {});
    if (S.pts > (done[S.g.id] || 0)) { done[S.g.id] = S.pts; store.set('guess', done); }
    unlock('guess1'); if (pct >= 70) unlock('guess70');
    resultBanner(`${pct}%`, pct >= 60); if (pct >= 60) confetti(70);
    S.status.textContent = `Game over: ${S.g.result}. You scored ${S.pts} of ${S.max} (${pct}%). ${pct >= 80 ? 'You think like a master!' : pct >= 50 ? 'Solid instincts.' : 'Keep going — these games are hard!'}`;
  },
};
