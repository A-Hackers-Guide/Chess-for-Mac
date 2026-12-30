// Screen recorder: records the whole app window, one tab, a region, the chess.com / ChessKid window
// or the audience window, natively (ScreenCaptureKit) to an MP4 in ~/Movies/Chess Recordings.
import { el, store, toast, modal, isNative, isStore, native } from './util.js';

export const TARGETS = [
  ['app', '🖥 Entire app window', 'Everything in the Chess window — switch tabs freely while recording.'],
  ['tab', '📑 One tab only', 'Pauses automatically whenever you leave the chosen tab.'],
  ['region', '✂️ Part of the window', 'Drag a box, or pick “board only” / “board + panel”.'],
  ['audience', '📺 Audience window', 'The clean presentation window from Slideshow.'],
  ['chesscom', '🌐 Chess.com window', 'The chess.com site window (must be open).'],
  ['chesskid', '🧒 ChessKid window', 'The ChessKid site window (must be open).'],
].filter(t => !isStore || !['chesscom', 'chesskid'].includes(t[0])); // no site windows in the App Store edition
const DEFAULTS = { target: 'app', tab: 'play', mic: false, audio: true, fps: 30, cursor: true, clicks: true, countdown: true, region: null, regionLabel: '' };
export const recSettings = () => ({ ...DEFAULTS, ...store.get('recSettings', {}) });
export const setRecSettings = patch => store.set('recSettings', { ...recSettings(), ...patch });

const R = { state: 'idle', tabOnly: null, autoPaused: false, started: 0, listeners: new Set() };
export const recState = () => R.state;
export const onRecChange = fn => { R.listeners.add(fn); return () => R.listeners.delete(fn); };
const emit = () => R.listeners.forEach(f => { try { f(R.state); } catch {} });

// ---------- click highlights ----------
let clickOn = false;
function ripple(e) { if (R.state !== 'recording') return; const d = el('div.click-ripple', { style: { left: e.clientX + 'px', top: e.clientY + 'px' } }); document.body.append(d); setTimeout(() => d.remove(), 650); }
function setClicks(on) { if (on === clickOn) return; clickOn = on; on ? window.addEventListener('pointerdown', ripple, true) : window.removeEventListener('pointerdown', ripple, true); }

