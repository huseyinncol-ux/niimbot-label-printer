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
  const snapshot = () => JSON.stringify(state.objects);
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
    state.objects = JSON.parse(hist[hidx]);
    if (state.selectedId && !get(state.selectedId)) state.selectedId = null;
    loadSources();
    setDirty(true);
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
    const cur = Geo.getOrientation();
    if (newOri === cur) return;

    // Capture old paper height BEFORE switching (needed for coordinate mapping).
    const oldH = Geo.PAPER_H;

    // Switch Geo FIRST so Objects.constrain uses the NEW orientation's printable bounds.
    Geo.setOrientation(newOri);

    // 90 degree CW coordinate mapping:
    //   new_x = oldH - by - bh
    //   new_y = bx
    //   new_w = bh  (dimensions swap; text keeps original w so text does not collapse)
    //   new_h = bw
    // Verification with border (8,8,384,224): new_x = 240-8-224 = 8, new_y = 8 OK.
    state.objects.forEach((o) => {
      const b = Objects.box(o);
      const newX   = Math.round(oldH - b.y - b.h);
      const newY   = Math.round(b.x);
      const newRot = ((o.rotation || 0) + 90) % 360;

      if (o.type === "border") {
        // Borders always frame the full label — snap to new printable area.
        o.x = Geo.PRINTABLE.x; o.y = Geo.PRINTABLE.y;
        o.w = Geo.PRINTABLE.w; o.h = Geo.PRINTABLE.h;
        o.rotation = 0;
      } else if (o.type === "line") {
        o.orient = o.orient === "h" ? "v" : "h";
        o.length = o.orient === "h" ? b.w : b.h;
        o.x = newX; o.y = newY; o.rotation = newRot;
      } else if (o.type === "text") {
        o.w = Math.min(b.w, Geo.PRINTABLE.w);
        o.x = newX; o.y = newY; o.rotation = newRot;
      } else if (o.type !== "qr") {
        o.w = b.h; o.h = b.w;
        o.x = newX; o.y = newY; o.rotation = newRot;
      } else {
        o.x = newX; o.y = newY; o.rotation = newRot;
      }
      Objects.constrain(o);
    });

    commit();
    emit("orientationchange");
    emit("change");
    emit("select");
    emit("meta");
  }
  function getOrientation() { return Geo.getOrientation(); }

  /* ---------- documents ---------- */
  function serialize() {
    const used = {};
    state.objects.forEach((o) => { if (o.type === "image" && assets[o.assetId]) used[o.assetId] = assets[o.assetId]; });
    return { id: state.designId, name: state.designName, objects: clone(state.objects), assets: used };
  }
  function newDoc() {
    state.objects = []; state.selectedId = null; state.designId = null; state.designName = "Untitled label"; state.dirty = false;
    Geo.setOrientation("landscape");
    resetHistory(); emit("change"); emit("select"); emit("meta"); emit("orientationchange");
  }
  function loadDoc(doc) {
    state.objects = clone(doc.objects || []);
    Object.assign(assets, doc.assets || {});
    state.selectedId = null; state.designId = doc.id || null; state.designName = doc.name || "Untitled label"; state.dirty = false;
    loadSources();
    resetHistory(); emit("change"); emit("select"); emit("meta");
  }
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
    serialize, newDoc, loadDoc, markSaved, setName, setOrientation, getOrientation,
    objects: () => state.objects, renderPaper, renderBitmap, paperCanvas,
  };
})();
