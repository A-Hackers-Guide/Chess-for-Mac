// Shared helpers: DOM, persistence, native bridge, toasts.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** el('div.cls#id', {attrs/on*}, ...children) */
export function el(tag, props = {}, ...kids) {
  const m = tag.match(/^([a-z0-9]+)?((?:[.#][\w-]+)*)$/i);
  const node = document.createElement(m[1] || 'div');
  (m[2].match(/[.#][\w-]+/g) || []).forEach(t => t[0] === '.' ? node.classList.add(t.slice(1)) : (node.id = t.slice(1)));
  if (props === null) props = {}; else if (typeof props !== 'object' || props instanceof Node || Array.isArray(props)) { kids.unshift(props); props = {}; }
  let click = false;
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'onclick' && v) click = true;
    if (v == null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else if (k === 'html') node.innerHTML = v;
    else if (k in node && k !== 'list') { try { node[k] = v; } catch { node.setAttribute(k, v); } }
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) node.append(k instanceof Node ? k : document.createTextNode(k));
  if (click) a11yClickable(node);
  return node;
}
/** keyboard + VoiceOver access for clickable non-button elements (tiles, cards, rows): focusable, Enter/Space click */
function a11yClickable(node) {
  if (/^(BUTTON|A|INPUT|SELECT|TEXTAREA|LABEL|SUMMARY|OPTION|CANVAS)$/.test(node.tagName) || /wrap|sheet|cover|backdrop|modal|panel/.test(node.className) || node.hasAttribute('tabindex')) return;
  node.tabIndex = 0; if (!node.getAttribute('role')) node.setAttribute('role', 'button');
  node.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === node) { e.preventDefault(); node.click(); } });
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** tiny markdown: **bold**, *italic*, `code`, line breaks/paragraphs */
export function md(s) {
  return String(s).split(/\n{2,}/).map(p => '<p>' + escapeHtml(p)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/\n/g, '<br>') + '</p>').join('');
}

// ---------- native bridge (Swift host) with browser fallbacks ----------
const pending = new Map(); let nextId = 1;
export const isNative = !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.native);
/** App Store edition: no self-updating, no other-store links, no add-on engines or page-reading sync */
export const isStore = !!window.__store;
/** optional native features the shell offers: {gamecenter, shareplay, icloud} */
export const feature = name => !!(isNative && window.__features && window.__features[name]);
/** local calendar date 'YYYY-MM-DD' */
export const localDay = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** screen-reader announcement through a polite aria-live region */
export function announce(text) {
  let r = document.getElementById('sr-live');
  if (!r) { r = document.createElement('div'); r.id = 'sr-live'; r.className = 'sr-only'; r.setAttribute('aria-live', 'polite'); r.setAttribute('role', 'status'); document.body.append(r); }
  r.textContent = ''; setTimeout(() => { r.textContent = text; }, 60);
}
window.__nativeReply = (id, ok, data) => { const p = pending.get(id); if (!p) return; pending.delete(id); ok ? p.res(data) : p.rej(new Error(data)); };
export function native(cmd, args = {}) {
  if (!isNative) return Promise.reject(new Error('native unavailable'));
  return new Promise((res, rej) => { const id = nextId++; pending.set(id, { res, rej }); window.webkit.messageHandlers.native.postMessage({ id, cmd, ...args }); });
}
/** GET a URL and return text. In the app the Swift side fetches (no CORS issues). */
export async function httpGet(url) {
  if (isNative) return native('fetch', { url });
  const r = await fetch(url); if (!r.ok) throw new Error(r.status === 404 ? 'Not found' : 'HTTP ' + r.status); return r.text();
}
export const getJSON = async url => JSON.parse(await httpGet(url));

// ---------- persistent store (native file mirror + localStorage) ----------
const seed = window.__nativeStore || {};
const cache = {};
export const store = {
  get(key, def) {
    if (cache[key] != null) return cache[key];
    let v = seed[key];
    if (v === undefined) { try { const raw = localStorage.getItem('chess.' + key); if (raw != null) v = JSON.parse(raw); } catch {} }
    cache[key] = v == null ? structuredClone(def) : v;
    return cache[key];
  },
  set(key, val) {
    cache[key] = val;
    try { localStorage.setItem('chess.' + key, JSON.stringify(val)); } catch {}
    if (isNative) { clearTimeout(store._t[key]); store._t[key] = setTimeout(() => native('storeSave', { key, value: JSON.stringify(val) }).catch(() => {}), 300); }
  },
  update(key, def, fn) { const v = store.get(key, def); const r = fn(v); store.set(key, r === undefined ? v : r); return store.get(key); },
  /** values that came from another device (iCloud): update memory + localStorage without saving back to native */
  apply(values = {}) {
    for (const [key, val] of Object.entries(values)) {
      cache[key] = val; if (seed[key] !== undefined) seed[key] = val;
      try { localStorage.setItem('chess.' + key, JSON.stringify(val)); } catch {}
    }
  },
  _t: {},
};

// ---------- toast & modal ----------
export function toast(msg, kind = '') {
  let box = $('#toasts'); if (!box) { box = el('div#toasts'); document.body.append(box); }
  const t = el('div.toast.' + (kind || 'info'), msg); box.append(t);
  setTimeout(() => t.classList.add('out'), 2600); setTimeout(() => t.remove(), 3100);
  return t;
}
export function modal(title, body, buttons = [{ label: 'OK', primary: true }]) {
  return new Promise(res => {
    const close = v => { wrap.remove(); res(v); };
    const wrap = el('div.modal-wrap', { onclick: e => e.target === wrap && close(null) },
      el('div.modal', el('h2', title), el('div.modal-body', body),
        el('div.modal-btns', buttons.map(b => el('button.btn' + (b.primary ? '.primary' : ''), { onclick: () => close(b.value ?? b.label) }, b.label)))));
    document.body.append(wrap);
  });
}

export function fmtClock(ms) {
  if (ms == null) return '–';
  ms = Math.max(0, ms);
  const s = ms / 1000;
  if (s < 10) return `0:0${s.toFixed(1)}`;
  const m = Math.floor(s / 60), ss = Math.floor(s % 60);
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`;
}
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export function download(name, text) {
  if (isNative) return native('saveFile', { name, text }).then(p => p && toast('Saved ' + p, 'good')).catch(() => {});
  const a = el('a', { href: URL.createObjectURL(new Blob([text])), download: name }); a.click();
}
export async function copyText(t) { try { await navigator.clipboard.writeText(t); toast('Copied'); } catch { isNative ? native('copy', { text: t }).then(() => toast('Copied')) : toast('Copy failed', 'bad'); } }
