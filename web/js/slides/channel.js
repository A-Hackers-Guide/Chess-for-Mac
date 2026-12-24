// Talks to the audience window: native second window in the Mac app, a popup + BroadcastChannel in a browser.
import { isNative, native } from '../util.js';

const listeners = new Set();
let bc = null, popup = null, last = null, open = false;
function emit(ev) { listeners.forEach(f => { try { f(ev); } catch (e) { console.error(e); } }); }
if (!isNative) {
  bc = new BroadcastChannel('chess-audience');
  bc.onmessage = e => { if (e.data?.kind !== 'event') return; if (e.data.type === 'ready' && last) bc.postMessage({ kind: 'show', state: last }); emit({ event: e.data.type, key: e.data.key }); };
  setInterval(() => { if (open && popup && popup.closed) { open = false; emit({ event: 'closed' }); } }, 1000);
}
window.addEventListener('audience-native', e => {
  const m = e.detail;
  if (m.type === 'audienceClosed') { open = false; emit({ event: 'closed' }); return; }
  if (m.event === 'ready' && last) native('audience', { action: 'show', state: last });
  emit({ event: m.event, key: m.key });
});

export const audience = {
  get isOpen() { return open; },
  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  async open(opts = {}) {
    open = true;
    if (isNative) { await native('audience', { action: 'open', ...opts }); if (last) native('audience', { action: 'show', state: last }); return; }
    const w = opts.width || 1280, h = opts.height || 720;
    popup = window.open('audience.html', 'chess-audience', `width=${w},height=${h}`);
    if (!popup) throw new Error('The browser blocked the popup window');
  },
  show(state) {
    last = state; if (!open) return;
    if (isNative) native('audience', { action: 'show', state }).catch(() => {}); else bc.postMessage({ kind: 'show', state });
  },
  close() { open = false; if (isNative) native('audience', { action: 'close' }).catch(() => {}); else { bc.postMessage({ kind: 'close' }); popup?.close(); } },
};
