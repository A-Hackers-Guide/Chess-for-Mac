// ⬆️ Auto-update UI. The native shell checks GitHub on open and reports here:
//   Mac: downloads the new Chess.app, then restarts into it (or installs when you quit).
//   iPhone/iPad: downloads the changed app files, then reloads (a new IPA is only needed for native changes).
import { el, native, isNative, toast } from './util.js';

let info = null, bar = null, tick = null, manual = false;
export const updateInfo = () => info;

export function onUpdate(msg) {
  if (window.__store) return;   // App Store edition: updates come from the App Store
  info = msg; window.dispatchEvent(new CustomEvent('update-info', { detail: msg }));
  if (msg.state === 'ready') return showReady();
  if (msg.state === 'app-needed') return show(`📲 Chess ${msg.latest} needs a fresh install of the app.`, [['Update app', () => { close(); native('installApp').catch(() => {}); }], ['Later', close]]);
  if (msg.state === 'available') return show(`⬆️ Chess ${msg.latest} is available.`, [['Download', () => native('openRelease').catch(() => {})], ['Later', close]]);
  if (manual) {
    if (msg.state === 'none') { manual = false; toast(`✓ You have the latest version (${msg.current})`, 'good'); }
    else if (msg.state === 'error') { manual = false; toast('Could not check for updates — are you online?', 'bad'); }
    else if (msg.state === 'downloading') toast(`Downloading Chess ${msg.latest}…`);
  }
}
export async function checkNow() { if (!isNative) return; manual = true; await native('updateCheck').catch(() => {}); }

function close() { clearInterval(tick); tick = null; bar?.remove(); bar = null; }
function show(text, buttons) {
  close();
  bar = el('div.update-bar', { role: 'status' }, el('span.update-text', text),
    el('div.update-btns', buttons.map(([label, fn], i) => el('button.btn' + (i === 0 ? '.primary' : ''), { onclick: fn }, label))));
  document.body.append(bar);
  return bar;
}
function restart() { close(); toast('Updating…'); native('updateRestart').catch(() => {}); }
function showReady() {
  const mac = info.platform === 'mac';
  const later = mac ? 'Later (installs when you quit)' : 'Later';
  // Restart on its own only from the Home screen, so a game or lesson is never cut off.
  const idle = !!document.querySelector('#main > .view.home');
  show(`⬆️ Chess ${info.latest} is ready.`, [[mac ? 'Restart now' : 'Update now', restart], [later, close]]);
  if (!idle) return;
  let n = 10; const t = bar.querySelector('.update-text');
  const paint = () => t.textContent = `⬆️ Chess ${info.latest} is ready — updating in ${n} s`;
  paint(); tick = setInterval(() => { if (--n <= 0) restart(); else paint(); }, 1000);
}

// On open, ask the shell for any state it found before the page was ready.
if (isNative) setTimeout(() => native('updateInfo').then(m => m && m.state !== 'idle' && m.state !== 'none' && onUpdate(m)).catch(() => {}), 1500);
