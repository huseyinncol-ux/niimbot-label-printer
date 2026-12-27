/* objects.js — the label is a list of plain objects (JSON-friendly, so designs can be saved).
 *
 *   text    { x, y, w, text, fontSize(pt), bold, align }            height is automatic
 *   image   { assetId, x, y, w, h, brightness, contrast, mode, threshold, invert, transparent, lockAspect, flipH, flipV }
 *   shape   { shape, x, y, w, h, filled, strokeWidth, dir, lockAspect, flipH, flipV }
 *   border  { x, y, w, h, style, thickness, radius }
 *   line    { orient, x, y, length, thickness, style }
 *   qr      { x, y, content, ecc, moduleSize, caption, captionText, captionSize }   size is derived
 *
 * Objects.box(o) always returns the real {x, y, w, h} an object occupies.
 */
const Objects = (function () {
  "use strict";

  const FONT = "Helvetica, Arial, sans-serif";   // default fallback
  const FONTS = [
    { id: "system",   label: "System (Helvetica/Arial)",  css: "Helvetica, Arial, sans-serif" },
    { id: "roboto",   label: "Roboto",                    css: "'Roboto', sans-serif" },
    { id: "condensed",label: "Roboto Condensed",          css: "'Roboto Condensed', sans-serif" },
    { id: "oswald",   label: "Oswald (bold/condensed)",   css: "'Oswald', sans-serif" },
    { id: "playfair", label: "Playfair Display (serif)",  css: "'Playfair Display', serif" },
    { id: "dancing",  label: "Dancing Script (handwriting)", css: "'Dancing Script', cursive" },
    { id: "courier",  label: "Courier Prime (monospace)", css: "'Courier Prime', monospace" },
    { id: "georgia",  label: "Georgia (serif)",           css: "Georgia, 'Times New Roman', serif" },
  ];
  function fontCss(fontId) {
    const f = FONTS.find(x => x.id === fontId);
    return f ? f.css : FONT;
  }
  const LINE_H = 1.15;
  const CAPTION_GAP = 3;
  const MIN = { image: 8, shape: 8, border: 16, icon: 16 };
  let counter = 0;
  const uid = (p) => p + Date.now().toString(36) + (++counter).toString(36);

  /* ---- text measuring (shared by layout, rendering and QR captions) ---- */
  let mctx = null;
  const layoutCache = new Map();
  function fontString(sizePt, bold, fontId) { return `${bold ? "bold" : "normal"} ${sizePt * Geo.PX_PER_PT}px ${fontCss(fontId)}`; }

  function textLayout(text, sizePt, bold, width, fontId) {
    const key = [text, sizePt, bold ? 1 : 0, width, fontId || ""].join("\u0001");
    const hit = layoutCache.get(key);
    if (hit) return hit;
    if (!mctx) { const c = document.createElement("canvas"); c.width = c.height = 1; mctx = c.getContext("2d"); }
    mctx.font = fontString(sizePt, bold, fontId);
    const lines = Label.wrapLines(mctx, text || "", Math.max(1, width));
    const lineH = sizePt * Geo.PX_PER_PT * LINE_H;
    let maxW = 0;
    for (const l of lines) maxW = Math.max(maxW, mctx.measureText(l).width);
    const out = { lines, lineH, maxW, height: Math.ceil(Math.max(lines.length, 1) * lineH) };
    layoutCache.set(key, out);
    if (layoutCache.size > 300) layoutCache.delete(layoutCache.keys().next().value);
    return out;
  }

  // Sizes measured before a web font arrived are wrong afterwards.
  function clearTextCache() { layoutCache.clear(); }

  /* ---- QR geometry: size is whole modules, caption may widen the box ---- */
  function qrInfo(o) {
    let q = QR.build(o.content, o.ecc);
    let status = !o.content ? "empty" : !q ? "toolong" : "ok";
    // Even at the smallest scannable module size, a code larger than the printable area cannot be used.
    if (q && (q.n + 2 * QR.QUIET) * QR.MIN_MODULE > Math.min(Geo.PRINTABLE.w, Geo.PRINTABLE.h)) { q = null; status = "toolong"; }
    const n = q ? q.n : 21;
    const unit = n + 2 * QR.QUIET;
    const m = Math.max(QR.MIN_MODULE, o.moduleSize | 0);
    const size = unit * m;
    const cap = o.caption && o.captionText ? textLayout(o.captionText, o.captionSize, false, Geo.PRINTABLE.w) : null;
    const w = Math.max(size, cap ? Math.ceil(cap.maxW) : 0);
    const h = size + (cap ? CAPTION_GAP + cap.height : 0);
    return { q, status, n, unit, m, size, cap, w, h, qrX: Math.round((w - size) / 2), mm: size / Geo.PX_PER_MM, moduleMm: m / Geo.PX_PER_MM };
  }

  function box(o) {
    switch (o.type) {
      case "text": return { x: o.x, y: o.y, w: o.w, h: textLayout(o.text, o.fontSize, o.bold, o.w, o.font).height };
      case "line": return o.orient === "h"
        ? { x: o.x, y: o.y, w: o.length, h: o.thickness }
        : { x: o.x, y: o.y, w: o.thickness, h: o.length };
      case "qr": { const i = qrInfo(o); return { x: o.x, y: o.y, w: i.w, h: i.h }; }
      default: return { x: o.x, y: o.y, w: o.w, h: o.h };
    }
  }

  /* ---- creation ---- */
  function centered(w, h) { return { x: Math.round(Geo.PRINTABLE.x + (Geo.PRINTABLE.w - w) / 2), y: Math.round(Geo.PRINTABLE.y + (Geo.PRINTABLE.h - h) / 2) }; }

  function create(type, props) {
    let o;
    switch (type) {
      case "text":
        o = { type, w: 220, text: T("Text"), fontSize: 14, bold: false, align: "center", rotation: 0, font: "system" };
        Object.assign(o, props);
        { const b = box(Object.assign({ x: 0, y: 0 }, o)); Object.assign(o, centered(o.w, b.h)); } break;
      case "image":
        o = { type, assetId: null, w: 120, h: 80, name: "", brightness: 0, contrast: 0, mode: "floyd",
              threshold: 128, invert: false, transparent: false, lockAspect: true, rotation: 0 };
        Object.assign(o, props); Object.assign(o, centered(o.w, o.h)); break;
      case "shape":
        o = { type, shape: "heart", w: 60, h: 60, filled: true, strokeWidth: 3, dir: "right", lockAspect: true, rotation: 0 };
        Object.assign(o, props); Object.assign(o, centered(o.w, o.h)); break;
      case "border":
        o = { type, x: Geo.PRINTABLE.x, y: Geo.PRINTABLE.y, w: Geo.PRINTABLE.w, h: Geo.PRINTABLE.h, style: "solid", thickness: 2, radius: 0, rotation: 0 };
        Object.assign(o, props); break;
      case "line":
        o = { type, orient: "h", length: 240, thickness: 2, style: "solid", rotation: 0 };
        Object.assign(o, props);
        Object.assign(o, o.orient === "h" ? centered(o.length, o.thickness) : centered(o.thickness, o.length)); break;
      case "qr":
        o = { type, content: "https://example.com", ecc: "M", moduleSize: 4, caption: false, captionText: "", captionSize: 7, rotation: 0 };
        Object.assign(o, props);
        { const b = box(Object.assign({ x: 0, y: 0 }, o)); Object.assign(o, centered(b.w, b.h)); } break;
      case "icon":
        o = { type, iconName: "star", iconPaths: [], w: 56, h: 56, strokeWidth: 2, filled: false, lockAspect: true, rotation: 0 };
        Object.assign(o, props); Object.assign(o, centered(o.w, o.h)); break;
      case "barcode":
        o = { type, format: "CODE128", content: "HELLO-2026", w: 240, h: 72, showText: true, rotation: 0 };
        Object.assign(o, props);
        o.w = Math.max(o.w, Barcode.minWidth(o.format, o.content, Geo.PRINTABLE.w));   // before centring
        Object.assign(o, centered(o.w, o.h)); break;
      default: throw new Error("Unknown object type: " + type);
    }
    o.id = uid("o");
    return constrain(o, true);
  }

  /* ---- axis-aligned bounding box of a ROTATED object (for warnings) ---- */
  function rotatedAABB(o) {
    const b = box(o), rot = o.rotation || 0;
    if (!rot) return b;
    const r = rot * Math.PI / 180;
    const cos = Math.abs(Math.cos(r)), sin = Math.abs(Math.sin(r));
    const w = b.w * cos + b.h * sin, h = b.w * sin + b.h * cos;
    return { x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - h / 2, w, h };
  }

  const BORDER_PRESETS = {
    thin: { style: "solid", thickness: 1, radius: 0 },
    thick: { style: "solid", thickness: 5, radius: 0 },
    dashed: { style: "dashed", thickness: 2, radius: 0 },
    dotted: { style: "dotted", thickness: 2, radius: 0 },
    rounded: { style: "solid", thickness: 2, radius: 24 },
  };

  // An object lying on its side runs along the label's other dimension.
  function isSideways(o) {
    const rot = (((o.rotation || 0) % 180) + 180) % 180;
    return rot > 45 && rot < 135;
  }
  function barcodeMinW(o) { return Barcode.minWidth(o.format, o.content, isSideways(o) ? Geo.PRINTABLE.h : Geo.PRINTABLE.w); }

  const isCode = (o) => o.type === "qr" || o.type === "barcode";
  // The largest size: a code must fit on the label to be scanned, anything else may be larger than the label.
  const MAX = 800;
  function maxSize(o, inside) {
    const P = Geo.PRINTABLE;
    if (!isCode(o) && !inside) return { w: MAX, h: MAX };
    return isSideways(o) ? { w: Math.max(P.w, P.h), h: Math.max(P.w, P.h) } : { w: P.w, h: P.h };
  }
  function isOutside(o) {
    const b = rotatedAABB(o), tol = 1;                         // rounding
    return b.x >= Geo.PAPER_W - tol || b.y >= Geo.PAPER_H - tol || b.x + b.w <= tol || b.y + b.h <= tol;
  }
  function isInside(o) {
    const b = rotatedAABB(o), P = Geo.PRINTABLE, tol = 1;      // rounding
    return b.x >= P.x - tol && b.y >= P.y - tol && b.x + b.w <= P.x + P.w + tol && b.y + b.h <= P.y + P.h + tol;
  }

  /* ---- keep every object valid and within reach or, with inside, completely on the label ---- */
  function constrain(o, inside) {
    const r = Math.round;
    const { w: maxW, h: maxH } = maxSize(o, inside);
    o.x = r(o.x); o.y = r(o.y);
    switch (o.type) {
      case "text":
        o.w = Geo.clamp(r(o.w), 20, maxW);
        o.fontSize = Geo.clamp(Math.round(o.fontSize * 2) / 2, 4, 120);
        break;
      case "image": case "shape": case "border": case "icon":
        o.w = Geo.clamp(r(o.w), MIN[o.type], maxW);
        o.h = Geo.clamp(r(o.h), MIN[o.type], maxH);
        if (o.type === "border") { o.thickness = Geo.clamp(r(o.thickness), 1, 12); o.radius = Geo.clamp(r(o.radius), 0, 80); }
        if (o.type === "shape" || o.type === "icon") o.strokeWidth = Geo.clamp(r(o.strokeWidth), 1, 12);
        break;
      case "line":
        o.thickness = Geo.clamp(r(o.thickness), 1, 12);
        o.length = Geo.clamp(r(o.length), 4, o.orient === "h" ? maxW : maxH);
        break;
      case "qr":
        o.moduleSize = Geo.clamp(r(o.moduleSize), QR.MIN_MODULE, 16);
        o.captionSize = Geo.clamp(r(o.captionSize), 5, 24);
        while (o.moduleSize > QR.MIN_MODULE) {            // shrink until the code fits on the label
          const b = box(o);
          if (b.w <= maxW && b.h <= maxH) break;
          o.moduleSize--;
        }
        break;
      case "barcode":
        o.w = Geo.clamp(r(o.w), barcodeMinW(o), maxW);
        o.h = Geo.clamp(r(o.h), Barcode.MIN_H, maxH);
        break;
    }
    // Normalise rotation to 0–359 for all object types
    if (o.rotation != null) o.rotation = ((r(o.rotation) % 360) + 360) % 360;
    const pos = Geo.clampPos(box(o), o.rotation || 0, inside);
    o.x = pos.x; o.y = pos.y;
    return o;
  }

  /* ---- picking: what is under the pointer? ---- */
  function hit(o, px, py) {
    // For rotated objects, transform the pointer into the object's local (unrotated) space.
    const rot = o.rotation || 0;
    if (rot !== 0) {
      const b = box(o);
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      const r = -rot * Math.PI / 180;
      const dx = px - cx, dy = py - cy;
      px = cx + dx * Math.cos(r) - dy * Math.sin(r);
      py = cy + dx * Math.sin(r) + dy * Math.cos(r);
    }
    const b = box(o), tol = 4;
    const inOuter = px >= b.x - tol && px <= b.x + b.w + tol && py >= b.y - tol && py <= b.y + b.h + tol;
    if (!inOuter) return false;
    if (o.type === "border") {
      const t = o.thickness + tol;
      return !(px > b.x + t && px < b.x + b.w - t && py > b.y + t && py < b.y + b.h - t);
    }
    return true;
  }

  function label(o) {
    switch (o.type) {
      case "text": return T("Text: %1", (o.text || "").split("\n")[0].slice(0, 18) || T("(empty)"));
      case "image": return (o.name ? T("Image: %1", o.name.slice(0, 16)) : T("Image"));
      case "shape": return T("Symbol: %1", T((Shapes.LIST.find((s) => s.id === o.shape) || {}).label || o.shape));
      case "border": return T("Border");
      case "line": return T(o.orient === "h" ? "Horizontal line" : "Vertical line");
      case "qr": return T("QR code");
      case "barcode": return T("Barcode: %1", o.format || "CODE128");
      case "icon": return T("Icon: %1", Lang.icon(o.iconName || ""));
      default: return o.type;
    }
  }

  return { FONTS, fontString, textLayout, clearTextCache, barcodeMinW, qrInfo, box, rotatedAABB, isCode, isInside, isOutside, maxSize, create, constrain, hit, label, BORDER_PRESETS, MIN };
})();
