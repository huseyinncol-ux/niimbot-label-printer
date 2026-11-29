/* shapes.js — a small library of solid monochrome symbols, drawn as plain vector paths.
 * Coordinates are 0..100 inside the object's box and are scaled to its pixel size. */
const Shapes = (function () {
  "use strict";

  const LIST = [
    { id: "heart", label: "Heart" },
    { id: "star", label: "Star" },
    { id: "circle", label: "Circle" },
    { id: "square", label: "Square" },
    { id: "triangle", label: "Triangle" },
    { id: "diamond", label: "Diamond" },
    { id: "check", label: "Check mark" },
    { id: "plus", label: "Plus" },
    { id: "arrow", label: "Arrow" },
    { id: "leaf", label: "Leaf" },
    { id: "burst", label: "Burst" },
  ];

  function poly(points) {
    return points.map((p, i) => [i ? "L" : "M", p[0], p[1]]).concat([["Z"]]);
  }
  function normalize(points) {            // stretch a point list to fill the 0..100 box
    const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    return points.map((p) => [(p[0] - x0) / (x1 - x0) * 100, (p[1] - y0) / (y1 - y0) * 100]);
  }
  function starPoints(n, inner) {
    const pts = [];
    for (let i = 0; i < n * 2; i++) {
      const r = i % 2 ? inner : 50, a = (-90 + i * (180 / n)) * Math.PI / 180;
      pts.push([50 + r * Math.cos(a), 50 + r * Math.sin(a)]);
    }
    return normalize(pts);
  }
  function arrowPoints(dir) {
    const right = [[0, 35], [55, 35], [55, 8], [100, 50], [55, 92], [55, 65], [0, 65]];
    return right.map(([x, y]) => dir === "left" ? [100 - x, y] : dir === "down" ? [y, x] : dir === "up" ? [y, 100 - x] : [x, y]);
  }

  function path(id, dir) {
    switch (id) {
      case "heart":
        return [["M", 50, 92], ["C", 8, 62, -2, 36, 14, 17], ["C", 29, 1, 47, 8, 50, 24],
                ["C", 53, 8, 71, 1, 86, 17], ["C", 102, 36, 92, 62, 50, 92], ["Z"]];
      case "star": return poly(starPoints(5, 20));
      case "burst": return poly(starPoints(10, 34));
      case "triangle": return poly([[50, 0], [100, 100], [0, 100]]);
      case "diamond": return poly([[50, 0], [100, 50], [50, 100], [0, 50]]);
      case "check": return poly([[0, 56], [15, 41], [38, 64], [85, 12], [100, 27], [38, 94]]);
      case "plus": return poly([[33, 0], [67, 0], [67, 33], [100, 33], [100, 67], [67, 67], [67, 100], [33, 100], [33, 67], [0, 67], [0, 33], [33, 33]]);
      case "arrow": return poly(arrowPoints(dir || "right"));
      case "leaf": return [["M", 4, 96], ["C", 4, 40, 40, 4, 96, 4], ["C", 96, 60, 60, 96, 4, 96], ["Z"]];
      default: return null;     // circle and square are drawn directly
    }
  }

  // Draw into the box. Outline mode insets by half the line width so the box stays the true extent.
  function draw(ctx, o) {
    const sw = o.filled ? 0 : Math.max(1, o.strokeWidth | 0);
    const x = o.x + sw / 2, y = o.y + sw / 2, w = o.w - sw, h = o.h - sw;
    ctx.fillStyle = "#000"; ctx.strokeStyle = "#000"; ctx.lineWidth = sw; ctx.lineJoin = "miter";
    ctx.beginPath();
    if (o.shape === "circle") ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    else if (o.shape === "square") ctx.rect(x, y, w, h);
    else {
      const segs = path(o.shape, o.dir);
      if (!segs) return;
      const X = (u) => x + u * w / 100, Y = (v) => y + v * h / 100;
      for (const s of segs) {
        if (s[0] === "M") ctx.moveTo(X(s[1]), Y(s[2]));
        else if (s[0] === "L") ctx.lineTo(X(s[1]), Y(s[2]));
        else if (s[0] === "C") ctx.bezierCurveTo(X(s[1]), Y(s[2]), X(s[3]), Y(s[4]), X(s[5]), Y(s[6]));
        else ctx.closePath();
      }
    }
    if (o.filled) ctx.fill(); else { ctx.lineJoin = "round"; ctx.stroke(); }
  }

  return { LIST, draw };
})();
