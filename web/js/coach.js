// Live coach: ranks every legal move with Stockfish and shows 3 good, 3 middling and 3 bad moves with reasons.
import { el, escapeHtml } from './util.js';
import { engine } from './engine.js';
import { Chess } from './vendor/chess.js';
import { settings } from './settings.js';
import { lineCp, winPct, evalText, explainMove, uciToSan, pvToSan, CLASS, classify, sqOf } from './analysis.js';
import { figSan } from './gameview.js';

function tierOf(dropPct) { return dropPct < 2 ? (dropPct <= 0.5 ? 'best' : 'excellent') : dropPct < 5 ? 'good' : dropPct < 10 ? 'inaccuracy' : dropPct < 20 ? 'mistake' : 'blunder'; }

export class Coach {
  constructor(host, gv, { onPlay, allowPlay = true, title = 'Coach' } = {}) {
    this.gv = gv; this.onPlay = onPlay; this.allowPlay = allowPlay; this.cache = new Map();
    this.root = el('div.coach');
    this.head = el('div.coach-head', el('span.coach-title', '🎓 ' + title), this.status = el('span.coach-status.muted', ''),
      this.toggle = el('label.switch', el('input', { type: 'checkbox', checked: settings().coachLive, onchange: e => { this.enabled = e.target.checked; this.refresh(); } }), el('span', 'Live')));
    this.threatEl = el('div.coach-threat');
    this.body = el('div.coach-body');
    this.root.append(this.head, this.threatEl, this.body); host.append(this.root);
    this.enabled = settings().coachLive; this.fen = null; this.active = false; this.hoverArrow = null;
  }
  setVisible(on) { this.root.style.display = on ? '' : 'none'; }
  /** hide suggestions behind a "reveal" cover (coach still analyses so moves can be judged) */
  veil(on) {
    this.veiled = on; this.root.classList.toggle('veiled', on);
    if (on && !this.cover) { this.cover = el('div.veil', { onclick: () => this.veil(false) }, el('div', '👀 Stuck? Click to see the coach\'s suggestions')); this.body.parentNode.insertBefore(this.cover, this.body); }
    if (this.cover) this.cover.style.display = on ? '' : 'none';
    this._drawArrows();
  }
  /** show coaching for fen. active=false means "not your turn" */
  update(fen, { active = true } = {}) { this.fen = fen; this.active = active; this.refresh(); }
  refresh() {
    const fen = this.fen; if (!fen) return;
    if (!this.enabled) { this.body.replaceChildren(el('div.muted.pad', 'Live coach is off. Turn on "Live" to see suggestions.')); this.threatEl.replaceChildren(); this.gv.board.setArrows([]); return; }
    if (!this.active) { this.body.replaceChildren(el('div.muted.pad', 'Waiting for your turn…')); this.threatEl.replaceChildren(); this.gv.board.setArrows([]); this.status.textContent = ''; return; }
    const c = new Chess(fen); if (c.isGameOver()) { this.body.replaceChildren(el('div.muted.pad', 'Game over.')); return; }
    const cached = this.cache.get(fen); if (cached && cached.final) { this.render(fen, cached.lines, true); this.threats(fen); return; }
    const legal = c.moves().length; const multipv = Math.min(legal, 40);
    const depth = Math.min(settings().coachDepth, multipv > 12 ? 11 : 14);
    this.status.textContent = 'thinking…'; this.body.replaceChildren(el('div.muted.pad', 'Analyzing every move…'));
    let lastDraw = 0;
    engine('coach').analyse(fen, {
      depth, multipv, onInfo: (lines, info) => {
        if (this.fen !== fen || info.depth < 6 || lines.length < multipv) return;
        if (performance.now() - lastDraw > 350) { lastDraw = performance.now(); this.cache.set(fen, { lines, final: false }); this.render(fen, lines, false); }
      },
    }).then(r => {
      if (r.cancelled || !r.lines.length) return;
      this.cache.set(fen, { lines: r.lines, final: true });
      if (this.cache.size > 200) this.cache.delete(this.cache.keys().next().value);
      if (this.fen === fen) { this.render(fen, r.lines, true); this.threats(fen); }
    });
  }
  /** what does the opponent threaten if it were their move? */
  async threats(fen) {
    this.threatEl.replaceChildren();
    const c = new Chess(fen); if (c.inCheck()) return;
    const parts = fen.split(' '); parts[1] = parts[1] === 'w' ? 'b' : 'w'; parts[3] = '-'; const nf = parts.join(' ');
    try { new Chess(nf); } catch { return; }
    const base = this.cache.get(fen)?.lines?.[0]; if (!base) return;
    const r = await engine('threat').analyse(nf, { depth: 10 });
    if (this.fen !== fen || !r.lines[0]) return;
    const tcp = lineCp(r.lines[0]); const myNow = lineCp(base);
    // threat if opponent to move would be much better than our current eval suggests
    if (tcp + myNow >= 120 || r.lines[0].mate > 0) {
      const san = uciToSan(nf, r.lines[0].pv[0]);
      const why = r.lines[0].mate > 0 ? `mate in ${r.lines[0].mate}` : (() => { const x = new Chess(nf); const m = x.move(sqOf(r.lines[0].pv[0])); return m?.captured ? `winning your ${({ p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' })[m.captured]}` : 'a strong attack'; })();
      this.threatEl.replaceChildren(el('div.threat', { onmouseenter: () => this._arrow(r.lines[0].pv[0], 'red'), onmouseleave: () => this._arrow(null) }, '⚠️ Threat: opponent wants ', el('b', figSan(san)), ` — ${why}`));
    }
  }
  _arrow(uci, color) {
    this.hoverArrow = uci ? { from: uci.slice(0, 2), to: uci.slice(2, 4), color, width: 0.2 } : null;
    this._drawArrows();
  }
  _drawArrows() {
    const base = settings().coachArrows && !this.veiled ? (this.baseArrows || []) : [];
    this.gv.board.setArrows(this.hoverArrow && !this.veiled ? [...base.map(a => ({ ...a, opacity: 0.35 })), this.hoverArrow] : base);
  }
  groups(fen, lines) {
    const sorted = [...lines].sort((a, b) => lineCp(b) - lineCp(a));
    const bestW = winPct(lineCp(sorted[0]));
    const items = sorted.map(l => ({ line: l, uci: l.pv[0], cp: lineCp(l), drop: bestW - winPct(lineCp(l)) }));
    const n = items.length;
    const good = items.slice(0, Math.min(3, n));
    const rest = items.slice(good.length);
    const bad = rest.length > 3 ? rest.slice(-3).reverse() : rest.slice(Math.ceil(rest.length / 2)).reverse();
    const midPool = rest.filter(x => !bad.includes(x));
    const mid = [...midPool].sort((a, b) => Math.abs(a.drop - 7) - Math.abs(b.drop - 7)).slice(0, 3).sort((a, b) => b.cp - a.cp);
    return { good, mid, bad, best: sorted[0], all: items };
  }
  render(fen, lines, final) {
    const { good, mid, bad, best } = this.groups(fen, lines);
    this.status.textContent = final ? `depth ${best.depth}` : `depth ${best.depth}…`;
    this.lastGroups = { fen, good, mid, bad };
    const turn = fen.split(' ')[1];
    if (this.onEval) this.onEval(best);
    const row = (x, kind, i) => {
      const san = uciToSan(fen, x.uci); const t = tierOf(x.drop); const cls = CLASS[t];
      const reasons = explainMove(fen, x.uci, x.line, best);
      const ev = evalText(x.line.cp * (turn === 'w' ? 1 : -1), x.line.mate != null ? x.line.mate * (turn === 'w' ? 1 : -1) : null);
      const pv = pvToSan(fen, x.line.pv, 6).map(figSan).join(' ');
      return el('div.cmove.' + kind, {
        onmouseenter: () => this._arrow(x.uci, kind === 'good' ? 'good' : kind === 'mid' ? 'mid' : 'bad'),
        onmouseleave: () => this._arrow(null),
        onclick: () => this.allowPlay && this.onPlay && this.onPlay(x.uci),
        title: this.allowPlay ? 'Click to play this move' : '',
      },
        el('div.cmove-top', el('span.crank', String(i + 1)), el('b.csan', figSan(san)), el('span.ctag', { style: { color: cls.color } }, cls.label), el('span.ceval', ev)),
        el('div.creasons', reasons.join(' · ')),
        el('div.cpv.muted', pv));
    };
    const sec = (title, list, kind, hint) => list.length ? el('div.csec', el('div.csec-head.' + kind, title, el('span.muted', hint)), ...list.map((x, i) => row(x, kind, i))) : '';
    const blocks = [sec('Good moves', good, 'good', ' play one of these'), sec('Middling moves', mid, 'mid', ' playable but weaker')];
    if (settings().coachShowBad) blocks.push(sec('Bad moves', bad, 'bad', ' avoid these'));
    this.body.replaceChildren(...blocks);
    this.baseArrows = good.map((x, i) => ({ from: x.uci.slice(0, 2), to: x.uci.slice(2, 4), color: 'good', label: String(i + 1), opacity: 1 - i * 0.2 }));
    this._drawArrows();
  }
  clearArrows() { this.baseArrows = []; this.hoverArrow = null; this.gv.board.setArrows([]); }
  /** Judge a move using cached analysis of fenBefore. returns {cls, bestSan, reasons, ...} or null */
  judge(fenBefore, uci, prevClass) {
    const a = this.cache.get(fenBefore); if (!a) return null;
    const lines = [...a.lines].sort((x, y) => lineCp(y) - lineCp(x));
    const mine = lines.find(l => l.pv[0] === uci); if (!mine) return null;
    const cls = classify({ fenBefore, uci, lines, playedCp: lineCp(mine), prevClass });
    return { cls, bestUci: lines[0].pv[0], bestSan: uciToSan(fenBefore, lines[0].pv[0]), reasons: explainMove(fenBefore, uci, mine, lines[0]), bestReasons: explainMove(fenBefore, lines[0].pv[0], lines[0], lines[0]), line: mine, best: lines[0] };
  }
}

/** Little feedback card after a move */
export function judgeCard(j, san, onExplain) {
  if (!j) return el('div');
  const cls = CLASS[j.cls];
  const good = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'forced'].includes(j.cls);
  return el('div.judge', { style: { borderColor: cls.color } },
    el('div.judge-top', el('span.micon.big', { style: { background: cls.color } }, cls.icon), el('b', figSan(san) + ' is ' + (/^[aeiou]/i.test(cls.label) ? 'an ' : 'a ') + cls.label.toLowerCase())),
    el('div.judge-why', j.reasons.join(' · ')),
    !good ? el('div.judge-best', 'Better was ', el('b', figSan(j.bestSan)), ' — ' + j.bestReasons.join(' · ')) : '',
    onExplain ? el('button.btn.small.explain-btn', { onclick: onExplain, style: { marginTop: '6px' } }, good ? '🎓 Why is this good?' : '🎓 Explain: why is the other move better?') : '');
}
