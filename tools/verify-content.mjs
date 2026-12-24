#!/usr/bin/env node
// Verifies the learning content in web/js/data/*.js with chess.js + Stockfish.
//   node tools/verify-content.mjs            full check (engine included)
//   node tools/verify-content.mjs --quick    structure + legality only (no engine)
//   node tools/verify-content.mjs --only=<exerciseOrDrillId>   engine-check a single item (verbose)
import { Chess, validateFen } from '../node_modules/chess.js/dist/esm/chess.js';
import { createRequire } from 'module';
import { COURSES } from '../web/js/data/lessons.js';
import { OPENINGS } from '../web/js/data/openings.js';
import { ENDGAMES } from '../web/js/data/endgames.js';

const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const QUICK = args.includes('--quick');
const ONLY = (args.find(a => a.startsWith('--only=')) || '').slice(7) || null;
const DEPTH = 14;          // exercise depth (endgame-ish positions get more, see depthFor)
const CP_TOLERANCE = 30;   // a user move may be at most this much worse than the engine's best

const errors = [], warnings = [];
const err = (where, msg) => errors.push(`✗ ${where}: ${msg}`);
const warn = (where, msg) => warnings.push(`! ${where}: ${msg}`);
const SQ = /^[a-h][1-8]$/;
const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];

function fenOk(where, fen) {
  if (typeof fen !== 'string') { err(where, 'missing FEN'); return false; }
  const v = validateFen(fen);
  if (!v.ok) { err(where, `invalid FEN "${fen}": ${v.error}`); return false; }
  let c;
  try { c = new Chess(fen); } catch (e) { err(where, `chess.js rejects FEN: ${e.message}`); return false; }
  // the side that is NOT to move must not be in check (illegal position; also crashes the engine)
  const f = fen.split(' '); f[1] = f[1] === 'w' ? 'b' : 'w'; f[3] = '-';
  try { if (new Chess(f.join(' ')).isCheck()) { err(where, `side not to move is in check: "${fen}"`); return false; } } catch { /* ignore */ }
  return true;
}
const uciMove = (c, u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
const pieceCount = fen => fen.split(' ')[0].replace(/[^a-zA-Z]/g, '').length;
const depthFor = fen => (pieceCount(fen) <= 7 ? 20 : pieceCount(fen) <= 12 ? 16 : DEPTH);

// Convert an engine line to a single comparable number from the mover's point of view.
const MATE = 100000;
const val = l => (l.mate != null ? (l.mate > 0 ? MATE - l.mate : -MATE - l.mate) : l.cp);
const show = v => (v >= MATE - 500 ? `M${MATE - v}` : v <= -MATE + 500 ? `-M${MATE + v}` : `${v}cp`);
const isMate = v => v >= MATE - 500;
// "Equally good" threshold: with mates, any mate at least as fast; with evals, within 25% (min 50cp).
function ties(sol, alt) {
  if (isMate(sol)) return alt >= sol;
  return alt >= sol - Math.max(50, 0.25 * Math.abs(sol));
}

// ---------------------------------------------------------------- structure
const courseIds = new Set(), lessonIds = new Set();
const exercises = [];
let lessonCount = 0, textSteps = 0;
for (const [ci, course] of COURSES.entries()) {
  const cw = `course[${ci}] ${course.id}`;
  for (const k of ['id', 'title', 'level', 'icon', 'blurb']) if (!course[k]) err(cw, `missing ${k}`);
  if (!LEVELS.includes(course.level)) err(cw, `bad level ${course.level}`);
  if (courseIds.has(course.id)) err(cw, 'duplicate course id'); courseIds.add(course.id);
  if (!Array.isArray(course.lessons) || course.lessons.length < 4 || course.lessons.length > 6) warn(cw, `has ${course.lessons?.length} lessons (expected 4–6)`);
  for (const lesson of course.lessons || []) {
    lessonCount++;
    const lw = `${course.id}/${lesson.id}`;
    if (!lesson.id || !lesson.title) err(lw, 'lesson missing id/title');
    if (lessonIds.has(lesson.id)) err(lw, 'duplicate lesson id'); lessonIds.add(lesson.id);
    const steps = lesson.steps || [];
    if (steps.length < 3 || steps.length > 8) warn(lw, `${steps.length} steps (expected 3–8)`);
    let ex = 0;
    steps.forEach((s, si) => {
      const sw = `${lw}#${si}`;
      if (s.type === 'text') {
        textSteps++;
        if (!s.md) err(sw, 'text step without md');
        if (s.fen) fenOk(sw, s.fen);
        for (const a of s.arrows || []) if (!Array.isArray(a) || a.length !== 2 || !SQ.test(a[0]) || !SQ.test(a[1])) err(sw, `bad arrow ${JSON.stringify(a)}`);
        for (const h of s.highlights || []) if (!SQ.test(h)) err(sw, `bad highlight ${h}`);
        if ((s.arrows || s.highlights) && !s.fen) warn(sw, 'arrows/highlights without fen');
      } else if (s.type === 'exercise') {
        ex++;
        for (const k of ['fen', 'prompt', 'hint', 'explain']) if (!s[k]) err(sw, `exercise missing ${k}`);
        if (!Array.isArray(s.solution) || s.solution.length % 2 !== 1) { err(sw, 'solution must be an odd-length array'); return; }
        if (!fenOk(sw, s.fen)) return;
        const c = new Chess(s.fen);
        if (c.isGameOver()) { err(sw, 'exercise starts in a finished game'); return; }
        for (const [i, u] of s.solution.entries()) {
          if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u)) { err(sw, `bad uci "${u}"`); return; }
          try { uciMove(c, u); } catch { err(sw, `illegal move ${i + 1} "${u}" in ${c.fen()}`); return; }
          if (c.isGameOver() && i < s.solution.length - 1) { err(sw, `game ends after move ${i + 1} but solution continues`); return; }
        }
        exercises.push({ where: `${lw}#${si}`, id: `${lesson.id}#${si}`, ...s });
      } else err(sw, `unknown step type ${s.type}`);
    });
    if (ex < 2) err(lw, `only ${ex} exercise(s) (need ≥2)`);
  }
}

