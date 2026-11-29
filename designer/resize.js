/* resize.js — what happens when a resize handle is dragged. Pure functions: given the object
 * as it was when the drag started, the handle and the pointer movement, return the new values.
 * Handles: n s e w ne nw se sw. Results always stay inside the printable area. */
const Resize = (function () {
  "use strict";
  const clamp = Geo.clamp, round = Math.round;

  function handlesFor(o) {
    // "rotate" is always the first entry so canvas-view can identify it easily.
    const rot = ["rotate"];
    switch (o.type) {
      case "text": return [...rot, "nw", "ne", "sw", "se", "w", "e"];
      case "qr": return [...rot, "nw", "ne", "sw", "se"];
      case "line": return [...rot, ...(o.orient === "h" ? ["w", "e"] : ["n", "s"])];
      case "border": return [...rot, "nw", "n", "ne", "e", "se", "s", "sw", "w"];
      case "barcode": return [...rot, "nw", "n", "ne", "e", "se", "s", "sw", "w"];
      default: return [...rot, ...(o.lockAspect ? ["nw", "ne", "sw", "se"] : ["nw", "n", "ne", "e", "se", "s", "sw", "w"])];
    }
  }

  function rect(start, sb, handle, dx, dy, minW, minH, lock) {
    const e = handle.includes("e"), w = handle.includes("w"), n = handle.includes("n"), s = handle.includes("s");
    if (lock && handle.length === 2) {
      const ax = e ? sb.x : sb.x + sb.w, ay = s ? sb.y : sb.y + sb.h;      // the fixed (opposite) corner
      const nw = e ? sb.w + dx : sb.w - dx, nh = s ? sb.h + dy : sb.h - dy;
      let sc = Math.max(nw / sb.w, nh / sb.h);
      const availW = e ? Geo.PRINTABLE.x + Geo.PRINTABLE.w - ax : ax - Geo.PRINTABLE.x, availH = s ? Geo.PRINTABLE.y + Geo.PRINTABLE.h - ay : ay - Geo.PRINTABLE.y;
      sc = Math.min(sc, availW / sb.w, availH / sb.h);
      sc = Math.max(sc, minW / sb.w, minH / sb.h);
      const W = round(sb.w * sc), H = round(W * sb.h / sb.w);
      return { x: e ? ax : ax - W, y: s ? ay : ay - H, w: W, h: H };
    }
    let l = sb.x, r = sb.x + sb.w, t = sb.y, b = sb.y + sb.h;
    if (e) r += dx; if (w) l += dx; if (s) b += dy; if (n) t += dy;
    l = clamp(l, Geo.PRINTABLE.x, Geo.PRINTABLE.x + Geo.PRINTABLE.w); r = clamp(r, Geo.PRINTABLE.x, Geo.PRINTABLE.x + Geo.PRINTABLE.w); t = clamp(t, Geo.PRINTABLE.y, Geo.PRINTABLE.y + Geo.PRINTABLE.h); b = clamp(b, Geo.PRINTABLE.y, Geo.PRINTABLE.y + Geo.PRINTABLE.h);
    if (r - l < minW) { if (w) l = r - minW; else r = l + minW; }
    if (b - t < minH) { if (n) t = b - minH; else b = t + minH; }
    return { x: round(l), y: round(t), w: round(r - l), h: round(b - t) };
  }

  function text(start, sb, handle, dx, dy) {
    const e = handle.includes("e"), n = handle.includes("n"), corner = handle.length === 2;
    const maxW = e ? Geo.PRINTABLE.x + Geo.PRINTABLE.w - sb.x : sb.x + sb.w - Geo.PRINTABLE.x;
    const w = clamp(round(e ? sb.w + dx : sb.w - dx), 20, maxW);
    const patch = { w, x: e ? sb.x : sb.x + sb.w - w };
    if (corner) {                                   // scale the font with the width, so wrapping stays the same
      let fs = clamp(Math.round(start.fontSize * (w / sb.w) * 2) / 2, 4, 120);
      let nb = Objects.box(Object.assign({}, start, patch, { fontSize: fs }));
      while (nb.h > Geo.PRINTABLE.h && fs > 4) { fs -= 0.5; nb = Objects.box(Object.assign({}, start, patch, { fontSize: fs })); }
      patch.fontSize = fs;
      patch.y = clamp(n ? sb.y + sb.h - nb.h : sb.y, Geo.PRINTABLE.y, Math.max(Geo.PRINTABLE.y, Geo.PRINTABLE.y + Geo.PRINTABLE.h - nb.h));
    }
    return patch;
  }

  function qr(start, sb, handle, dx) {
    const e = handle.includes("e"), n = handle.includes("n");
    const sc = (e ? sb.w + dx : sb.w - dx) / sb.w;
    let m = Math.max(QR.MIN_MODULE, round(start.moduleSize * sc)), x, y, nb;
    for (;;) {                                      // largest module size that still fits from the fixed corner
      nb = Objects.box(Object.assign({}, start, { moduleSize: m }));
      x = e ? sb.x : sb.x + sb.w - nb.w;
      y = n ? sb.y + sb.h - nb.h : sb.y;
      if ((x >= Geo.PRINTABLE.x && x + nb.w <= Geo.PRINTABLE.x + Geo.PRINTABLE.w && y >= Geo.PRINTABLE.y && y + nb.h <= Geo.PRINTABLE.y + Geo.PRINTABLE.h) || m <= QR.MIN_MODULE) break;
      m--;
    }
    return { moduleSize: m, x, y };
  }

  function line(start, sb, handle, dx, dy) {
    if (start.orient === "h") {
      const e = handle.includes("e");
      const len = clamp(round(e ? sb.w + dx : sb.w - dx), 4, e ? Geo.PRINTABLE.x + Geo.PRINTABLE.w - sb.x : sb.x + sb.w - Geo.PRINTABLE.x);
      return { length: len, x: e ? sb.x : sb.x + sb.w - len };
    }
    const s = handle.includes("s");
    const len = clamp(round(s ? sb.h + dy : sb.h - dy), 4, s ? Geo.PRINTABLE.y + Geo.PRINTABLE.h - sb.y : sb.y + sb.h - Geo.PRINTABLE.y);
    return { length: len, y: s ? sb.y : sb.y + sb.h - len };
  }

  function compute(start, handle, dx, dy) {
    const sb = Objects.box(start);
    switch (start.type) {
      case "text": return text(start, sb, handle, dx, dy);
      case "qr": return qr(start, sb, handle, dx);
      case "line": return line(start, sb, handle, dx, dy);
      default: {
        const min = Objects.MIN[start.type] || 8;
        return rect(start, sb, handle, dx, dy, min, min, start.type !== "border" && start.lockAspect);
      }
    }
  }

  return { handlesFor, compute };
})();
