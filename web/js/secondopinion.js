// 🧠 Second opinion: what several engines (and a human-like Maia at your level) think about one position.
import { el, modal } from './util.js';
import { engineFor, panelIds, catalogById, installedEngines, isInstalled } from './engines.js';
import { trueElo } from './analyzeall.js';
import { rating } from './history.js';
import { uciToSan, pvToSan, evalText, explainMove } from './analysis.js';

export const isMaia = id => id?.startsWith('maia');
/** go-parameters that suit each engine */
export const goFor = (id, ms = 1200) => isMaia(id) ? { nodes: 1 } : { movetime: ms };

export async function opinions(fen, { ms = 1200, ids } = {}) {
  await installedEngines();
  const my = trueElo()?.rating ?? rating('bots');
  const list = ids || panelIds(my);
  if (!list.some(isMaia)) { const m = 'maia-' + Math.max(1100, Math.min(1900, Math.round(my / 100) * 100)); if (isInstalled(m)) list.push(m); }
  const turn = fen.split(' ')[1] === 'w' ? 1 : -1;
  const res = await Promise.all(list.map(async id => {
    const e = engineFor(id, 'opinion-' + id);
    const r = await Promise.race([e.analyse(fen, goFor(id, ms)), new Promise(ok => setTimeout(() => ok(null), ms * 3 + 6000))]);
    if (!r || !r.bestmove || r.bestmove === '(none)') { e.stop?.(); return null; }
    const l = r.lines[0];
    return { id, name: catalogById(id)?.name || id, best: r.bestmove, san: r.bestmove ? uciToSan(fen, r.bestmove) : '—', pv: l ? pvToSan(fen, l.pv, 6) : [],
      eval: isMaia(id) ? null : l ? evalText(l.cp != null ? l.cp * turn : null, l.mate != null ? l.mate * turn : null) : '', why: l && r.bestmove ? explainMove(fen, r.bestmove, l, l).slice(0, 2).join(' · ') : '' };
  }));
  return res.filter(Boolean);
}

export async function openSecondOpinion(fen) {
  const box = el('div.so-box', el('div.muted', 'Asking the engines…'));
  modal('🧠 Second opinion', box);
  const res = await opinions(fen);
  const votes = {}; res.forEach(r => { if (r.best) votes[r.best] = (votes[r.best] || 0) + 1; });
  const top = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
  box.replaceChildren(
    top ? el('div.so-consensus', `Consensus: `, el('b', uciToSan(fen, top[0])), el('span.muted', ` (${top[1]} of ${res.length} engines)`)) : '',
    ...res.map(r => el('div.so-row', el('div.so-name', isMaia(r.id) ? '🧑 ' + r.name : '⚙️ ' + r.name),
      el('div.grow', el('b', r.san), r.eval ? el('span.muted', '  ' + r.eval) : '', isMaia(r.id) ? el('div.muted.small', 'What a human at this rating would most likely play') : el('div.muted.small', r.pv.join(' ')), r.why && !isMaia(r.id) ? el('div.small', r.why) : ''))),
    res.length < 2 ? el('p.muted.small', 'Only the built-in engine is installed here. In the Mac app, Stockfish 7–19, Lc0, Maia and more give several opinions.') : '');
}
