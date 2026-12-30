// 🤖 Share with AI: pick what to include (stats, game list, PGNs, FENs, mistakes, study plan…), get plain text,
// then send it anywhere through the system share menu — Messages, Notes, ChatGPT/Claude/Gemini apps, Mail, Copy.
import { el, store, toast, isNative, native, copyText } from './util.js';
import { Chess } from './vendor/chess.js';
import { allGames, SOURCES, TCS, ccUser } from './gamesdb.js';
import { trueElo, analysisOf, CAT_NAMES } from './analyzeall.js';
import { rating, streakDays } from './history.js';

const PARTS = [
  ['prompt', '🧠 Coach prompt', 'Asks the AI to coach you from what follows', true],
  ['stats', '📊 My stats', 'Ratings, True Elo, win/loss/draw, streak', true],
  ['skills', '🎯 Skills & study plan', 'Ratings by time control, colour and skill; weak spots', true],
  ['openings', '📖 Openings', 'Your results with each opening', true],
  ['list', '📋 Game list', 'Players, ratings, result, accuracy, blunders', true],
  ['pgn', '♟ Game PGNs', 'Every move of each game', false],
  ['fen', '🧩 Final positions (FEN)', 'Where each game ended', false],
  ['mistakes', '❌ My mistakes (FEN + best move)', 'Positions where you went wrong', false],
];
const COUNTS = [['Last 10', 10], ['Last 25', 25], ['Last 50', 50], ['All shown', 0]];

/** list = the games currently shown in My games (after filters) */
export async function shareWithAI(list) {
  const pref = { parts: Object.fromEntries(PARTS.map(p => [p[0], p[3]])), count: 25, anon: false, ...(store.get('shareAI', {}) || {}) };
  const size = el('span.muted.small');
  const preview = el('textarea.share-preview', { rows: 8, readOnly: true });
  const update = () => { store.set('shareAI', pref); const t = buildText(list, pref); preview.value = t; size.textContent = `${t.length.toLocaleString()} characters · ${pickGames(list, pref).length} games`; return t; };
  const chip = (on, label, sub, fn) => { const b = el('button.share-chip' + (on ? '.on' : ''), { title: sub, onclick: () => { b.classList.toggle('on'); fn(b.classList.contains('on')); update(); } }, el('b', label), el('span.small.muted', sub)); return b; };
  const countSeg = el('div.seg.small', COUNTS.map(([l, n]) => { const b = el('button' + (pref.count === n ? '.on' : ''), { onclick: () => { pref.count = n; [...countSeg.children].forEach(x => x.classList.toggle('on', x === b)); update(); } }, l); return b; }));
  const close = () => wrap.remove();
  const send = async how => {
    const t = update(); if (!t.trim()) return toast('Pick at least one thing to share', 'bad');
    if (how === 'copy') return copyText(t);
    if (how === 'file') return saveTxt(t);
    if (await shareText(t, 'My chess games')) close();
  };
  const wrap = el('div.modal-wrap', { onclick: e => { if (e.target === wrap) close(); } }, el('div.modal.share-ai',
    el('div.row', el('h2.grow', '🤖 Share with AI'), el('button.icon-btn', { onclick: close, title: 'Close' }, '✕')),
    el('p.muted.small', 'Choose what to include. It becomes plain text you can send to an AI chat, text to someone, or keep in Notes. Nothing is sent until you choose where.'),
    el('div.share-grid', PARTS.map(([k, label, sub]) => chip(pref.parts[k], label, sub, v => pref.parts[k] = v))),
    el('div.row.wrap', el('span.small', 'Games:'), countSeg,
      chip(pref.anon, '🙈 Hide my name', 'Shows "Me" instead of your username', v => pref.anon = v)),
    el('details', el('summary.small', 'Preview'), preview), size,
    el('div.row.wrap.share-actions',
      el('button.btn.primary', { onclick: () => send('share') }, '📤 Share…'),
      el('button.btn', { onclick: () => send('copy') }, '📋 Copy'),
      el('button.btn', { onclick: () => send('file') }, '⤓ Save .txt'))));
  document.body.append(wrap); update();
}

/** System share menu with plain text. Falls back to copying on older app versions and plain browsers. */
export async function shareText(text, title = 'Chess') {
  if (isNative) {
    try { const r = await native('shareText', { text, title }); return r !== false; }
    catch { await copyText(text); toast('Copied — paste it anywhere (update the app for the share menu)'); return true; }
  }
  if (navigator.share) { try { await navigator.share({ title, text }); return true; } catch (e) { if (e.name === 'AbortError') return false; } }
  await copyText(text); return true;
}
function saveTxt(t) {
  const name = `chess-for-ai-${new Date().toISOString().slice(0, 10)}.txt`;
  if (isNative) return native('saveFile', { name, text: t }).then(p => p && toast('Saved ' + p, 'good')).catch(() => {});
  const a = el('a', { href: URL.createObjectURL(new Blob([t], { type: 'text/plain' })), download: name }); a.click();
}

