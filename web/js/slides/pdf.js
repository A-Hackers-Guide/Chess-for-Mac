// Minimal PDF writer: one JPEG image per page (landscape pages sized to the image aspect).
export function makePdf(pages /* [{ jpeg: Uint8Array, w, h }] */, title = 'Chess slideshow') {
  const parts = []; let len = 0; const offs = [];
  const push = x => { const b = typeof x === 'string' ? latin1(x) : x; parts.push(b); len += b.length; };
  const obj = (n, body) => { offs[n] = len; push(`${n} 0 obj\n`); body(); push('\nendobj\n'); };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const n = pages.length; const pageIds = pages.map((_, i) => 3 + i * 3);
  obj(1, () => push(`<< /Type /Catalog /Pages 2 0 R >>`));
  obj(2, () => push(`<< /Type /Pages /Kids [${pageIds.map(id => id + ' 0 R').join(' ')}] /Count ${n} >>`));
  pages.forEach((p, i) => {
    const id = pageIds[i], pw = 792, ph = Math.round(792 * p.h / p.w);
    obj(id, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`));
    obj(id + 1, () => { push(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`); push(p.jpeg); push('\nendstream'); });
    const cs = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
    obj(id + 2, () => push(`<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`));
  });
  const infoId = 3 + n * 3; obj(infoId, () => push(`<< /Title (${title.replace(/[()\\]/g, '')}) /Producer (Chess for Mac) >>`));
  const xref = len; const total = infoId + 1;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) push(String(offs[i]).padStart(10, '0') + ' 00000 n \n');
  push(`trailer\n<< /Size ${total} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${xref}\n%%EOF`);
  const outBuf = new Uint8Array(len); let o = 0; for (const p of parts) { outBuf.set(p, o); o += p.length; } return outBuf;
}
function latin1(s) { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; }
