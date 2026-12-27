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
      return { ok: false, error: full ? T("Browser storage is full. Delete some saved designs or logos and try again.") : T("Could not save in this browser: %1", e && e.message) };
    }
  }

  /* ---- designs ---- */
  function designs() { return read(K_DESIGNS).sort((a, b) => b.updated - a.updated); }

  // doc: { id?, name, orientation, objects, assets }  ->  { ok, id } or { ok:false, error }
  function saveDesign(doc) {
    const all = read(K_DESIGNS);
    const now = Date.now();
    const rec = { id: doc.id || uid("d"), name: doc.name || T("Untitled label"), updated: now, orientation: doc.orientation, objects: doc.objects, assets: doc.assets || {} };
    const i = all.findIndex((d) => d.id === rec.id);
    if (i >= 0) { rec.created = all[i].created; all[i] = rec; } else { rec.created = now; all.push(rec); }
    const r = write(K_DESIGNS, all);
    return r.ok ? { ok: true, id: rec.id } : r;
  }
  function removeDesign(id) { return write(K_DESIGNS, read(K_DESIGNS).filter((d) => d.id !== id)); }
  // Keeps the date: it tells when the label itself was last saved, and orders the list.
  function renameDesign(id, name) {
    const all = read(K_DESIGNS), d = all.find((x) => x.id === id);
    if (!d) return { ok: false, error: T("Design not found.") };
    d.name = name;
    return write(K_DESIGNS, all);
  }
  function duplicateDesign(id) {
    const all = read(K_DESIGNS), d = all.find((x) => x.id === id);
    if (!d) return { ok: false, error: T("Design not found.") };
    const copy = JSON.parse(JSON.stringify(d));
    copy.id = uid("d"); copy.name = T("%1 (copy)", d.name); copy.created = copy.updated = Date.now();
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

  /* ---- backup file: all designs and logos ---- */
  const APP = "niimbot-label-printer";
  function exportAll() {
    return { app: APP, version: 1, exported: new Date().toISOString(), designs: read(K_DESIGNS), logos: read(K_LOGOS) };
  }

  // A backup is a file from outside, so only well-formed designs and embedded pictures are accepted.
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const isStr = (v) => typeof v === "string";
  const isPicture = (v) => isStr(v) && /^data:image\/(png|jpeg|webp|gif);base64,/.test(v);
  const FIELDS = {                                   // numbers and texts each type cannot do without
    text: [["w", "fontSize"], ["text"]], image: [["w", "h"], ["assetId"]], shape: [["w", "h"], ["shape"]],
    border: [["w", "h", "thickness", "radius"], []], line: [["length", "thickness"], ["orient"]],
    qr: [["moduleSize", "captionSize"], ["content"]], barcode: [["w", "h"], ["format", "content"]], icon: [["w", "h"], ["iconName"]],
  };
  function validObject(o) {
    if (!isObj(o) || !isStr(o.id) || !Object.prototype.hasOwnProperty.call(FIELDS, o.type)) return false;
    const [numbers, texts] = FIELDS[o.type];
    const number = (max) => (k) => Number.isFinite(o[k]) && Math.abs(o[k]) <= max;
    return ["x", "y"].every(number(3000)) && numbers.every(number(1000))
      && texts.every((k) => isStr(o[k]))
      && (o.rotation == null || Number.isFinite(o.rotation))
      && (o.type !== "icon" || (Array.isArray(o.iconPaths) && o.iconPaths.every(isStr)));
  }
  function validContent(objects, pictures) {
    return Array.isArray(objects) && objects.every(validObject)
      && (pictures == null || (isObj(pictures) && Object.values(pictures).every(isPicture)));
  }
  function validDesign(d) {
    return isObj(d) && isStr(d.id) && isStr(d.name) && Number.isFinite(d.updated)
      && (d.orientation == null || d.orientation === "landscape" || d.orientation === "portrait")
      && validContent(d.objects, d.assets);
  }

  /* Adds what is in a backup and never replaces anything: a design that has changed since the
   * backup is added next to the current one. -> { ok, designs, logos, skipped } or { ok:false, error } */
  function importAll(data) {
    if (!isObj(data) || data.app !== APP || !Array.isArray(data.designs) || !Array.isArray(data.logos)) {
      return { ok: false, error: T("This is not a backup file from this label printer.") };
    }
    if (data.version !== 1) return { ok: false, error: T("This backup was made by a newer version of the label printer.") };
    const all = read(K_DESIGNS), logoList = read(K_LOGOS), before = all.slice();
    const content = (d) => JSON.stringify([d.orientation || null, d.objects, d.assets || {}]);
    let addedDesigns = 0, addedLogos = 0, skipped = 0;
    data.designs.forEach((d) => {
      if (!validDesign(d)) { skipped++; return; }
      const rec = { id: d.id, name: d.name, updated: d.updated, created: d.created, orientation: d.orientation, objects: d.objects, assets: d.assets || {} };
      const current = all.find((x) => x.id === d.id);
      if (current) {
        if (current.name === d.name && content(current) === content(d)) return;           // already here
        rec.name = T("%1 (from backup)", d.name);
        // Restored before, perhaps with the interface in another language.
        if (all.some((x) => x.id !== d.id && x.name.startsWith(d.name + " (") && content(x) === content(d))) return;
        rec.id = uid("d");
      }
      all.push(rec); addedDesigns++;
    });
    data.logos.forEach((l) => {
      if (!isObj(l) || !isPicture(l.dataUrl)) { skipped++; return; }
      if (logoList.some((x) => x.dataUrl === l.dataUrl)) return;
      logoList.push({ id: uid("l"), name: isStr(l.name) ? l.name : "Logo", dataUrl: l.dataUrl }); addedLogos++;
    });
    let r = write(K_DESIGNS, all);
    if (r.ok) { r = write(K_LOGOS, logoList); if (!r.ok) write(K_DESIGNS, before); }      // all or nothing
    return r.ok ? { ok: true, designs: addedDesigns, logos: addedLogos, skipped } : r;
  }

  return { exportAll, importAll, validContent, designs, saveDesign, removeDesign, renameDesign, duplicateDesign, logos, addLogo, removeLogo };
})();
