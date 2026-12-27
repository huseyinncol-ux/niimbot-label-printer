/* canvas-view.js — the label as an editable surface.
 * Handles selecting (click, Shift-click, frame), drag/move, resize handles, and a rotation handle (circular, above selection).
 * Rotation drag: computes angle between object centre and pointer in label space.
 * Resize drag: transforms screen-space delta into the object's local (unrotated) space
 *              before passing to resize.js, so resize handles work on rotated objects.
 */
const CanvasView = (function () {
  "use strict";
  const SNAP_DISTANCE = 4;

  let canvas, overlay, selBox, multiLayer, guideLayer, drag = null;

  const pct  = (v, total) => (v / total * 100) + "%";
  const snapOn = () => { const el = document.getElementById("dzSnap"); return el ? el.checked : true; };

  function div(cls, parent) {
    const d = document.createElement("div");
    d.className = cls;
    if (parent) parent.appendChild(d);
    return d;
  }
  function place(el, b) {
    el.style.left   = pct(b.x, Geo.PAPER_W);
    el.style.top    = pct(b.y, Geo.PAPER_H);
    el.style.width  = pct(b.w, Geo.PAPER_W);
    el.style.height = pct(b.h, Geo.PAPER_H);
  }
  function toDesign(e) {
    const r = overlay.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * Geo.PAPER_W, y: (e.clientY - r.top) / r.height * Geo.PAPER_H };
  }

  /* ---------- rendering ---------- */
  function refresh() {
    Editor.renderPaper(canvas);
    updateSelection();
  }

  function updateSelection() {
    const o = Editor.selected();
    // Several objects: an outline around each, without handles.
    multiLayer.innerHTML = "";
    if (!o) Editor.selection().forEach((s) => outline(div("dz-sel", multiLayer), s));
    selBox.innerHTML = "";
    if (!o) { selBox.hidden = true; return; }
    selBox.hidden = false;
    outline(selBox, o);

    Resize.handlesFor(o).forEach((h) => {
      const el = div(h === "rotate" ? "dz-rotate-handle" : "dz-handle", selBox);
      el.dataset.handle = h;
    });
  }

  function outline(el, o) {
    place(el, Objects.box(o));
    // CSS rotation around the centre of the unrotated box.
    const rot = o.rotation || 0;
    el.style.transform       = rot ? `rotate(${rot}deg)` : "";
    el.style.transformOrigin = "center";
  }

  function showGuides(result) {
    guideLayer.innerHTML = "";
    if (!result) return;
    result.guides.forEach((g) => {
      const el = div("dz-guide " + (g.orient === "v" ? "v" : "h"), guideLayer);
      if (g.orient === "v") el.style.left = pct(g.pos, Geo.PAPER_W);
      else                   el.style.top  = pct(g.pos, Geo.PAPER_H);
    });
    result.gaps.forEach((g) => {
      const el = div("dz-gap", guideLayer);
      place(el, { x: Math.min(g.x1,g.x2), y: Math.min(g.y1,g.y2),
                  w: Math.max(Math.abs(g.x2-g.x1), 0), h: Math.max(Math.abs(g.y2-g.y1), 0) });
      el.classList.add(g.y1 === g.y2 ? "gh" : "gv");
    });
  }

  // A frame picks what it touches; a border surrounds everything, so it must be framed completely.
  function framed(o, f) {
    const b = Objects.rotatedAABB(o);
    if (o.type === "border") return b.x >= f.x && b.y >= f.y && b.x + b.w <= f.x + f.w && b.y + b.h <= f.y + f.h;
    return b.x < f.x + f.w && b.x + b.w > f.x && b.y < f.y + f.h && b.y + b.h > f.y;
  }

  /* ---------- mouse ---------- */
  function onDown(e) {
    if (e.button !== 0) return;
    // Leave the field that was being edited, so that the keys now act on the label.
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    window.getSelection().removeAllRanges();
    const pt = toDesign(e);
    const handle = e.target.dataset && e.target.dataset.handle;
    const sel = Editor.selected();

    if (handle === "rotate" && sel) {
      const b = Objects.box(sel);
      drag = { mode: "rotate", id: sel.id, cx: b.x + b.w / 2, cy: b.y + b.h / 2,
               startRot: sel.rotation || 0, changed: false };
      overlay.setPointerCapture(e.pointerId);
      e.preventDefault(); return;
    }
    if (handle && sel) {
      drag = { mode: "resize", handle, start: JSON.parse(JSON.stringify(sel)),
               x0: pt.x, y0: pt.y, id: sel.id, changed: false };
      overlay.setPointerCapture(e.pointerId);
      e.preventDefault(); return;
    }
    const o = Editor.hitTest(pt.x, pt.y);
    const adding = e.shiftKey || e.metaKey || e.ctrlKey;
    if (o && adding) { Editor.toggle(o.id); e.preventDefault(); return; }
    if (!o) {                                            // empty place: draw a selection frame
      const before = adding ? Editor.state.selection.slice() : [];
      Editor.selectMany(before);
      drag = { mode: "frame", before, el: div("dz-frame", overlay), x0: pt.x, y0: pt.y, changed: false };
      place(drag.el, { x: pt.x, y: pt.y, w: 0, h: 0 });
    } else {
      const inGroup = Editor.isSelected(o.id);           // a group moves together; a plain click picks one of it
      if (!inGroup) Editor.select(o.id);
      const starts = JSON.parse(JSON.stringify(Editor.selection()));
      drag = { mode: "move", starts, box: Editor.bounds(starts), x0: pt.x, y0: pt.y, id: o.id, changed: false };
    }
    overlay.setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  function onMove(e) {
    const pt = toDesign(e);
    if (!drag) {
      overlay.style.cursor = Editor.hitTest(pt.x, pt.y) ? "move" : "default";
      return;
    }

    if (drag.mode === "rotate") {
      drag.changed = true;
      // Angle from centre to pointer, 0° = straight up (north).
      const dx = pt.x - drag.cx, dy = pt.y - drag.cy;
      let angle = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
      // Snap to 15° steps unless Alt held.
      if (snapOn() && !e.altKey) angle = Math.round(angle / 15) * 15 % 360;
      Editor.update(drag.id, { rotation: Math.round(angle) }, "none");
      return;
    }

    const dx = pt.x - drag.x0, dy = pt.y - drag.y0;
    if (!drag.changed && Math.abs(dx) + Math.abs(dy) < 1) return;
    drag.changed = true;

    if (drag.mode === "frame") {
      const f = { x: Math.min(pt.x, drag.x0), y: Math.min(pt.y, drag.y0), w: Math.abs(dx), h: Math.abs(dy) };
      place(drag.el, f);
      const inside = Editor.objects().filter((o) => framed(o, f)).map((o) => o.id);
      Editor.selectMany(drag.before.concat(inside.filter((id) => !drag.before.includes(id))));
      return;
    }

    if (drag.mode === "resize") {
      // Transform the screen delta into the object's local (unrotated) space.
      const rot = drag.start.rotation || 0;
      let ldx = dx, ldy = dy;
      if (rot !== 0) {
        const r = -rot * Math.PI / 180;
        ldx = dx * Math.cos(r) - dy * Math.sin(r);
        ldy = dx * Math.sin(r) + dy * Math.cos(r);
      }
      if (!rot && snapOn() && !e.altKey) {              // the dragged side catches on the printable edge
        const b = Objects.box(drag.start), P = Geo.PRINTABLE, h = drag.handle;
        const pull = (d, side, edge) => (Math.abs(side + d - edge) <= SNAP_DISTANCE ? edge - side : d);
        if (h.includes("e")) ldx = pull(ldx, b.x + b.w, P.x + P.w); else if (h.includes("w")) ldx = pull(ldx, b.x, P.x);
        if (h.includes("s")) ldy = pull(ldy, b.y + b.h, P.y + P.h); else if (h.includes("n")) ldy = pull(ldy, b.y, P.y);
      }
      Editor.update(drag.id, Resize.compute(drag.start, drag.handle, ldx, ldy), "none");
      return;
    }

    // Move: the visible outline of everything that moves is what snaps.
    let mx = Math.round(dx), my = Math.round(dy), result = null;
    if (snapOn() && !e.altKey) {
      const others = Editor.objects()
        .filter((o) => !Editor.isSelected(o.id) && o.type !== "border")
        .map(Objects.rotatedAABB);
      result = Snap.compute(Object.assign({}, drag.box, { x: drag.box.x + mx, y: drag.box.y + my }), others, SNAP_DISTANCE);
      mx += result.dx; my += result.dy;
    }
    Editor.moveFrom(drag.starts, mx, my, "none");
    showGuides(result);
  }

  function onUp(e) {
    if (!drag) return;
    const changed = drag.changed;
    if (drag.el) drag.el.remove();
    if (drag.mode === "move" && !changed) Editor.select(drag.id);
    drag = null;
    showGuides(null);
    try { overlay.releasePointerCapture(e.pointerId); } catch (_) { /* already released */ }
    if (changed) Editor.commit();
  }

  function init() {
    canvas  = document.getElementById("dzCanvas");
    overlay = document.getElementById("dzOverlay");
    buildOverlay();


    overlay.addEventListener("pointerdown",  onDown);
    overlay.addEventListener("pointermove",  onMove);
    overlay.addEventListener("pointerup",    onUp);
    overlay.addEventListener("pointercancel",onUp);
    overlay.addEventListener("dblclick", (e) => {
      const pt = toDesign(e), o = Editor.hitTest(pt.x, pt.y);
      if (o && o.type === "text") Panels.focusText();
    });

    Editor.on("change", refresh);
    Editor.on("select", updateSelection);
    Editor.on("orientationchange", () => { rebuildOverlay(); refresh(); });
    refresh();
  }

  function buildOverlay() {
    const W = Geo.PAPER_W, H = Geo.PAPER_H, X = Geo.HEAD_X;
    // The strips the print head cannot reach: left and right, or top and bottom in portrait.
    const dead = Geo.getOrientation() === "portrait"
      ? [{ x: 0, y: 0, w: W, h: X }, { x: 0, y: H - X, w: W, h: X }]
      : [{ x: 0, y: 0, w: X, h: H }, { x: W - X, y: 0, w: X, h: H }];
    overlay.innerHTML = "";
    dead.forEach((b) => place(div("dz-dead", overlay), b));
    place(div("dz-margin", overlay), Geo.PRINTABLE);
    guideLayer = div("dz-guides", overlay);
    multiLayer = div("dz-guides", overlay);
    selBox = div("dz-sel", overlay);
    selBox.hidden = true;
  }

  function rebuildOverlay() {
    // Update canvas dimensions to match the new orientation, and
    // toggle the .portrait CSS class so the stage uses the right size.
    canvas.width  = Geo.PAPER_W;
    canvas.height = Geo.PAPER_H;
    const stage = document.getElementById("dzStage");
    if (stage) stage.classList.toggle("portrait", Geo.getOrientation() === "portrait");
    buildOverlay();
  }

  return { init };
})();
