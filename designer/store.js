/* store.js — saved designs and the logo library, kept in this browser's localStorage.
 * Designs are saved as their individual objects (plus the pictures they use), never as a flat image.
 * Storage belongs to the page address (http://localhost:8080): always open the app at that address
 * or the saved items will seem to be missing. */
const Store = (function () {
  "use strict";
  const K_DESIGNS = "labelprinter.designs.v1";
  const K_LOGOS = "labelprinter.logos.v1";
  const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  function read(key) {
    try { const v = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(v) ? v : []; }
    catch (e) { return []; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return { ok: true }; }
    catch (e) {
      const full = e && (e.name === "QuotaExceededError" || /quota/i.test(e.message || ""));
      return { ok: false, error: full ? "Browser storage is full. Delete some saved designs or logos and try again." : "Could not save in this browser: " + (e && e.message) };
    }
  }

  /* ---- designs ---- */
  function designs() { return read(K_DESIGNS).sort((a, b) => b.updated - a.updated); }
  function getDesign(id) { return read(K_DESIGNS).find((d) => d.id === id) || null; }

  // doc: { id?, name, orientation, objects, assets }  ->  { ok, id } or { ok:false, error }
  function saveDesign(doc) {
    const all = read(K_DESIGNS);
    const now = Date.now();
    const rec = { id: doc.id || uid("d"), name: doc.name || "Untitled label", updated: now, orientation: doc.orientation, objects: doc.objects, assets: doc.assets || {} };
    const i = all.findIndex((d) => d.id === rec.id);
    if (i >= 0) { rec.created = all[i].created; all[i] = rec; } else { rec.created = now; all.push(rec); }
    const r = write(K_DESIGNS, all);
    return r.ok ? { ok: true, id: rec.id } : r;
  }
  function removeDesign(id) { return write(K_DESIGNS, read(K_DESIGNS).filter((d) => d.id !== id)); }
  function renameDesign(id, name) {
    const all = read(K_DESIGNS), d = all.find((x) => x.id === id);
    if (!d) return { ok: false, error: "Design not found." };
    d.name = name; d.updated = Date.now();
    return write(K_DESIGNS, all);
  }
  function duplicateDesign(id) {
    const all = read(K_DESIGNS), d = all.find((x) => x.id === id);
    if (!d) return { ok: false, error: "Design not found." };
    const copy = JSON.parse(JSON.stringify(d));
    copy.id = uid("d"); copy.name = d.name + " (copy)"; copy.created = copy.updated = Date.now();
    all.push(copy);
    const r = write(K_DESIGNS, all);
    return r.ok ? { ok: true, id: copy.id } : r;
  }

  /* ---- logos ---- */
  function logos() { return read(K_LOGOS); }
  function addLogo(l) {
    const all = read(K_LOGOS);
    if (all.some((x) => x.dataUrl === l.dataUrl)) return { ok: true, duplicate: true };   // same picture already saved
    all.push({ id: uid("l"), name: l.name || "Logo", dataUrl: l.dataUrl });
    return write(K_LOGOS, all);
  }
  function removeLogo(id) { return write(K_LOGOS, read(K_LOGOS).filter((l) => l.id !== id)); }

  return { designs, getDesign, saveDesign, removeDesign, renameDesign, duplicateDesign, logos, addLogo, removeLogo };
})();
