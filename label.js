/* label.js — draws a 50 x 30 mm label at 203 dpi onto a canvas.
 *
 * The B1 prints 1-bit (black or white) at 384 x 240 pixels for this label size.
 * Everything here is drawn at exactly that size and then converted to pure
 * black/white with the same rule the printer driver uses, so the preview shows
 * what will actually come out of the printer.
 *
 * Phase 3 (PDF) will reuse Label.WIDTH / Label.HEIGHT / Label.toBlackWhite().
 */
const Label = (function () {
  "use strict";

  const DPI = 203;
  const WIDTH = 384;             // pixels, across the printhead (48 mm of the 50 mm label)
  const HEIGHT = 240;            // pixels, along the paper feed (30 mm)
  const PADDING = 12;            // pixels (about 1.5 mm) kept free around the content
  const PX_PER_MM = DPI / 25.4;  // 7.99
  const PX_PER_PT = DPI / 72;    // 2.82
  const FONT_FAMILY = "Helvetica, Arial, sans-serif";
  const LINE_HEIGHT = 1.15;

  function newCanvas() {
    const c = document.createElement("canvas");
    c.width = WIDTH;
    c.height = HEIGHT;
    return c;
  }

  function whiteBackground(ctx) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  // Same rule as the driver: black if luminance < 128.
  function toBlackWhite(ctx) {
    const img = ctx.getImageData(0, 0, WIDTH, HEIGHT);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const v = d[i + 3] > 32 && lum < 128 ? 0 : 255;
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  // Split text into lines that fit maxWidth. Respects Enter, wraps at spaces,
  // and breaks a single over-long word by character as a last resort.
  function wrapLines(ctx, text, maxWidth) {
    const out = [];
    const width = (s) => ctx.measureText(s).width;
    for (const paragraph of text.split("\n")) {
      if (paragraph === "") { out.push(""); continue; }
      let line = "";
      for (const word of paragraph.split(" ")) {
        const trial = line ? line + " " + word : word;
        if (width(trial) <= maxWidth) { line = trial; continue; }
        if (line) { out.push(line); line = ""; }
        if (width(word) <= maxWidth) { line = word; continue; }
        let chunk = "";
        for (const ch of word) {
          if (chunk && width(chunk + ch) > maxWidth) { out.push(chunk); chunk = ch; }
          else chunk += ch;
        }
        line = chunk;
      }
      out.push(line);
    }
    return out;
  }

  /* Draw plain text. opts: { text, sizePt, bold, align: "left"|"center"|"right" }
   * Returns { overflow: boolean, lineCount }. */
  function renderText(canvas, opts) {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    whiteBackground(ctx);

    const sizePx = Math.max(1, opts.sizePt * PX_PER_PT);
    ctx.font = `${opts.bold ? "bold" : "normal"} ${sizePx}px ${FONT_FAMILY}`;
    ctx.fillStyle = "#000000";
    ctx.textBaseline = "middle";
    ctx.textAlign = opts.align;

    const maxWidth = WIDTH - 2 * PADDING;
    const lines = wrapLines(ctx, opts.text || "", maxWidth);
    const lineH = sizePx * LINE_HEIGHT;
    const blockH = lines.length * lineH;
    const available = HEIGHT - 2 * PADDING;
    const overflow = blockH > available + 0.5;

    const x = opts.align === "left" ? PADDING
            : opts.align === "right" ? WIDTH - PADDING
            : WIDTH / 2;
    // Centre the block vertically; if it is too tall, start at the top margin.
    const top = overflow ? PADDING : (HEIGHT - blockH) / 2;
    lines.forEach((ln, i) => ctx.fillText(ln, x, top + lineH * (i + 0.5)));

    toBlackWhite(ctx);
    return { overflow, lineCount: lines.length };
  }

  /* Calibration label: border at the very edge, a millimetre ruler along the top
   * and left, and the size in the middle. Use it to check alignment and clipping. */
  function renderTest(canvas) {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    whiteBackground(ctx);
    ctx.fillStyle = "#000000";
    ctx.strokeStyle = "#000000";

    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, WIDTH - 2, HEIGHT - 2);

    ctx.lineWidth = 1;
    ctx.font = `normal 14px ${FONT_FAMILY}`;
    ctx.textBaseline = "top";
    ctx.textAlign = "center";
    for (let mm = 5; mm <= 45; mm += 5) {           // top ruler, every 5 mm
      const x = Math.round(mm * PX_PER_MM) + 0.5;
      const len = mm % 10 === 0 ? 16 : 9;
      ctx.beginPath(); ctx.moveTo(x, 2); ctx.lineTo(x, 2 + len); ctx.stroke();
      if (mm % 10 === 0) ctx.fillText(String(mm), x, 20);
    }
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (let mm = 5; mm <= 25; mm += 5) {           // left ruler, every 5 mm
      const y = Math.round(mm * PX_PER_MM) + 0.5;
      const len = mm % 10 === 0 ? 16 : 9;
      ctx.beginPath(); ctx.moveTo(2, y); ctx.lineTo(2 + len, y); ctx.stroke();
      if (mm % 10 === 0) ctx.fillText(String(mm), 22, y);
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `bold 26px ${FONT_FAMILY}`;
    ctx.fillText("NIIMBOT B1 TEST", WIDTH / 2, HEIGHT / 2 - 22);
    ctx.font = `normal 20px ${FONT_FAMILY}`;
    ctx.fillText("50 x 30 mm", WIDTH / 2, HEIGHT / 2 + 8);
    ctx.fillText(`${WIDTH} x ${HEIGHT} px, ${DPI} dpi`, WIDTH / 2, HEIGHT / 2 + 34);

    toBlackWhite(ctx);
  }

  function toBlob(canvas) {
    return new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(T("Could not create label image.")))), "image/png"));
  }

  return {
    DPI, WIDTH, HEIGHT, PADDING, PX_PER_MM, PX_PER_PT,
    newCanvas, renderText, renderTest, toBlackWhite, toBlob, wrapLines,
  };
})();
