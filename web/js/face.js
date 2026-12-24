import { store } from './util.js';
// 🙂 Animated coach faces (pure SVG, no images) + unique voices (macOS speech voices via speechSynthesis).
// A face blinks, glances around, nods, and moves its mouth while the coach is talking.
const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}, kids = []) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); for (const c of kids) n.append(c); return n; };
const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16); const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f)))); return '#' + c.map(v => v.toString(16).padStart(2, '0')).join(''); };

const HAIR = {
  short: c => [svgEl('path', { d: 'M22 46 Q22 14 50 13 Q78 14 78 46 Q74 30 50 27 Q28 29 22 46Z', fill: c })],
  bob: c => [svgEl('path', { d: 'M18 62 Q14 14 50 12 Q86 14 82 62 Q80 40 74 32 Q50 22 26 32 Q20 40 18 62Z', fill: c })],
  long: c => [svgEl('path', { d: 'M16 90 Q10 14 50 11 Q90 14 84 90 L76 90 Q80 44 72 32 Q50 22 28 32 Q20 44 24 90Z', fill: c })],
  curly: c => [...[[30, 22], [42, 15], [56, 14], [69, 20], [78, 32], [22, 34], [26, 46], [76, 46]].map(([x, y]) => svgEl('circle', { cx: x, cy: y, r: 10, fill: c }))],
  bun: c => [svgEl('circle', { cx: 50, cy: 8, r: 9, fill: c }), svgEl('path', { d: 'M22 44 Q22 15 50 14 Q78 15 78 44 Q72 28 50 26 Q28 28 22 44Z', fill: c })],
  spiky: c => [svgEl('path', { d: 'M22 44 L26 18 L34 28 L40 10 L48 24 L56 8 L62 24 L70 12 L72 28 L80 22 L78 44 Q70 30 50 28 Q30 30 22 44Z', fill: c })],
  bald: c => [svgEl('path', { d: 'M22 50 Q20 40 26 38 L26 50Z M78 50 Q80 40 74 38 L74 50Z', fill: c })],
  mohawk: c => [svgEl('path', { d: 'M42 30 Q44 2 50 0 Q56 2 58 30Z', fill: c })],
  ponytail: c => [svgEl('path', { d: 'M76 34 Q96 46 86 76 Q82 56 74 46Z', fill: c }), svgEl('path', { d: 'M22 44 Q22 15 50 14 Q78 15 78 44 Q72 28 50 26 Q28 28 22 44Z', fill: c })],
  afro: c => [svgEl('circle', { cx: 50, cy: 34, r: 34, fill: c })],
  sidepart: c => [svgEl('path', { d: 'M22 48 Q20 14 52 13 Q80 15 78 44 Q66 24 40 30 Q28 34 22 48Z', fill: c })],
  braids: c => [svgEl('path', { d: 'M22 44 Q22 15 50 14 Q78 15 78 44 Q72 28 50 26 Q28 28 22 44Z', fill: c }), svgEl('rect', { x: 16, y: 40, width: 8, height: 46, rx: 4, fill: c }), svgEl('rect', { x: 76, y: 40, width: 8, height: 46, rx: 4, fill: c })],
};
const behind = new Set(['long', 'bob', 'afro', 'braids', 'ponytail']);

