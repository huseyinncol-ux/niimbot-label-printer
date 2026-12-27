/* importer.js — read an image file safely and turn it into a canvas + a compact data URL.
 *
 * SVG safety: an SVG is only ever shown through an <img> element (the browser then runs no
 * scripts and loads no outside files from it). On top of that, SVGs that contain scripts,
 * foreignObject, event handlers or external entities are refused outright.
 * Pictures are scaled down to at most 600 px on the long side; the label is only 400 dots wide,
 * so nothing is lost, and saved designs stay small.
 */
const Importer = (function () {
  "use strict";
  const MAX_SIDE = 600;
  const MAX_BYTES = 10 * 1024 * 1024;
  const TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"];

  function typeOf(file) {
    if (file.type) return file.type === "image/jpg" ? "image/jpeg" : file.type;
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    return { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml" }[ext] || "";
  }

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(T("This file could not be read as an image.")));
      img.src = url;
    });
  }

  function svgSize(text) {                       // aspect ratio from viewBox / width / height when the browser reports none
    const vb = /viewBox\s*=\s*["']\s*[-\d.]+[ ,]+[-\d.]+[ ,]+([\d.]+)[ ,]+([\d.]+)/i.exec(text);
    if (vb && +vb[1] > 0 && +vb[2] > 0) return [+vb[1], +vb[2]];
    const w = /\swidth\s*=\s*["']([\d.]+)/i.exec(text), h = /\sheight\s*=\s*["']([\d.]+)/i.exec(text);
    if (w && h && +w[1] > 0 && +h[1] > 0) return [+w[1], +h[1]];
    return [300, 300];
  }

  async function fromFile(file) {
    const type = typeOf(file);
    if (TYPES.indexOf(type) < 0) throw new Error(T("Unsupported file type. Use PNG, JPG or SVG."));
    if (file.size > MAX_BYTES) throw new Error(T("The file is larger than 10 MB."));

    let url, sw = 0, sh = 0;
    if (type === "image/svg+xml") {
      const text = await file.text();
      if (/<script|<foreignObject|\son[a-z]+\s*=|javascript:|<!ENTITY|<iframe|<embed|<object/i.test(text)) {
        throw new Error(T("This SVG contains scripts or embedded content, so it was not imported."));
      }
      [sw, sh] = svgSize(text);
      url = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
    } else {
      url = URL.createObjectURL(file);
    }

    try {
      const img = await loadImage(url);
      let w = img.naturalWidth || sw, h = img.naturalHeight || sh;
      if (!w || !h) throw new Error(T("The image has no size."));
      const scale = type === "image/svg+xml" ? MAX_SIDE / Math.max(w, h) : Math.min(1, MAX_SIDE / Math.max(w, h));
      w = Math.max(1, Math.round(w * scale)); h = Math.max(1, Math.round(h * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, w, h);
      let hasAlpha = false;
      try {
        const d = ctx.getImageData(0, 0, w, h).data;
        for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { hasAlpha = true; break; }
      } catch (e) { throw new Error(T("This image cannot be read safely by the browser.")); }
      const dataUrl = hasAlpha ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.9);
      return { canvas, dataUrl, width: w, height: h, hasAlpha, name: file.name.replace(/\.[^.]+$/, "") };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function canvasFromDataUrl(dataUrl) {
    const img = await loadImage(dataUrl);
    const c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext("2d").drawImage(img, 0, 0);
    return c;
  }

  return { fromFile, canvasFromDataUrl, TYPES };
})();
