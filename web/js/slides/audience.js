// Audience window: shows only the stage. Driven by the main window (native bridge or BroadcastChannel).
import { Stage } from './stage.js';
import { applyTheme } from '../settings.js';
try { applyTheme(); } catch {}
const stage = new Stage(document.body);
window.__show = s => stage.show(s);
const nativeH = window.webkit?.messageHandlers?.audience;
const bc = nativeH ? null : new BroadcastChannel('chess-audience');
const send = m => nativeH ? nativeH.postMessage(m) : bc.postMessage({ kind: 'event', ...m });
if (bc) bc.onmessage = e => { if (e.data?.kind === 'show') stage.show(e.data.state); if (e.data?.kind === 'close') window.close(); };
window.addEventListener('keydown', e => {
  const k = { ArrowRight: 'next', ArrowDown: 'next', ' ': 'next', PageDown: 'next', ArrowLeft: 'prev', ArrowUp: 'prev', PageUp: 'prev', Home: 'first', End: 'last' }[e.key];
  if (k) { e.preventDefault(); send({ type: 'key', key: k }); }
});
document.body.addEventListener('click', () => send({ type: 'key', key: 'next' }));
send({ type: 'ready' });