/** build an animated face. look = {skin, hair, hairColor, eyes, brows?, beard?, glasses?, hat?, lips?, freckles?, earrings?} */
export function makeFace(look, size = 64) {
  const L = { skin: '#e8b48f', hair: 'short', hairColor: '#3b2a20', eyes: '#3d2a1a', ...look };
  const svg = svgEl('svg', { viewBox: '0 0 100 100', width: size, height: size, class: 'face' });
  const head = svgEl('g', { class: 'face-head' });
  const hairBack = behind.has(L.hair) ? HAIR[L.hair](shade(L.hairColor, -0.1)) : [];
  // neck + shoulders
  const shirt = L.shirt || '#4a7bd0';
  svg.append(svgEl('path', { d: 'M18 100 Q20 84 50 82 Q80 84 82 100Z', fill: shirt }), svgEl('rect', { x: 42, y: 68, width: 16, height: 16, rx: 4, fill: shade(L.skin, -0.12) }));
  hairBack.forEach(n => head.append(n));
  head.append(svgEl('ellipse', { cx: 21, cy: 52, rx: 5, ry: 7, fill: shade(L.skin, -0.06) }), svgEl('ellipse', { cx: 79, cy: 52, rx: 5, ry: 7, fill: shade(L.skin, -0.06) }));
  if (L.earrings) head.append(svgEl('circle', { cx: 21, cy: 61, r: 2.4, fill: L.earrings }), svgEl('circle', { cx: 79, cy: 61, r: 2.4, fill: L.earrings }));
  head.append(svgEl('ellipse', { cx: 50, cy: 50, rx: 28, ry: 31, fill: L.skin }));
  if (L.freckles) for (const [x, y] of [[36, 58], [39, 61], [33, 61], [64, 58], [61, 61], [67, 61]]) head.append(svgEl('circle', { cx: x, cy: y, r: 0.9, fill: shade(L.skin, -0.3) }));
  head.append(svgEl('ellipse', { cx: 35, cy: 61, rx: 5, ry: 3, fill: '#ff7a7a', opacity: 0.22 }), svgEl('ellipse', { cx: 65, cy: 61, rx: 5, ry: 3, fill: '#ff7a7a', opacity: 0.22 }));
  // eyes (pupils move, lids blink)
  const eyes = svgEl('g', { class: 'face-eyes' });
  for (const x of [39, 61]) { eyes.append(svgEl('ellipse', { cx: x, cy: 50, rx: 5.2, ry: 4.6, fill: '#fff' }), svgEl('circle', { cx: x, cy: 50.5, r: 2.9, fill: L.eyes, class: 'face-pupil' }), svgEl('circle', { cx: x + 1, cy: 49.3, r: 0.9, fill: '#fff', class: 'face-pupil' })); }
  const lids = svgEl('g', { class: 'face-lids' }); for (const x of [39, 61]) lids.append(svgEl('rect', { x: x - 6, y: 44, width: 12, height: 12, fill: L.skin }));
  head.append(eyes, lids);
  const brows = svgEl('g', { class: 'face-brows' }); const bc = L.brows || shade(L.hairColor, -0.1);
  brows.append(svgEl('path', { d: 'M33 42 Q39 39 45 42', stroke: bc, 'stroke-width': 2.2, fill: 'none', 'stroke-linecap': 'round' }), svgEl('path', { d: 'M55 42 Q61 39 67 42', stroke: bc, 'stroke-width': 2.2, fill: 'none', 'stroke-linecap': 'round' }));
  head.append(brows);
  head.append(svgEl('path', { d: 'M50 52 Q47 60 49 62 Q51 63 53 62', stroke: shade(L.skin, -0.22), 'stroke-width': 1.4, fill: 'none', 'stroke-linecap': 'round' }));
  if (L.beard) head.append(svgEl('path', { d: L.beard === 'goatee' ? 'M43 72 Q50 82 57 72 Q50 75 43 72Z' : L.beard === 'stubble' ? 'M24 56 Q28 84 50 84 Q72 84 76 56 Q72 74 50 76 Q28 74 24 56Z' : 'M22 52 Q24 90 50 90 Q76 90 78 52 Q74 76 50 78 Q26 76 22 52Z', fill: L.beard === 'stubble' ? shade(L.hairColor, 0.15) : L.hairColor, opacity: L.beard === 'stubble' ? 0.35 : 1 }));
  if (L.mustache) head.append(svgEl('path', { d: 'M40 66 Q50 61 60 66 Q50 64 40 66Z', fill: L.hairColor, 'stroke': L.hairColor, 'stroke-width': 2 }));
  // mouth: closed smile path + open ellipse that the "talking" class animates
  const mouth = svgEl('g', { class: 'face-mouth' });
  mouth.append(svgEl('path', { d: 'M41 68 Q50 74 59 68', stroke: L.lips || '#a0524d', 'stroke-width': 2.4, fill: 'none', 'stroke-linecap': 'round', class: 'mouth-closed' }),
    svgEl('ellipse', { cx: 50, cy: 69, rx: 6, ry: 3.5, fill: '#5a2626', class: 'mouth-open' }));
  head.append(mouth);
  if (!behind.has(L.hair) || L.hair === 'bob' || L.hair === 'long' || L.hair === 'braids' || L.hair === 'ponytail') HAIR[L.hair === 'afro' ? 'short' : L.hair](L.hairColor).forEach(n => head.append(n));
  if (L.glasses) { const g = L.glasses; head.append(svgEl('circle', { cx: 39, cy: 50, r: 7.5, fill: 'none', stroke: g, 'stroke-width': 1.8 }), svgEl('circle', { cx: 61, cy: 50, r: 7.5, fill: 'none', stroke: g, 'stroke-width': 1.8 }), svgEl('path', { d: 'M46.5 50 L53.5 50', stroke: g, 'stroke-width': 1.8 })); }
  if (L.hat === 'beanie') head.append(svgEl('path', { d: 'M20 40 Q20 8 50 8 Q80 8 80 40Z', fill: L.hatColor || '#c0392b' }), svgEl('rect', { x: 18, y: 36, width: 64, height: 8, rx: 4, fill: shade(L.hatColor || '#c0392b', -0.2) }));
  if (L.hat === 'cap') head.append(svgEl('path', { d: 'M22 36 Q22 12 50 12 Q78 12 78 36Z', fill: L.hatColor || '#2c3e50' }), svgEl('path', { d: 'M50 34 Q80 32 92 40 Q72 40 50 38Z', fill: shade(L.hatColor || '#2c3e50', -0.2) }));
  if (L.hat === 'beret') head.append(svgEl('ellipse', { cx: 44, cy: 20, rx: 26, ry: 9, fill: L.hatColor || '#7d3c98' }));
  if (L.hat === 'headband') head.append(svgEl('rect', { x: 22, y: 30, width: 56, height: 5, rx: 2, fill: L.hatColor || '#e67e22' }));
  svg.append(head);
  // idle life: blinking and glancing
  let alive = true; const lidsEls = [...lids.children], pupils = [...svg.querySelectorAll('.face-pupil')];
  const blink = () => { if (!alive || !svg.isConnected && svg._started) { alive = svg.isConnected || !svg._started; } lidsEls.forEach(l => l.classList.add('blink')); setTimeout(() => lidsEls.forEach(l => l.classList.remove('blink')), 140); };
  const glance = () => { const dx = (Math.random() - 0.5) * 3, dy = (Math.random() - 0.5) * 1.6; pupils.forEach(p => p.style.transform = `translate(${dx}px, ${dy}px)`); };
  const loop = () => { if (svg._dead) return; if (Math.random() < 0.35) glance(); blink(); setTimeout(loop, 2200 + Math.random() * 2600); };
  setTimeout(loop, 600 + Math.random() * 1500); svg._started = true;
  svg.setMood = mood => { svg.dataset.mood = mood || ''; };
  svg.talk = on => svg.classList.toggle('talking', !!on);
  return svg;
}

