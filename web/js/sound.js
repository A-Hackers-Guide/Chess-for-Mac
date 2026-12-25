// Synthesized board sounds (no audio files needed).
import { store } from './util.js';

let ctx;
function ac() { if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); return ctx; }

function knock(t0, freq, dur, gain, noiseAmt = 0.6) {
  const c = ac();
  const out = c.createGain(); out.gain.setValueAtTime(gain, t0); out.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); out.connect(c.destination);
  // wooden body
  const o = c.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(freq, t0); o.frequency.exponentialRampToValueAtTime(freq * 0.55, t0 + dur);
  o.connect(out); o.start(t0); o.stop(t0 + dur);
  // click transient
  const len = Math.floor(c.sampleRate * 0.03), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3) * noiseAmt;
  const n = c.createBufferSource(); n.buffer = buf;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.8;
  n.connect(f); f.connect(out); n.start(t0);
}
function tone(t0, freq, dur, gain, type = 'sine') {
  const c = ac(), g = c.createGain(), o = c.createOscillator();
  o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.05);
}

const SOUNDS = {
  move: t => knock(t, 420, 0.09, 0.5),
  capture: t => { knock(t, 300, 0.12, 0.7, 1); knock(t + 0.035, 520, 0.08, 0.35); },
  castle: t => { knock(t, 420, 0.08, 0.45); knock(t + 0.09, 380, 0.08, 0.45); },
  check: t => { knock(t, 420, 0.09, 0.5); tone(t + 0.02, 880, 0.18, 0.12, 'square'); },
  promote: t => { knock(t, 420, 0.09, 0.5); tone(t + 0.03, 660, 0.12, 0.12); tone(t + 0.12, 990, 0.18, 0.12); },
  illegal: t => tone(t, 180, 0.15, 0.15, 'sawtooth'),
  start: t => { tone(t, 523, 0.15, 0.12); tone(t + 0.12, 784, 0.25, 0.12); },
  end: t => { tone(t, 784, 0.18, 0.12); tone(t + 0.15, 659, 0.18, 0.12); tone(t + 0.3, 523, 0.35, 0.12); },
  win: t => { [523, 659, 784, 1047].forEach((f, i) => tone(t + i * 0.1, f, 0.3, 0.1, 'triangle')); },
  correct: t => { tone(t, 660, 0.12, 0.1, 'triangle'); tone(t + 0.1, 990, 0.2, 0.1, 'triangle'); },
  wrong: t => { tone(t, 300, 0.15, 0.12, 'square'); tone(t + 0.12, 220, 0.25, 0.12, 'square'); },
  tick: t => knock(t, 1400, 0.03, 0.15, 0.3),
};

// 📳 iPhone haptics: a tap for every board sound (native shell only)
const HAPTIC = { move: 'light', capture: 'rigid', castle: 'medium', promote: 'heavy', check: 'heavy', end: 'heavy', win: 'success', lose: 'error', draw: 'warning', illegal: 'error', correct: 'success', wrong: 'error', pickup: 'selection', select: 'selection', tick: 'soft' };
export function haptic(name) {
  // iPhone/iPad Taptic Engine, or a Force Touch trackpad on the Mac (Settings › Haptics)
  if (!window.webkit?.messageHandlers?.native || store.get('haptics', true) === false || !HAPTIC[name]) return;
  try { window.webkit.messageHandlers.native.postMessage({ cmd: 'haptic', style: HAPTIC[name], id: 0 }); } catch {}
}
export function play(name) {
  haptic(name);
  if (store.get('settings', {}).sound === false) return;
  try { const f = SOUNDS[name]; if (f) f(ac().currentTime + 0.005); } catch {}
}
/** Pick the right sound for a chess.js move object */
export function playMove(m, inCheck) {
  if (!m) return;
  if (inCheck) return play('check');
  if (m.promotion) return play('promote');
  if (m.flags.includes('k') || m.flags.includes('q')) return play('castle');
  if (m.captured) return play('capture');
  play('move');
}
