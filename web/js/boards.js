// 🎨 Board library: classic chess-site colours, textured (wood, marble, stone, metal…) and generated colour families.
// Every board is [light, dark, texture?]. Textures are pure CSS layers, so no image files are needed.
const T = {
  wood: (a = 0.10) => `repeating-linear-gradient(87deg, rgba(0,0,0,${a}) 0 2px, transparent 2px 7px, rgba(255,255,255,${a / 1.6}) 7px 8px, transparent 8px 13px)`,
  grain: (a = 0.08) => `repeating-radial-gradient(ellipse at 30% 120%, rgba(0,0,0,${a}) 0 3px, transparent 3px 9px)`,
  marble: (a = 0.16) => `linear-gradient(115deg, transparent 38%, rgba(255,255,255,${a}) 41%, transparent 44%), linear-gradient(35deg, transparent 58%, rgba(0,0,0,${a / 1.5}) 60%, transparent 63%), linear-gradient(160deg, transparent 20%, rgba(255,255,255,${a / 1.4}) 22%, transparent 25%)`,
  stone: (a = 0.09) => `radial-gradient(circle at 20% 30%, rgba(0,0,0,${a}) 0 9%, transparent 10%), radial-gradient(circle at 70% 65%, rgba(255,255,255,${a}) 0 7%, transparent 8%), radial-gradient(circle at 55% 15%, rgba(0,0,0,${a / 1.3}) 0 5%, transparent 6%)`,
  metal: (a = 0.14) => `linear-gradient(135deg, rgba(255,255,255,${a}) 0%, transparent 40%, rgba(0,0,0,${a / 1.4}) 60%, rgba(255,255,255,${a / 2}) 100%), repeating-linear-gradient(90deg, rgba(255,255,255,.04) 0 1px, transparent 1px 3px)`,
  glass: (a = 0.22) => `linear-gradient(160deg, rgba(255,255,255,${a}) 0%, rgba(255,255,255,.04) 45%, transparent 55%, rgba(0,0,0,.08) 100%)`,
  neon: () => `radial-gradient(circle at 50% 50%, transparent 55%, rgba(255,255,255,.18) 100%)`,
  pixel: () => `linear-gradient(90deg, rgba(0,0,0,.10) 0 50%, transparent 50%), linear-gradient(rgba(255,255,255,.08) 0 50%, transparent 50%)`,
  paper: (a = 0.06) => `repeating-linear-gradient(0deg, rgba(0,0,0,${a}) 0 1px, transparent 1px 4px), repeating-linear-gradient(90deg, rgba(0,0,0,${a / 2}) 0 1px, transparent 1px 5px)`,
  cloth: () => `repeating-linear-gradient(45deg, rgba(0,0,0,.07) 0 2px, transparent 2px 5px), repeating-linear-gradient(-45deg, rgba(255,255,255,.05) 0 2px, transparent 2px 5px)`,
  dots: () => `radial-gradient(circle, rgba(0,0,0,.12) 18%, transparent 20%)`,
  stripes: () => `repeating-linear-gradient(45deg, rgba(255,255,255,.10) 0 6px, transparent 6px 12px)`,
  bevel: () => `linear-gradient(135deg, rgba(255,255,255,.22) 0 12%, transparent 12% 88%, rgba(0,0,0,.20) 88%)`,
  sparkle: () => `radial-gradient(circle at 25% 25%, rgba(255,255,255,.5) 0 2%, transparent 3%), radial-gradient(circle at 70% 60%, rgba(255,255,255,.4) 0 1.5%, transparent 2.5%), radial-gradient(circle at 40% 80%, rgba(255,255,255,.35) 0 1.5%, transparent 2.5%)`,
  ice: () => `linear-gradient(125deg, rgba(255,255,255,.30) 0 10%, transparent 30%, rgba(255,255,255,.12) 60%, transparent 70%)`,
  lava: () => `radial-gradient(circle at 30% 70%, rgba(255,160,0,.35) 0 18%, transparent 40%), radial-gradient(circle at 75% 25%, rgba(255,60,0,.3) 0 12%, transparent 35%)`,
  grass: () => `repeating-linear-gradient(80deg, rgba(0,0,0,.08) 0 1px, transparent 1px 4px), repeating-linear-gradient(100deg, rgba(255,255,255,.06) 0 1px, transparent 1px 5px)`,
  sky: () => `radial-gradient(ellipse at 30% 40%, rgba(255,255,255,.35) 0 20%, transparent 45%)`,
  checker: () => `conic-gradient(rgba(0,0,0,.08) 0 25%, transparent 0 50%, rgba(0,0,0,.08) 0 75%, transparent 0) 0 0 / 50% 50%`,
};

