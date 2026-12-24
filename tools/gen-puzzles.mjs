// Original tactics-puzzle generator: engine self-play with injected blunders,
// candidate extraction, automatic theme tagging, heuristic rating, and an
// independent depth-18 re-verification pass.
//
// Usage:
//   node tools/gen-puzzles.mjs [--workers 4] [--pool 700] [--target 400] [--mates 55]
//                              [--minutes 90] [--checkpoint /path/pool.json] [--resume] [--verify-only]
// Output: web/js/data/puzzles.js  (export const PUZZLES = [...])

import { fork } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { Chess } from 'chess.js';

const __file = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__file), '..');
const require = createRequire(import.meta.url);
const ROLE = process.env.GP_ROLE || null; // set in child processes
const parentPort = ROLE ? { postMessage: m => process.send(m), on: (e, f) => process.on(e, f) } : null;
const workerData = ROLE ? { role: ROLE, seed: +process.env.GP_SEED } : null;
function Worker(file, { workerData: wd }) {
  const ch = fork(file, [], { env: { ...process.env, GP_ROLE: wd.role, GP_SEED: String(wd.seed) } });
  ch.terminate = () => ch.kill();
  ch.postMessage = m => ch.send(m);
  return ch;
}

// ---------------------------------------------------------------- helpers
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const S = l => (l.mate != null ? (l.mate > 0 ? 100000 - l.mate * 100 : -100000 - l.mate * 100) : l.cp);
const isMateFor = l => l && l.mate != null && l.mate > 0;
const fen4 = f => f.split(' ').slice(0, 4).join(' ');
const play = (c, u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function material(c, color) {
  let m = 0;
  for (const row of c.board()) for (const p of row) if (p && p.type !== 'k') m += (p.color === color ? 1 : -1) * VAL[p.type];
  return m;
}
const FILES = 'abcdefgh';
const sq = (f, r) => FILES[f] + (r + 1);
const fr = s => [FILES.indexOf(s[0]), +s[1] - 1];
const other = c => (c === 'w' ? 'b' : 'w');

// Uniqueness: best clearly better than 2nd. gap in cp; mate handling per spec.
function unique(lines, gap = 150) {
  if (!lines.length) return false;
  if (lines.length < 2) return true; // single legal move
  const [a, b] = lines;
  if (isMateFor(a)) return !(isMateFor(b) && b.mate - a.mate < 3);
  if (isMateFor(b)) return false;
  return S(a) - S(b) >= gap;
}

// ---------------------------------------------------------------- openings (SAN seeds)
const OPENINGS = [
  'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5',
  'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4', 'e4 e5 f4 exf4 Nf3 g5',
  'e4 e5 Nc3 Nf6 f4 d5', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6',
  'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7', 'e4 c5 c3 Nf6 e5 Nd5 d4', 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7',
  'e4 e6 d4 d5 Nc3 Bb4 e5 c5', 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3', 'e4 c6 d4 d5 e5 Bf5 Nf3 e6',
  'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6', 'e4 d6 d4 Nf6 Nc3 g6 f4 Bg7',
  'e4 Nf6 e5 Nd5 d4 d6 Nf3', 'e4 g6 d4 Bg7 Nc3 d6 Be3', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O',
  'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4', 'd4 d5 c4 dxc4 e4 e5 Nf3', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O',
  'd4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O', 'd4 Nf6 c4 e6 Nf3 b6 g3 Ba6', 'd4 Nf6 c4 c5 d5 b5 cxb5 a6',
  'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6', 'd4 f5 g3 Nf6 Bg2 g6', 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6',
  'd4 Nf6 Bg5 e6 e4 h6', 'd4 d5 Nf3 Nf6 e3 e6 Bd3 c5 b3', 'c4 e5 Nc3 Nf6 g3 d5 cxd5 Nxd5',
  'c4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7', 'Nf3 d5 g3 Nf6 Bg2 c6 O-O Bg4', 'Nf3 Nf6 c4 b6 g3 Bb7 Bg2 e6',
  'f4 d5 Nf3 Nf6 e3 g6', 'b3 e5 Bb2 Nc6 e3 d5', 'e4 e5 Nf3 d6 d4 Nf6 Nc3 Nbd7', 'e4 e5 Nf3 Nc6 Nc3 Nf6 d4 exd4 Nxd4',
  'e4 c5 Nf3 d6 Bb5+ Bd7 Bxd7+ Qxd7', 'd4 e6 c4 Bb4+ Bd2 Qe7', 'e4 e5 d4 exd4 Qxd4 Nc6 Qe3',
];

// ================================================================ WORKER
if (ROLE) {
  const { createEngine } = require(path.join(ROOT, 'tools/sf.js'));
  const eng = createEngine();
  const role = workerData.role;
  const rand = rng(workerData.seed);
  const pick = a => a[Math.floor(rand() * a.length)];

  if (role === 'gen') {
    const D_PLAY = 10, D_CAND = 14;
    const stats = { games: 0, blunders: 0, cands: 0 };

    async function findBlunder(c, lines) {
      const best = S(lines[0]);
      const fen = c.fen();
      const legal = c.moves({ verbose: true }).map(m => m.lan);
      let cands;
      if (rand() < 0.7) { // "natural" blunders: moves a shallow search rates as fine
        const r = await eng.analyse(fen, { depth: 2 + Math.floor(rand() * 4), multipv: 8 });
        const sb = r.length ? S(r[0]) : 0;
        cands = r.filter(l => S(l) >= sb - 60).map(l => l.pv[0]);
      } else {
        cands = legal.slice().sort(() => rand() - 0.5);
      }
      const topSet = new Set(lines.slice(0, 2).map(l => l.pv[0]));
      const mateHunt = rand() < 0.35; // prefer blunders that allow a forced mate
      if (mateHunt) cands = legal.slice().sort(() => rand() - 0.5);
      cands = cands.filter(m => !topSet.has(m)).slice(0, mateHunt ? 16 : 7);
      let fallback = null;
      for (const m of cands) {
        const c2 = new Chess(fen); play(c2, m);
        if (c2.isGameOver()) continue;
        const r = await eng.analyse(c2.fen(), { depth: mateHunt ? 8 : D_PLAY });
        if (!r[0]) continue;
        const val = -S(r[0]);
        const loss = best - val;
        if (loss < 200) continue;
        if (!mateHunt || isMateFor(r[0])) return { move: m, loss };
        fallback ??= { move: m, loss };
      }
      return fallback;
    }

    async function buildPuzzle(fenBefore, blunder) {
      const c = new Chess(fenBefore); play(c, blunder);
      const P = c.fen();
      const user = c.turn();
      if (c.moves().length < 3) return null;
      let lines = await eng.analyse(P, { depth: D_CAND, multipv: 2 });
      if (!lines.length || !unique(lines) || S(lines[0]) < 200) return null;
      const first = lines[0];
      const mateLine = isMateFor(first);
      const startMat = material(c, user);
      const sol = [];
      for (let k = 1; k <= 5; k++) {
        const u = lines[0].pv[0];
        play(c, u); sol.push(u);
        if (c.isGameOver() || k === 5) break;
        const rep = (await eng.analyse(c.fen(), { depth: D_CAND }))[0];
        if (!rep) break;
        play(c, rep.pv[0]);
        if (c.isGameOver()) { c.undo(); break; }
        const nl = await eng.analyse(c.fen(), { depth: D_CAND, multipv: 2 });
        let stop = !nl.length || !unique(nl) || S(nl[0]) < 200;
        if (!stop && !mateLine) {
          const m = c.moves({ verbose: true }).find(x => x.lan === nl[0].pv[0]);
          const forcing = m && (m.captured || m.promotion || m.san.includes('+'));
          if (!forcing && material(c, user) - startMat >= 2) stop = true; // already cashed in
        }
        if (stop) { c.undo(); break; }
        sol.push(rep.pv[0]);
        lines = nl;
      }
      if (mateLine && !c.isCheckmate() && sol.length >= 9) { /* mate too long: keep as crushing */ }
      return { fen: fenBefore, moves: [blunder, ...sol], eval: first, legal: new Chess(P).moves().length };
    }

    async function playGame() {
      const c = new Chess();
      const seq = pick(OPENINGS).split(' ');
      const cut = Math.max(2, seq.length - Math.floor(rand() * 4));
      for (const s of seq.slice(0, cut)) c.move(s);
      stats.games++;
      let lastBlunderPly = -10;
      for (let ply = c.history().length; ply < 150; ply++) {
        if (c.isGameOver()) return;
        const lines = await eng.analyse(c.fen(), { depth: D_PLAY, multipv: 4 });
        if (!lines.length) return;
        const best = S(lines[0]);
        if (Math.abs(best) > 800) return; // decided
        const chance = ply < 10 ? 0.02 : ply < 16 ? 0.08 : 0.16;
        if (ply - lastBlunderPly > 3 && Math.abs(best) < 450 && rand() < chance) {
          const fenBefore = c.fen();
          const b = await findBlunder(c, lines);
          if (b) {
            stats.blunders++;
            lastBlunderPly = ply;
            const pz = await buildPuzzle(fenBefore, b.move);
            // trivial one-move captures are plentiful: keep only a sample of them
            const trivial = pz && pz.moves.length === 2 && !isMateFor(pz.eval) && (() => { const c2 = new Chess(fenBefore); play(c2, pz.moves[0]); return !!play(c2, pz.moves[1]).captured; })();
            if (pz && (!trivial || rand() < 0.12)) { stats.cands++; parentPort.postMessage({ type: 'cand', pz, stats }); }
            play(c, b.move);
            continue;
          }
        }
        const ok = lines.filter(l => S(l) >= best - (ply < 14 ? 50 : 70));
        const w = ok.map(l => Math.exp(-(best - S(l)) / 25));
        let x = rand() * w.reduce((a, b) => a + b, 0), i = 0;
        while (i < ok.length - 1 && (x -= w[i]) > 0) i++;
        play(c, ok[i].pv[0]);
      }
    }

    (async () => { for (;;) { try { await playGame(); } catch (e) { parentPort.postMessage({ type: 'err', msg: String(e && e.stack || e) }); } parentPort.postMessage({ type: 'stats', stats }); } })();
  }

  if (role === 'rate') {
    // Fresh process, so its hash holds only shallow searches: find the lowest depth
    // at which the engine already plays each user move.
    async function minDepth(fen, uci) {
      for (const d of [1, 2, 3, 4, 5, 6, 8, 10, 12]) {
        const r = await eng.analyse(fen, { depth: d });
        if (r[0] && r[0].pv[0] === uci) return d;
      }
      return 14;
    }
    parentPort.on('message', async m => {
      if (m.type !== 'job') return;
      const c = new Chess(m.pz.fen); play(c, m.pz.moves[0]);
      const depths = [];
      for (let i = 1; i < m.pz.moves.length; i++) {
        if (i % 2 === 1) depths.push(await minDepth(c.fen(), m.pz.moves[i]));
        play(c, m.pz.moves[i]);
      }
      parentPort.postMessage({ type: 'res', key: m.key, reason: depths });
    });
    parentPort.postMessage({ type: 'ready' });
  }

  if (role === 'verify') {
    const D = 18;
    async function verify(pz) {
      const c = new Chess(pz.fen);
      try { play(c, pz.moves[0]); } catch { return 'illegal blunder'; }
      const user = c.turn();
      for (let i = 1; i < pz.moves.length; i++) {
        const mv = pz.moves[i];
        const userMove = i % 2 === 1;
        if (userMove) {
          const lines = await eng.analyse(c.fen(), { depth: D, multipv: 2 });
          if (!lines.length) return 'no analysis';
          if (lines[0].pv[0] !== mv) {
            // accept an equally-mating alternative only if it's the final move and it's mate too
            return `move ${i}: engine prefers ${lines[0].pv[0]} over ${mv}`;
          }
          if (!unique(lines, 120)) return `move ${i}: not unique (${S(lines[0])} vs ${S(lines[1])})`;
          if (S(lines[0]) < 200) return `move ${i}: not decisive (${S(lines[0])})`;
        } else {
          // opponent reply must be a reasonable defence (within 200cp of best)
          const lines = await eng.analyse(c.fen(), { depth: D - 4 });
          if (lines[0] && lines[0].pv[0] !== mv) {
            const c2 = new Chess(c.fen()); play(c2, mv);
            const after = await eng.analyse(c2.fen(), { depth: D - 4 });
            if (after[0] && S(after[0]) - -S(lines[0]) > 200 && !isMateFor(after[0])) return `reply ${i} is a poor defence`;
          }
        }
        try { play(c, mv); } catch { return `illegal move ${i}`; }
      }
      if (pz.themes && pz.themes.includes('mate') && !c.isCheckmate()) return 'mate tag but no checkmate';
      return null;
    }
    parentPort.on('message', async m => {
      if (m.type === 'job') {
        let reason;
        try { reason = await verify(m.pz); } catch (e) { reason = 'error ' + e; }
        parentPort.postMessage({ type: 'res', key: m.key, reason });
      }
    });
    parentPort.postMessage({ type: 'ready' });
  }
}

// ================================================================ THEMES + RATING (main thread)
function rayPieces(c, from, df, dr) {
  const out = [];
  let [f, r] = fr(from);
  for (;;) {
    f += df; r += dr;
    if (f < 0 || f > 7 || r < 0 || r > 7) break;
    const p = c.get(sq(f, r));
    if (p) out.push({ s: sq(f, r), p });
  }
  return out;
}
const DIRS = { b: [[1, 1], [1, -1], [-1, 1], [-1, -1]], r: [[1, 0], [-1, 0], [0, 1], [0, -1]] };
DIRS.q = [...DIRS.b, ...DIRS.r];

function pinsBy(c, color) { // list of {pinned, behind, by}
  const res = [];
  for (const row of c.board()) for (const p of row) {
    if (!p || p.color !== color || !DIRS[p.type]) continue;
    for (const [df, dr] of DIRS[p.type]) {
      const ray = rayPieces(c, p.square, df, dr);
      if (ray.length < 2) continue;
      const [a, b] = ray;
      if (a.p.color !== color && b.p.color !== color && a.p.type !== 'k' && (b.p.type === 'k' || VAL[b.p.type] > VAL[a.p.type]))
        res.push({ pinned: a.s, behind: b.s, by: p.square, abs: b.p.type === 'k', val: VAL[a.p.type] });
    }
  }
  return res;
}

function tagThemes(pz) {
  const themes = new Set();
  const c = new Chess(pz.fen); play(c, pz.moves[0]);
  const user = c.turn(), opp = other(user);
  const sol = pz.moves.slice(1);
  const userMoves = sol.filter((_, i) => i % 2 === 0);
  const n = userMoves.length;
  // endgame
  let pieces = 0;
  for (const row of c.board()) for (const p of row) if (p && p.type !== 'k' && p.type !== 'p') pieces++;
  if (pieces <= 6) themes.add('endgame');
  const startMat = material(c, user);
  // replay collecting per-move info
  const info = [];
  const boards = [new Chess(c.fen())];
  for (let i = 0; i < sol.length; i++) {
    const before = new Chess(c.fen());
    const m = play(c, sol[i]);
    info.push({ m, before, after: new Chess(c.fen()), user: i % 2 === 0, matAfter: material(c, user) });
    boards.push(new Chess(c.fen()));
  }
  const final = c;
  const userInfo = info.filter(x => x.user);
  const capturedLater = (idx, square) => info.some((x, j) => j > idx && x.user && x.m.to === square && x.m.captured);

  // mate
  if (final.isCheckmate()) {
    themes.add('mate'); themes.add('mateIn' + n);
    // back-rank
    const kSq = (() => { for (const row of final.board()) for (const p of row) if (p && p.type === 'k' && p.color === opp) return p.square; })();
    const back = opp === 'w' ? '1' : '8';
    if (kSq[1] === back) {
      const checkers = final.attackers(kSq, user);
      const front = opp === 'w' ? 1 : 6;
      const [kf] = fr(kSq);
      let blocked = 0;
      for (const f of [kf - 1, kf, kf + 1]) if (f >= 0 && f < 8) { const p = final.get(sq(f, front)); if (p && p.color === opp) blocked++; }
      if (checkers.length === 1 && checkers[0][1] === back && 'rq'.includes(final.get(checkers[0]).type) && blocked >= 2) themes.add('backRankMate');
    }
  } else {
    themes.add(S(pz.eval) >= 600 ? 'crushing' : 'advantage');
  }
  themes.add(n <= 2 ? 'short' : 'long');
  if (n === 1) themes.add('oneMove');
  if (n >= 4) themes.add('veryLong');

  info.forEach((x, i) => {
    if (!x.user) return;
    const { m, before, after } = x;
    if (m.promotion) themes.add('promotion');
    // double check
    const ksq = (() => { for (const row of after.board()) for (const p of row) if (p && p.type === 'k' && p.color === opp) return p.square; })();
    const checkers = after.attackers(ksq, user);
    if (checkers.length >= 2) themes.add('doubleCheck');
    // fork
    if (m.piece !== 'k') {
      const targets = [];
      for (const row of after.board()) for (const p of row) {
        if (!p || p.color !== opp) continue;
        if (!after.attackers(p.square, user).includes(m.to)) continue;
        const undefended = after.attackers(p.square, opp).length === 0;
        if (p.type === 'k' || VAL[p.type] > VAL[m.piece] || (undefended && VAL[p.type] >= 3)) targets.push(p.square);
      }
      const moverSafe = after.attackers(m.to, opp).length === 0 || VAL[m.piece] <= 3;
      if (targets.length >= 2 && moverSafe && targets.some(t => capturedLater(i, t))) themes.add('fork');
    }
    // pin: created by this move and exploited, or capture of a pinned piece
    const pinsAfter = pinsBy(after, user), pinsBefore = pinsBy(before, user);
    for (const p of pinsAfter) {
      const isNew = !pinsBefore.some(q => q.pinned === p.pinned && q.behind === p.behind);
      if (isNew && p.val >= 3 && (capturedLater(i, p.pinned) || (p.abs && p.by === m.to))) themes.add('pin');
    }
    if (m.captured && pinsBefore.some(q => q.pinned === m.to)) themes.add('pin');
    // skewer: mover slider attacks valuable piece A with lesser B behind, B captured later
    if (DIRS[m.piece]) for (const [df, dr] of DIRS[m.piece]) {
      const ray = rayPieces(after, m.to, df, dr);
      if (ray.length >= 2 && ray[0].p.color === opp && ray[1].p.color === opp &&
          (ray[0].p.type === 'k' || VAL[ray[0].p.type] > VAL[ray[1].p.type]) && VAL[ray[1].p.type] >= 3 && capturedLater(i, ray[1].s)) themes.add('skewer');
    }
    // discovered attack: a different slider newly attacks an enemy piece through the vacated square
    for (const row of after.board()) for (const p of row) {
      if (!p || p.color !== opp) continue;
      const nowA = after.attackers(p.square, user).filter(s => s !== m.to);
      const wasA = new Set(before.attackers(p.square, user));
      for (const s of nowA) {
        if (wasA.has(s)) continue;
        const pc = after.get(s);
        if (!pc || !DIRS[pc.type]) continue;
        // check the from-square lies between s and target
        const [sf, sr] = fr(s), [tf, tr] = fr(p.square), [ff, frr] = fr(m.from);
        const between = (ff - sf) * (tr - sr) === (frr - sr) * (tf - sf) && Math.min(sf, tf) <= ff && ff <= Math.max(sf, tf) && Math.min(sr, tr) <= frr && frr <= Math.max(sr, tr);
        if (between && (p.type === 'k' || VAL[p.type] >= 5 || capturedLater(i, p.square))) themes.add('discoveredAttack');
      }
    }
  });
  // hanging piece: first move captures an undefended piece
  const m1 = userInfo[0];
  if (m1.m.captured && VAL[m1.m.captured] >= 3 && m1.before.attackers(m1.m.to, opp).length === 0) themes.add('hangingPiece');
  // sacrifice: after u1 + reply, user is down ≥2 points relative to the start
  if (info.length >= 2 && info[1].matAfter <= startMat - 2) themes.add('sacrifice');
  return [...themes];
}

function rateRaw(pz, themes) {
  const c = new Chess(pz.fen); play(c, pz.moves[0]);
  const m1 = c.moves({ verbose: true }).find(m => m.lan === pz.moves[1]);
  const n = Math.ceil((pz.moves.length - 1) / 2);
  const DV = { 1: 0, 2: 130, 3: 260, 4: 390, 5: 500, 6: 600, 8: 760, 10: 900, 12: 1030, 14: 1150 };
  const d1 = pz.depths[0], dmax = Math.max(...pz.depths);
  let r = 650 + DV[d1] + Math.max(0, DV[dmax] - DV[d1]) * 0.35;
  r += (n - 1) * 110;
  const quiet = !m1.captured && !m1.san.includes('+') && !m1.promotion;
  if (quiet) r += 230; else if (m1.san.includes('+')) r -= 30; else r -= 70;
  if (themes.includes('sacrifice')) r += 170;
  if (themes.includes('hangingPiece')) r -= 120;
  if (themes.includes('mateIn1')) r -= 80;
  r += Math.max(-100, Math.min(150, (pz.legal - 28) * 5));
  return r;
}

// ================================================================ MAIN
if (!ROLE) {
  const args = process.argv.slice(2);
  const opt = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
  const WORKERS = +opt('workers', 4), POOL = +opt('pool', 700), TARGET = +opt('target', 400), MATES = +opt('mates', 55);
  const MINUTES = +opt('minutes', 90);
  const CKPT = opt('checkpoint', null);
  const OUT = path.join(ROOT, 'web/js/data/puzzles.js');
  const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

  let pool = [];
  if ((opt('resume', false) || opt('verify-only', false)) && CKPT && fs.existsSync(CKPT)) pool = JSON.parse(fs.readFileSync(CKPT, 'utf8'));
  const seen = new Set(pool.map(p => fen4(p.fen)));
  const isMate = p => isMateFor(p.eval);

  async function generate() {
    if (opt('verify-only', false)) return;
    const t0 = Date.now();
    const ws = [];
    await new Promise(resolve => {
      let done = false, lastSave = 0;
      const finish = () => { if (done) return; done = true; ws.forEach(w => w.terminate()); resolve(); };
      for (let i = 0; i < WORKERS; i++) {
        const w = new Worker(__file, { workerData: { role: 'gen', seed: 1000 + i * 7919 + (pool.length * 31) } });
        ws.push(w);
        w.on('message', m => {
          if (m.type === 'err') log('worker err', m.msg.split('\n')[0]);
          if (m.type !== 'cand' || done) return;
          const k = fen4(m.pz.fen);
          if (seen.has(k)) return;
          seen.add(k); pool.push(m.pz);
          const mates = pool.filter(isMate).length;
          if (pool.length % 10 === 0) {
            log(`pool ${pool.length} (mates ${mates}) ${((Date.now() - t0) / 60000).toFixed(1)}min`);
            if (CKPT && pool.length - lastSave >= 10) { fs.writeFileSync(CKPT, JSON.stringify(pool)); lastSave = pool.length; }
          }
          if ((pool.length >= POOL && mates >= MATES) || pool.length >= POOL * 1.6) finish();
        });
        w.on('error', e => log('worker crashed', e));
      }
      setTimeout(finish, MINUTES * 60000);
    });
    if (CKPT) fs.writeFileSync(CKPT, JSON.stringify(pool));
    log(`generation done: ${pool.length} candidates, ${pool.filter(isMate).length} mate`);
  }

  async function runJobs(role, list) {
    const results = new Map();
    let next = 0, finished = 0;
    if (!list.length) return results;
    await new Promise(resolve => {
      const ws = [];
      for (let i = 0; i < WORKERS; i++) {
        const w = new Worker(__file, { workerData: { role, seed: i } });
        ws.push(w);
        const feed = () => { if (next < list.length) { const k = next++; w.postMessage({ type: 'job', key: k, pz: list[k] }); } };
        w.on('message', m => {
          if (m.type === 'ready') feed();
          if (m.type === 'res') {
            results.set(m.key, m.reason); finished++;
            if (finished % 50 === 0) log(`${role} ${finished}/${list.length}`);
            if (finished === list.length) { ws.forEach(x => x.terminate()); resolve(); } else feed();
          }
        });
      }
    });
    return results;
  }

  (async () => {
    const RATED = CKPT && CKPT.replace(/\.json$/, '') + '.rated.json';
    let good;
    if (opt('select-only', false) && RATED && fs.existsSync(RATED)) {
      good = JSON.parse(fs.readFileSync(RATED, 'utf8'));
      for (const p of good) { p.themes = tagThemes(p); p.raw = rateRaw(p, p.themes); }
    } else {
    await generate();
    for (const p of pool) p.themes = tagThemes(p);
    log('verifying all candidates at depth 18 ...');
    const res = await runJobs('verify', pool);
    const reasons = {};
    good = pool.filter((p, i) => { const r = res.get(i); if (r) { const k = r.replace(/[\d\-]+|\(.*\)|[a-h][1-8][a-h][1-8]\w?/g, '').trim(); reasons[k] = (reasons[k] || 0) + 1; } return !r; });
    log(`verification: ${good.length}/${pool.length} passed`, reasons);
    log('measuring shallow-search difficulty ...');
    const dres = await runJobs('rate', good);
    good.forEach((p, i) => { p.depths = dres.get(i); p.raw = rateRaw(p, p.themes); });
    if (RATED) fs.writeFileSync(RATED, JSON.stringify(good));
    }
    const rh = {};
    for (const p of good) { const b = Math.floor(p.raw / 200) * 200; rh[b] = (rh[b] || 0) + 1; }
    log('raw heuristic distribution', rh, 'mates', good.filter(p => p.themes.includes('mate')).length);

    // rating: raw heuristic, clamped and lightly spread to 600-2600 by blending with rank
    good.sort((a, b) => a.raw - b.raw);
    good.forEach((p, i) => {
      const pct = good.length > 1 ? i / (good.length - 1) : 0.5;
      const byRank = 600 + pct * 2000;
      p.rating = Math.round(Math.max(600, Math.min(2600, 0.5 * p.raw + 0.5 * byRank)) / 5) * 5;
    });

    // select TARGET balanced over 200-point buckets, all mates first (up to 25%)
    const chosen = new Set();
    const mates = good.filter(p => p.themes.includes('mate')).sort(() => 0.5 - Math.random());
    mates.slice(0, Math.max(40, Math.floor(TARGET * 0.25))).forEach(p => chosen.add(p));
    const buckets = Array.from({ length: 10 }, () => []);
    for (const p of good) if (!chosen.has(p)) buckets[Math.min(9, Math.floor((p.rating - 600) / 200))].push(p);
    buckets.forEach(b => b.sort(() => 0.5 - Math.random()));
    while (chosen.size < TARGET && buckets.some(b => b.length)) for (const b of buckets) if (b.length && chosen.size < TARGET) chosen.add(b.pop());
    const final = [...chosen].sort((a, b) => a.rating - b.rating);

    const lines = final.map((p, i) => `{id:'p${String(i + 1).padStart(4, '0')}',fen:'${p.fen}',moves:[${p.moves.map(m => `'${m}'`).join(',')}],rating:${p.rating},themes:[${p.themes.map(t => `'${t}'`).join(',')}]}`);
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, `// Generated by tools/gen-puzzles.mjs — original positions from engine self-play, verified at depth 18.\nexport const PUZZLES = [\n${lines.join(',\n')}\n];\n`);

    // report
    const hist = {};
    for (const p of final) { const b = Math.floor(p.rating / 200) * 200; hist[b] = (hist[b] || 0) + 1; }
    const tc = {};
    for (const p of final) for (const t of p.themes) tc[t] = (tc[t] || 0) + 1;
    log(`wrote ${final.length} puzzles -> ${OUT}`);
    log('ratings', hist);
    log('themes', Object.entries(tc).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(' '));
    process.exit(0);
  })();
}
