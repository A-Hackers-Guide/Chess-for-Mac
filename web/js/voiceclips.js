import { store } from './util.js';
// 🎙 Manual voice mode: a coach plays real recorded clips (imported audio files) for each event.
// Clips play back whole — nothing is stitched or synthesised — with an optional cartoon filter.
// Stored locally in IndexedDB; never uploaded.
export const EVENTS = [
  ['hello', 'Hello / start of game', /hello|hi,|let's play|i'm coach|ready/i], ['good', 'Good move', /nice|good move|well played|excellent|correct/i],
  ['brilliant', 'Brilliant / great move', /wow|brilliant|amazing|great move/i], ['blunder', 'Blunder', /blunder/i], ['mistake', 'Mistake', /mistake|careful|oops|missed/i],
  ['trap', 'Setting a trap / hint', /trap|hmm|let's see|look closely|hint|stuck/i], ['check', 'Check', /\bcheck\b/i], ['win', 'You won', /you won|earned that win|great game/i],
  ['lose', 'You lost', /good effort|where it turned|i win/i], ['draw', 'Draw', /draw|hard-fought/i], ['other', 'Anything else (fallback)', /./],
];
export const FILTERS = { none: 'No filter', chipmunk: 'Chipmunk', giant: 'Giant', robot: 'Robot', radio: 'Old radio', echo: 'Echo hall', alien: 'Alien' };
const DB = 'chess-voice-clips';
function db() { return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore('clips'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function tx(mode, fn) { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('clips', mode); const st = t.objectStore('clips'); const out = fn(st); t.oncomplete = () => res(out?.result); t.onerror = () => rej(t.error); }); }
// IndexedDB first; if the web view refuses it, fall back to the app's own store (clips as data URLs)
const toUrl = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
const fromUrl = u => fetch(u).then(r => r.blob());
export async function saveClip(coachId, ev, blob) { try { await tx('readwrite', st => st.put(blob, coachId + '/' + ev)); } catch { const u = await toUrl(blob); store.update('voiceClips', {}, m => { m[coachId + '/' + ev] = u; }); } }
export async function deleteClip(coachId, ev) { try { await tx('readwrite', st => st.delete(coachId + '/' + ev)); } catch { /* */ } store.update('voiceClips', {}, m => { delete m[coachId + '/' + ev]; }); }
export async function getClip(coachId, ev) { let b = null; try { b = await tx('readonly', st => st.get(coachId + '/' + ev)); } catch { /* */ } if (b) return b; const u = store.get('voiceClips', {})[coachId + '/' + ev]; return u ? fromUrl(u) : null; }
export async function clipList(coachId) { const out = {}; for (const [ev] of EVENTS) { const b = await getClip(coachId, ev).catch(() => null); if (b) out[ev] = b; } return out; }
export const eventFor = text => (EVENTS.find(([, , re]) => re.test(String(text).replace(/<[^>]+>/g, ' '))) || EVENTS.at(-1))[0];

let ctx, current;
export function stopClip() { try { current?.stop(); } catch { /* */ } current = null; }
/** play a clip through the chosen filter; the face lip-syncs to the audio's loudness */
export async function playClip(blob, filter = 'none', face = null) {
  ctx ||= new AudioContext(); if (ctx.state === 'suspended') await ctx.resume();
  stopClip();
  const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
  const src = ctx.createBufferSource(); src.buffer = buf; let node = src; const out = ctx.createGain(); out.gain.value = 1;
  const chain = n => { node.connect(n); node = n; };
  if (filter === 'chipmunk') src.playbackRate.value = 1.55;
  if (filter === 'giant') src.playbackRate.value = 0.72;
  if (filter === 'alien') { src.playbackRate.value = 1.25; src.detune.value = 300; }
  if (filter === 'robot' || filter === 'alien') { // ring modulation
    const ring = ctx.createGain(); ring.gain.value = 0; const osc = ctx.createOscillator(); osc.frequency.value = filter === 'robot' ? 55 : 120; osc.connect(ring.gain); osc.start(); chain(ring); }
  if (filter === 'radio') { const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 600; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2800; chain(hp); chain(lp);
    const sh = ctx.createWaveShaper(); const c = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; c[i] = Math.tanh(x * 3); } sh.curve = c; chain(sh); }
  chain(out);
  if (filter === 'echo') { const d = ctx.createDelay(); d.delayTime.value = 0.22; const fb = ctx.createGain(); fb.gain.value = 0.42; out.connect(d); d.connect(fb); fb.connect(d); d.connect(ctx.destination); }
  const an = ctx.createAnalyser(); an.fftSize = 512; out.connect(an); out.connect(ctx.destination);
  const data = new Uint8Array(an.fftSize); let raf;
  const tick = () => { an.getByteTimeDomainData(data); let peak = 0; for (const v of data) peak = Math.max(peak, Math.abs(v - 128)); face?.classList.toggle('beat', peak > 14); raf = requestAnimationFrame(tick); };
  face?.talk(true); tick();
  src.onended = () => { cancelAnimationFrame(raf); face?.talk(false); face?.classList.remove('beat'); if (current === src) current = null; };
  current = src; src.start();
}
