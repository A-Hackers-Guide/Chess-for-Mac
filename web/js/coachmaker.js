// 🎨 Coach maker: turn a photo into a cartoon coach (same art style as the built-in coaches).
// The photo is only read in memory to suggest colours; it is never saved or sent anywhere.
import { el, store, modal, toast, isStore } from './util.js';
import { makeFace, speak } from './face.js';
import { playerBots } from './playerbot.js';
import { EVENTS, FILTERS, saveClip, deleteClip, getClip, playClip } from './voiceclips.js';

export const customCoaches = () => store.get('customCoaches', []);
const HAIRS = ['short', 'sidepart', 'spiky', 'curly', 'afro', 'bob', 'long', 'bun', 'ponytail', 'braids', 'mohawk', 'bald'];
const toHex = ([r, g, b]) => '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');

/** average colour of a region of an image (x, y, w, h in 0..1) */
function sample(img, x, y, w, h) {
  const c = document.createElement('canvas'); c.width = 60; c.height = 60; const g = c.getContext('2d');
  g.drawImage(img, img.naturalWidth * x, img.naturalHeight * y, img.naturalWidth * w, img.naturalHeight * h, 0, 0, 60, 60);
  const d = g.getImageData(0, 0, 60, 60).data; let r = 0, gg = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
  return toHex([r / n, gg / n, b / n]);
}

