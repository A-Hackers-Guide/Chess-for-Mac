// The presentation "stage": board + caption, used by the audience window, fullscreen mode and the stream window.
import { el } from '../util.js';
import { compile } from '../variants/vengine.js';
import { VBoard } from '../variants/vboard.js';

const V8 = compile({ id: 'slides', w: 8, h: 8, setup: '8/8/8/8/8/8/8/8' });
export const BGS = { dark: '#262421', black: '#000', green: '#00b140', white: '#f4f4f0', transparent: 'transparent', blue: '#16213a' };

export class Stage {
  constructor(host) {
    this.root = el('div.pstage'); host.append(this.root);
    this.head = el('div.stage-head'); this.bhost = el('div.stage-board'); this.cap = el('div.stage-caption');
    this.root.append(this.head, el('div.stage-body', this.bhost, this.cap));
    this.board = new VBoard(this.bhost, {}); this.board.setVariant(V8);
    this.ro = new ResizeObserver(() => this.layout()); this.ro.observe(this.root);
  }
  destroy() { this.ro.disconnect(); this.board.destroy(); this.root.remove(); }
  layout() { const r = this.root.getBoundingClientRect(); this.root.classList.toggle('wide', r.width / Math.max(1, r.height) > 1.35); }
  show(s) {
    if (!s) return; this.state = s;
    const bg = BGS[s.bg] ?? BGS.dark; this.root.style.background = bg;
    this.root.classList.toggle('light-bg', s.bg === 'white' || s.bg === 'green');
    this.root.classList.toggle('chroma', s.bg === 'green' || s.bg === 'transparent');
    if (s.colors) { this.root.style.setProperty('--sq-light', s.colors[0]); this.root.style.setProperty('--sq-dark', s.colors[1]); }
    this.root.classList.toggle('no-coords', s.coords === false);
    this.board.setOrientation(s.orientation || 'white');
    this.board.set(s.board, { last: s.last, check: s.check ?? -1, anim: s.anim || null });
    this.board.setArrows(s.annots || []);
    this.head.replaceChildren(s.showTitle !== false && s.title ? el('div.stage-title', s.title) : '', s.showCount !== false && s.total > 1 ? el('div.stage-count', `${s.index + 1} / ${s.total}`) : '');
    const hasCap = s.showCaption !== false && (s.caption || s.moveText);
    this.cap.hidden = !hasCap; this.root.classList.toggle('has-cap', !!hasCap);
    this.cap.replaceChildren(s.moveText ? el('div.stage-move', s.moveText) : '', s.caption ? el('div.stage-text', s.caption) : '');
    this.layout();
  }
}