// [key, name, light, dark, texture]
const CLASSIC = [
  ['green', 'Green', '#ebecd0', '#739552'], ['brown', 'Brown', '#f0d9b5', '#b58863'], ['blue', 'Blue', '#dee3e6', '#8ca2ad'],
  ['icy-sea', 'Icy Sea', '#d9e4e8', '#7a9db2', T.ice()], ['walnut', 'Walnut', '#e7cfa8', '#8b5a2b', T.wood()], ['dark-wood', 'Dark Wood', '#b88b5e', '#5c3a1e', T.wood(0.14)],
  ['burled-wood', 'Burled Wood', '#d8b48a', '#8a5a34', T.grain(0.12)], ['marble', 'Marble', '#e8e6e1', '#9d9890', T.marble()], ['metal', 'Metal', '#c9ccd1', '#70757d', T.metal()],
  ['glass', 'Glass', '#d6e6ef', '#5c7d93', T.glass()], ['tournament', 'Tournament', '#efefe2', '#317745'], ['newspaper', 'Newspaper', '#f2efe6', '#8d8b84', T.paper()],
  ['bubblegum', 'Bubblegum', '#fde4ee', '#f09bbd'], ['sky', 'Sky', '#eef6ff', '#8fbde8', T.sky()], ['8-bit', '8-Bit', '#c3e88d', '#4f7a28', T.pixel()],
  ['orange', 'Orange', '#fbe3c5', '#e08a3c'], ['purple', 'Purple', '#e8e1f2', '#8c74ab'], ['red', 'Red', '#f5dcd6', '#b8554a'],
  ['light', 'Light', '#f4f4f4', '#c9c9c9'], ['translucent', 'Translucent', '#ffffff40', '#00000040'], ['neon', 'Neon', '#1d2333', '#0b0f1a', T.neon()],
  ['parchment', 'Parchment', '#f3e6c8', '#c9a86e', T.paper(0.05)], ['sand', 'Sand', '#f4e7c5', '#c6a46b', T.grain(0.05)], ['graffiti', 'Graffiti', '#e8e6f0', '#5b5f8a', T.stripes()],
  ['overlay', 'Overlay', '#d6d6d6', '#7b8a99', T.bevel()], ['ice-age', 'Ice Age', '#eaf4fb', '#a6cde4', T.ice()], ['lolz', 'Lolz', '#fff3b0', '#e07a5f', T.dots()],
  ['tan', 'Tan', '#ecd9b8', '#a88865'], ['coral', 'Coral', '#f4e3d7', '#d08870'], ['night', 'Night', '#9aa3b0', '#4a5568'], ['slate', 'Slate', '#d7dde3', '#56657a'],
  ['pink', 'Pink', '#f6e0e7', '#d483a2'], ['ice', 'Ice', '#e6eef5', '#7fa6c9'],
];
const THEMED = [
  ['maple', 'Maple', '#f1dcb0', '#c49158', T.wood(0.07)], ['cherry', 'Cherry Wood', '#e8b996', '#8e3b26', T.wood(0.12)], ['oak', 'Oak', '#e5c590', '#a47336', T.wood(0.09)],
  ['ebony', 'Ebony & Ivory', '#f2ead8', '#2d2420', T.wood(0.10)], ['teak', 'Teak', '#d9a86c', '#7d4b1f', T.grain()], ['birch', 'Birch', '#f6ecd6', '#c8ad7f', T.wood(0.05)],
  ['rosewood', 'Rosewood', '#e7c2a6', '#6b2b22', T.wood(0.13)], ['driftwood', 'Driftwood', '#dcd6cb', '#8f8578', T.wood(0.08)], ['bamboo', 'Bamboo', '#eee3b1', '#a8a04e', T.wood(0.06)],
  ['carrara', 'Carrara Marble', '#f3f2ef', '#b9b7b2', T.marble(0.2)], ['nero', 'Black Marble', '#d9d6cf', '#2f3133', T.marble(0.22)], ['emerald-marble', 'Emerald Marble', '#e5efe8', '#2f6b4f', T.marble()],
  ['rose-marble', 'Rose Marble', '#f7e8e6', '#b77c80', T.marble()], ['lapis', 'Lapis', '#dfe6f3', '#2a4b8d', T.marble()], ['malachite', 'Malachite', '#d6efe0', '#1f7a4d', T.marble(0.2)],
  ['granite', 'Granite', '#c8c6c2', '#6b6964', T.stone()], ['slate-stone', 'Slate Stone', '#a9b0b6', '#3f474e', T.stone(0.12)], ['sandstone', 'Sandstone', '#ead3a8', '#b98a54', T.stone(0.07)],
  ['jade', 'Jade', '#d9efe2', '#4f9a76', T.glass(0.2)], ['obsidian', 'Obsidian', '#5a5d66', '#16171c', T.glass(0.18)], ['amber', 'Amber', '#f8deaa', '#c47f1f', T.glass(0.25)],
  ['steel', 'Steel', '#d2d6db', '#5b6168', T.metal()], ['bronze', 'Bronze', '#e9c99c', '#8a5a2b', T.metal(0.16)], ['gold', 'Gold', '#f8e7a8', '#b8912e', T.metal(0.18)],
  ['silver', 'Silver', '#eeeeee', '#9a9fa6', T.metal(0.2)], ['copper', 'Copper', '#f0c9aa', '#a5532c', T.metal()], ['titanium', 'Titanium', '#c7cbd1', '#474c55', T.metal(0.12)],
  ['felt', 'Felt Table', '#cfe0c3', '#2f6b3b', T.cloth()], ['denim', 'Denim', '#d8e1ee', '#3b5a85', T.cloth()], ['linen', 'Linen', '#f1ebdf', '#bba98d', T.cloth()],
  ['cyber', 'Cyberpunk', '#2b1b45', '#0f0a1e', T.neon()], ['synthwave', 'Synthwave', '#ff7ac6', '#3a1c71', T.neon()], ['matrix', 'Matrix', '#103d1a', '#030d05', T.neon()],
  ['arcade', 'Arcade', '#ffd166', '#118ab2', T.pixel()], ['gameboy', 'Handheld', '#9bbc0f', '#306230', T.pixel()], ['retro-pc', 'Retro PC', '#c0c0c0', '#008080', T.pixel()],
  ['candy', 'Candy', '#ffe5f1', '#ff7eb6', T.stripes()], ['mint-choc', 'Mint Choc', '#c9f2df', '#5b3a29'], ['lemonade', 'Lemonade', '#fff9c4', '#f2c14e', T.dots()],
  ['galaxy', 'Galaxy', '#3b3f73', '#14152e', T.sparkle()], ['starry', 'Starry Night', '#2c3e70', '#0d1530', T.sparkle()], ['aurora', 'Aurora', '#bfe9d9', '#3b6f8f', T.sky()],
  ['glacier', 'Glacier', '#f1f8fc', '#9cc3db', T.ice()], ['frost', 'Frost', '#eef4f8', '#b4c7d6', T.ice()], ['volcano', 'Volcano', '#5a3a2e', '#1c0f0b', T.lava()],
  ['lava', 'Lava', '#f5b26b', '#7a1f10', T.lava()], ['meadow', 'Meadow', '#e3f2c2', '#6fa04a', T.grass()], ['forest', 'Forest', '#cfe0b4', '#2e5a2e', T.grass()],
  ['desert', 'Desert', '#f7e2b5', '#d59b5b', T.grain(0.06)], ['ocean', 'Ocean', '#cfe8f3', '#1f6f9c', T.sky()], ['coral-reef', 'Coral Reef', '#ffe0d1', '#2a9d8f'],
  ['sunset', 'Sunset', '#ffd8a8', '#c4515f', T.sky()], ['dawn', 'Dawn', '#fde7d9', '#e0a3a3', T.sky()], ['dusk', 'Dusk', '#c9b6d9', '#4b3869', T.sky()],
  ['halloween', 'Halloween', '#ffb347', '#2b1a33'], ['winter', 'Winter Holiday', '#f4fbff', '#b8333b', T.sparkle()], ['spring', 'Spring', '#fff0f5', '#8bc48a'],
  ['newsprint', 'Newsprint', '#f5f5f0', '#3a3a3a', T.paper(0.08)], ['blueprint', 'Blueprint', '#3d6fb6', '#1e3f78', T.paper(0.10)], ['chalkboard', 'Chalkboard', '#58705d', '#2f3d33', T.paper(0.05)],
  ['checkered', 'Checkered', '#f2f2f2', '#2b2b2b', T.checker()], ['high-contrast', 'High Contrast', '#ffffff', '#000000'], ['colourblind', 'Colour-blind Friendly', '#f0e442', '#0072b2'],
  ['low-light', 'Low Light', '#4d4d4d', '#2e2e2e'], ['sepia', 'Sepia', '#efe2c6', '#8f6f47'], ['mono', 'Monochrome', '#d0d0d0', '#808080'],
];
// generated colour families: 16 hues × 5 styles = 80 more boards
const HUES = [['Crimson', 350], ['Ruby', 0], ['Tangerine', 25], ['Honey', 42], ['Lime', 80], ['Fern', 110], ['Emerald', 145], ['Teal', 175], ['Cyan', 190], ['Azure', 205], ['Cobalt', 222], ['Indigo', 240], ['Violet', 265], ['Orchid', 290], ['Magenta', 315], ['Rose', 335]];
const STYLES = [['Soft', 45, 88, 35, 62], ['Classic', 40, 90, 45, 45], ['Deep', 55, 82, 55, 32], ['Pastel', 60, 93, 45, 75], ['Dusky', 22, 78, 25, 38]];
const hsl = (h, s, l) => `hsl(${h} ${s}% ${l}%)`;
const GENERATED = HUES.flatMap(([hn, h]) => STYLES.map(([sn, s1, l1, s2, l2], i) =>
  [`${hn.toLowerCase()}-${sn.toLowerCase()}`, `${hn} · ${sn}`, hsl(h, s1 * 0.6, l1), hsl(h, s2, l2), [null, T.bevel(), null, T.dots(), T.grain(0.06)][i]]));

