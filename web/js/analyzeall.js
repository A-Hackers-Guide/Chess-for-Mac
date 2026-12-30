// 🧠 Analyze all: checks every finished game with the engine (oldest first, cached), then rebuilds a "True Elo",
// category ratings (time controls, colour, game phases, skills) and a ranked study plan.
import { store } from './util.js';
import { Chess } from './vendor/chess.js';
import { engineFor, bestAnalysisId, installedEngines } from './engines.js';
import { winPct, moveAccuracy, gameAccuracy, accuracyToRating, phaseOf, lineCp } from './analysis.js';
import { addMistake } from './history.js';
import { allGames } from './gamesdb.js';

const CACHE = 'gameAnalysis';
export const analysisOf = key => store.get(CACHE, {})[key];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;

function clocks(chess) {
  // chess.com PGNs carry {[%clk 0:04:58.2]} after each move
  const out = {}; for (const c of chess.getComments?.() || []) { const m = /%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(c.comment || ''); if (m) out[c.fen] = +m[1] * 3600 + +m[2] * 60 + +m[3]; }
  return out;
}
function baseSeconds(tc) { if (!tc || tc.includes('/')) return null; const b = +tc.split('+')[0]; return b > 0 ? b : null; }

/** analyse one game → compact summary (stored) */
export async function analyseGame(g, { engineId, nodes, depth, signal } = {}) {
  const c = new Chess(); try { c.loadPgn(g.pgn); } catch { return null; }
  const moves = c.history({ verbose: true }); if (moves.length < 6 || !g.userColor) return null;
  const clk = clocks(c); const h = c.getHeaders(); const base = baseSeconds(h.TimeControl || g.timeControl);
  const e = engineFor(engineId, 'bulk');
  const fens = [moves[0].before, ...moves.map(m => m.after)];
  const evals = [];
  for (const fen of fens) {
    if (signal?.aborted) return null;
    const r = await e.analyse(fen, nodes ? { nodes } : { depth: depth || 12 });
    const l = r.lines[0];
    const chessEnd = new Chess(fen); const over = chessEnd.isGameOver();
    evals.push({ cp: over ? (chessEnd.isCheckmate() ? -100000 : 0) : l ? lineCp(l) : 0, mate: l?.mate ?? null, best: r.bestmove, pv: l?.pv || [] });
  }
  const S = { v: 2, n: 0, acc: [], cpl: [], blunders: 0, mistakes: 0, inacc: 0, best: 0, phase: { Opening: [], Middlegame: [], Endgame: [] },
    chances: 0, found: 0, missedMates: 0, mates: 0, hanging: 0, convert: [], defend: [], time: [], moves: moves.length, opening: h.Opening || h.ECOUrl || g.eco || '' };
  const losses = [];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i]; const mine = m.color === g.userColor;
    const before = evals[i].cp, after = -evals[i + 1].cp;              // both from the mover's view
    const wb = winPct(before), wa = winPct(after); const loss = Math.max(0, wb - wa);
    losses[i] = loss;
    if (!mine) continue;
    S.n++; const acc = moveAccuracy(wb, wa); S.acc.push(acc);
    S.cpl.push(clamp(Math.max(-100000, Math.min(100000, before)) - Math.max(-100000, Math.min(100000, after)), 0, 600));
    const uci = m.from + m.to + (m.promotion || '');
    if (uci === evals[i].best) S.best++;
    const cls = loss >= 20 ? 'blunder' : loss >= 10 ? 'mistake' : loss >= 5 ? 'inaccuracy' : '';
    if (cls === 'blunder') S.blunders++; else if (cls === 'mistake') S.mistakes++; else if (cls === 'inaccuracy') S.inacc++;
    S.phase[phaseOf(m.before)].push(acc);
    // tactics: did you punish the opponent's mistake?
    if (i > 0 && losses[i - 1] >= 10 && wb >= 55) { S.chances++; if (loss < 6) S.found++; }
    if (evals[i].mate > 0) { S.mates++; if (!(evals[i + 1].mate < 0) && !new Chess(m.after).isCheckmate()) S.missedMates++; }
    if (cls === 'blunder') { const reply = evals[i + 1].best; const nc = new Chess(m.after); try { const rm = reply && nc.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] }); if (rm?.captured && rm.captured !== 'p') S.hanging++; } catch {} }
    if (wb >= 75 && wb < 99) S.convert.push(acc);
    if (wb <= 30 && wb > 1) S.defend.push(acc);
    const left = clk[m.after]; if (left != null && base && left < Math.max(20, base * 0.1)) S.time.push(acc);
    if ((cls === 'blunder' || cls === 'mistake') && evals[i].pv.length) addMistake({ fen: m.before, best: evals[i].pv.slice(0, 5), played: uci, cls, source: 'analyze-all', game: g.key });
  }
  const sum = { v: 2, at: Date.now(), engine: e.info?.name || engineId, n: S.n, accuracy: gameAccuracy(S.acc), acpl: mean(S.cpl), blunders: S.blunders, mistakes: S.mistakes, inacc: S.inacc, best: S.best,
    phase: Object.fromEntries(Object.entries(S.phase).map(([k, a]) => [k, { n: a.length, acc: mean(a) }])),
    chances: S.chances, found: S.found, mates: S.mates, missedMates: S.missedMates, hanging: S.hanging,
    convert: { n: S.convert.length, acc: mean(S.convert) }, defend: { n: S.defend.length, acc: mean(S.defend) }, time: { n: S.time.length, acc: mean(S.time) }, moves: S.moves, opening: S.opening };
  store.update(CACHE, {}, o => { o[g.key] = sum; });
  return sum;
}

