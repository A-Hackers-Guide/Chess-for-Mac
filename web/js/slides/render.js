// Draws a slide (board + arrows + caption) onto a canvas — used for PNG / PDF / GIF / video export.
import { BGS } from './stage.js';
import { pieceUrl, PIECE_STYLES, DEFAULT_PIECES } from '../settings.js';
const plainSet = () => { const k = PIECE_STYLES[document.documentElement.dataset.pieces] && !PIECE_STYLES[document.documentElement.dataset.pieces].glyph ? document.documentElement.dataset.pieces : DEFAULT_PIECES; return PIECE_STYLES[k] ? k : Object.keys(PIECE_STYLES).find(x => !PIECE_STYLES[x].glyph); };
const FILES = 'abcdefgh';
const imgs = {};
export async function loadPieces() {
  const codes = []; for (const c of 'wb') for (const t of 'KQRBNP') codes.push(c + t);
  await Promise.all(codes.map(k => imgs[k] ? null : new Promise(res => { const i = new Image(); i.onload = () => { imgs[k] = i; res(); }; i.onerror = res; i.src = pieceUrl(k, plainSet()); })));
}
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
function wrap(ctx, text, maxW) { const out = []; for (const para of String(text).split('\n')) { let line = ''; for (const w of para.split(' ')) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; } out.push(line); } return out; }

