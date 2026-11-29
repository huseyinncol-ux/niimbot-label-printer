/* snap.js — alignment helpers while dragging: snap to the label centre and edges (of the printable
 * area and of other objects) and to equal spacing between neighbours. Returns the correction
 * to apply and the guide lines to show. Borders are ignored as targets (they frame everything). */
const Snap = (function () {
  "use strict";

  function best(values, targets, thr) {
    let d = null;
    for (const v of values) for (const t of targets) {
      const diff = t - v;
      if (Math.abs(diff) <= thr && (d === null || Math.abs(diff) < Math.abs(d))) d = diff;
    }
    return d;
  }

  // Equal gap between the nearest neighbour on each side along one axis.
  function equalGap(b, others, ax) {
    const pos = ax === "x" ? "x" : "y", len = ax === "x" ? "w" : "h";
    const cross = ax === "x" ? ["y", "h"] : ["x", "w"];
    const overlaps = (o) => o[cross[0]] < b[cross[0]] + b[cross[1]] && o[cross[0]] + o[cross[1]] > b[cross[0]];
    let before = null, after = null;
    for (const o of others) {
      if (!overlaps(o)) continue;
      if (o[pos] + o[len] <= b[pos] && (!before || o[pos] + o[len] > before[pos] + before[len])) before = o;
      if (o[pos] >= b[pos] + b[len] && (!after || o[pos] < after[pos])) after = o;
    }
    if (!before || !after) return null;
    const ideal = (before[pos] + before[len] + after[pos] - b[len]) / 2;
    return { delta: ideal - b[pos], before, after };
  }

  /* b: moving box {x,y,w,h}; others: boxes of the other objects; thr: snap distance in dots. */
  function compute(b, others, thr) {
    const xT = [Geo.PRINTABLE.x, Geo.PRINTABLE.x + Geo.PRINTABLE.w / 2, Geo.PRINTABLE.x + Geo.PRINTABLE.w], yT = [Geo.PRINTABLE.y, Geo.PRINTABLE.y + Geo.PRINTABLE.h / 2, Geo.PRINTABLE.y + Geo.PRINTABLE.h];
    for (const o of others) {
      xT.push(o.x, o.x + o.w / 2, o.x + o.w);
      yT.push(o.y, o.y + o.h / 2, o.y + o.h);
    }
    let dx = best([b.x, b.x + b.w / 2, b.x + b.w], xT, thr);
    let dy = best([b.y, b.y + b.h / 2, b.y + b.h], yT, thr);
    const gaps = [];

    const gx = equalGap(b, others, "x");
    if (gx && Math.abs(gx.delta) <= thr && (dx === null || Math.abs(gx.delta) < Math.abs(dx))) dx = gx.delta;
    const gy = equalGap(b, others, "y");
    if (gy && Math.abs(gy.delta) <= thr && (dy === null || Math.abs(gy.delta) < Math.abs(dy))) dy = gy.delta;

    const nb = { x: b.x + (dx || 0), y: b.y + (dy || 0), w: b.w, h: b.h };
    const guides = [];
    for (const v of [nb.x, nb.x + nb.w / 2, nb.x + nb.w]) if (xT.some((t) => Math.abs(t - v) < 0.5)) guides.push({ orient: "v", pos: v });
    for (const v of [nb.y, nb.y + nb.h / 2, nb.y + nb.h]) if (yT.some((t) => Math.abs(t - v) < 0.5)) guides.push({ orient: "h", pos: v });

    // Show equal-spacing gaps when both gaps match after snapping.
    const ex = equalGap(nb, others, "x");
    if (ex && Math.abs(ex.delta) < 0.75) {
      const cy = nb.y + nb.h / 2;
      gaps.push({ x1: ex.before.x + ex.before.w, y1: cy, x2: nb.x, y2: cy }, { x1: nb.x + nb.w, y1: cy, x2: ex.after.x, y2: cy });
    }
    const ey = equalGap(nb, others, "y");
    if (ey && Math.abs(ey.delta) < 0.75) {
      const cx = nb.x + nb.w / 2;
      gaps.push({ x1: cx, y1: ey.before.y + ey.before.h, x2: cx, y2: nb.y }, { x1: cx, y1: nb.y + nb.h, x2: cx, y2: ey.after.y });
    }
    return { dx: dx || 0, dy: dy || 0, guides, gaps };
  }

  return { compute };
})();
