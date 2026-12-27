/* resize.js — what happens when a resize handle is dragged. Pure functions: given the object
 * as it was when the drag started, the handle and the pointer movement, return the new values.
 * Handles: n s e w ne nw se sw. Codes stop at the edge of the printable area, anything else may go
 * over it, up to its largest size. */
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

  function rect(P, start, sb, handle, dx, dy, minW, minH, lock) {
    const e = handle.includes("e"), w = handle.includes("w"), n = handle.includes("n"), s = handle.includes("s");
    if (lock && handle.length === 2) {
      const ax = e ? sb.x : sb.x + sb.w, ay = s ? sb.y : sb.y + sb.h;      // the fixed (opposite) corner
      const nw = e ? sb.w + dx : sb.w - dx, nh = s ? sb.h + dy : sb.h - dy;
      let sc = Math.max(nw / sb.w, nh / sb.h);
      const availW = e ? P.x + P.w - ax : ax - P.x, availH = s ? P.y + P.h - ay : ay - P.y;
      sc = Math.min(sc, availW / sb.w, availH / sb.h);
      sc = Math.max(sc, minW / sb.w, minH / sb.h);
      const W = round(sb.w * sc), H = round(W * sb.h / sb.w);
      return { x: e ? ax : ax - W, y: s ? ay : ay - H, w: W, h: H };
    }
    let l = sb.x, r = sb.x + sb.w, t = sb.y, b = sb.y + sb.h;
    if (e) r += dx; if (w) l += dx; if (s) b += dy; if (n) t += dy;
    l = clamp(l, P.x, P.x + P.w); r = clamp(r, P.x, P.x + P.w); t = clamp(t, P.y, P.y + P.h); b = clamp(b, P.y, P.y + P.h);
    if (r - l < minW) { if (w) l = r - minW; else r = l + minW; }
    if (b - t < minH) { if (n) t = b - minH; else b = t + minH; }
    return { x: round(l), y: round(t), w: round(r - l), h: round(b - t) };
  }

  function text(P, start, sb, handle, dx, dy) {
    const e = handle.includes("e"), n = handle.includes("n"), corner = handle.length === 2;
    const maxW = e ? P.x + P.w - sb.x : sb.x + sb.w - P.x;
    const w = clamp(round(e ? sb.w + dx : sb.w - dx), 20, maxW);
    const patch = { w, x: e ? sb.x : sb.x + sb.w - w };
    if (corner) {                                   // scale the font with the width, so wrapping stays the same
      let fs = clamp(Math.round(start.fontSize * (w / sb.w) * 2) / 2, 4, 120);
      let nb = Objects.box(Object.assign({}, start, patch, { fontSize: fs }));
      while (nb.h > P.h && fs > 4) { fs -= 0.5; nb = Objects.box(Object.assign({}, start, patch, { fontSize: fs })); }
      patch.fontSize = fs;
      patch.y = clamp(n ? sb.y + sb.h - nb.h : sb.y, P.y, Math.max(P.y, P.y + P.h - nb.h));
    }
    return patch;
  }

  function qr(P, start, sb, handle, dx) {
    const e = handle.includes("e"), n = handle.includes("n");
    const sc = (e ? sb.w + dx : sb.w - dx) / sb.w;
    let m = Math.max(QR.MIN_MODULE, round(start.moduleSize * sc)), x, y, nb;
    for (;;) {                                      // largest module size that still fits from the fixed corner
      nb = Objects.box(Object.assign({}, start, { moduleSize: m }));
      x = e ? sb.x : sb.x + sb.w - nb.w;
      y = n ? sb.y + sb.h - nb.h : sb.y;
      if ((x >= P.x && x + nb.w <= P.x + P.w && y >= P.y && y + nb.h <= P.y + P.h) || m <= QR.MIN_MODULE) break;
      m--;
    }
    return { moduleSize: m, x, y };
  }

  function line(P, start, sb, handle, dx, dy) {
    if (start.orient === "h") {
      const e = handle.includes("e");
      const len = clamp(round(e ? sb.w + dx : sb.w - dx), 4, e ? P.x + P.w - sb.x : sb.x + sb.w - P.x);
      return { length: len, x: e ? sb.x : sb.x + sb.w - len };
    }
    const s = handle.includes("s");
    const len = clamp(round(s ? sb.h + dy : sb.h - dy), 4, s ? P.y + P.h - sb.y : sb.y + sb.h - P.y);
    return { length: len, y: s ? sb.y : sb.y + sb.h - len };
  }

  // P: the area the unrotated box may use.
  function resized(P, start, handle, dx, dy) {
    const sb = Objects.box(start);
    switch (start.type) {
      case "text": return text(P, start, sb, handle, dx, dy);
      case "qr": return qr(P, start, sb, handle, dx);
      case "line": return line(P, start, sb, handle, dx, dy);
      default: {
        const min = Objects.MIN[start.type] || 8;
        const minW = start.type === "barcode" ? Objects.barcodeMinW(start) : min;
        const minH = start.type === "barcode" ? Barcode.MIN_H : min;
        return rect(P, start, sb, handle, dx, dy, minW, minH, start.type !== "border" && start.lockAspect);
      }
    }
  }

  // The space for the unrotated box when only its largest size counts: the side opposite the handle stays.
  function area(start) {
    const b = Objects.box(start), max = Objects.maxSize(start);
    return { x: b.x + b.w - max.w, y: b.y + b.h - max.h, w: 2 * max.w - b.w, h: 2 * max.h - b.h };
  }

  /* A rotated object is resized in its own directions, then moved so that the side opposite the
   * handle stays where it is on the label. */
  function resizedRotated(start, handle, dx, dy) {
    const patch = resized(area(start), start, handle, dx, dy);
    const a = Objects.box(start), b = Objects.box(Object.assign({}, start, patch));
    const r = start.rotation * Math.PI / 180, cos = Math.cos(r), sin = Math.sin(r);
    const fx = handle.includes("e") ? -0.5 : handle.includes("w") ? 0.5 : 0;     // the fixed side
    const fy = handle.includes("s") ? -0.5 : handle.includes("n") ? 0.5 : 0;
    const ox = fx * (a.w - b.w), oy = fy * (a.h - b.h);
    const cx = a.x + a.w / 2 + ox * cos - oy * sin, cy = a.y + a.h / 2 + ox * sin + oy * cos;
    patch.x = round(cx - b.w / 2); patch.y = round(cy - b.h / 2);
    return patch;
  }
  const fits = (start, patch) => Objects.isInside(Object.assign({}, start, patch));
  // Largest part of a movement (0..1) for which the object still fits on the label.
  function largest(ok) {
    if (ok(1)) return 1;
    let lo = 0, hi = 1;
    for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; if (ok(mid)) lo = mid; else hi = mid; }
    return lo;
  }

  function compute(start, handle, dx, dy) {
    const stop = Objects.isCode(start) && Objects.isInside(start);
    if (!start.rotation) return resized(stop ? Geo.PRINTABLE : area(start), start, handle, dx, dy);
    if (!stop) return resizedRotated(start, handle, dx, dy);
    const mx = dx * largest((t) => fits(start, resizedRotated(start, handle, dx * t, 0)));
    const my = dy * largest((t) => fits(start, resizedRotated(start, handle, mx, dy * t)));
    return resizedRotated(start, handle, mx, my);
  }

  return { handlesFor, compute };
})();