// ---------- voices ----------
let voicesCache = [];
const loadVoices = () => { try { voicesCache = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang)); } catch { voicesCache = []; } };
try { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; } catch { /* no speech */ }
export const hasSpeech = () => typeof speechSynthesis !== 'undefined';
/** pick the coach's voice: first preferred name that exists, else a stable pick from the voices of the right kind */
export function voiceFor(v = {}) {
  if (!voicesCache.length) loadVoices();
  for (const n of v.prefer || []) { const hit = voicesCache.find(x => x.name.toLowerCase().startsWith(n.toLowerCase())); if (hit) return hit; }
  const pool = voicesCache.filter(x => !/novelty|bells|bubbles|cellos|organ|whisper|zarvox|boing|bad news|good news|jester|superstar|trinoids|wobble/i.test(x.name));
  return pool.length ? pool[(v.seed || 0) % pool.length] : null;
}
/** speak text in the coach's voice; the face lip-syncs while talking */
export function speak(text, voice = {}, face = null) {
  if (!hasSpeech()) return;
  const plain = String(text).replace(/<[^>]+>/g, ' ').replace(/[♔♕♖♗♘♙♚♛♜♝♞♟]/g, '').replace(/[💡🎉👏✓✗⚠️🏆]/g, '').replace(/\s+/g, ' ').trim();
  if (!plain) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(plain);
  const vv = voiceFor(voice); if (vv) u.voice = vv;
  // spread voices further apart so every coach sounds clearly different (and clearly synthetic)
  const spread = store.get('voiceSpread', 1.8); const p0 = voice.pitch ?? 1, r0 = voice.rate ?? 1;
  u.pitch = Math.max(0.1, Math.min(2, 1 + (p0 - 1) * spread)); u.rate = Math.max(0.5, Math.min(1.8, 1 + (r0 - 1) * spread)); u.volume = voice.volume ?? 1;
  if (store.get('cartoonVoices', false)) { const fun = voicesCache.filter(x => /zarvox|bubbles|jester|trinoids|boing|wobble|superstar|bahh|albert|fred|junior|ralph/i.test(x.name)); if (fun.length) u.voice = fun[(voice.seed || 0) % fun.length]; }
  let pulse;
  u.onstart = () => { face?.talk(true); };
  u.onboundary = () => { if (!face) return; face.classList.add('beat'); clearTimeout(pulse); pulse = setTimeout(() => face.classList.remove('beat'), 120); };
  u.onend = u.onerror = () => face?.talk(false);
  speechSynthesis.speak(u);
}
export const stopSpeaking = () => { try { speechSynthesis.cancel(); } catch { /* */ } };