async function countdown(n = 3) {
  const box = el('div.countdown'); document.body.append(box);
  for (let i = n; i > 0; i--) { box.textContent = i; await new Promise(r => setTimeout(r, 800)); }
  box.remove(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
}

/** start recording with the saved settings (or overrides) */
export async function startRecording(over = {}) {
  if (!isNative) { toast('Screen recording works in the Mac app (not in a browser preview).', 'bad'); return false; }
  if (R.state !== 'idle') { toast('Already recording'); return false; }
  const s = { ...recSettings(), ...over };
  const { go } = await import('./app.js');
  let target = s.target, rect = null, label = '';
  if (target === 'tab') { await go(s.tab); R.tabOnly = s.tab; target = 'app'; label = s.tab; }
  else R.tabOnly = null;
  if (target === 'region') {
    if (s.regionTab) { await go(s.regionTab); await new Promise(r => setTimeout(r, 350)); }
    if (!s.region) { const r = await pickRegion(); if (!r) return false; s.region = r.rect; setRecSettings({ region: r.rect, regionLabel: r.label }); }
    rect = s.region; target = 'app'; label = 'clip';
  }
  if (target === 'chesscom' || target === 'chesskid') { await native('openSite', { site: target }); await new Promise(r => setTimeout(r, 600)); label = target === 'chesscom' ? 'Chess.com' : 'ChessKid'; }
  if (target === 'audience') label = 'Presentation';
  if (s.countdown) await countdown(3);
  try {
    await native('rec', { action: 'start', target, rect, mic: s.mic, audio: s.audio, fps: s.fps, cursor: s.cursor, label });
  } catch (e) {
    R.tabOnly = null;
    const msg = String(e.message || e);
    if (/permission|not allowed|declined|TCC|denied/i.test(msg)) {
      const v = await modal('Allow screen recording', el('div', el('p', 'macOS needs your permission before Chess can record its windows.'),
        el('ol', el('li', 'Click “Open System Settings”.'), el('li', 'Turn on Chess under Screen & System Audio Recording.'), el('li', 'If macOS asks, quit and reopen Chess, then try again.')),
        el('p.muted.small', 'Only the window you choose is recorded — nothing else on your screen.')), [{ label: 'Cancel' }, { label: 'Open System Settings', primary: true, value: 'open' }]);
      if (v === 'open') native('openPrivacy', { pane: 'screen' });
    } else toast('Couldn\'t start recording: ' + msg, 'bad');
    return false;
  }
  R.state = 'recording'; R.started = Date.now(); R.autoPaused = false; setClicks(s.clicks && target === 'app'); emit();
  toast('⏺ Recording — use the floating bar or ⇧⌘R to stop', 'good');
  return true;
}
export async function stopRecording() { if (R.state === 'idle') return; await native('rec', { action: 'stop' }).catch(() => {}); }
export async function pauseRecording() { if (R.state === 'recording') await native('rec', { action: 'pause' }).catch(() => {}); }
export async function resumeRecording() { if (R.state === 'paused') await native('rec', { action: 'resume' }).catch(() => {}); }
export function hotkey() { R.state === 'idle' ? startRecording() : stopRecording(); }

/** called by the router on every tab change */
export function onRoute(id) {
  if (!R.tabOnly || R.state === 'idle') return;
  if (id !== R.tabOnly && R.state === 'recording') { R.autoPaused = true; pauseRecording(); toast(`⏸ Recording paused — you left the ${R.tabOnly} tab`); }
  else if (id === R.tabOnly && R.autoPaused) { R.autoPaused = false; resumeRecording(); toast('⏺ Recording resumed'); }
}

/** native events */
export async function onNative(msg) {
  if (msg.state === 'recording') { R.state = 'recording'; emit(); }
  else if (msg.state === 'paused') { R.state = 'paused'; emit(); }
  else if (msg.state === 'error') { toast('Recording problem: ' + msg.error, 'bad'); }
  else if (msg.state === 'done') {
    R.state = 'idle'; R.tabOnly = null; setClicks(false); emit();
    const item = { path: msg.path, seconds: Math.round(msg.seconds || 0), at: Date.now() };
    store.update('recordings', [], l => { l.unshift(item); l.splice(30); });
    recordingDone(item);
  }
}
export async function recordingDone(item) {
  const name = item.path.split('/').pop();
  const v = await modal('🎬 Recording saved', el('div', el('p', el('b', name)), el('p.muted.small', `${fmtDur(item.seconds)} · saved in Movies › Chess Recordings`)),
    [{ label: 'Close' }, { label: 'Make GIF', value: 'gif' }, { label: 'Show in Finder', value: 'reveal' }, { label: '▶ Play', primary: true, value: 'play' }]);
  if (v === 'reveal') native('reveal', { path: item.path });
  if (v === 'play') native('openPath', { path: item.path });
  if (v === 'gif') makeGif(item.path);
}
export async function makeGif(path) {
  toast('Making GIF… (long recordings use the first 60 seconds)');
  try { const out = await native('makeGif', { path, fps: 12, width: 800 }); const v = await modal('GIF ready', el('p', out.split('/').pop()), [{ label: 'Close' }, { label: 'Show in Finder', primary: true, value: 'r' }]); if (v === 'r') native('reveal', { path: out }); }
  catch (e) { toast('GIF failed: ' + e.message, 'bad'); }
}
export const fmtDur = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

// ---------- region picker ----------
function rectOf(sel) { const n = typeof sel === 'string' ? document.querySelector(sel) : sel; if (!n) return null; const r = n.getBoundingClientRect(); return r.width > 20 && r.height > 20 ? r : null; }
const union = (...rs) => { rs = rs.filter(Boolean); if (!rs.length) return null; const x = Math.min(...rs.map(r => r.left)), y = Math.min(...rs.map(r => r.top)); return { left: x, top: y, width: Math.max(...rs.map(r => r.right)) - x, height: Math.max(...rs.map(r => r.bottom)) - y, right: Math.max(...rs.map(r => r.right)), bottom: Math.max(...rs.map(r => r.bottom)) }; };
function presets() {
  const board = rectOf('#main .board-col') || rectOf('#main .board-wrap') || rectOf('#main .vboard-wrap');
  const evalb = rectOf('#main .evalbar'), players = [...document.querySelectorAll('#main .player')].map(rectOf);
  const panel = rectOf('#main .panel');
  const b = union(board, evalb, ...players);
  return [
    ['♟ Board only', b], ['♟+📋 Board + side panel', union(b, panel)], ['🗂 Everything except the sidebar', rectOf('#main')], ['🖥 Whole window', { left: 0, top: 0, width: innerWidth, height: innerHeight }],
  ].filter(x => x[1]);
}
/** let the user pick an area of the current tab. resolves { rect:{x,y,w,h}, label } or null */
export function pickRegion() {
  return new Promise(res => {
    const pad = 6;
    const ov = el('div.region-pick'), box = el('div.region-box'); box.hidden = true;
    let start = null, cur = null;
    const setBox = r => { cur = r; box.hidden = false; Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); ok.disabled = false; };
    const done = v => { ov.remove(); box.remove(); bar.remove(); window.removeEventListener('keydown', key, true); res(v); };
    const key = e => { if (e.key === 'Escape') { e.preventDefault(); done(null); } if (e.key === 'Enter' && cur) accept(); };
    const accept = () => { const r = cur; done({ rect: { x: Math.max(0, Math.round(r.left)), y: Math.max(0, Math.round(r.top)), w: Math.round(Math.min(r.width, innerWidth - r.left)), h: Math.round(Math.min(r.height, innerHeight - r.top)) }, label: cur.label || 'Custom area' }); };
    const ok = el('button.btn.primary', { disabled: true, onclick: accept }, '✓ Use this area');
    const bar = el('div.region-bar', el('b', 'Choose what to record:'), ...presets().map(([l, r]) => el('button.btn.small', { onclick: () => setBox({ left: r.left - pad / 2, top: r.top - pad / 2, width: r.width + pad, height: r.height + pad, label: l.replace(/^\S+\s/, '') }) }, l)),
      el('span.muted.small', 'or drag a box'), ok, el('button.btn', { onclick: () => done(null) }, 'Cancel'));
    ov.addEventListener('pointerdown', e => { start = [e.clientX, e.clientY]; ov.setPointerCapture(e.pointerId); });
    ov.addEventListener('pointermove', e => { if (!start) return; const x = Math.min(start[0], e.clientX), y = Math.min(start[1], e.clientY); setBox({ left: x, top: y, width: Math.abs(e.clientX - start[0]), height: Math.abs(e.clientY - start[1]), label: 'Custom area' }); });
    ov.addEventListener('pointerup', () => { start = null; if (cur && (cur.width < 40 || cur.height < 40)) { box.hidden = true; cur = null; ok.disabled = true; } });
    window.addEventListener('keydown', key, true);
    document.body.append(ov, box, bar);
  });
}
