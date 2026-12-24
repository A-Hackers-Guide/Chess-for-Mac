// Small GIF89a encoder (global palette built from the frames' most common colours, LZW compression).
export function encodeGif(frames, w, h, { loop = 0 } = {}) {
  // palette: popularity over 15-bit colours
  const hist = new Uint32Array(32768);
  for (const f of frames) { const d = f.data; const step = Math.max(1, Math.floor(d.length / 4 / 60000)) * 4; for (let i = 0; i < d.length; i += step) hist[((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3)]++; }
  const keys = [...hist.keys()].filter(k => hist[k]).sort((a, b) => hist[b] - hist[a]).slice(0, 256);
  const pal = keys.map(k => [((k >> 10) & 31) * 8 + 4, ((k >> 5) & 31) * 8 + 4, (k & 31) * 8 + 4]);
  while (pal.length < 256) pal.push([0, 0, 0]);
  const cache = new Int16Array(32768).fill(-1);
  const nearest = k => { if (cache[k] >= 0) return cache[k]; const r = ((k >> 10) & 31) * 8 + 4, g = ((k >> 5) & 31) * 8 + 4, b = (k & 31) * 8 + 4; let bi = 0, bd = 1e9; for (let i = 0; i < keys.length; i++) { const p = pal[i]; const dd = (p[0] - r) ** 2 * 3 + (p[1] - g) ** 2 * 4 + (p[2] - b) ** 2 * 2; if (dd < bd) { bd = dd; bi = i; } } cache[k] = bi; return bi; };
  const out = []; const B = b => out.push(b & 255); const W16 = v => { B(v); B(v >> 8); }; const S = s => { for (const c of s) B(c.charCodeAt(0)); };
  S('GIF89a'); W16(w); W16(h); B(0xF7); B(0); B(0);
  for (const p of pal) { B(p[0]); B(p[1]); B(p[2]); }
  S('\x21\xFF\x0BNETSCAPE2.0'); B(3); B(1); W16(loop); B(0);
  for (const f of frames) {
    B(0x21); B(0xF9); B(4); B(0); W16(Math.max(2, Math.round(f.delay || 10))); B(0); B(0);
    B(0x2C); W16(0); W16(0); W16(w); W16(h); B(0);
    const d = f.data, n = w * h, idx = new Uint8Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) idx[i] = nearest(((d[j] >> 3) << 10) | ((d[j + 1] >> 3) << 5) | (d[j + 2] >> 3));
    lzw(idx, 8, out);
  }
  B(0x3B);
  return new Uint8Array(out);
}
function lzw(pixels, minCode, out) {
  out.push(minCode);
  const clear = 1 << minCode, eoi = clear + 1; let size = minCode + 1, next = eoi + 1;
  let dict = new Map(); let cur = 0, bits = 0; const buf = [];
  const emit = code => { cur |= code << bits; bits += size; while (bits >= 8) { buf.push(cur & 255); cur >>>= 8; bits -= 8; } };
  emit(clear);
  let prefix = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const k = pixels[i], key = prefix * 4096 + k, v = dict.get(key);
    if (v !== undefined) { prefix = v; continue; }
    emit(prefix);
    if (next < 4096) { dict.set(key, next++); if (next > (1 << size) && size < 12) size++; }
    else { emit(clear); dict = new Map(); size = minCode + 1; next = eoi + 1; }
    prefix = k;
  }
  emit(prefix); emit(eoi); if (bits > 0) buf.push(cur & 255);
  for (let i = 0; i < buf.length; i += 255) { const chunk = buf.slice(i, i + 255); out.push(chunk.length, ...chunk); }
  out.push(0);
}
