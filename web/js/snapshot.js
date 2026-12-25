// 📸 Save the current position as a PNG (board colours + piece set you use), with an optional caption.
import { el, toast, isNative, native, store } from './util.js';
import { PIECE_STYLES } from './settings.js';

const FILES = 'abcdefgh';
const loadImg = src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

export async function positionPng(board, { caption = '' } = {}) {
  const N = 8, S = 96, pad = 0, capH = caption ? 56 : 0, W = N * S, H = N * S + capH;
  const c = el('canvas', { width: W, height: H }); const g = c.getContext('2d');
  // colours straight from the live board so custom themes come out right
  const sq = name => board.host?.querySelector?.(`.sq.${name}`) || document.querySelector(`.sq.${name}`);
  const col = (n, fb) => { const e = sq(n); const v = e && getComputedStyle(e).backgroundColor; return v && v !== 'rgba(0, 0, 0, 0)' ? v : fb; };
  const light = col('light', '#ebecd0'), dark = col('dark', '#739552');
  const flip = board.orientation === 'black';
  const xy = s => { const f = FILES.indexOf(s[0]), r = +s[1] - 1; return flip ? [7 - f, r] : [f, 7 - r]; };
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) { g.fillStyle = (r + f) % 2 ? dark : light; g.fillRect(f * S, r * S + pad, S, S); }
  if (board.lastMove) for (const s of [board.lastMove.from, board.lastMove.to].filter(Boolean)) { const [x, y] = xy(s); g.fillStyle = 'rgba(255, 255, 51, .42)'; g.fillRect(x * S, y * S, S, S); }
  // coordinates
  g.font = 'bold 15px -apple-system, system-ui, sans-serif';
  for (let i = 0; i < 8; i++) {
    const file = flip ? FILES[7 - i] : FILES[i], rank = flip ? i + 1 : 8 - i;
    g.fillStyle = i % 2 ? light : dark; g.fillText(file, i * S + S - 14, 8 * S - 6);
    g.fillStyle = i % 2 ? light : dark; g.fillText(rank, 4, i * S + 17);
  }
  const set = store.get('settings', {}).pieceSet; const st = PIECE_STYLES[set] || PIECE_STYLES.classic;
  for (const [s, code] of Object.entries(board.pos || {})) {
    const [x, y] = xy(s);
    const img = st.glyph ? null : await loadImg(`img/pieces/${st.dir ? st.dir + '/' : ''}${code}.svg`);
    if (img) g.drawImage(img, x * S + 3, y * S + 3, S - 6, S - 6);
    else { g.font = `${S * .8}px serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = code[0] === 'w' ? '#fff' : '#111'; g.strokeStyle = code[0] === 'w' ? '#000' : '#fff'; g.lineWidth = 2;
      const ch = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' }[code[1]]; g.strokeText(ch, x * S + S / 2, y * S + S / 2 + 4); g.fillText(ch, x * S + S / 2, y * S + S / 2 + 4); g.textAlign = 'start'; g.textBaseline = 'alphabetic'; }
  }
  if (caption) { g.fillStyle = '#262421'; g.fillRect(0, 8 * S, W, capH); g.fillStyle = '#fff'; g.font = 'bold 22px -apple-system, system-ui, sans-serif'; g.fillText(caption.slice(0, 60), 16, 8 * S + 36); g.fillStyle = '#81b64c'; g.font = '14px -apple-system, system-ui, sans-serif'; g.textAlign = 'right'; g.fillText('♟ Chess', W - 16, 8 * S + 36); }
  return c.toDataURL('image/png');
}

export async function savePosition(board, caption = '') {
  try {
    const url = await positionPng(board, { caption }); const name = 'chess-position.png';
    if (isNative) { const p = await native('saveData', { name, base64: url.split(',')[1] }); if (p) toast('Saved ' + p, 'good'); return; }
    const a = el('a', { href: url, download: name }); a.click(); toast('📸 Image saved', 'good');
  } catch (e) { toast('Could not make the image: ' + e.message, 'bad'); }
}
