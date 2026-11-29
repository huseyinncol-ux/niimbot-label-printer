/* imageproc.js — turn a picture into black and white dots for a thermal printer.
 *
 * Important: this runs at the size the picture will actually be PRINTED at (one
 * source-resolution pixel is never mapped to one dot by guesswork). Scale first,
 * then adjust brightness/contrast, then decide black or white per dot. Dithering a
 * large image and shrinking it afterwards would destroy the pattern.
 *
 * Modes:
 *   threshold  Every dot is black below a chosen grey level. Best for logos, line art, text.
 *   floyd      Floyd-Steinberg error diffusion. Smooth tones; best for photographs.
 *   atkinson   Atkinson diffusion (classic Macintosh look): higher contrast, keeps highlights
 *              clean, drops some shadow detail. Often best for photos at very small sizes.
 *   ordered    4x4 Bayer pattern. Regular texture, no "worm" artefacts, good for flat tones.
 */
const ImageProc = (function () {
  "use strict";

  const MODES = [
    { id: "threshold", label: "Threshold (logos, line art)" },
    { id: "floyd", label: "Floyd–Steinberg (photos)" },
    { id: "atkinson", label: "Atkinson (high contrast photos)" },
    { id: "ordered", label: "Ordered dots (flat tones)" },
  ];
  const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  function newCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    return c;
  }

  // g: Float32Array of grey levels 0..255. Returns Uint8Array, 1 = black dot.
  function dither(g, w, h, mode, threshold) {
    const out = new Uint8Array(w * h);
    if (mode === "threshold") {
      for (let i = 0; i < out.length; i++) out[i] = g[i] < threshold ? 1 : 0;
    } else if (mode === "ordered") {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const t = (BAYER[y & 3][x & 3] + 0.5) * (255 / 16);
        out[y * w + x] = g[y * w + x] < t ? 1 : 0;
      }
    } else if (mode === "atkinson") {
      const buf = Float32Array.from(g);
      const nb = [[1, 0], [2, 0], [-1, 1], [0, 1], [1, 1], [0, 2]];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, old = buf[i], nw = old < 128 ? 0 : 255;
        out[i] = nw === 0 ? 1 : 0;
        const e = (old - nw) / 8;
        for (const [dx, dy] of nb) {
          const xx = x + dx, yy = y + dy;
          if (xx >= 0 && xx < w && yy < h) buf[yy * w + xx] += e;
        }
      }
    } else { // floyd (serpentine scan avoids directional streaks)
      const buf = Float32Array.from(g);
      for (let y = 0; y < h; y++) {
        const ltr = (y & 1) === 0, d = ltr ? 1 : -1;
        for (let k = 0; k < w; k++) {
          const x = ltr ? k : w - 1 - k, i = y * w + x, old = buf[i], nw = old < 128 ? 0 : 255;
          out[i] = nw === 0 ? 1 : 0;
          const e = old - nw;
          if (x + d >= 0 && x + d < w) buf[i + d] += e * 7 / 16;
          if (y + 1 < h) {
            if (x - d >= 0 && x - d < w) buf[i + w - d] += e * 3 / 16;
            buf[i + w] += e * 5 / 16;
            if (x + d >= 0 && x + d < w) buf[i + w + d] += e * 1 / 16;
          }
        }
      }
    }
    return out;
  }

  /* src: canvas/image. Returns a w x h canvas containing only pure black and pure white
   * (and fully transparent where o.transparent asks for it).
   * o: { brightness -100..100, contrast -100..100, mode, threshold 0..255, invert, transparent } */
  function process(src, w, h, o) {
    const c = newCanvas(w, h);
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src, 0, 0, w, h);
    const img = ctx.getImageData(0, 0, w, h), d = img.data, n = w * h;

    const cf = Math.tan((clamp(o.contrast || 0, -99, 99) / 100 + 1) * Math.PI / 4);
    const off = (o.brightness || 0) * 2.55;
    const g = new Float32Array(n);
    const srcClear = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const a = d[i * 4 + 3];
      let lum = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
      if (a < 255) lum = lum * a / 255 + 255 * (1 - a / 255);   // transparent areas count as white paper
      g[i] = clamp((lum - 128) * cf + 128 + off, 0, 255);
      srcClear[i] = a < 128 ? 1 : 0;
    }
    const black = dither(g, w, h, o.mode || "threshold", o.threshold == null ? 128 : o.threshold);
    for (let i = 0; i < n; i++) {
      let b = black[i];
      if (o.invert) b ^= 1;
      const v = b ? 0 : 255;
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
      d[i * 4 + 3] = (o.transparent && (v === 255 || srcClear[i])) ? 0 : 255;
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  // Dithering a few hundred thousand dots is fast, but a drag/resize redraws constantly, so keep results.
  const cache = new Map();
  function processCached(src, srcKey, w, h, o) {
    const key = [srcKey, w, h, o.brightness, o.contrast, o.mode, o.threshold, o.invert ? 1 : 0, o.transparent ? 1 : 0].join("|");
    let c = cache.get(key);
    if (c) return c;
    c = process(src, w, h, o);
    cache.set(key, c);
    if (cache.size > 40) cache.delete(cache.keys().next().value);
    return c;
  }

  // Make every pixel of a canvas pure black or white (used after text/shapes were drawn with anti-aliasing).
  function thresholdCanvas(ctx, w, h) {
    const img = ctx.getImageData(0, 0, w, h), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const v = d[i + 3] > 32 && lum < 128 ? 0 : 255;
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  return { MODES, process, processCached, thresholdCanvas, newCanvas };
})();