const pickGames = (list, p) => p.count ? list.slice(0, p.count) : list;
const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '–';
function finalFen(pgn) { try { const c = new Chess(); c.loadPgn(pgn); return c.fen(); } catch { return null; } }
function opening(g) { const a = analysisOf(g.key); return a?.opening || (g.pgn?.match(/\[(?:Opening|ECOUrl) "([^"]+)"/)?.[1] || '').replace(/.*\/openings\//, '').replace(/-/g, ' ') || null; }

export function buildText(list, p) {
  const games = pickGames(list, p), P = p.parts, out = [];
  const me = ccUser();
  const hide = s => (!p.anon || !s) ? s : [me, ...store.get('myNames', [])].filter(Boolean).reduce((t, n) => t.replace(new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), 'Me'), s);
  const who = g => g.userColor === 'w' ? 'White' : g.userColor === 'b' ? 'Black' : '?';
  const res = { W: 'Win', L: 'Loss', D: 'Draw' };
  if (P.prompt) out.push("I'm learning chess (rated under about 1000). Below is my data from my chess trainer app. Please act as my coach: find patterns in my results and mistakes, tell me my 3 biggest weaknesses in plain language, and give me a simple 2-week practice plan. Where there are positions, explain what I should have looked for.", '');
  if (P.stats) {
    const W = games.filter(g => g.res === 'W').length, L = games.filter(g => g.res === 'L').length, D = games.filter(g => g.res === 'D').length;
    const r = trueElo(); const accs = games.map(g => analysisOf(g.key)?.accuracy ?? g.accuracy).filter(x => x != null);
    out.push(...['## My stats',
      `- Games shared: ${games.length} (${W} wins, ${L} losses, ${D} draws · win rate ${pct(W, games.length)})`,
      r ? `- True Elo (estimated from analysed games): ${r.rating} from ${r.games} games` : '',
      `- App ratings: vs bots ${rating('bots')}, puzzles ${rating('puzzles')}, best Puzzle Sprint ${Math.max(rating('rush') || 0, store.get('best', {}).rush || 0)}`,
      accs.length ? `- Average accuracy: ${(accs.reduce((a, b) => a + b, 0) / accs.length).toFixed(1)} over ${accs.length} analysed games` : '',
      `- Current streak: ${streakDays()} days`,
      `- Sources: ${Object.entries(SOURCES).map(([k, n]) => [n, games.filter(g => g.source === k).length]).filter(x => x[1]).map(([n, c]) => `${n} ${c}`).join(', ')}`].filter(Boolean), '');
  }
  if (P.skills) {
    const r = trueElo();
    if (r) {
      out.push('## Skills (estimated ratings)');
      Object.entries(r.tcs).forEach(([k, x]) => out.push(`- ${TCS[k]}: ${x.rating} (${x.n} games)`));
      ['w', 'b'].forEach(k => r.colors[k] && out.push(`- As ${k === 'w' ? 'White' : 'Black'}: ${r.colors[k].rating} (${r.colors[k].n} games)`));
      Object.entries(r.cats).forEach(([k, c]) => c.rating != null && out.push(`- ${CAT_NAMES[k]}: ${c.rating}`));
      (r.plan?.focus || []).forEach((f, i) => out.push(`- Weak spot ${i + 1}: ${f.name} (${f.rating}, ${f.gap}) — ${f.why}`));
      out.push('');
    } else out.push('## Skills', '- Not analysed yet (no engine analysis of my games).', '');
  }
  if (P.openings) {
    const m = {}; games.forEach(g => { const o = opening(g); if (!o) return; const x = m[o] ||= { n: 0, W: 0, L: 0, D: 0 }; x.n++; x[g.res] = (x[g.res] || 0) + 1; });
    const rows = Object.entries(m).sort((a, b) => b[1].n - a[1].n).slice(0, 15);
    if (rows.length) out.push('## Openings', ...rows.map(([o, x]) => `- ${o}: ${x.n} games, ${x.W}W ${x.L}L ${x.D}D (${pct(x.W + x.D / 2, x.n)} score)`), '');
  }
  if (P.list || P.pgn || P.fen) {
    out.push(`## Games (newest first)`);
    games.forEach((g, i) => {
      const a = analysisOf(g.key), acc = a?.accuracy ?? g.accuracy;
      const line = [`${i + 1}. ${new Date(g.date).toISOString().slice(0, 10)}`, hide(`${g.white} vs ${g.black}`), g.opp?.rating ? `opponent ${g.opp.rating}` : '', g.myRating ? `me ${g.myRating}` : '',
        `I was ${who(g)}`, res[g.res] || 'Unknown result', g.how, TCS[g.tc], SOURCES[g.source]].filter(Boolean).join(' · ');
      out.push(P.list || !(P.pgn || P.fen) ? line : `${i + 1}. ${hide(`${g.white} vs ${g.black}`)}`);
      if (P.list && a) out.push(`   accuracy ${acc?.toFixed?.(1) ?? '–'}, ${a.blunders} blunders, ${a.mistakes} mistakes, ${a.inacc} inaccuracies, avg loss ${Math.round(a.acpl || 0)} cp${opening(g) ? `, opening: ${opening(g)}` : ''}`);
      else if (P.list && acc != null) out.push(`   accuracy ${acc.toFixed(1)}`);
      if (P.fen) { const f = finalFen(g.pgn); if (f) out.push(`   Final FEN: ${f}`); }
      if (P.pgn && g.pgn) out.push('', hide(g.pgn.trim()), '');
    });
    out.push('');
  }
  if (P.mistakes) {
    const keys = new Set(games.map(g => g.key));
    const ms = store.get('mistakes', []).filter(m => !m.game || keys.has(m.game)).slice(0, 40);
    if (ms.length) out.push('## My mistakes (position before my move)', ...ms.map((m, i) => `${i + 1}. FEN ${m.fen} · I played ${m.played || '?'} (${m.cls || 'mistake'}) · engine best line: ${(m.best || []).join(' ')}`), '');
    else out.push('## My mistakes', '- None recorded yet (run Analyze all first).', '');
  }
  const body = out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return body ? `# My chess (from the Chess trainer app)\n\n${body}\n` : '';
}
