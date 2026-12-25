// 🤖 AI players (Claude, GPT, Gemini, OpenRouter, Ollama). Tiny text prompts: one move per request.
// API keys live in the Mac Keychain; the native side adds them and only talks to each provider's own API.
import { Chess } from './vendor/chess.js';
import { store, native, isNative, modal } from './util.js';
import { GameModel } from './gameview.js';

export const PROVIDERS = {
  anthropic: { name: 'Claude (Anthropic)', icon: '🟠', models: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5', 'claude-fable-5-2'], keyUrl: 'console.anthropic.com' },
  openai: { name: 'OpenAI (GPT)', icon: '🟢', models: ['gpt-5-mini', 'gpt-5-nano', 'gpt-5'], keyUrl: 'platform.openai.com/api-keys' },
  gemini: { name: 'Google Gemini', icon: '🔵', models: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro'], keyUrl: 'aistudio.google.com/apikey' },
  openrouter: { name: 'OpenRouter', icon: '🟣', models: ['meta-llama/llama-3.3-70b-instruct', 'deepseek/deepseek-chat', 'qwen/qwen-2.5-72b-instruct'], keyUrl: 'openrouter.ai/keys' },
  ollama: { name: 'Ollama (on this Mac, free)', icon: '🦙', models: ['llama3.2', 'qwen2.5', 'mistral'], noKey: true, keyUrl: 'ollama.com' },
};

export const aiSettings = () => ({ illegal: false, commentary: true, cap: 50000, ...store.get('aiSettings', {}) });
export const setAiSettings = patch => store.set('aiSettings', { ...aiSettings(), ...patch });
/** saved AI players: [{id:'ai:<provider>:<model>', provider, model}] */
export const aiPlayers = () => store.get('aiPlayers', []);
export const addAiPlayer = (provider, model) => store.update('aiPlayers', [], l => { const id = `ai:${provider}:${model}`; if (!l.some(p => p.id === id)) l.push({ id, provider, model }); });
export const removeAiPlayer = id => store.update('aiPlayers', [], l => { const i = l.findIndex(p => p.id === id); if (i >= 0) l.splice(i, 1); });
export const isAi = id => typeof id === 'string' && id.startsWith('ai:');
export const aiById = id => { if (!isAi(id)) return null; const [, provider, ...m] = id.split(':'); return { id, provider, model: m.join(':') }; };
export const aiName = id => { const a = aiById(id); return a ? `${PROVIDERS[a.provider]?.icon || '🤖'} ${a.model}` : id; };
export async function keyStatus() { if (!isNative) return {}; try { return await native('aiKeyStatus'); } catch { return {}; } }
export const saveKey = (provider, key) => native('aiKeySet', { provider, key });

/** Ask once per provider before anything is sent to a third-party AI service (App Store guideline 5.1.2(i)). */
let asking = null;
export async function aiConsent(provider) {
  if (PROVIDERS[provider]?.noKey || store.get('aiConsent', {})[provider]) return;
  asking ||= modal(`Send moves to ${PROVIDERS[provider]?.name || provider}?`,
    `To play, the AI player sends the current board position and the moves of this game to ${PROVIDERS[provider]?.name || provider}, using your own API key. Nothing else is sent: no name, account or other games. You can remove the key any time in Engines.`,
    [{ label: 'Don\'t allow' }, { label: 'Allow', primary: true, value: 'y' }]).finally(() => { asking = null; });
  if (await asking !== 'y') throw new Error('Not allowed to send moves to this AI service');
  store.update('aiConsent', {}, c => { c[provider] = Date.now(); });
}

/** one chat call. messages: [{role:'user'|'assistant', content}] → {text, inTok, outTok} */
export async function chat(provider, model, system, messages, maxTokens = 60) {
  if (!isNative) throw new Error('AI players need the Mac app (keys are kept in the Keychain).');
  await aiConsent(provider);
  let body, path = '';
  if (provider === 'anthropic') {
    body = { model, max_tokens: maxTokens, system, messages };
    // keep usage tiny: no thinking where it can be turned off, lowest effort where it can't
    if (model.includes('haiku')) body.thinking = { type: 'disabled' };
    else { body.output_config = { effort: 'low' }; body.max_tokens = Math.max(maxTokens, 1024); }
  } else if (provider === 'gemini') {
    path = model;
    body = { systemInstruction: { parts: [{ text: system }] }, contents: messages.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })), generationConfig: { maxOutputTokens: maxTokens } };
    if (model.includes('flash')) body.generationConfig.thinkingConfig = { thinkingBudget: 0 }; else body.generationConfig.maxOutputTokens = Math.max(maxTokens, 1024);
  } else {
    body = { model, messages: [{ role: 'system', content: system }, ...messages] };
    if (provider === 'openai' && /^gpt-5|^o\d/.test(model)) { body.max_completion_tokens = Math.max(maxTokens, 800); body.reasoning_effort = 'minimal'; }
    else body.max_tokens = maxTokens;
  }
  let r = await native('aiRequest', { provider, path, body });
  // some models reject an optional tuning field; retry once without it
  if (r.status === 400 && (body.reasoning_effort || body.output_config || body.thinking || body.generationConfig?.thinkingConfig)) {
    delete body.reasoning_effort; delete body.output_config; delete body.thinking; if (body.generationConfig) delete body.generationConfig.thinkingConfig;
    r = await native('aiRequest', { provider, path, body });
  }
  let j; try { j = JSON.parse(r.text); } catch { throw new Error(`HTTP ${r.status}`); }
  if (r.status >= 400) throw new Error(j.error?.message || j.error?.type || `HTTP ${r.status}`);
  if (provider === 'anthropic') return { text: (j.content || []).filter(b => b.type === 'text').map(b => b.text).join(''), inTok: j.usage?.input_tokens || 0, outTok: j.usage?.output_tokens || 0, refused: j.stop_reason === 'refusal' };
  if (provider === 'gemini') return { text: (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join(''), inTok: j.usageMetadata?.promptTokenCount || 0, outTok: (j.usageMetadata?.candidatesTokenCount || 0) + (j.usageMetadata?.thoughtsTokenCount || 0) };
  return { text: j.choices?.[0]?.message?.content || '', inTok: j.usage?.prompt_tokens || 0, outTok: j.usage?.completion_tokens || 0 };
}

