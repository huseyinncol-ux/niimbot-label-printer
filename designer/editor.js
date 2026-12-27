/* editor.js — the design document and everything you can do to it. No DOM here: the canvas view,
 * the property panels and the toolbar all talk to this and listen to its events.
 *
 * Events: "change" (objects changed), "select", "history" (undo/redo availability), "meta" (name / unsaved).
 *
 * update(id, patch, mode):  mode "none"  = live change while dragging (no history entry)
 *                           mode "later" = remember in undo history after a short pause (typing, sliders)
 *                           mode "now"   = remember in undo history immediately
 */
const Editor = (function () {
  "use strict";

  const state = {
    objects: [], selection: [],                    // selection: ids of the selected objects
    get selectedId() { return this.selection.length === 1 ? this.selection[0] : null; },
    designId: null, designName: T("Untitled label"), dirty: false,
  };
  const assets = {};     // assetId -> data URL (what gets saved)
  const sources = {};    // assetId -> decoded canvas (what gets drawn)
  const handlers = {};
  let hist = [], hidx = -1, timer = null, counter = 0;

  const on = (evt, fn) => { (handlers[evt] = handlers[evt] || []).push(fn); };
  const emit = (evt, arg) => (handlers[evt] || []).forEach((fn) => { try { fn(arg); } catch (e) { console.error(e); } });
  const snapshot = () => JSON.stringify({ orientation: Geo.getOrientation(), objects: state.objects });
  const get = (id) => state.objects.find((o) => o.id === id) || null;
  const selected = () => get(state.selectedId);     // the selected object, if it is just one
  const isSelected = (id) => state.selection.includes(id);
  const selection = () => state.objects.filter((o) => isSelected(o.id));   // bottom to top
  const clone = (o) => JSON.parse(JSON.stringify(o));

  /* ---------- history ---------- */
  function resetHistory() { hist = [snapshot()]; hidx = 0; clearTimeout(timer); timer = null; emit("history"); }

  function setDirty(v) { state.dirty = v; emit("meta"); }

  function commit() {
    clearTimeout(timer); timer = null;
    const s = snapshot();
    if (s === hist[hidx]) return false;
    hist = hist.slice(0, hidx + 1);
    hist.push(s);
    if (hist.length > 100) hist.shift();
    hidx = hist.length - 1;
    setDirty(true);
    emit("history");
    return true;
  }
  function restore() {
    const s = JSON.parse(hist[hidx]);
    const turned = s.orientation !== Geo.getOrientation();
    Geo.setOrientation(s.orientation);
    state.objects = s.objects;
    state.selection = state.selection.filter(get);
    loadSources();
    setDirty(true);
    if (turned) emit("orientationchange");
    emit("change"); emit("select"); emit("history");
  }
  function undo() { commit(); if (hidx > 0) { hidx--; restore(); } }
  function redo() { if (hidx < hist.length - 1) { hidx++; restore(); } }
  const canUndo = () => hidx > 0 || snapshot() !== hist[hidx];
  const canRedo = () => hidx < hist.length - 1;

  function changed(mode) {
    emit("change");
    if (mode === "now") commit();
    else if (mode === "later") { clearTimeout(timer); timer = setTimeout(commit, 700); emit("history"); }
  }

  /* ---------- objects ---------- */
  function selectMany(ids) {
    if (ids.length === state.selection.length && ids.every(isSelected)) return;
    commit();
    state.selection = ids.slice();
    emit("select");
  }
  function select(id) { selectMany(id ? [id] : []); }
  function toggle(id) { selectMany(isSelected(id) ? state.selection.filter((x) => x !== id) : state.selection.concat(id)); }
  function selectAll() { selectMany(state.objects.map((o) => o.id)); }
  function add(o) {
    state.objects.push(o);
    state.selection = [o.id];
    emit("select");
    changed("now");
    return o;
  }
  function update(id, patch, mode) {
    const o = get(id);
    if (!o) return;
    // Dragging may take an object over the edge; longer text or a larger font must not do so unasked.
    const placed = "x" in patch || "y" in patch || ("rotation" in patch && !Objects.isCode(o));
    const inside = !placed && Objects.isInside(o);
    Object.assign(o, patch);
    Objects.constrain(o, inside);
    changed(mode === undefined ? "later" : mode);
  }
  /* ---------- several objects at once ---------- */
  // The smallest upright rectangle around the objects as they appear.
  function bounds(list) {
    const b = list.map(Objects.rotatedAABB);
    const x = Math.min(...b.map((r) => r.x)), y = Math.min(...b.map((r) => r.y));
    return { x, y, w: Math.max(...b.map((r) => r.x + r.w)) - x, h: Math.max(...b.map((r) => r.y + r.h)) - y };
  }
  // A shift for the whole group, so the objects keep their distances: it may go just off the label
  // or, with inside, stays completely on it.
  function clampShift(list, dx, dy, inside) {
    const limit = (d, lo, hi) => (lo > hi ? 0 : Math.round(Geo.clamp(d, Math.ceil(lo), Math.max(Math.ceil(lo), Math.floor(hi)))));
    const P = Geo.PRINTABLE, b = bounds(list);
    const l = inside ? { x0: P.x, x1: P.x + P.w - b.w, y0: P.y, y1: P.y + P.h - b.h } : Geo.limits(b);
    return { dx: limit(dx, l.x0 - b.x, l.x1 - b.x), dy: limit(dy, l.y0 - b.y, l.y1 - b.y) };
  }
  // starts: copies of the objects as they were when the movement began.
  function moveFrom(starts, dx, dy, mode) {
    const s = clampShift(starts, dx, dy);
    starts.forEach((from) => {
      const o = get(from.id);
      if (o) { o.x = from.x + s.dx; o.y = from.y + s.dy; Objects.constrain(o); }
    });
    changed(mode);
  }
  function moveSelection(dx, dy) { if (state.selection.length) moveFrom(clone(selection()), dx, dy, "now"); }

  function removeSelection() {
    if (!state.selection.length) return;
    state.objects = state.objects.filter((o) => !isSelected(o.id));
    state.selection = [];
    emit("select");
    changed("now");
  }
  function reorderSelection(how) {
    const a = state.objects, picked = selection(), rest = a.filter((o) => !isSelected(o.id));
    if (how === "front") state.objects = rest.concat(picked);
    else if (how === "back") state.objects = picked.concat(rest);
    else {
      const step = how === "forward" ? -1 : 1;           // start at the end they move towards
      for (let i = step < 0 ? a.length - 2 : 1; i >= 0 && i < a.length; i += step) {
        const j = i - step;
        if (isSelected(a[i].id) && !isSelected(a[j].id)) [a[i], a[j]] = [a[j], a[i]];
      }
    }
    changed("now");
  }
  function centerSelection(axis) {
    const b = bounds(selection()), P = Geo.PRINTABLE;
    if (axis === "h") moveSelection(P.x + (P.w - b.w) / 2 - b.x, 0); else moveSelection(0, P.y + (P.h - b.h) / 2 - b.y);
  }
  // Line the selected objects up with each other: left, center, right, top, middle or bottom.
  function align(how) {
    const list = selection(), g = bounds(list);
    list.forEach((o) => {
      const b = Objects.rotatedAABB(o);
      if (how === "left") o.x += g.x - b.x;
      else if (how === "center") o.x += g.x + g.w / 2 - b.x - b.w / 2;
      else if (how === "right") o.x += g.x + g.w - b.x - b.w;
      else if (how === "top") o.y += g.y - b.y;
      else if (how === "middle") o.y += g.y + g.h / 2 - b.y - b.h / 2;
      else if (how === "bottom") o.y += g.y + g.h - b.y - b.h;
      Objects.constrain(o);
    });
    changed("now");
  }

  /* ---------- copy and paste ---------- */
  function copySelection() {
    const objects = clone(selection()), used = {};
    objects.forEach((o) => { if (o.type === "image" && assets[o.assetId]) used[o.assetId] = assets[o.assetId]; });
    return objects.length ? { objects, assets: used, orientation: Geo.getOrientation() } : null;
  }
  // Adds copies and selects them. They go where they were copied, or beside it if that place is taken.
  function paste(data) {
    const list = clone(data.objects), renamed = {};
    if (!list.length) return [];
    // What hung over the edge may do so again, but not on a label that is turned the other way.
    const inside = data.orientation !== Geo.getOrientation() || list.every(Objects.isInside);
    Object.entries(data.assets || {}).forEach(([id, url]) => {
      const free = assets[id] === undefined || assets[id] === url;
      renamed[id] = free ? id : "a" + Date.now().toString(36) + (++counter).toString(36);
      assets[renamed[id]] = url;
    });
    list.forEach((o) => {
      o.id = "o" + Date.now().toString(36) + (++counter).toString(36);
      if (o.type === "image" && Object.prototype.hasOwnProperty.call(renamed, o.assetId)) o.assetId = renamed[o.assetId];
      const x = o.x, y = o.y;
      Objects.constrain(o, inside);                       // sizes for this orientation
      if (list.length > 1 || !inside) { o.x = x; o.y = y; }          // the group is moved onto the label as a whole
    });
    const first = list[0];
    const taken = (s) => state.objects.some((o) => o.type === first.type && o.x === first.x + s.dx && o.y === first.y + s.dy);
    const shifts = [0, 10, 20, 30, 40, 50, 60, -10, -20, -30, -40, -50, -60].map((d) => clampShift(list, d, d, inside));
    const s = shifts.find((c) => !taken(c)) || shifts[0];
    list.forEach((o) => { o.x += s.dx; o.y += s.dy; Objects.constrain(o, inside); });
    state.objects = state.objects.concat(list);
    state.selection = list.map((o) => o.id);
    loadSources();
    emit("select");
    changed("now");
    return list;
  }
  function duplicateSelection() { const c = copySelection(); return c ? paste(c) : []; }

  function hitTest(x, y) {
    for (let i = state.objects.length - 1; i >= 0; i--) if (Objects.hit(state.objects[i], x, y)) return state.objects[i];
    return null;
  }

  /* ---------- pictures ---------- */
  function loadSources() {
    state.objects.forEach((o) => {
      if (o.type !== "image" || sources[o.assetId] || !assets[o.assetId]) return;
      sources[o.assetId] = null;                                   // mark as loading
      Importer.canvasFromDataUrl(assets[o.assetId])
        .then((c) => { sources[o.assetId] = c; emit("change"); })
        .catch(() => { delete sources[o.assetId]; });
    });
  }
  function addImage(imp, kind) {
    const id = "a" + Date.now().toString(36) + (++counter).toString(36);
    assets[id] = imp.dataUrl;
    sources[id] = imp.canvas;
    const s = Math.min(180 / imp.width, 110 / imp.height, 1);
    const logo = kind === "logo";
    return add(Objects.create("image", {
      assetId: id, name: imp.name || "", w: Math.max(8, Math.round(imp.width * s)), h: Math.max(8, Math.round(imp.height * s)),
      mode: logo ? "threshold" : "floyd", transparent: logo,
    }));
  }
  function sourceAspect(assetId) {
    const c = sources[assetId];
    return c ? c.width / c.height : null;
  }

  /* ---------- orientation ---------- */
  function setOrientation(newOri) {
    if (newOri === Geo.getOrientation()) return;
    commit();                                   // keep a pending edit as its own undo step

    // The design turns with the label: 90° CW into portrait, 90° CCW back into landscape,
    // so switching there and back restores it. Objects turn around their own centre; their
    // width and height stay as they are, only the rotation changes. Lines and borders swap
    // their dimensions instead, which looks the same and keeps them unrotated.
    const toPortrait = newOri === "portrait";
    const oldW = Geo.PAPER_W, oldH = Geo.PAPER_H;
    Geo.setOrientation(newOri);                 // first, so constrain() uses the new bounds

    state.objects.forEach((o) => {
      const b = Objects.box(o);
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      const nx = toPortrait ? oldH - cy : cy, ny = toPortrait ? cx : oldW - cx;
      let w = b.w, h = b.h;
      if (o.type === "line" || o.type === "border") {
        w = b.h; h = b.w;
        if (o.type === "line") o.orient = o.orient === "h" ? "v" : "h";
        else { o.w = w; o.h = h; }
      } else {
        o.rotation = ((o.rotation || 0) + (toPortrait ? 90 : 270)) % 360;
      }
      // Half dots are rounded in opposite directions so that a round trip does not drift.
      o.x = toPortrait ? Math.floor(nx - w / 2) : Math.ceil(nx - w / 2);
      o.y = Math.floor(ny - h / 2);
      Objects.constrain(o);
    });

    commit();
    emit("orientationchange");
    emit("change");
    emit("select");
  }

  /* ---------- documents ---------- */
  function serialize() {
    commit();          // a pending edit belongs to what is saved, and must not mark it unsaved later
    const used = {};
    state.objects.forEach((o) => { if (o.type === "image" && assets[o.assetId]) used[o.assetId] = assets[o.assetId]; });
    return { id: state.designId, name: state.designName, orientation: Geo.getOrientation(), objects: clone(state.objects), assets: used };
  }
  function newDoc() {
    state.objects = []; state.selection = []; state.designId = null; state.designName = T("Untitled label"); state.dirty = false;
    Geo.setOrientation("landscape");
    resetHistory(); emit("change"); emit("select"); emit("meta"); emit("orientationchange");
  }
  // Designs saved before the orientation was stored: anything below the landscape paper means portrait.
  function guessOrientation(objects) {
    const below = objects.some((o) => { const b = Objects.rotatedAABB(o); return b.y + b.h > 240 && b.x + b.w <= 240; });
    return below ? "portrait" : "landscape";
  }
  function loadDoc(doc) {
    state.objects = clone(doc.objects || []);
    Geo.setOrientation(doc.orientation || guessOrientation(state.objects));
    Object.assign(assets, doc.assets || {});
    state.selection = []; state.designId = doc.id || null; state.designName = doc.name || T("Untitled label"); state.dirty = false;
    loadSources();
    resetHistory(); emit("orientationchange"); emit("change"); emit("select"); emit("meta");
  }
  function hasUnsavedChanges() { commit(); return state.dirty; }
  function markSaved(id) { state.designId = id; setDirty(false); }
  function setName(name) { state.designName = name; setDirty(true); }

  /* ---------- rendering ---------- */
  const renderPaper = (canvas) => Render.renderPaper(canvas, state.objects, { sources });

  resetHistory();

  return {
    state, assets, sources, on, get, selected, select, isSelected, selection, selectMany, toggle, selectAll, bounds, moveFrom,
    moveSelection, removeSelection, reorderSelection, centerSelection, align, copySelection, paste, duplicateSelection, add, update, hitTest,
    commit, undo, redo, canUndo, canRedo, addImage, sourceAspect,
    serialize, newDoc, loadDoc, hasUnsavedChanges, markSaved, setName, setOrientation,
    objects: () => state.objects, refresh: () => emit("change"), renderPaper,
  };
})();