export const BOARD_GROUPS = [['Classic', CLASSIC], ['Wood, stone, metal & more', THEMED], ['Colour families', GENERATED]];
export const BOARDS = Object.fromEntries(BOARD_GROUPS.flatMap(([, list]) => list).map(([k, name, light, dark, tex]) => [k, { name, light, dark, tex }]));
export const boardCount = Object.keys(BOARDS).length;

/** apply a board to an element (or the whole app with document.documentElement) */
export function applyBoard(key, target = document.documentElement) {
  const b = BOARDS[key] || BOARDS.green; const r = target.style;
  r.setProperty('--sq-light', b.light); r.setProperty('--sq-dark', b.dark);
  r.setProperty('--sq-tex', b.tex || 'linear-gradient(transparent, transparent)');
}
export const swatch = (b, size = 'normal') => {
  const d = document.createElement('div'); d.className = 'swatch' + (size === 'small' ? ' small' : '');
  for (const c of [b.light, b.dark, b.dark, b.light]) { const s = document.createElement('span'); s.style.background = (b.tex ? b.tex + ', ' : '') + c; d.append(s); }
  return d;
};

/** modal grid of every board. onPick(key, scope) with scope 'game' | 'default' */
export async function openBoardPicker({ current, onPick, allowGame = true } = {}) {
  const { el, modal } = await import('./util.js');
  const { settings, setSetting } = await import('./settings.js');
  const def = settings().boardTheme; let q = '';
  const grid = el('div.board-grid'); const scope = { v: allowGame ? 'game' : 'default' };
  const draw = () => grid.replaceChildren(...BOARD_GROUPS.flatMap(([g, list]) => {
    const items = list.filter(([k, n]) => !q || n.toLowerCase().includes(q));
    if (!items.length) return [];
    return [el('div', { style: { gridColumn: '1 / -1', fontWeight: 700, marginTop: '6px' } }, `${g} (${items.length})`), ...items.map(([k, n]) => {
      const o = el('div.board-opt' + ((current || def) === k ? '.on' : ''), { title: n, onclick: () => { if (scope.v === 'default') setSetting('boardTheme', k); onPick?.(k, scope.v); grid.querySelectorAll('.board-opt.on').forEach(x => x.classList.remove('on')); o.classList.add('on'); } }, swatch(BOARDS[k]), n);
      return o; })];
  }));
  draw();
  const seg = allowGame ? el('div.seg.small', [['game', 'This game only'], ['default', 'Make default']].map(([k, l]) => { const b = el('button' + (scope.v === k ? '.on' : ''), { onclick: () => { scope.v = k; seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); } }, l); return b; })) : '';
  const search = el('input', { placeholder: `Search ${boardCount} boards…`, oninput: e => { q = e.target.value.toLowerCase(); draw(); } });
  return modal(`🎨 Boards · ${boardCount}`, el('div', el('div.row', search, seg), grid), [{ label: 'Done', primary: true }]);
}
