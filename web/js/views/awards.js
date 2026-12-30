// 🏆 Achievements page
import { el, feature } from '../util.js';
import { gcCard } from './home.js';
import { ACHIEVEMENTS, unlocked, checkAll } from '../achievements.js';

const ring = p => { const r = el('div.ach-ring', el('span', p + '%')); r.style.setProperty('--p', p); return r; };

export default {
  id: 'awards', title: 'Achievements', icon: '🏆',
  mount(main) {
    checkAll();
    const got = unlocked(); const n = Object.keys(got).length;
    const groups = [...new Set(ACHIEVEMENTS.map(a => a[4]))];
    main.append(el('div.view.page',
      el('div.home-hero', el('div', el('h1', '🏆 Achievements'), el('div.muted', `${n} of ${ACHIEVEMENTS.length} unlocked`)),
        ring(Math.round(n / ACHIEVEMENTS.length * 100))),
      feature('gamecenter') ? gcCard() : '',
      ...groups.map(gr => [el('h4', gr), el('div.ach-grid', ACHIEVEMENTS.filter(a => a[4] === gr).map(([id, ic, name, how]) =>
        el('div.ach' + (got[id] ? '.on' : ''), { title: how }, el('div.ach-ic', got[id] ? ic : '🔒'), el('b', name), el('div.muted.small', how),
          got[id] ? el('div.ach-date', new Date(got[id]).toLocaleDateString()) : '')))]).flat()));
  },
};