// ---------- board helpers that also allow illegal moves ----------
const parseBoard = fen => { const rows = fen.split(' ')[0].split('/'); const b = {}; rows.forEach((r, i) => { let f = 0; for (const ch of r) { if (/\d/.test(ch)) f += +ch; else { b['abcdefgh'[f] + (8 - i)] = ch; f++; } } }); return b; };
const boardFen = b => { const out = []; for (let r = 8; r >= 1; r--) { let row = '', e = 0; for (const f of 'abcdefgh') { const p = b[f + r]; if (p) { if (e) row += e; e = 0; row += p; } else e++; } if (e) row += e; out.push(row); } return out.join('/'); };
export const kingsOnBoard = fen => { const p = fen.split(' ')[0]; return { w: p.includes('K'), b: p.includes('k') }; };
const SQ = /^[a-h][1-8]$/;
/** play any piece move, legal or not. returns {fen, san, from, to, piece, captured, color} or null */
export function rawMove(fen, from, to, promo) {
  if (!SQ.test(from) || !SQ.test(to) || from === to) return null;
  const b = parseBoard(fen); const p = b[from]; if (!p) return null;
  const [, turn, castle, , half, full] = fen.split(' ');
  const captured = b[to]; delete b[from];
  let piece = p;
  if (p.toLowerCase() === 'p' && (to[1] === '8' || to[1] === '1')) piece = p === 'P' ? (promo || 'q').toUpperCase() : (promo || 'q').toLowerCase();
  b[to] = piece;
  if (p.toLowerCase() === 'k' && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2 && from[1] === to[1]) { // castle shape: bring the rook along
    const r = to[1], king = to[0] === 'g'; const rf = (king ? 'h' : 'a') + r, rt = (king ? 'f' : 'd') + r; if (b[rf]?.toLowerCase() === 'r') { b[rt] = b[rf]; delete b[rf]; }
  }
  let c = castle === '-' ? '' : castle;
  const strip = (sq, chars) => { if (from === sq || to === sq) for (const ch of chars) c = c.replace(ch, ''); };
  strip('e1', 'KQ'); strip('e8', 'kq'); strip('h1', 'K'); strip('a1', 'Q'); strip('h8', 'k'); strip('a8', 'q');
  const nt = turn === 'w' ? 'b' : 'w';
  const nf = [boardFen(b), nt, c || '-', '-', (p.toLowerCase() === 'p' || captured) ? 0 : (+half || 0) + 1, turn === 'b' ? (+full || 1) + 1 : (+full || 1)].join(' ');
  const pieceName = p.toUpperCase() === 'P' ? '' : p.toUpperCase();
  return { fen: nf, san: `${pieceName}${from}${captured ? 'x' : '-'}${to}${piece !== p ? '=' + piece.toUpperCase() : ''}`, from, to, piece: p.toLowerCase(), captured: captured?.toLowerCase(), color: turn, uci: from + to + (piece !== p ? piece.toLowerCase() : ''), illegal: true };
}

