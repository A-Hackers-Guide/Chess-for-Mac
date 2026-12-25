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
export const PIECE_SETS = Object.fromEntries(Object.entries(PIECE_STYLES).map(([k, v]) => [k, v.name]));

const DEFAULTS = {
  boardTheme: 'green', pieceSet: 'classic', uiTheme: 'classic', accent: 'green', uiFont: 'system', corners: 'normal', density: 'comfy', uiSize: 'auto', sound: true, animMs: 160, coords: true, legalDots: true, highlightLast: true,
  autoQueen: false, premoves: true, confirmResign: true, showEvalBar: true, coachArrows: true, coachDepth: 12,
  coachLive: true, coachShowBad: true, reviewDepth: 14, moveNotation: 'san', figurine: true, darkMode: true, zenMode: false,
};
export function settings() { return { ...DEFAULTS, ...store.get('settings', {}) }; }
export function setSetting(k, v) { store.update('settings', {}, s => { s[k] = v; }); applyTheme(); window.dispatchEvent(new CustomEvent('settings')); }

export function applyTheme() {
  const s = settings(); applyBoard(s.boardTheme); applyUi(s);
  document.documentElement.dataset.pieces = s.pieceSet;
  document.documentElement.classList.toggle('no-coords', !s.coords);
  document.documentElement.classList.toggle('zen', !!s.zenMode);
}
