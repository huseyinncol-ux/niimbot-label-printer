/* geometry.js — the label's coordinate system, with orientation support.
 *
 * Landscape (default): 50×30 mm = 400×240 px paper. Printhead: 384 px (48 mm).
 * Portrait:            30×50 mm = 240×400 px paper. Printhead: still 384×240 when printed
 *                      (the design is rotated 90° CW into the bitmap at print time).
 *
 * All other modules access Geo.PAPER_W, Geo.PAPER_H, Geo.PRINTABLE etc. via property
 * getters, so they automatically get the correct values when orientation changes.
 */
const Geo = (function () {
  "use strict";

  let _orientation = "landscape";

  const CONFIGS = {
    landscape: {
      PAPER_W: 400, PAPER_H: 240,
      BITMAP_W: 384, BITMAP_H: 240,
      HEAD_X: 8,
      PRINTABLE: Object.freeze({ x: 8, y: 8, w: 384, h: 224 }),
    },
    portrait: {
      PAPER_W: 240, PAPER_H: 400,
      BITMAP_W: 384, BITMAP_H: 240,
      HEAD_X: 8,
      PRINTABLE: Object.freeze({ x: 8, y: 8, w: 224, h: 384 }),
    },
  };

  const PX_PER_MM = 203 / 25.4;
  const PX_PER_PT = 203 / 72;

  function cfg() { return CONFIGS[_orientation]; }

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /* Objects may hang over the edge or lie beside the label; what is outside is simply not printed.
   * b: an upright box -> the smallest and largest x and y at which it still touches the label.
   * beyond: how much further it may go. */
  function limits(b, beyond) {
    const m = beyond || 0;
    return { x0: -b.w - m, x1: cfg().PAPER_W + m, y0: -b.h - m, y1: cfg().PAPER_H + m };
  }

  /* Where a box turned by rotation may be: nearly anywhere (a part of a group may lie far out) or, with inside, completely
   * on the printable area. What counts is the turned box as it is seen. */
  function clampPos(b, rotation, inside) {
    const P = cfg().PRINTABLE;
    if (!inside) {
      const r = (rotation || 0) * Math.PI / 180, cos = Math.abs(Math.cos(r)), sin = Math.abs(Math.sin(r));
      const w = b.w * cos + b.h * sin, h = b.w * sin + b.h * cos;
      const x = b.x + (b.w - w) / 2, y = b.y + (b.h - h) / 2, l = limits({ w, h }, 1000);
      return { x: Math.round(b.x + clamp(x, l.x0, l.x1) - x), y: Math.round(b.y + clamp(y, l.y0, l.y1) - y) };
    }
    if (rotation) {
      const r  = rotation * Math.PI / 180;
      const cos = Math.abs(Math.cos(r)), sin = Math.abs(Math.sin(r));
      const rw = b.w * cos + b.h * sin;   // axis-aligned AABB of the rotated object
      const rh = b.w * sin + b.h * cos;
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      const nCx = clamp(cx, P.x + rw / 2, P.x + P.w - rw / 2);
      const nCy = clamp(cy, P.y + rh / 2, P.y + P.h - rh / 2);
      return { x: Math.round(nCx - b.w / 2), y: Math.round(nCy - b.h / 2) };
    }
    return {
      x: Math.round(clamp(b.x, P.x, Math.max(P.x, P.x + P.w - b.w))),
      y: Math.round(clamp(b.y, P.y, Math.max(P.y, P.y + P.h - b.h))),
    };
  }

  function setOrientation(o) { _orientation = o === "portrait" ? "portrait" : "landscape"; }
  function getOrientation()   { return _orientation; }

  return {
    get PAPER_W()   { return cfg().PAPER_W; },
    get PAPER_H()   { return cfg().PAPER_H; },
    get BITMAP_W()  { return cfg().BITMAP_W; },
    get BITMAP_H()  { return cfg().BITMAP_H; },
    get HEAD_X()    { return cfg().HEAD_X; },
    get PRINTABLE() { return cfg().PRINTABLE; },
    PX_PER_MM, PX_PER_PT,
    clamp, limits, clampPos, setOrientation, getOrientation,
  };
})();