/** GameModel that tolerates illegal positions (used for AI games with the illegal-moves switch on) */
export class FreeModel extends GameModel {
  play(move, { allowIllegal = false } = {}) {
    let legal = null; try { legal = super.play(move); } catch { legal = null; }
    if (legal || !allowIllegal) return legal;
    const u = typeof move === 'string' ? move : (move.from + move.to + (move.promotion || ''));
    const r = rawMove(this.fen, u.slice(0, 2), u.slice(2, 4), u[4]); if (!r) return null;
    this.moves.length = this.cursor; this.moves.push(r); this.cursor++; return r;
  }
  kingInCheckSq() { try { return super.kingInCheckSq(); } catch { return null; } }
  status() {
    const k = kingsOnBoard(this.fen);
    if (!k.w) return { over: true, result: '0-1', reason: 'White king captured' };
    if (!k.b) return { over: true, result: '1-0', reason: 'Black king captured' };
    try { return super.status(); } catch { return { over: false }; }
  }
  pgn(h) { try { return super.pgn(h); } catch { return this.moves.map((m, i) => (i % 2 ? '' : (i / 2 + 1) + '. ') + m.san).join(' '); } }
  dests() { try { return super.dests(); } catch { return new Map(); } }
}
export const legalUcis = fen => { try { return new Chess(fen).moves({ verbose: true }).map(m => m.from + m.to + (m.promotion || '')); } catch { return []; } };
export const toSanSafe = (fen, uci) => { try { const m = new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); return m?.san; } catch { return null; } };

