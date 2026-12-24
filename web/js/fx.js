// ✨ chess.com-style game feel: confetti on wins, coach reactions, badge pops, check shake.
import { store } from './util.js';
const on = () => store.get('fx', true) && !matchMedia('(prefers-reduced-motion: reduce)').matches;
export function confetti(n = 120) {
  if (!on()) return; const box = document.createElement('div'); box.className = 'confetti'; document.body.append(box);
  const cols = ['#81b64c', '#f7c631', '#e5534b', '#4a90e2', '#9b6bdf', '#fff'];
  for (let i = 0; i < n; i++) { const p = document.createElement('i'); p.style.cssText = `left:${Math.random() * 100}%;background:${cols[i % cols.length]};animation-delay:${Math.random() * .4}s;animation-duration:${1.6 + Math.random() * 1.4}s;--dx:${(Math.random() - .5) * 240}px;--r:${Math.random() * 900}deg;width:${6 + Math.random() * 6}px;height:${8 + Math.random() * 8}px`; box.append(p); }
  setTimeout(() => box.remove(), 3500);
}
/** coach reactions. Each = head motion + mood + optional floating overlay */
export const REACTIONS = {
  cheer: ['cheer', 'happy', '🎉'], shake: ['shake', 'sad', ''], nod: ['nod', '', ''], gasp: ['gasp', 'surprised', '❗'], think: ['think', 'sly', '💭'],
  wave: ['wave', 'happy', '👋'], wink: ['nod', 'wink', '😉'], laugh: ['laugh', 'happy', '😂'], facepalm: ['droop', 'sad', '🤦'], sweat: ['shake', 'sad', '💧'],
  starstruck: ['cheer', 'happy', '🤩'], hearts: ['cheer', 'happy', '💖'], sleepy: ['droop', 'sleepy', '💤'], angry: ['shake', 'angry', '💢'], tear: ['droop', 'sad', '😢'],
  clap: ['nod', 'happy', '👏'], thumbs: ['nod', 'happy', '👍'], shrug: ['tilt', '', '🤷'], fire: ['cheer', 'happy', '🔥'], idea: ['gasp', 'happy', '💡'], scared: ['gasp', 'surprised', '😱'], cool: ['tilt', 'sly', '😎'],
};
export function react(face, kind) {
  if (!face || !on()) return; const r = REACTIONS[kind] || REACTIONS.nod;
  face.classList.forEach(c => c.startsWith('r-') && face.classList.remove(c)); void face.getBoundingClientRect(); face.classList.add('r-' + r[0]);
  if (r[1] && face.setMood) face.setMood(r[1]);
  const host = face.parentElement; if (r[2] && host) { host.style.position ||= 'relative'; const o = document.createElement('span'); o.className = 'face-pop'; o.textContent = r[2]; host.append(o); setTimeout(() => o.remove(), 1600); if (/[🎉💖🤩🔥]/u.test(r[2])) for (let i = 0; i < 4; i++) { const sp = o.cloneNode(true); sp.className = 'face-pop small'; sp.style.setProperty('--dx', (i - 1.5) * 18 + 'px'); sp.style.animationDelay = i * 0.08 + 's'; host.append(sp); setTimeout(() => sp.remove(), 1700); } }
  setTimeout(() => face.classList.remove('r-' + r[0]), 1500);
}
/** chess.com-style board emote: a big emoji that bounces up over the board */
export function boardEmote(boardEl, emoji, side = 'top') {
  if (!boardEl || !on()) return; const e = document.createElement('div'); e.className = 'board-emote ' + side; e.textContent = emoji; boardEl.style.position ||= 'relative'; boardEl.append(e); setTimeout(() => e.remove(), 2200);
}
export function pop(elm) { if (!elm || !on()) return; elm.classList.remove('fx-pop'); void elm.offsetWidth; elm.classList.add('fx-pop'); }
export function resultBanner(text, good) {
  if (!on()) return; const b = document.createElement('div'); b.className = 'result-banner' + (good ? ' good' : ''); b.textContent = text; document.body.append(b); setTimeout(() => b.remove(), 2400);
}
