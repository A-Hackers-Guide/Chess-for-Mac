// User preferences with defaults.
import { store } from './util.js';

import { BOARDS, applyBoard } from './boards.js';
import { applyUi } from './uithemes.js';
export const BOARD_THEMES = Object.fromEntries(Object.entries(BOARDS).map(([k, b]) => [k, [b.light, b.dark]]));
// piece sets: image folders (open-licensed sets, see CREDITS.md), CSS-styled variants, and font glyphs
export const PIECE_STYLES = {
  classic: { name: 'Classic', dir: '' }, merida: { name: 'Merida', dir: 'merida' }, chessnut: { name: 'Chessnut', dir: 'chessnut' }, mpchess: { name: 'MPChess', dir: 'mpchess' },
  fantasy: { name: 'Fantasy', dir: 'fantasy' }, spatial: { name: 'Spatial', dir: 'spatial' }, celtic: { name: 'Celtic', dir: 'celtic' }, shapes: { name: 'Shapes', dir: 'shapes' },
  kiwen: { name: 'Kiwen Suwi', dir: 'kiwen-suwi' }, totoy: { name: 'Totoy', dir: 'totoy' }, papercut: { name: 'Papercut', dir: 'papercut' }, rhosgfx: { name: 'Rhos', dir: 'rhosgfx' },
  gold: { name: 'Gold & Silver', dir: '', fx: 'gold' }, neon: { name: 'Neon Glow', dir: 'shapes', fx: 'neon' }, ice: { name: 'Ice', dir: '', fx: 'ice' }, shadow: { name: '3D Shadow', dir: 'merida', fx: 'shadow' },
  wood: { name: 'Carved Wood', dir: 'merida', fx: 'wood' }, retro: { name: 'Retro Green', dir: 'chessnut', fx: 'retro' }, ghost: { name: 'Ghost', dir: '', fx: 'ghost' }, ink: { name: 'Ink Sketch', dir: 'mpchess', fx: 'ink' },
  glyph: { name: 'Glyph', glyph: true }, serif: { name: 'Serif glyphs', glyph: true, fx: 'serif' }, bold: { name: 'Bold glyphs', glyph: true, fx: 'bold' },
};
/** App Store build without GPL / share-alike artwork: classic (cburnett), Merida, MPChess and Shapes are left out (see CREDITS.md).
 *  Effect sets drawn on those pictures use the Apache-licensed Chessnut pictures instead. */
export const GPL_FREE = !!window.__gplFree;
const GPL_SETS = ['classic', 'merida', 'mpchess', 'shapes']; // + Shapes (CC BY-SA): share-alike, left out with the GPL sets
if (GPL_FREE) { for (const k of GPL_SETS) delete PIECE_STYLES[k]; for (const v of Object.values(PIECE_STYLES)) if (!v.glyph && ['', 'merida', 'mpchess', 'shapes'].includes(v.dir)) v.dir = 'chessnut'; }
export const DEFAULT_PIECES = GPL_FREE ? 'chessnut' : 'classic';
export const PIECE_SETS = Object.fromEntries(Object.entries(PIECE_STYLES).map(([k, v]) => [k, v.name]));
/** picture of one piece in a set (falls back to the default set) */
export function pieceUrl(code, set) { const st = PIECE_STYLES[set || settings().pieceSet] || PIECE_STYLES[DEFAULT_PIECES]; return st.glyph ? null : `img/pieces/${st.dir ? st.dir + '/' : ''}${code}.svg`; }
/** who drew each piece set (shown in Settings › About) */
export const PIECE_CREDITS = [['Classic', 'Colin M.L. Burnett', 'GPLv2+'], ['Merida', 'Armando Hernandez Marroquin', 'GPLv2+'], ['MPChess', 'Maxime Chupin', 'GPLv3+'], ['Chessnut', 'Alexis Luengas', 'Apache-2.0'], ['Fantasy, Spatial, Celtic', 'Maurizio Monge', 'MIT'], ['Shapes', 'flugsio', 'CC BY-SA 4.0'], ['Kiwen Suwi', 'neverRare', 'CC BY 4.0'], ['Totoy', 'Kosal Sen', 'CC BY 4.0'], ['Papercut', 'Nikolay Anzarov', 'CC BY 4.0'], ['Rhos', 'RhosGFX', 'CC0']].filter(c => !GPL_FREE || !/GPL|SA/.test(c[2]));

const DEFAULTS = {
  boardTheme: 'green', pieceSet: DEFAULT_PIECES, highContrast: false, moveEntry: matchMedia('(pointer: fine)').matches, uiTheme: 'classic', accent: 'green', uiFont: 'system', corners: 'normal', density: 'comfy', uiSize: 'auto', sound: true, animMs: 160, coords: true, legalDots: true, highlightLast: true,
  autoQueen: false, premoves: true, confirmResign: true, showEvalBar: true, coachArrows: true, coachDepth: 12,
  coachLive: true, coachShowBad: true, reviewDepth: 14, moveNotation: 'san', figurine: true, darkMode: true, zenMode: false,
};
export function settings() { const s = { ...DEFAULTS, ...store.get('settings', {}) }; if (!PIECE_STYLES[s.pieceSet]) s.pieceSet = DEFAULT_PIECES; return s; }
// a saved GPL piece set (or one that no longer exists) moves to the default set
{ const saved = store.get('settings', {}); if (saved.pieceSet && !PIECE_STYLES[saved.pieceSet]) store.update('settings', {}, x => { x.pieceSet = DEFAULT_PIECES; }); }
export function setSetting(k, v) { store.update('settings', {}, s => { s[k] = v; }); applyTheme(); window.dispatchEvent(new CustomEvent('settings')); }

export function applyTheme() {
  const s = settings(); applyBoard(s.boardTheme); applyUi(s);
  document.documentElement.dataset.pieces = s.pieceSet;
  document.documentElement.classList.toggle('no-coords', !s.coords);
  document.documentElement.classList.toggle('zen', !!s.zenMode);
  document.documentElement.classList.toggle('hc-board', !!s.highContrast);
}