/** turn whatever the AI wrote into a move "from-to". Legal SAN/UCI first; with illegal on, any piece-shaped answer. */
export function parseAiMove(fen, text, allowIllegal) {
  const t = (text || '').replace(/[*`_"]/g, '').trim().replace(/^(my\s+)?move\s*:?\s*/i, '').replace(/^\d+\.+\s*/, '');
  const first = t.split(/[\s|]/)[0].replace(/[!?+#.,;:]+$/g, '').replace(/^\d+\.+/, '');
  const legal = legalUcis(fen);
  const uci = (first.match(/^([a-h][1-8])-?x?([a-h][1-8])=?([qrbnQRBN])?$/) || []);
  if (uci[1]) { const u = uci[1] + uci[2] + (uci[3] || '').toLowerCase(); const hit = legal.find(l => l === u || l.slice(0, 4) === u && !u[4]); if (hit) return { uci: hit, legal: true }; if (allowIllegal) return { uci: u, legal: false }; }
  try { const m = new Chess(fen).move(first.replace(/^0-0-0$/, 'O-O-O').replace(/^0-0$/, 'O-O')); if (m) return { uci: m.from + m.to + (m.promotion || ''), legal: true }; } catch { /* not legal SAN */ }
  if (!allowIllegal) return null;
  // illegal SAN like "Qxh7": move a piece of that type (closest one) to the square
  const s = first.match(/^([KQRBN])?([a-h])?([1-8])?x?([a-h][1-8])/); if (!s) return null;
  const turn = fen.split(' ')[1]; const want = (s[1] || 'P'); const b = parseBoard(fen);
  const cands = Object.entries(b).filter(([sq, p]) => p === (turn === 'w' ? want : want.toLowerCase()) && (!s[2] || sq[0] === s[2]) && (!s[3] || sq[1] === s[3]) && sq !== s[4]);
  if (!cands.length) return null;
  const d = sq => Math.abs(sq.charCodeAt(0) - s[4].charCodeAt(0)) + Math.abs(+sq[1] - +s[4][1]);
  cands.sort((a, b2) => d(a[0]) - d(b2[0]));
  return { uci: cands[0][0] + s[4], legal: false };
}

/** ask an AI for its move. usage = {tok} running counter for this AI in this game */
export async function aiMove(id, model, { usage, opponent = 'an opponent' } = {}) {
  const a = aiById(id); const S = aiSettings(); const fen = model.fen; const side = fen.split(' ')[1] === 'w' ? 'White' : 'Black';
  if (usage && S.cap && usage.tok >= S.cap) return { capped: true };
  const moves = model.moves.slice(-10).map(m => m.san).join(' ') || '(none)';
  const legal = S.illegal ? [] : legalUcis(fen);
  const system = `You are playing chess as ${side} against ${opponent}. Reply with your move only` + (S.commentary ? ', then " | " and a comment of at most 12 words.' : '.') + ' Use UCI like e2e4 or SAN like Nf3.';
  const user = `Position (FEN): ${fen}\nLast moves: ${moves}` + (legal.length ? `\nLegal moves: ${legal.join(' ')}` : '') + '\nYour move:';
  const maxT = S.commentary ? 40 : 12;
  let tries = 0, last = null;
  const msgs = [{ role: 'user', content: user }];
  while (tries < 2) {
    tries++;
    const r = await chat(a.provider, a.model, system, msgs, maxT);
    if (usage) usage.tok += r.inTok + r.outTok;
    last = r;
    const mv = parseAiMove(fen, r.text, S.illegal);
    const comment = (r.text.split('|')[1] || '').trim().slice(0, 120);
    if (mv) return { uci: mv.uci, legal: mv.legal, comment, raw: r.text, tokens: r.inTok + r.outTok };
    if (S.illegal || usage && S.cap && usage.tok >= S.cap) break;
    // illegal-moves switch off: one retry, then a random legal move
    msgs.push({ role: 'assistant', content: r.text || '(no move)' }, { role: 'user', content: `That is not a legal move. Pick one of: ${legal.join(' ')}` });
  }
  const pool = legalUcis(fen); if (!pool.length) return { uci: null, raw: last?.text };
  return { uci: pool[Math.floor(Math.random() * pool.length)], legal: true, random: true, raw: last?.text, comment: '' };
}

/** free-form chat about the game (not capped) */
export async function aiChat(id, fen, history, question) {
  const a = aiById(id);
  const system = 'You are a friendly chess coach in a chess app. Answer briefly and clearly for a player under 1000 rating.';
  const msgs = [...history, { role: 'user', content: `Current position (FEN): ${fen}\n${question}` }];
  return chat(a.provider, a.model, system, msgs, 400);
}
