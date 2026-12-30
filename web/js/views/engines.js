// ⚙️ Engines: every engine, which job each one does, engine-vs-engine arena with commentary, and round-robin tournaments.
import { el, store, toast, sleep } from '../util.js';
import { GameView, GameModel, MoveList } from '../gameview.js';
import { CATALOG, catalogById, installedEngines, isInstalled, engineFor, bestAnalysisId, panelIds } from '../engines.js';
import { goFor, isMaia } from '../secondopinion.js';
import { explainMove, evalText, lineCp } from '../analysis.js';
import { play as sfx, playMove } from '../sound.js';
import { go } from '../app.js';
import { PROVIDERS, aiSettings, setAiSettings, aiPlayers, addAiPlayer, removeAiPlayer, isAi, aiName, aiMove, aiChat, keyStatus, saveKey, FreeModel, toSanSafe, legalUcis } from '../ai.js';
import { isNative, isStore } from '../util.js';
import { BUILTIN_ID, CORE } from '../engine.js';

const ALL_SQ = [...'abcdefgh'].flatMap(f => [1, 2, 3, 4, 5, 6, 7, 8].map(r => f + r));
const pname = id => id === 'you' ? '🧑 You' : isAi(id) ? aiName(id) : (catalogById(id)?.name || id);
const withTimeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);

const ROLES = [['Analysis, review, coach, Explain, Analyze all', () => bestAnalysisId()], ['Second opinion panel', () => panelIds(1000).join(', ')], ['Bots 50–1050', () => (CORE ? 'Built-in engine' : 'Stockfish') + ' + human mistake model'], ['Bots 1100–1900', () => isInstalled('maia-1100') ? 'Maia (human-like)' : 'Stockfish (UCI_Elo)'], ['Bots 1950+', () => bestAnalysisId()]];