/** s = stage state (board, last, annots, caption, moveText, title, index, total, bg, orientation, coords). anim = {from,to,t 0..1} */
export function drawSlide(ctx, W, H, s, anim = null) {
  const bg = BGS[s.bg] ?? BGS.dark; ctx.clearRect(0, 0, W, H);
  if (bg !== 'transparent') { ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H); }
  const light = s.bg === 'white';
  const fg = light ? '#111' : '#fff';
  const pad = Math.round(H * 0.04);
  const hasCap = s.showCaption !== false && (s.caption || s.moveText);
  const headH = (s.showTitle !== false && s.title) || (s.showCount !== false && s.total > 1) ? Math.round(H * 0.07) : 0;
  const wide = W / H > 1.35;
  let bx, by, bs, cap;
  if (wide) { const capW = hasCap ? Math.round(W * 0.34) : 0; bs = Math.min(H - headH - pad * 2, W - capW - pad * (hasCap ? 3 : 2)); bx = hasCap ? pad + Math.round((W - capW - pad * 3 - bs) / 2) : Math.round((W - bs) / 2); by = headH + Math.round((H - headH - bs) / 2); cap = hasCap ? { x: W - capW - pad, y: by, w: capW, h: bs } : null; }
  else { const capH = hasCap ? Math.round(H * 0.24) : 0; bs = Math.min(W - pad * 2, H - headH - capH - pad * (hasCap ? 3 : 2)); bx = Math.round((W - bs) / 2); by = headH + pad; cap = hasCap ? { x: pad, y: by + bs + pad, w: W - pad * 2, h: H - (by + bs + pad) - pad } : null; }
  // head
  ctx.fillStyle = fg; ctx.textBaseline = 'middle';
  if (headH) {
    ctx.font = `800 ${Math.round(headH * 0.5)}px -apple-system, system-ui, sans-serif`;
    if (s.showTitle !== false && s.title) { ctx.textAlign = 'left'; ctx.fillText(s.title, pad, headH * 0.65); }
    if (s.showCount !== false && s.total > 1) { ctx.globalAlpha = 0.65; ctx.textAlign = 'right'; ctx.font = `700 ${Math.round(headH * 0.36)}px -apple-system, system-ui, sans-serif`; ctx.fillText(`${s.index + 1} / ${s.total}`, W - pad, headH * 0.65); ctx.globalAlpha = 1; }
  }
  // board
  const q = bs / 8, flip = s.orientation === 'black';
  const pos = i => { const x = i % 8, y = (i / 8) | 0; return flip ? [bx + (7 - x) * q, by + y * q] : [bx + x * q, by + (7 - y) * q]; };
  const L = s.colors?.[0] || css('--sq-light') || '#ebecd0', D = s.colors?.[1] || css('--sq-dark') || '#739552';
  for (let i = 0; i < 64; i++) {
    const x = i % 8, y = (i / 8) | 0; const [px, py] = pos(i);
    ctx.fillStyle = (x + y) % 2 ? L : D; ctx.fillRect(px, py, q + 0.5, q + 0.5);
    if (s.last && s.last.includes(i)) { ctx.fillStyle = '#ffff3370'; ctx.fillRect(px, py, q + 0.5, q + 0.5); }
    if (s.coords !== false) {
      ctx.font = `700 ${Math.round(q * 0.17)}px -apple-system, system-ui, sans-serif`; ctx.fillStyle = (x + y) % 2 ? D : L;
      const [sx, sy] = flip ? [7 - x, y] : [x, 7 - y];
      if (sy === 7) { ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.fillText(FILES[x], px + q - 3, py + q - 1); }
      if (sx === 0) { ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(String(y + 1), px + 3, py + 2); }
    }
  }
  if (s.check >= 0) { const [px, py] = pos(s.check); const g = ctx.createRadialGradient(px + q / 2, py + q / 2, 0, px + q / 2, py + q / 2, q * 0.6); g.addColorStop(0, '#ff2a2a'); g.addColorStop(0.45, '#e8191999'); g.addColorStop(1, '#e8191900'); ctx.fillStyle = g; ctx.fillRect(px, py, q, q); }
  for (let i = 0; i < 64; i++) {
    const p = s.board[i]; if (!p || !imgs[p.slice(0, 2)]) continue;
    let [px, py] = pos(i);
    if (anim && anim.to === i && anim.from >= 0) { const [fx, fy] = pos(anim.from); const t = 1 - Math.pow(1 - anim.t, 3); px = fx + (px - fx) * t; py = fy + (py - fy) * t; }
    ctx.drawImage(imgs[p.slice(0, 2)], px, py, q, q);
  }
  // arrows & circles
  if (!anim || anim.t >= 1) for (const a of s.annots || []) {
    ctx.save(); ctx.globalAlpha = a.opacity ?? 0.85; ctx.fillStyle = ctx.strokeStyle = a.color || '#15781B';
    if (a.circle) { const [px, py] = pos(a.at); ctx.lineWidth = q * 0.07; ctx.beginPath(); ctx.arc(px + q / 2, py + q / 2, q * 0.44, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); continue; }
    const [x1, y1] = pos(a.from).map(v => v + q / 2), [x2, y2] = pos(a.to).map(v => v + q / 2);
    const ang = Math.atan2(y2 - y1, x2 - x1), len = Math.hypot(x2 - x1, y2 - y1) - q * 0.3, wd = q * 0.16, hw = q * 0.32, hl = q * 0.38;
    ctx.translate(x1, y1); ctx.rotate(ang); ctx.beginPath();
    ctx.moveTo(0, -wd / 2); ctx.lineTo(len - hl, -wd / 2); ctx.lineTo(len - hl, -hw); ctx.lineTo(len, 0); ctx.lineTo(len - hl, hw); ctx.lineTo(len - hl, wd / 2); ctx.lineTo(0, wd / 2); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  // caption
  if (cap) {
    ctx.fillStyle = light ? '#ffffffd9' : '#0000004d'; if (s.bg === 'green' || s.bg === 'transparent') ctx.fillStyle = '#000000b3';
    roundRect(ctx, cap.x, cap.y, cap.w, cap.h, Math.round(H * 0.018)); ctx.fill();
    const capFg = (s.bg === 'green' || s.bg === 'transparent') ? '#fff' : fg;
    const fs = Math.round(H * (wide ? 0.034 : 0.03)); let y = cap.y + fs * 1.1; const x = cap.x + fs * 0.9, mw = cap.w - fs * 1.8;
    ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillStyle = capFg;
    if (s.moveText) { ctx.font = `800 ${Math.round(fs * 1.3)}px -apple-system, system-ui, sans-serif`; ctx.fillText(s.moveText, x, y - fs * 0.4); y += fs * 1.7; }
    ctx.font = `500 ${fs}px -apple-system, system-ui, sans-serif`;
    for (const line of wrap(ctx, s.caption || '', mw)) { if (y + fs > cap.y + cap.h - fs * 0.5) break; ctx.fillText(line, x, y); y += fs * 1.35; }
  }
}
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
