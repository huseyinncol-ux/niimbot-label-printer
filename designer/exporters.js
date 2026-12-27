/* exporters.js — save the finished label as PNG or PDF. Both contain the exact black/white
 * label at 203 dpi (50 x 30 mm, or 30 x 50 mm in portrait). The PDF is written by hand: one page
 * of exactly the label size holding a 1-bit image, so no extra library is needed. */
const Exporters = (function () {
  "use strict";

  function safeName(name) {
    return (name || "label").replace(/[^\p{L}\p{N}_\- ]+/gu, "").trim().replace(/\s+/g, "-").slice(0, 50) || "label";
  }

  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function png(canvas, name) {
    return new Promise((resolve, reject) => canvas.toBlob((b) => {
      if (!b) return reject(new Error(T("Could not create the PNG.")));
      download(b, safeName(name) + ".png"); resolve();
    }, "image/png"));
  }

  // Build the bytes of a one-page PDF (the size of the label) containing the 1-bit canvas.
  function pdfBytes(canvas) {
    const w = canvas.width, h = canvas.height;
    const d = canvas.getContext("2d").getImageData(0, 0, w, h).data;
    const rowBytes = Math.ceil(w / 8);
    const raw = new Uint8Array(rowBytes * h);                  // 1 bit per dot, 1 = white, 0 = black
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4] >= 128) raw[y * rowBytes + (x >> 3)] |= 0x80 >> (x & 7);
    }
    const portrait = h > w;
    const PW = ((portrait ? 30 : 50) / 25.4 * 72).toFixed(3), PH = ((portrait ? 50 : 30) / 25.4 * 72).toFixed(3);
    const enc = new TextEncoder();
    const chunks = [], offsets = [];
    let length = 0;
    const push = (x) => { const b = typeof x === "string" ? enc.encode(x) : x; chunks.push(b); length += b.length; };
    const obj = (n, head, stream) => {
      offsets[n] = length;
      push(`${n} 0 obj\n${head}\n`);
      if (stream) { push("stream\n"); push(stream); push("\nendstream\n"); }
      push("endobj\n");
    };
    const content = `q ${PW} 0 0 ${PH} 0 0 cm /Im0 Do Q`;
    push("%PDF-1.4\n");
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
    obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
    obj(4, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceGray /BitsPerComponent 1 /Interpolate false /Length ${raw.length} >>`, raw);
    obj(5, `<< /Length ${content.length} >>`, content);
    const xref = length;
    let table = `xref\n0 6\n0000000000 65535 f \n`;
    for (let n = 1; n <= 5; n++) table += String(offsets[n]).padStart(10, "0") + " 00000 n \n";
    push(table + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(length);
    let p = 0;
    for (const c of chunks) { out.set(c, p); p += c.length; }
    return out;
  }

  function pdf(canvas, name) {
    download(new Blob([pdfBytes(canvas)], { type: "application/pdf" }), safeName(name) + ".pdf");
    return Promise.resolve();
  }

  return { png, pdf, pdfBytes, safeName, download };
})();