// openings
const CATS = ['Open', 'Semi-Open', 'Closed', 'Indian', 'Flank', 'Gambit'];
const seenMoves = new Map();
for (const [i, o] of OPENINGS.entries()) {
  const w = `opening[${i}] ${o.name}`;
  for (const k of ['eco', 'name', 'moves', 'idea', 'side', 'category']) if (!o[k]) err(w, `missing ${k}`);
  if (!/^[A-E]\d\d$/.test(o.eco)) err(w, `bad ECO ${o.eco}`);
  if (!['w', 'b'].includes(o.side)) err(w, `bad side ${o.side}`);
  if (!CATS.includes(o.category)) err(w, `bad category ${o.category}`);
  if (/\d\./.test(o.moves) || /\s{2,}/.test(o.moves) || o.moves !== o.moves.trim()) err(w, 'moves must be SAN separated by single spaces without move numbers');
  const c = new Chess();
  for (const m of o.moves.split(' ')) {
    try { const mv = c.move(m); if (mv.san !== m) warn(w, `SAN "${m}" normalises to "${mv.san}"`); }
    catch { err(w, `illegal move "${m}" after "${c.history().join(' ')}"`); break; }
  }
  if (seenMoves.has(o.moves)) warn(w, `same moves as ${seenMoves.get(o.moves)}`); else seenMoves.set(o.moves, o.name);
}
// every opening's move list should have at least one named ancestor (except the 1-move roots)
for (const o of OPENINGS) {
  const parts = o.moves.split(' ');
  if (parts.length > 1 && !OPENINGS.some(p => p !== o && o.moves.startsWith(p.moves + ' '))) warn(`opening ${o.name}`, 'no named parent prefix');
}

// endgames
const egIds = new Set();
for (const d of ENDGAMES) {
  const w = `endgame ${d.id}`;
  for (const k of ['id', 'title', 'level', 'fen', 'side', 'goal', 'explain', 'tip']) if (!d[k]) err(w, `missing ${k}`);
  if (egIds.has(d.id)) err(w, 'duplicate id'); egIds.add(d.id);
  if (!LEVELS.includes(d.level)) err(w, `bad level ${d.level}`);
  if (!['mate', 'win', 'draw', 'promote'].includes(d.goal)) err(w, `bad goal ${d.goal}`);
  if (fenOk(w, d.fen) && d.fen.split(' ')[1] !== d.side) err(w, `side ${d.side} but FEN has ${d.fen.split(' ')[1]} to move`);
}

