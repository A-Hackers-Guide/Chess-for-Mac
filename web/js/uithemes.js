// 🖌 App UI themes: whole-app colour schemes + font, corners, density and accent.
export const UI_THEMES = {
  classic: { name: 'Classic Dark', v: {} },
  liquid: { name: 'Liquid Glass', liquid: true, v: { bg: '#10131c', bg2: '#ffffff0f', bg3: '#00000026', panel: '#ffffff12', card: '#ffffff14', line: '#ffffff24', hover: '#ffffff21', text: '#f5f7fb', muted: '#b9c0cf' } },
  liquidLight: { name: 'Liquid Glass Light', liquid: true, light: true, v: { bg: '#e9edf5', bg2: '#ffffff73', bg3: '#ffffff40', panel: '#ffffff8c', card: '#ffffffa6', line: '#ffffffcc', hover: '#ffffffd9', text: '#141821', muted: '#4f5768' } },
  midnight: { name: 'Midnight Blue', v: { bg: '#1b2333', bg2: '#151c29', bg3: '#111722', panel: '#182030', card: '#1f2940', line: '#2c3954', hover: '#27344f', text: '#e6ecf5', muted: '#8d9ab3' } },
  oled: { name: 'OLED Black', v: { bg: '#000000', bg2: '#050505', bg3: '#000000', panel: '#0b0b0b', card: '#121212', line: '#222', hover: '#1b1b1b', text: '#f2f2f2', muted: '#8a8a8a' } },
  light: { name: 'Light', light: true, v: { bg: '#f3f2ef', bg2: '#e9e7e3', bg3: '#e1dfda', panel: '#ffffff', card: '#f7f6f3', line: '#d8d5cf', hover: '#ecebe7', text: '#26241f', muted: '#6f6b64' } },
  paper: { name: 'Paper', light: true, v: { bg: '#f4ecd8', bg2: '#ebe1c8', bg3: '#e3d7ba', panel: '#fbf6ea', card: '#f6efdc', line: '#d6c9a8', hover: '#efe5cc', text: '#3a2f1d', muted: '#7d6c4f' } },
  forest: { name: 'Forest', v: { bg: '#1e2a22', bg2: '#18221b', bg3: '#131b16', panel: '#1b261e', card: '#223127', line: '#2f4235', hover: '#2a3b30', text: '#e3efe6', muted: '#90a596' } },
  royal: { name: 'Royal Purple', v: { bg: '#241d33', bg2: '#1d172a', bg3: '#171222', panel: '#211a2f', card: '#2b2240', line: '#3c3157', hover: '#352a4d', text: '#eee8f7', muted: '#a297b8' } },
  sunset: { name: 'Sunset', v: { bg: '#2d1f24', bg2: '#25191d', bg3: '#1e1418', panel: '#2a1c21', card: '#35242a', line: '#4a3138', hover: '#422c33', text: '#f7e9e4', muted: '#bb9c97' } },
  nord: { name: 'Nord', v: { bg: '#2e3440', bg2: '#292e39', bg3: '#242933', panel: '#2b303b', card: '#343a47', line: '#434c5e', hover: '#3b4252', text: '#eceff4', muted: '#9aa3b5' } },
  solar: { name: 'Solarized', v: { bg: '#002b36', bg2: '#00252e', bg3: '#001f27', panel: '#062f3a', card: '#073642', line: '#0f4a58', hover: '#0b414e', text: '#eee8d5', muted: '#93a1a1' } },
  contrast: { name: 'High Contrast', v: { bg: '#000', bg2: '#000', bg3: '#000', panel: '#000', card: '#0a0a0a', line: '#fff', hover: '#222', text: '#fff', muted: '#ddd' } },
  cyber: { name: 'Cyber Neon', v: { bg: '#0d0b1e', bg2: '#0a0818', bg3: '#070612', panel: '#100d26', card: '#161236', line: '#2d2370', hover: '#1f1a4a', text: '#e9e6ff', muted: '#9a93d6' } },
  glass: { name: 'Frosted Glass', glass: true, v: { bg: '#1f2430', bg2: '#ffffff10', bg3: '#00000030', panel: '#ffffff12', card: '#ffffff14', line: '#ffffff22', hover: '#ffffff1e', text: '#f4f6fb', muted: '#b3bac8' } },
  coffee: { name: 'Coffee', v: { bg: '#2b231d', bg2: '#241d18', bg3: '#1e1814', panel: '#29211c', card: '#332922', line: '#47392f', hover: '#3d322a', text: '#f1e7dc', muted: '#b4a08c' } },
};
export const ACCENTS = { green: ['#81b64c', '#5d8a32'], blue: ['#4a90e2', '#2f6db5'], purple: ['#9b6bdf', '#7445b8'], orange: ['#f08a24', '#c26a12'], pink: ['#e8619a', '#bf3f75'], teal: ['#2bb5a6', '#1b8a7e'], red: ['#e5534b', '#b8362f'], gold: ['#d9b23a', '#a98a22'] };
export const FONTS = { system: '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif', rounded: 'ui-rounded, "SF Pro Rounded", -apple-system, sans-serif', serif: 'ui-serif, "New York", Georgia, serif', mono: 'ui-monospace, "SF Mono", Menlo, monospace' };
export function applyUi(s) {
  const t = UI_THEMES[s.uiTheme] || UI_THEMES.classic; const root = document.documentElement; const r = root.style;
  for (const k of ['bg', 'bg2', 'bg3', 'panel', 'card', 'line', 'hover', 'text', 'muted']) { if (t.v[k]) r.setProperty('--' + k, t.v[k]); else r.removeProperty('--' + k); }
  const [a, ad] = ACCENTS[s.accent] || ACCENTS.green; r.setProperty('--green', a); r.setProperty('--green-d', ad);
  r.setProperty('font-family', FONTS[s.uiFont] || FONTS.system);
  r.setProperty('--radius', { sharp: '2px', normal: '8px', round: '16px' }[s.corners] || '8px');
  const zoom = uiZoom(s.uiSize); r.setProperty('--ui-zoom', String(zoom));
  root.classList.toggle('ui-big', zoom >= 1.5); // accessibility text sizes: simpler one- and two-column layouts
  root.dataset.ui = s.uiTheme || 'classic'; root.classList.toggle('ui-light', !!t.light); root.classList.toggle('ui-glass', !!t.glass); root.classList.toggle('ui-liquid', !!t.liquid); root.classList.toggle('ui-compact', s.density === 'compact');
}

// Menu & text size: 'auto' follows the iPhone/iPad text size (Settings › Display › Text Size); fixed sizes everywhere.
export const UI_SIZES = [['auto', 'Auto'], ['s', 'Small'], ['m', 'Normal'], ['l', 'Large'], ['xl', 'Extra large'], ['xxl', 'Huge'], ['xxxl', 'Largest']];
export function uiZoom(size = 'auto') {
  const fixed = { s: 0.9, m: 1, l: 1.15, xl: 1.3, xxl: 1.6, xxxl: 2 }[size]; if (fixed) return fixed;
  if (window.__platform !== 'ios') return 1;
  const probe = document.createElement('span'); probe.style.cssText = 'font: -apple-system-body; position: absolute; visibility: hidden'; probe.textContent = 'x';
  document.documentElement.append(probe); const px = parseFloat(getComputedStyle(probe).fontSize) || 17; probe.remove();
  // up to 2× for the accessibility text sizes (Larger Text needs at least 200%)
  return Math.min(2, Math.max(0.9, Math.round(px / 17 * 20) / 20));
}
