// Demo data for App Store screenshots and App Review: started only by the `-demoData` launch argument
// (the native shell sets window.__demoData). Fills an empty profile once with plausible progress so screens aren't blank.
import { store, uid } from './util.js';

export const DEMO_GAMES = [
  { white: 'You', black: 'Rowan', botId: 'lvl-1250', userColor: 'w', result: '1-0', reason: 'checkmate', accuracy: { w: 88, b: 61 },
    pgn: '1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5# 1-0' },
  { white: 'Maple', black: 'You', botId: 'lvl-1300', userColor: 'b', result: '1/2-1/2', reason: 'agreement', accuracy: { w: 82, b: 84 },
    pgn: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 11. Nbd2 Bb7 12. Bc2 Re8 13. Nf1 Bf8 14. Ng3 g6 1/2-1/2' },
  { white: 'You', black: 'Quill', botId: 'lvl-1350', userColor: 'w', result: '1-0', reason: 'resignation', accuracy: { w: 79, b: 70 },
    pgn: '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 Nbd7 7. Rc1 c6 8. Bd3 dxc4 9. Bxc4 Nd5 10. Bxe7 Qxe7 11. O-O Nxc3 12. Rxc3 e5 13. Qc2 e4 14. Nd2 Nf6 15. a3 Bg4 16. b4 a6 17. Rfc1 Rad8 1-0' },
  { white: 'Juniper', black: 'You', botId: 'lvl-1400', userColor: 'b', result: '1-0', reason: 'resignation', accuracy: { w: 86, b: 66 },
    pgn: '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e5 7. Nb3 Be6 8. f3 Be7 9. Qd2 O-O 10. O-O-O Nbd7 11. g4 b5 12. g5 b4 13. Ne2 Ne8 14. f4 a5 15. f5 1-0' },
];

export function seedDemo() {
  if (!window.__demoData || store.get('demoSeeded', false)) return;
  const day = 86400e3, now = Date.now();
  const iso = t => new Date(t).toISOString().slice(0, 10);
  // 12-day streak of puzzles and games
  const activity = {};
  for (let i = 0; i < 12; i++) activity[iso(now - i * day)] = { puzzles: 3 + (i * 7) % 9, games: i % 3 === 0 ? 1 : 0, lessons: i % 4 === 0 ? 1 : 0 };
  store.set('activity', activity);
  // ratings that climbed over the last month
  const hist = (from, to) => Array.from({ length: 30 }, (_, i) => [now - (29 - i) * day, Math.round(from + (to - from) * (i / 29) + Math.sin(i * 1.7) * 18)]);
  store.set('ratings', { bots: 1340, puzzles: 1485, rush: 27 });
  store.set('ratingHistory', { bots: hist(1080, 1340), puzzles: hist(1210, 1485) });
  store.set('best', { rush: 27 });
  const tag = (g, d) => `[Event "Casual game"]\n[Date "${new Date(d).toISOString().slice(0, 10).replace(/-/g, '.')}"]\n[White "${g.white}"]\n[Black "${g.black}"]\n[Result "${g.result}"]\n\n${g.pgn}`;
  store.set('games', DEMO_GAMES.map((g, i) => { const d = now - (i * 2 + 1) * day; return { id: uid(), date: d, mode: 'bot', ...g, pgn: tag(g, d) }; }));
  store.set('demoSeeded', true);
  // Lessons from the first two courses, then every badge the sample data has earned (set directly: no pop-ups in screenshots).
  import('./data/lessons.js').then(({ COURSES }) => {
    const done = {}; for (const c of (COURSES || []).slice(0, 2)) for (const l of c.lessons || []) done[c.id + '/' + l.id] = now - day;
    store.set('lessonsDone', done);
  }).catch(() => {}).finally(() => import('./achievements.js').then(({ ACHIEVEMENTS }) => {
    const got = {}; for (const a of ACHIEVEMENTS) { try { if (a[5] && a[5]()) got[a[0]] = now - day; } catch { /* skip */ } }
    store.set('achievements', got);
  }).catch(() => {}));
}