export default {
  id: 'engines', title: 'Engines', icon: '⚙️',
  async mount(main) {
    const S = this.s = { tab: 'list', a: store.get('arenaA', bestAnalysisId()), b: store.get('arenaB', BUILTIN_ID), ms: 300 };
    const layout = el('div.view.split'); main.append(layout);
    S.gv = new GameView(layout, {
      getDests: () => { if (!S.humanTurn) return null; if (!aiSettings().illegal) return S.model.dests(); const t = S.model.turn; const d = new Map(); for (const [sq, p] of Object.entries(S.gv.board.pos || {})) if (p[0] === t) d.set(sq, ALL_SQ.filter(x => x !== sq)); if (d.size) return d; return S.model.dests(); },
      onMove: (f, t, p) => { const r = S.humanResolve; S.humanResolve = null; S.humanTurn = false; r && r(f + t + (p || '')); } });
    S.panel = el('div.panel'); layout.append(S.panel);
    await installedEngines(true);
    S.gv.show(new GameModel(), { animate: false });
    this.render();
  },
  unmount() { const S = this.s; S.dead = true; S.stop = true; S.gv.destroy(); },
  render() {
    const S = this.s;
    const tabs = el('div.seg.small', [['list', '📋 Engines'], ['arena', '⚔️ Arena'], ['tour', '🏆 Tournament'], ['ai', '🤖 AI']].map(([k, l]) => el('button' + (S.tab === k ? '.on' : ''), { onclick: () => { S.tab = k; this.render(); } }, l)));
    S.body = el('div.panel-scroll');
    S.panel.replaceChildren(el('div.panel-head', el('h2', '⚙️ Engines'), tabs), S.body);
    this[S.tab]();
  },
  list() {
    const S = this.s; const inst = CATALOG.filter(e => isInstalled(e.id)).length;
    const shown = isStore ? CATALOG.filter(e => isInstalled(e.id)) : CATALOG;
    const fam = {}; for (const e of shown) (fam[e.family === e.name ? 'Other engines' : e.family] = fam[e.family === e.name ? 'Other engines' : e.family] || []).push(e);
    S.body.replaceChildren(
      el('div.muted.small', isStore ? 'The app picks the engine for each job automatically:' : `${inst} of ${CATALOG.length} engines installed. The app picks the best one for each job automatically:`),
      el('div.card', ...ROLES.map(([k, f]) => el('div.kv', el('span', k), el('b', String(f()).split(', ').map(id => catalogById(id)?.name || id).join(', '))))),
      ...Object.entries(fam).map(([f, list]) => [el('h4', f), ...list.map(e => el('div.eng-row' + (isInstalled(e.id) ? '' : '.off'), el('span', isInstalled(e.id) ? '✅' : '⬜'), el('div.grow', el('b', e.name), el('div.muted.small', e.desc || `≈ ${e.elo} engine-list rating${e.year ? ' · ' + e.year : ''}`))))]).flat(),
      isStore ? '' : el('p.muted.small', 'Native engines live in ~/Library/Application Support/Chess/engines and are built from their open-source code by engines/build-engines.sh.'));
  },
  players() { return [...CATALOG.filter(e => isInstalled(e.id)).map(e => [e.id, e.name]), ...aiPlayers().map(a => [a.id, aiName(a.id)])]; },
  picker(key) { const S = this.s; return el('select', { onchange: e => { S[key] = e.target.value; store.set(key === 'a' ? 'arenaA' : 'arenaB', S[key]); } },
    el('option', { value: 'you', selected: S[key] === 'you' }, '🧑 You'), ...this.players().map(([id, n]) => el('option', { value: id, selected: S[key] === id }, n))); },
  /** one move from any player: engine, AI or you. returns {uci, comment, evalText} */
  async think(id, m, e, usage) {
    const S = this.s; const fen = m.fen; const white = m.turn === 'w';
    if (id === 'you') { S.humanTurn = true; return { uci: await new Promise(r => { S.humanResolve = r; S.stopHuman = () => r(null); }) }; }
    if (isAi(id)) {
      const opp = pname(white ? S.cur.b : S.cur.a);
      const r = await aiMove(id, m, { usage, opponent: opp });
      if (r.capped) return { capped: true };
      return { uci: r.uci, comment: r.comment, note: r.random ? 'gave no usable move → random move' : r.legal === false ? 'illegal move!' : '' };
    }
    const r = await withTimeout(e.analyse(fen, goFor(id, S.ms)), Math.max(8000, S.ms * 4));
    let uci = r?.bestmove && r.bestmove !== '(none)' ? r.bestmove : null; let note = '';
    if (!uci) { const pool = legalUcis(fen); uci = pool[Math.floor(Math.random() * pool.length)] || null; note = 'engine confused by the position → random move'; }
    const l = r?.lines?.[0]; const t = white ? 1 : -1;
    return { uci, note, line: l, evalText: l && !isMaia(id) ? evalText(l.cp != null ? l.cp * t : null, l.mate != null ? l.mate * t : null) : '' };
  },
  arena() {
    const S = this.s; S.log = el('div.arena-log'); S.usageBox = el('div.muted.small');
    const set = aiSettings(); const anyAi = isAi(S.a) || isAi(S.b);
    S.chatLog = el('div.chat-log'); const q = el('input', { placeholder: 'Ask an AI about this position…' });
    const chatSel = el('select', aiPlayers().map(a => el('option', { value: a.id }, aiName(a.id))));
    S.chatHist = S.chatHist || [];
    const ask = async () => { const txt = q.value.trim(); if (!txt || !chatSel.value) return; q.value = ''; S.chatLog.append(el('div.chat-me', txt)); const box = el('div.chat-ai.muted', '…'); S.chatLog.append(box);
      try { const r = await aiChat(chatSel.value, (S.model || new GameModel()).fen, S.chatHist.slice(-6), txt); box.textContent = r.text; box.classList.remove('muted'); S.chatHist.push({ role: 'user', content: txt }, { role: 'assistant', content: r.text }); } catch (e) { box.textContent = '⚠️ ' + e.message; } };
    S.body.replaceChildren(el('div.field', el('label', '♔ White'), this.picker('a')), el('div.field', el('label', '♚ Black'), this.picker('b')),
      el('div.field', el('label', 'Engine time per move'), el('div.seg.small', [[100, '0.1 s'], [300, '0.3 s'], [1000, '1 s'], [3000, '3 s']].map(([v, l]) => el('button' + (S.ms === v ? '.on' : ''), { onclick: () => { S.ms = v; this.arena(); } }, l)))),
      el('div.row', el('label.check.small', el('input', { type: 'checkbox', checked: set.illegal, onchange: e => setAiSettings({ illegal: e.target.checked }) }), ' Illegal moves allowed'),
        el('label.check.small', el('input', { type: 'checkbox', checked: set.commentary, onchange: e => setAiSettings({ commentary: e.target.checked }) }), ' Commentary')),
      el('div.row', el('button.btn.primary', { onclick: () => this.runArena() }, '▶ Start match'), el('button.btn', { onclick: () => { S.stop = true; S.stopHuman?.(); } }, '■ Stop')),
      S.usageBox, S.log,
      aiPlayers().length ? el('details.card', el('summary', '💬 Chat with an AI (not capped)'), el('div.row', chatSel), S.chatLog, el('div.row', q, el('button.btn', { onclick: ask }, 'Ask'))) : '',
      !aiPlayers().length ? el('p.muted.small', 'Add AI players (Claude, GPT, Gemini…) in the 🤖 AI tab.') : '');
    q.addEventListener('keydown', e => { if (e.key === 'Enter') ask(); });
  },
  async runArena() {
    const S = this.s; S.stop = false; S.cur = { a: S.a, b: S.b };
    const m = S.model = new FreeModel(); S.gv.show(m, { animate: false });
    S.gv.setPlayers({ name: pname(S.a) }, { name: pname(S.b) }); S.gv.setOrientation(S.b === 'you' && S.a !== 'you' ? 'black' : 'white');
    const eng = id => id === 'you' || isAi(id) ? null : engineFor(id, id === S.a ? 'arena-w' : 'arena-b');
    const ea = eng(S.a), eb = S.b === S.a ? engineFor(S.b, 'arena-b') : eng(S.b); ea?.newGame?.(); eb?.newGame?.();
    const usage = { w: { tok: 0 }, b: { tok: 0 } }; const cap = aiSettings().cap;
    const showUsage = () => { const parts = []; if (isAi(S.a)) parts.push(`White ${usage.w.tok.toLocaleString()}`); if (isAi(S.b)) parts.push(`Black ${usage.b.tok.toLocaleString()}`); S.usageBox.textContent = parts.length ? `🔢 AI tokens this game: ${parts.join(' · ')}${cap ? ` (cap ${cap.toLocaleString()} each)` : ''}` : ''; };
    S.log.replaceChildren(); showUsage();
    while (!S.stop && !S.dead) {
      const st = m.status(); if (st.over || m.moves.length > 300) { S.log.prepend(el('div.arena-end', `🏁 ${st.over ? st.result : '1/2-1/2'} — ${st.reason || 'move limit'}`)); sfx('end'); break; }
      const white = m.turn === 'w'; const id = white ? S.a : S.b; const fen = m.fen;
      let r; try { r = await this.think(id, m, white ? ea : eb, white ? usage.w : usage.b); } catch (err) { S.log.prepend(el('div.arena-end', `⚠️ ${pname(id)}: ${err.message}`)); break; }
      showUsage();
      if (r.capped) { S.log.prepend(el('div.arena-end', `⏸ ${pname(id)} reached the usage cap — game stopped.`)); break; }
      if (S.stop || S.dead || !r.uci) break;
      const allow = aiSettings().illegal;
      const mv = m.play(r.uci, { allowIllegal: allow }); if (!mv) { if (id === 'you') { toast('Not a legal move'); continue; } S.log.prepend(el('div.arena-end', `⚠️ ${pname(id)} could not move`)); break; }
      playMove(mv, mv.check); S.gv.show(m);
      if (r.line && !isMaia(id)) { const t = white ? 1 : -1; S.gv.setEval(r.line.cp != null ? r.line.cp * t : null, r.line.mate != null ? r.line.mate * t : null); }
      // commentary: AIs say their own; engines get a short explanation
      let why = '';
      if (aiSettings().commentary) { if (isAi(id)) why = r.comment ? '💬 ' + r.comment : ''; else if (r.line && !mv.illegal) why = explainMove(fen, r.uci, r.line, r.line).slice(0, 2).join(' · '); }
      S.log.prepend(el('div.arena-move', el('b', `${Math.ceil(m.moves.length / 2)}${white ? '.' : '…'} ${mv.san}`), el('span.muted', ` ${pname(id)}${r.evalText ? ' · ' + r.evalText : ''}`), r.note ? el('span.bad-txt', ' · ' + r.note) : '', why ? el('div.small', why) : ''));
      await sleep(isAi(S.a) || isAi(S.b) || S.a === 'you' || S.b === 'you' ? 30 : 80);
    }
    S.humanTurn = false;
  },
  async ai() {
    const S = this.s; const st = await keyStatus(); const set = aiSettings();
    const provSel = el('select', Object.entries(PROVIDERS).map(([k, p]) => el('option', { value: k }, p.name)));
    const modelIn = el('input', { list: 'ai-models', placeholder: 'model name' }); const dl = el('datalist#ai-models');
    const fillModels = () => { dl.replaceChildren(...PROVIDERS[provSel.value].models.map(m => el('option', { value: m }))); modelIn.value = PROVIDERS[provSel.value].models[0]; };
    provSel.onchange = fillModels; fillModels();
    S.body.replaceChildren(
      !isNative ? el('p.bad-txt', 'AI players work in the Mac app (keys are kept in your Mac\'s Keychain).') : '',
      el('h4', '🔑 API keys'), el('p.muted.small', 'Saved in the macOS Keychain, never in the app\'s files. Each key is only ever sent to that company\'s own API.'),
      ...Object.entries(PROVIDERS).filter(([, p]) => !p.noKey).map(([k, p]) => { const inp = el('input', { type: 'password', placeholder: st[k] ? '•••••• saved' : 'paste key', autocomplete: 'off' });
        return el('div.key-row', el('div', el('span', st[k] ? '✅ ' : '⬜ '), el('b', p.icon + ' ' + p.name), el('span.muted.small', '  · key from ' + p.keyUrl)), el('div.row', inp,
          el('button.btn.small', { onclick: async () => { await saveKey(k, inp.value); inp.value = ''; toast('Key saved', 'good'); this.ai(); } }, 'Save'),
          st[k] ? el('button.btn.small', { onclick: async () => { await saveKey(k, ''); this.ai(); } }, 'Remove') : '')); }),
      el('div.eng-row', el('span', '🦙'), el('div.grow', el('b', 'Ollama'), el('div.muted.small', 'Free AI models running on this Mac, no key and no usage — install from ollama.com, then e.g. "ollama pull llama3.2".'))),
      el('h4', '🤖 AI players'),
      el('div.row', provSel, modelIn, dl, el('button.btn.primary', { onclick: () => { if (!modelIn.value.trim()) return; addAiPlayer(provSel.value, modelIn.value.trim()); this.ai(); } }, '+ Add')),
      ...aiPlayers().map(a => el('div.eng-row', el('span', st[a.provider] || PROVIDERS[a.provider]?.noKey ? '✅' : '⚠️'), el('div.grow', el('b', aiName(a.id)), el('div.muted.small', PROVIDERS[a.provider]?.name + (st[a.provider] || PROVIDERS[a.provider]?.noKey ? '' : ' · needs a key'))), el('button.btn.small', { onclick: () => { removeAiPlayer(a.id); this.ai(); } }, '🗑'))),
      el('h4', '⚙️ How AIs play'),
      el('label.check', el('input', { type: 'checkbox', checked: set.illegal, onchange: e => setAiSettings({ illegal: e.target.checked }) }), ' Illegal moves allowed — anything an AI (or you) plays goes on the board, and the AIs are never told it was illegal. Off: an illegal answer gets one retry, then a random legal move.'),
      el('label.check', el('input', { type: 'checkbox', checked: set.commentary, onchange: e => setAiSettings({ commentary: e.target.checked }) }), ' Commentary — each AI adds a short comment on its move (about twice the tokens). Engines get an explanation line too.'),
      el('div.field', el('label', 'Usage cap per AI per game (tokens, 0 = no cap). Chat is never capped.'), el('input', { type: 'number', min: 0, step: 5000, value: set.cap, onchange: e => setAiSettings({ cap: Math.max(0, +e.target.value || 0) }) })),
      el('p.muted.small', 'Each move sends only the position (FEN), the last 10 moves and the legal moves, and asks for one short reply — about 300–600 tokens per move. Cheapest picks: Claude Haiku 5.5, gemini-2.5-flash-lite, gpt-5-nano, or Ollama for free.'));
  },
  tour() {
    const S = this.s; S.sel = S.sel || new Set(this.players().slice(0, 4).map(p => p[0]));
    S.table = el('div');
    S.body.replaceChildren(el('div.muted.small', 'Pick engines for a round-robin (each pair plays twice, swapping colours). Fast games: 0.1 s per move.'),
      ...this.players().map(([id, n]) => el('label.check.small', el('input', { type: 'checkbox', checked: S.sel.has(id), onchange: x => x.target.checked ? S.sel.add(id) : S.sel.delete(id) }), ' ' + n)), el('div.muted.small', 'AI players use the usage cap per game; the tournament counts total AI tokens.'), S.tokBox = el('div.muted.small'),
      el('div.row', el('button.btn.primary', { onclick: () => this.runTour() }, '🏆 Start tournament'), el('button.btn', { onclick: () => { S.stop = true; } }, '■ Stop')), S.table);
  },
  async runTour() {
    const S = this.s; const ids = [...S.sel]; if (ids.length < 2) return toast('Pick at least two engines'); S.stop = false;
    const pts = Object.fromEntries(ids.map(i => [i, 0])), played = Object.fromEntries(ids.map(i => [i, 0]));
    const pairs = []; for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { pairs.push([ids[i], ids[j]], [ids[j], ids[i]]); }
    const draw = (cur) => S.table.replaceChildren(el('h4', cur || 'Standings'), el('table.cmp', el('tr', el('th', 'Engine'), el('th', 'Points'), el('th', 'Games')),
      ...ids.sort((a, b) => pts[b] - pts[a]).map(i => el('tr', el('td', pname(i)), el('td', pts[i]), el('td', played[i])))));
    draw();
    let total = 0;
    for (const [w, b] of pairs) {
      if (S.stop || S.dead) break;
      draw(`Playing ${pname(w)} vs ${pname(b)}…`); S.cur = { a: w, b };
      const m = new FreeModel(); S.gv.setPlayers({ name: pname(w) }, { name: pname(b) }); S.gv.show(m, { animate: false });
      const ew = isAi(w) ? null : engineFor(w, 'tour-w'), eb = isAi(b) ? null : engineFor(b, 'tour-b'); const usage = { w: { tok: 0 }, b: { tok: 0 } };
      let st, capped = null; const ms = S.ms; S.ms = 100;
      while (!S.stop && !S.dead) {
        st = m.status(); if (st.over || m.moves.length > 240) break;
        const white = m.turn === 'w'; const id = white ? w : b;
        let r; try { r = await this.think(id, m, white ? ew : eb, white ? usage.w : usage.b); } catch (err) { toast(`${pname(id)}: ${err.message}`, 'bad'); capped = white ? 'w' : 'b'; break; }
        if (r.capped) { capped = white ? 'w' : 'b'; break; }
        if (!r.uci || !m.play(r.uci, { allowIllegal: aiSettings().illegal })) break; S.gv.show(m, { animate: false });
      }
      S.ms = ms; total += usage.w.tok + usage.b.tok; S.tokBox.textContent = total ? `🔢 AI tokens so far: ${total.toLocaleString()}` : '';
      const res = capped ? (capped === 'w' ? '0-1' : '1-0') : st?.over ? st.result : '1/2-1/2';
      pts[w] += res === '1-0' ? 1 : res === '1/2-1/2' ? 0.5 : 0; pts[b] += res === '0-1' ? 1 : res === '1/2-1/2' ? 0.5 : 0; played[w]++; played[b]++;
    }
    draw('🏆 Final standings'); sfx('win');
  },
};
