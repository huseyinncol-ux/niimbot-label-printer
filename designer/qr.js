/* qr.js — QR code modules, built on the vendored qrcode-generator library.
 *
 * Reliability rules for a 203 dpi thermal print:
 *   - every module is a whole number of dots (no blurry edges);
 *   - a module may never be smaller than 3 dots (0.37 mm). Below that, scanners fail
 *     because the printed dots bleed together;
 *   - a quiet zone of 2 modules of clean white is always drawn around the code
 *     (the standard asks for 4; 2 is the usual compromise on very small labels).
 */
const QR = (function () {
  "use strict";
  const MIN_MODULE = 3;
  const QUIET = 2;
  const cache = new Map();

  // Returns { n, dark(r, c) } or null if the text is empty or too long for a QR code.
  function build(content, ecc) {
    if (!content) return null;
    const key = (ecc || "M") + "|" + content;
    if (cache.has(key)) return cache.get(key);
    let result = null;
    try {
      const q = qrcode(0, ecc || "M");        // type 0 = smallest version that fits
      q.addData(content);
      q.make();
      const n = q.getModuleCount();
      const rows = [];
      for (let r = 0; r < n; r++) {
        const row = new Uint8Array(n);
        for (let c = 0; c < n; c++) row[c] = q.isDark(r, c) ? 1 : 0;
        rows.push(row);
      }
      result = { n, dark: (r, c) => rows[r][c] === 1 };
    } catch (e) { result = null; }
    cache.set(key, result);
    if (cache.size > 30) cache.delete(cache.keys().next().value);
    return result;
  }

  // Draw the code with its quiet zone at (x, y); m = dots per module.
  function draw(ctx, x, y, q, m) {
    const size = (q.n + 2 * QUIET) * m;
    ctx.fillStyle = "#fff";
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = "#000";
    for (let r = 0; r < q.n; r++) {
      let c = 0;
      while (c < q.n) {
        if (!q.dark(r, c)) { c++; continue; }
        let run = 1;
        while (c + run < q.n && q.dark(r, c + run)) run++;
        ctx.fillRect(x + (c + QUIET) * m, y + (r + QUIET) * m, run * m, m);
        c += run;
      }
    }
  }

  return { MIN_MODULE, QUIET, build, draw };
})();