// ---------------------------------------------------------------- engine
let engineChecked = 0;
if (!QUICK && (process.env.FORCE_ENGINE || !errors.length)) {
  const { createEngine } = require('./sf.js');
  const engine = createEngine();
  const san = (fen, u) => { try { return uciMove(new Chess(fen), u).san; } catch { return u; } };
  async function lines(fen, multipv = 5) {
    const d = depthFor(fen);
    return engine.analyse(fen, { depth: d, multipv });
  }
  async function moveValue(fen, u, root) {
    const hit = root.find(l => l.pv[0] === u);
    if (hit) return val(hit);
    const c = new Chess(fen); uciMove(c, u);
    if (c.isCheckmate()) return MATE - 1;
    if (c.isDraw()) return 0;
    const r = await lines(c.fen(), 1);
    const v = -val(r[0]);
    return v >= MATE - 500 ? v - 1 : v <= -MATE + 500 ? v + 1 : v; // child mate-in-n -> parent mate in n(+1 ply)
  }
  const fmtRoot = (fen, root) => root.map(l => `${san(fen, l.pv[0])} ${show(val(l))}`).join(', ');

  for (const ex of exercises) {
    if (ONLY && ex.id !== ONLY && !ex.where.includes(ONLY)) continue;
    engineChecked++;
    const c = new Chess(ex.fen);
    for (const [i, u] of ex.solution.entries()) {
      const fen = c.fen();
      const root = await lines(fen);
      const best = val(root[0]);
      const sol = await moveValue(fen, u, root);
      const tag = `${ex.where} move ${i + 1} (${san(fen, u)})`;
      if (ONLY) console.log(`  ${tag}: sol ${show(sol)} | ${fmtRoot(fen, root)}`);
      if (i % 2 === 0) {
        // user move: must be (near) best
        if (isMate(best) && !isMate(sol)) err(tag, `misses a forced mate (${show(best)}); engine: ${fmtRoot(fen, root)}`);
        else if (!isMate(best) && sol < best - CP_TOLERANCE) err(tag, `${show(sol)} vs best ${show(best)}; engine: ${fmtRoot(fen, root)}`);
        // alternatives that are just as good make the exercise unfair
        const alts = root.filter(l => l.pv[0] !== u && ties(sol, val(l)));
        if (alts.length) err(tag, `not unique — equally good: ${alts.map(l => `${san(fen, l.pv[0])} ${show(val(l))}`).join(', ')} (sol ${show(sol)})`);
      } else {
        // scripted reply: should be the opponent's best (or at least close)
        if (sol < best - 60 && !(isMate(-sol) && isMate(-best))) warn(tag, `scripted reply ${show(sol)} but best is ${show(best)}: ${fmtRoot(fen, root)}`);
      }
      uciMove(c, u);
    }
  }

  for (const d of ENDGAMES) {
    if (ONLY && d.id !== ONLY) continue;
    engineChecked++;
    const r = await engine.analyse(d.fen, { depth: 20, multipv: 1 });
    const v = r.length ? val(r[0]) : 0;
    const w = `endgame ${d.id} (${d.goal})`;
    if (ONLY) console.log(`  ${w}: ${show(v)} pv ${r[0]?.pv.slice(0, 10).join(' ')}`);
    if (d.goal === 'draw') { if (Math.abs(v) > 90) err(w, `expected ≈0, engine says ${show(v)}`); }
    else if (v < (d.goal === 'mate' ? 150 : 300)) err(w, `expected clearly winning for side to move, engine says ${show(v)}`);
  }
  engine.quit();
}

// ---------------------------------------------------------------- report
const exCount = exercises.length;
for (const w of warnings) console.log(w);
for (const e of errors) console.log(e);
console.log(`\ncourses ${COURSES.length} · lessons ${lessonCount} · text steps ${textSteps} · exercises ${exCount} · openings ${OPENINGS.length} · endgames ${ENDGAMES.length}`);
console.log(`${QUICK ? 'quick mode (no engine)' : `engine-checked ${engineChecked} items`} · ${warnings.length} warning(s) · ${errors.length} error(s)`);
console.log(errors.length ? 'FAIL' : 'PASS');
process.exit(errors.length ? 1 : 0);