// ---------- background job ----------
let job = null; const subs = new Set();
export const onJob = fn => { subs.add(fn); return () => subs.delete(fn); };
const emit = () => subs.forEach(f => f(job));
export const jobState = () => job;
export async function analyzeAll({ reanalyze = false } = {}) {
  if (job?.running) return job;
  await installedEngines();
  const engineId = bestAnalysisId(); const native = !engineId.startsWith('wasm');
  const todo = allGames().filter(g => g.userColor && g.pgn && g.res !== '–' && (reanalyze || !analysisOf(g.key))).sort((a, b) => a.date - b.date);
  const ctl = new AbortController();
  job = { running: true, paused: false, done: 0, total: todo.length, engine: engineId, ctl, current: null, started: Date.now() };
  emit();
  for (const g of todo) {
    while (job.paused && !ctl.signal.aborted) await new Promise(r => setTimeout(r, 300));
    if (ctl.signal.aborted) break;
    job.current = `${g.white} vs ${g.black}`; emit();
    try { await analyseGame(g, { engineId, signal: ctl.signal, ...(native ? { depth: 14 } : { nodes: 120000 }) }); } catch (e) { console.warn('analyse failed', g.key, e); }
    job.done++; emit();
    if (job.done % 5 === 0) computeRatings();
  }
  job.running = false; job.current = null; computeRatings(); emit();
  return job;
}
export function pauseJob(p = true) { if (job) { job.paused = p; emit(); } }
export function stopJob() { if (job) { job.ctl.abort(); job.paused = false; emit(); } }

// ---------- the rating model ----------
const TC_W = { bullet: 0.5, blitz: 0.8, rapid: 1, daily: 1.1, bot: 0.9, other: 0.8 };
const score = r => r === 'W' ? 1 : r === 'D' ? 0.5 : 0;
/** performance rating of one game from how well you played */
export function qualityRating(a) {
  if (!a || a.accuracy == null) return null;
  const qA = accuracyToRating(a.accuracy), qC = 3100 * Math.exp(-0.01 * (a.acpl ?? 80));
  return (qA + qC) / 2;
}
function seqRating(list, start) {
  let R = start, n = 0; const hist = [];
  for (const g of list) {
    const a = analysisOf(g.key); const lenW = clamp((a?.n || (g.pgn.match(/\d+\./g) || []).length) / 15, 0.25, 1);
    const opp = g.opp?.rating;
    if (opp) { const E = 1 / (1 + 10 ** ((opp - R) / 400)); const K = (n < 20 ? 48 : n < 60 ? 32 : 20) * lenW * (g.opp.bot ? 0.6 : 1); R += K * (score(g.res) - E); }
    const q = qualityRating(a); if (q != null) R += 0.12 * (TC_W[g.tc] ?? 0.8) * lenW * (q - R);
    R = clamp(R, 100, 3400); n++; hist.push([g.date, Math.round(R)]);
  }
  return { rating: Math.round(R), n, hist };
}
function rel(base, accX, accAll, nMoves, k = 40) { if (accX == null || accAll == null || !nMoves) return null; const shrink = nMoves / (nMoves + k); return Math.round(base + clamp(accuracyToRating(accX) - accuracyToRating(accAll), -700, 700) * shrink); }