export function openCoachMaker(existing = null, onSave) {
  const L = existing ? { ...existing } : { id: 'cc-' + Date.now().toString(36), name: 'My Coach', rating: 1000, look: { skin: '#e8b48f', hair: 'short', hairColor: '#3b2a20', eyes: '#3d2a1a', shirt: '#4a7bd0' }, voice: { pitch: 1, rate: 1, name: '' }, styleBot: '', voiceMode: 'tts', clipFilter: 'none' };
  const prev = el('div.cm-prev'); const draw = () => { prev.replaceChildren(makeFace(L.look, 150)); };
  const photoBox = el('div.cm-photo.muted.small', 'No photo');
  const photo = el('input', { type: 'file', accept: 'image/*', onchange: e => {
    const f = e.target.files[0]; if (!f) return; const url = URL.createObjectURL(f); const img = new Image();
    img.onload = () => { // face is usually in the middle third; hair above it
      L.look.skin = sample(img, 0.42, 0.42, 0.16, 0.12); L.look.hairColor = sample(img, 0.4, 0.12, 0.2, 0.08); L.look.shirt = sample(img, 0.35, 0.88, 0.3, 0.1);
      photoBox.replaceChildren(el('img', { src: url, style: { maxWidth: '120px', maxHeight: '120px', borderRadius: '8px' } })); sync(); draw(); };
    img.src = url; } });
  const color = (k, label) => el('label.cm-field', label, el('input', { type: 'color', value: L.look[k] || '#000000', oninput: e => { L.look[k] = e.target.value; draw(); }, 'data-k': k }));
  const sel = (k, label, opts) => el('label.cm-field', label, el('select', { onchange: e => { L.look[k] = e.target.value || undefined; draw(); } }, opts.map(([v, t]) => el('option', { value: v, selected: (L.look[k] || '') === v }, t))));
  const tog = (k, label, val) => el('label.cm-field', el('input', { type: 'checkbox', checked: !!L.look[k], onchange: e => { L.look[k] = e.target.checked ? val : undefined; draw(); } }), ' ' + label);
  const sync = () => box.querySelectorAll('input[type=color]').forEach(i => { i.value = L.look[i.dataset.k] || '#000000'; });
  const voices = (() => { try { return speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang)); } catch { return []; } })();
  const clipBox = el('div.cm-clips', { hidden: (L.voiceMode || 'tts') !== 'clips' }, el('p.muted.small', 'Import a short recording for each moment. Use your own voice, or a recording of someone who agreed to it. Each clip plays whole, and clips stay on this Mac.'),
    ...EVENTS.map(([ev, label]) => { const st = el('span.muted.small', '…'); const refresh = () => getClip(L.id, ev).then(b => { st.textContent = b ? '✓ clip' : 'none'; }).catch(() => { st.textContent = 'none'; }); refresh();
      const inp = el('input', { type: 'file', accept: 'audio/*', onchange: async e => { const f = e.target.files[0]; if (!f) return; if (f.size > 3e6) { toast('Keep clips under 3 MB', 'bad'); return; } await saveClip(L.id, ev, f); refresh(); } });
      return el('div.cm-clip', el('span.grow', label), st, el('label.btn.small', '📂 Import', inp),
        el('button.btn.small', { onclick: async () => { const b = await getClip(L.id, ev); if (b) playClip(b, L.clipFilter, prev.querySelector('.face')); } }, '▶'),
        el('button.btn.small', { onclick: async () => { await deleteClip(L.id, ev); refresh(); } }, '🗑')); }));
  const box = el('div.cm',
    el('div.cm-left', prev, el('label.btn.small', '📷 Pick a photo', photo), photoBox, el('p.muted.small', 'The photo only suggests colours. It is not saved.')),
    el('div.cm-right',
      el('label.cm-field', 'Name', el('input', { value: L.name, oninput: e => { L.name = e.target.value; } })),
      el('label.cm-field', 'Rating', el('input', { type: 'number', min: 300, max: 2800, step: 50, value: L.rating, oninput: e => { L.rating = +e.target.value || 1000; } })),
      el('div.cm-row', color('skin', 'Skin'), color('hairColor', 'Hair'), color('eyes', 'Eyes'), color('shirt', 'Shirt')),
      el('div.cm-row', sel('hair', 'Hair style', HAIRS.map(h => [h, h])), sel('beard', 'Beard', [['', 'none'], ['stubble', 'stubble'], ['goatee', 'goatee'], ['full', 'full']]), sel('hat', 'Hat', [['', 'none'], ['cap', 'cap'], ['beanie', 'beanie'], ['beret', 'beret'], ['headband', 'headband']])),
      el('div.cm-row', tog('glasses', 'Glasses', '#222'), tog('mustache', 'Mustache', true), tog('freckles', 'Freckles', true), tog('earrings', 'Earrings', '#f1c40f')),
      el('div.cm-row', el('label.cm-field', 'Voice', el('select', { onchange: e => { L.voice.prefer = e.target.value ? [e.target.value] : []; } }, el('option', { value: '' }, 'Automatic'), ...voices.map(v => el('option', { value: v.name, selected: L.voice.prefer?.[0] === v.name }, v.name)))),
        el('label.cm-field', 'Pitch', el('input', { type: 'range', min: 0.3, max: 2, step: 0.05, value: L.voice.pitch, oninput: e => { L.voice.pitch = +e.target.value; } })),
        el('label.cm-field', 'Speed', el('input', { type: 'range', min: 0.6, max: 1.6, step: 0.05, value: L.voice.rate, oninput: e => { L.voice.rate = +e.target.value; } })),
        el('button.btn.small', { onclick: () => { const f = prev.querySelector('.face'); f?.setMood('happy'); speak(`Hi, I'm ${L.name}. Let's play some chess!`, L.voice, f); } }, '🔊 Test')),
      el('div.cm-row', el('label.cm-field', 'Voice mode', el('select', { onchange: e => { L.voiceMode = e.target.value; clipBox.hidden = L.voiceMode !== 'clips'; } }, [['tts', 'Computer voice'], ['clips', '🎙 Manual: recorded clips']].map(([v, t]) => el('option', { value: v, selected: (L.voiceMode || 'tts') === v }, t)))),
        el('label.cm-field', 'Clip filter', el('select', { onchange: e => { L.clipFilter = e.target.value; } }, Object.entries(FILTERS).map(([v, t]) => el('option', { value: v, selected: (L.clipFilter || 'none') === v }, t))))),
      clipBox,
      isStore ? '' : el('label.cm-field', 'Plays like (optional)', el('select', { onchange: e => { L.styleBot = e.target.value; } }, el('option', { value: '' }, 'Normal coach play'), ...playerBots().map(p => el('option', { value: p.id, selected: L.styleBot === p.id }, `${p.user} style bot`)))),
      isStore ? '' : el('p.muted.small', 'Build style bots in Play → Computer → 👤 Players.')));
  draw();
  modal(existing ? '✏️ Edit coach' : '🎨 Create a coach', box, [{ label: 'Cancel' }, ...(existing ? [{ label: '🗑 Delete', value: 'del' }] : []), { label: 'Save coach', primary: true, value: 'save' }]).then(v => {
    if (v === 'del') { store.update('customCoaches', [], l => { const i = l.findIndex(c => c.id === L.id); if (i >= 0) l.splice(i, 1); }); onSave?.(); return; }
    if (v !== 'save') return;
    store.update('customCoaches', [], l => { const i = l.findIndex(c => c.id === L.id); const rec = { ...L, custom: true }; if (i >= 0) l[i] = rec; else l.push(rec); });
    toast(`${L.name} saved`, 'good'); onSave?.();
  });
}
