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

  const state = { objects: [], selectedId: null, designId: null, designName: "Untitled label", dirty: false };
  const assets = {};     // assetId -> data URL (what gets saved)
  const sources = {};    // assetId -> decoded canvas (what gets drawn)
  const handlers = {};
  let hist = [], hidx = -1, timer = null, counter = 0;

  const on = (evt, fn) => { (handlers[evt] = handlers[evt] || []).push(fn); };
  const emit = (evt, arg) => (handlers[evt] || []).forEach((fn) => { try { fn(arg); } catch (e) { console.error(e); } });
  const snapshot = () => JSON.stringify({ orientation: Geo.getOrientation(), objects: state.objects });
  const get = (id) => state.objects.find((o) => o.id === id) || null;
  const selected = () => get(state.selectedId);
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
    if (state.selectedId && !get(state.selectedId)) state.selectedId = null;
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
  function select(id) {
    if (state.selectedId === id) return;
    commit();
    state.selectedId = id;
    emit("select");
  }
  function add(o) {
    state.objects.push(o);
    state.selectedId = o.id;
    emit("select");
    changed("now");
    return o;
  }
  function update(id, patch, mode) {
    const o = get(id);
    if (!o) return;
    Object.assign(o, patch);
    Objects.constrain(o);
    changed(mode === undefined ? "later" : mode);
  }
  function remove(id) {
    const i = state.objects.findIndex((o) => o.id === id);
    if (i < 0) return;
    state.objects.splice(i, 1);
    if (state.selectedId === id) state.selectedId = null;
    emit("select");
    changed("now");
  }
  function duplicate(id) {
    const o = get(id);
    if (!o) return;
    const c = clone(o);
    c.id = "o" + Date.now().toString(36) + (++counter).toString(36);
    c.x += 10; c.y += 10;
    Objects.constrain(c);
    return add(c);
  }
  function reorder(id, how) {
    const a = state.objects, i = a.findIndex((o) => o.id === id);
    if (i < 0) return;
    const [o] = a.splice(i, 1);
    const j = how === "front" ? a.length : how === "back" ? 0 : how === "forward" ? Math.min(a.length, i + 1) : Math.max(0, i - 1);
    a.splice(j, 0, o);
    changed("now");
  }
  function center(id, axis) {
    const o = get(id);
    if (!o) return;
    const b = Objects.box(o), P = Geo.PRINTABLE;
    update(id, axis === "h" ? { x: Math.round(P.x + (P.w - b.w) / 2) } : { y: Math.round(P.y + (P.h - b.h) / 2) }, "now");
  }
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
  function getOrientation() { return Geo.getOrientation(); }

  /* ---------- documents ---------- */
  function serialize() {
    commit();          // a pending edit belongs to what is saved, and must not mark it unsaved later
    const used = {};
    state.objects.forEach((o) => { if (o.type === "image" && assets[o.assetId]) used[o.assetId] = assets[o.assetId]; });
    return { id: state.designId, name: state.designName, orientation: Geo.getOrientation(), objects: clone(state.objects), assets: used };
  }
  function newDoc() {
    state.objects = []; state.selectedId = null; state.designId = null; state.designName = "Untitled label"; state.dirty = false;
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
    state.selectedId = null; state.designId = doc.id || null; state.designName = doc.name || "Untitled label"; state.dirty = false;
    loadSources();
    resetHistory(); emit("orientationchange"); emit("change"); emit("select"); emit("meta");
  }
  function hasUnsavedChanges() { commit(); return state.dirty; }
  function markSaved(id) { state.designId = id; setDirty(false); }
  function setName(name) { state.designName = name; setDirty(true); }

  /* ---------- rendering ---------- */
  const env = () => ({ sources });
  const renderPaper = (canvas) => Render.renderPaper(canvas, state.objects, env());
  const renderBitmap = () => Render.renderBitmap(state.objects, env());
  function paperCanvas() { const c = ImageProc.newCanvas(Geo.PAPER_W, Geo.PAPER_H); renderPaper(c); return c; }

  resetHistory();

  return {
    state, assets, sources, on, get, selected, select, add, update, remove, duplicate, reorder, center, hitTest,
    commit, undo, redo, canUndo, canRedo, addImage, sourceAspect, loadSources,
    serialize, newDoc, loadDoc, hasUnsavedChanges, markSaved, setName, setOrientation, getOrientation,
    objects: () => state.objects, refresh: () => emit("change"), renderPaper, renderBitmap, paperCanvas,
  };
})();