export function computeRatings() {
  const gs = allGames().filter(g => g.userColor && g.res && g.res !== '–' && g.mode !== 'local').sort((a, b) => a.date - b.date);
  if (!gs.length) { store.set('trueElo', null); return null; }
  const first = gs.find(g => g.myRating)?.myRating || store.get('ratings', {}).bots || 800;
  const overall = seqRating(gs, first); const T = overall.rating;
  const by = f => { const l = gs.filter(f); return l.length >= 3 ? seqRating(l, T) : l.length ? { ...seqRating(l, T), few: true } : null; };
  const tcs = {}; for (const k of ['bullet', 'blitz', 'rapid', 'daily', 'bot']) { const r = by(g => g.tc === k); if (r) tcs[k] = r; }
  const colors = { w: by(g => g.userColor === 'w'), b: by(g => g.userColor === 'b') };
  // aggregate analysis
  const as = gs.map(g => analysisOf(g.key)).filter(Boolean);
  const wavg = (pick) => { let s = 0, n = 0; for (const a of as) { const x = pick(a); if (x && x.acc != null && x.n) { s += x.acc * x.n; n += x.n; } } return n ? { acc: s / n, n } : { acc: null, n: 0 }; };
  const all = wavg(a => ({ acc: mean([a.accuracy].filter(v => v != null)), n: a.n }));
  const ph = k => wavg(a => a.phase?.[k]);
  const cats = {};
  if (as.length) {
    for (const k of ['Opening', 'Middlegame', 'Endgame']) { const p = ph(k); cats[k.toLowerCase()] = { rating: rel(T, p.acc, all.acc, p.n), n: p.n, acc: p.acc }; }
    const ch = as.reduce((s, a) => s + a.chances, 0), fd = as.reduce((s, a) => s + a.found, 0), mt = as.reduce((s, a) => s + a.mates, 0), mm = as.reduce((s, a) => s + a.missedMates, 0);
    const tRate = ch ? fd / ch : null; const shrinkT = ch / (ch + 25);
    cats.tactics = { rating: tRate == null ? null : Math.round(T + clamp((tRate - 0.5) * 900 - (mt ? mm / mt : 0) * 300, -700, 700) * shrinkT), n: ch, rate: tRate, missedMates: mm, mates: mt };
    const cv = wavg(a => a.convert), df = wavg(a => a.defend), tm = wavg(a => a.time);
    cats.converting = { rating: rel(T, cv.acc, all.acc, cv.n), n: cv.n, acc: cv.acc };
    cats.defending = { rating: rel(T, df.acc, all.acc, df.n), n: df.n, acc: df.acc };
    cats.time = { rating: rel(T, tm.acc, all.acc, tm.n, 25), n: tm.n, acc: tm.acc };
    const moves = as.reduce((s, a) => s + a.n, 0), bl = as.reduce((s, a) => s + a.blunders, 0), hang = as.reduce((s, a) => s + a.hanging, 0);
    const ref = clamp(0.06 * Math.exp(-(T - 1000) / 600), 0.003, 0.2), rate = moves ? bl / moves : null;
    cats.blunders = { rating: rate == null ? null : Math.round(T + clamp(400 * Math.log2(ref / Math.max(rate, 0.002)), -700, 700) * (moves / (moves + 150))), n: moves, rate, hanging: hang, blunders: bl };
  }
  const res = { at: Date.now(), rating: T, games: gs.length, analysed: as.length, hist: overall.hist, tcs, colors, cats,
    avgAccuracy: all.acc, avgAcpl: mean(as.map(a => a.acpl).filter(v => v != null)), plan: null };
  res.plan = studyPlan(res, gs);
  store.set('trueElo', res);
  return res;
}
export const trueElo = () => store.get('trueElo', null);

