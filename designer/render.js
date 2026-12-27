/* render.js — draws a list of objects. The SAME function produces the on-screen label and
 * the bitmap that is printed, so what you see is what the printer receives.
 *
 * Pipeline:  white paper 400 x 240  ->  draw objects bottom to top  ->  force every dot
 * to pure black or white  ->  (for printing) crop the 384 columns the print head covers.
 */
const Render = (function () {
  "use strict";

  function roundedRectPath(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    if (r === 0) { ctx.rect(x, y, w, h); return; }
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function setStroke(ctx, style, t) {
    ctx.strokeStyle = "#000";
    ctx.lineWidth = t;
    if (style === "dashed") { ctx.setLineDash([t * 3, t * 2]); ctx.lineCap = "butt"; }
    else if (style === "dotted") { ctx.setLineDash([0, t * 2]); ctx.lineCap = "round"; }
    else { ctx.setLineDash([]); ctx.lineCap = "butt"; }
  }
  function resetStroke(ctx) { ctx.setLineDash([]); ctx.lineCap = "butt"; }

  /* Barcode cache: keyed by format|content|w|h|showText so a repaint doesn't re-render. */
  const bcCache = new Map();
  function cachedBarcode(o) {
    if (typeof Barcode === "undefined") return null;
    const key = [o.format, o.content, o.w, o.h, o.showText ? 1 : 0].join("|");
    if (bcCache.has(key)) return bcCache.get(key);
    const r = Barcode.render(o.format, o.content, o.w, o.h, o.showText);
    bcCache.set(key, r.canvas || null);
    if (bcCache.size > 30) bcCache.delete(bcCache.keys().next().value);
    return r.canvas || null;
  }

  function drawObject(ctx, o, env) {
    // Apply rotation around the object's centre for any non-zero rotation.
    const rot = o.rotation || 0;
    if (rot !== 0) {
      const b = Objects.box(o);
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      ctx.save();
      // On its side, an odd width/height difference lands on half dots and blurs bars and lines.
      if (rot % 180 === 90 && Math.round(b.w - b.h) % 2) ctx.translate(0.5, 0.5);
      ctx.translate(cx, cy);
      ctx.rotate(rot * Math.PI / 180);
      ctx.translate(-cx, -cy);
      drawObjectCore(ctx, o, env);
      ctx.restore();
      return;
    }
    drawObjectCore(ctx, o, env);
  }

  function drawObjectCore(ctx, o, env) {
    switch (o.type) {
      case "text": {
        const L = Objects.textLayout(o.text, o.fontSize, o.bold, o.w, o.font);
        ctx.font = Objects.fontString(o.fontSize, o.bold, o.font);
        ctx.fillStyle = "#000"; ctx.textBaseline = "middle"; ctx.textAlign = o.align;
        const x = o.align === "left" ? o.x : o.align === "right" ? o.x + o.w : o.x + o.w / 2;
        L.lines.forEach((ln, i) => ctx.fillText(ln, x, o.y + L.lineH * (i + 0.5)));
        break;
      }
      case "image": {
        const src = env.sources && env.sources[o.assetId];
        if (!src) {                                   // still loading, or missing
          ctx.strokeStyle = "#000"; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
          ctx.strokeRect(o.x + 0.5, o.y + 0.5, o.w - 1, o.h - 1); resetStroke(ctx);
          break;
        }
        ctx.drawImage(ImageProc.processCached(src, o.assetId, o.w, o.h, o), o.x, o.y);
        break;
      }
      case "shape": Shapes.draw(ctx, o); break;
      case "icon": if (typeof Icons !== "undefined") Icons.render(ctx, o); break;
      case "border": {
        const t = o.thickness;
        setStroke(ctx, o.style, t);
        roundedRectPath(ctx, o.x + t / 2, o.y + t / 2, o.w - t, o.h - t, o.radius - t / 2);
        ctx.stroke(); resetStroke(ctx);
        break;
      }
      case "line": {
        const t = o.thickness;
        setStroke(ctx, o.style, t);
        ctx.beginPath();
        if (o.orient === "h") { ctx.moveTo(o.x, o.y + t / 2); ctx.lineTo(o.x + o.length, o.y + t / 2); }
        else { ctx.moveTo(o.x + t / 2, o.y); ctx.lineTo(o.x + t / 2, o.y + o.length); }
        ctx.stroke(); resetStroke(ctx);
        break;
      }
      case "qr": {
        const i = Objects.qrInfo(o);
        if (!i.q) {
          ctx.strokeStyle = "#000"; ctx.lineWidth = 1;
          ctx.strokeRect(o.x + i.qrX + 0.5, o.y + 0.5, i.size - 1, i.size - 1);
          ctx.beginPath(); ctx.moveTo(o.x + i.qrX, o.y); ctx.lineTo(o.x + i.qrX + i.size, o.y + i.size);
          ctx.moveTo(o.x + i.qrX + i.size, o.y); ctx.lineTo(o.x + i.qrX, o.y + i.size); ctx.stroke();
        } else QR.draw(ctx, o.x + i.qrX, o.y, i.q, i.m);
        if (i.cap) {
          ctx.font = Objects.fontString(o.captionSize, false);
          ctx.fillStyle = "#000"; ctx.textBaseline = "middle"; ctx.textAlign = "center";
          i.cap.lines.forEach((ln, k) => ctx.fillText(ln, o.x + i.w / 2, o.y + i.size + 3 + i.cap.lineH * (k + 0.5)));
        }
        break;
      }
      case "barcode": {
        const bc = cachedBarcode(o);
        if (bc) {
          ctx.drawImage(bc, o.x, o.y, o.w, o.h);
        } else {
          // Placeholder while rendering or on error.
          ctx.strokeStyle = "#000"; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
          ctx.strokeRect(o.x + 0.5, o.y + 0.5, o.w - 1, o.h - 1); resetStroke(ctx);
          ctx.font = Objects.fontString(8, false); ctx.fillStyle = "#000";
          ctx.textBaseline = "middle"; ctx.textAlign = "center";
          ctx.fillText(o.format || "BARCODE", o.x + o.w / 2, o.y + o.h / 2);
        }
        break;
      }
    }
  }

  // Draw the whole label (400 x 240) in pure black and white.
  function renderPaper(canvas, objects, env) {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, Geo.PAPER_W, Geo.PAPER_H);
    for (const o of objects) drawObject(ctx, o, env || {});
    ImageProc.thresholdCanvas(ctx, Geo.PAPER_W, Geo.PAPER_H);
    return canvas;
  }

  // The exact bitmap sent to the printer: always 384 × 240.
  // In portrait mode: render on the portrait paper (240×400), rotate 90° CW → 400×240,
  // then crop the central 384 columns (HEAD_X .. HEAD_X+BITMAP_W) → 384×240.
  function renderBitmap(objects, env) {
    const paper = ImageProc.newCanvas(Geo.PAPER_W, Geo.PAPER_H);
    renderPaper(paper, objects, env);

    const bmp = ImageProc.newCanvas(Geo.BITMAP_W, Geo.BITMAP_H);   // always 384×240
    const ctx = bmp.getContext("2d", { willReadFrequently: true });

    if (Geo.getOrientation() === "portrait") {
      // Rotate 90° CW and crop in one step. Going through a 384-wide canvas first would
      // lose the last HEAD_X columns, i.e. the top millimetre of the label.
      ctx.translate(Geo.PAPER_H - Geo.HEAD_X, 0);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(paper, 0, 0);
      return bmp;
    }
    // Landscape: standard crop.
    ctx.drawImage(paper, Geo.HEAD_X, 0, Geo.BITMAP_W, Geo.BITMAP_H, 0, 0, Geo.BITMAP_W, Geo.BITMAP_H);
    return bmp;
  }

  return { renderPaper, renderBitmap, drawObject, drawObjectCore };
})();