// ---------- study plan ----------
export const CAT_NAMES = { opening: '📖 Openings', middlegame: '⚔️ Middlegame', endgame: '👑 Endgames', tactics: '🎯 Tactics', converting: '🏆 Converting wins', defending: '🛡 Defending', time: '⏱ Time trouble', blunders: '🚫 Blunder control' };
export const LINKS = {
  opening: [['learn', { course: 'opening-principles' }, 'Course: Opening principles'], ['openings', { tab: 'train' }, 'Train your openings'], ['learn', { course: 'opening-principles', lesson: 'open-game-traps' }, 'Lesson: Opening traps']],
  middlegame: [['learn', { course: 'middlegame-strategy' }, 'Course: Middlegame strategy'], ['learn', { course: 'calculation', lesson: 'candidate-moves' }, 'Lesson: Candidate moves'], ['puzzles', { mode: 'theme', theme: 'advantage' }, 'Puzzles: Advantage']],
  endgame: [['learn', { course: 'endgame-essentials' }, 'Course: Endgame essentials'], ['endgames', {}, 'Endgame drills vs the engine'], ['puzzles', { mode: 'theme', theme: 'endgame' }, 'Puzzles: Endgames']],
  tactics: [['learn', { course: 'tactics' }, 'Course: Tactics (forks, pins, discoveries…)'], ['puzzles', { mode: 'rated' }, 'Rated puzzles every day'], ['puzzles', { mode: 'theme', theme: 'fork' }, 'Puzzles: Forks']],
  mates: [['learn', { course: 'mating-patterns' }, 'Course: Mating patterns'], ['puzzles', { mode: 'theme', theme: 'mateIn2' }, 'Puzzles: Mate in 2']],
  converting: [['learn', { course: 'middlegame-strategy', lesson: 'passed-pawns-prophylaxis' }, 'Lesson: Passed pawns & prophylaxis'], ['puzzles', { mode: 'theme', theme: 'crushing' }, 'Puzzles: Finish the job'], ['learn', { course: 'practical-play', lesson: 'practical-decisions' }, 'Lesson: Practical decisions']],
  defending: [['learn', { course: 'calculation', lesson: 'blunder-check' }, 'Lesson: Blunder check'], ['learn', { course: 'calculation', lesson: 'forcing-lines' }, 'Lesson: Forcing lines (find the threats)'], ['endgames', {}, 'Defend drawn endgames']],
  time: [['learn', { course: 'practical-play', lesson: 'clock-budget' }, 'Lesson: Budget your clock'], ['learn', { course: 'practical-play', lesson: 'time-trouble' }, 'Lesson: Time trouble'], ['puzzles', { mode: 'rush', list: 300 }, 'Puzzle Sprint (fast pattern spotting)']],
  blunders: [['learn', { course: 'calculation', lesson: 'cct' }, 'Lesson: Checks, captures, threats'], ['learn', { course: 'calculation', lesson: 'blunder-check' }, 'Lesson: The blunder check'], ['puzzles', { mode: 'theme', theme: 'hangingPiece' }, 'Puzzles: Hanging pieces']],
};
function studyPlan(r, gs) {
  const items = [];
  for (const [k, c] of Object.entries(r.cats)) { if (c.rating == null) continue; const gap = c.rating - r.rating; items.push({ cat: k, name: CAT_NAMES[k], rating: c.rating, gap, n: c.n, links: LINKS[k] }); }
  items.sort((a, b) => a.gap - b.gap);
  const why = it => { const c = r.cats[it.cat];
    if (it.cat === 'tactics') return `You punished ${Math.round((c.rate || 0) * 100)}% of your opponents' mistakes${c.missedMates ? ` and missed ${c.missedMates} forced mate${c.missedMates > 1 ? 's' : ''}` : ''}.`;
    if (it.cat === 'blunders') return `${c.blunders} blunders in ${c.n} moves${c.hanging ? `, ${c.hanging} of them left a piece hanging` : ''}.`;
    if (it.cat === 'time') return `Accuracy when low on time: ${c.acc?.toFixed(0)}%.`;
    return c.acc != null ? `Accuracy here: ${c.acc.toFixed(0)}% (overall ${r.avgAccuracy?.toFixed(0)}%).` : ''; };
  const weak = items.filter(it => it.gap < 0); const pick = (weak.length >= 2 ? weak : items.slice(0, 2)).slice(0, 4);
  const plan = pick.map(it => ({ ...it, why: why(it), links: it.cat === 'tactics' && r.cats.tactics.missedMates ? [...LINKS.mates, ...LINKS.tactics] : it.links }));
  // openings that score badly
  const ops = {}; for (const g of gs) { const a = analysisOf(g.key); const o = openingName(g, a); if (!o) continue; const k = (g.userColor === 'w' ? '♔ ' : '♚ ') + o; (ops[k] = ops[k] || []).push(score(g.res)); }
  const badOps = Object.entries(ops).filter(([, l]) => l.length >= 3).map(([k, l]) => ({ name: k, n: l.length, pct: Math.round(mean(l) * 100) })).filter(o => o.pct < 45).sort((a, b) => a.pct - b.pct).slice(0, 3);
  return { focus: plan, badOpenings: badOps, strengths: items.slice(-2).reverse().filter(it => it.gap > 0) };
}
function openingName(g, a) { const s = a?.opening || g.eco || ''; const m = /openings\/([^"?]+)/.exec(s); const n = m ? decodeURIComponent(m[1]).replace(/-/g, ' ') : s; return n.replace(/\s\d.*$/, '').replace(/\.\.\..*$/, '').slice(0, 40); }

/** "Match me": round down to the 50-level unless within 15 of the next one up */
export function matchLevel(elo, min = 50, max = 3600) { const lo = Math.floor(elo / 50) * 50; const lvl = lo + 50 - elo <= 15 ? lo + 50 : lo; return clamp(lvl, min, max); }
