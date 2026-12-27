/* designer.js — top-level coordinator for Designer Mode.
 * Wires: toolbar buttons, the add-object buttons, file pickers, logo library,
 * the saved-designs panel, the print/export bar, and Shell.
 * Does not touch anything in Basic Mode.
 */
const Designer = (function () {
  "use strict";
  const $ = (id) => document.getElementById(id);

  function say(text, isError) {
    const el = $("dzMessage");
    el.textContent = text || "";
    el.className = "dz-message" + (isError ? " error" : "");
  }

  function clampInt(v, lo, hi, def) { const n = parseInt(v, 10); return Number.isNaN(n) ? def : Math.min(hi, Math.max(lo, n)); }

  /* ---------- toggle menus (Border / Divider / Symbol) ---------- */
  function wireToggles() {
    document.querySelectorAll("[data-toggle]").forEach((btn) => {
      const target = $(btn.dataset.toggle);
      if (!target) return;
      btn.addEventListener("click", () => {
        const open = !target.hidden;
        document.querySelectorAll(".dz-menu").forEach((m) => { m.hidden = true; });
        target.hidden = open;
      });
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".dz-left")) document.querySelectorAll(".dz-menu").forEach((m) => { m.hidden = true; });
    }, true);
  }

  /* ---------- symbol palette ---------- */
  function buildSymbolMenu() {
    const menu = $("dzMenuSymbol");
    Shapes.LIST.forEach((s) => {
      const btn = document.createElement("button");
      btn.type = "button"; btn.title = s.label;
      btn.dataset.shape = s.id;
      const c = document.createElement("canvas"); c.width = 36; c.height = 36;
      const ctx = c.getContext("2d");
      Shapes.draw(ctx, { shape: s.id, x: 3, y: 3, w: 30, h: 30, filled: true, strokeWidth: 3 });
      btn.appendChild(c);
      btn.addEventListener("click", () => { document.querySelectorAll(".dz-menu").forEach((m) => { m.hidden = true; }); Editor.add(Objects.create("shape", { shape: s.id })); });
      menu.appendChild(btn);
    });
  }

  /* ---------- add objects ---------- */
  function wireAddButtons() {
    $("dzAddText").addEventListener("click", () => Editor.add(Objects.create("text")));
    $("dzAddQR").addEventListener("click", () => {
      const o = Editor.add(Objects.create("qr"));
      setTimeout(() => { const t = document.querySelector("#dzProps textarea"); if (t) { t.focus(); t.select(); } }, 50);
    });
    $("dzAddIcon").addEventListener("click", () => {
      Icons.openPicker((name, paths) => Editor.add(Objects.create("icon", { iconName: name, iconPaths: paths })));
    });
    $("dzAddBarcode").addEventListener("click", () => {
      Editor.add(Objects.create("barcode"));
      setTimeout(() => { const t = document.querySelector("#dzProps input[type=text]"); if (t) { t.focus(); t.select(); } }, 50);
    });

    document.querySelectorAll("[data-border]").forEach((btn) =>
      btn.addEventListener("click", () => { document.querySelectorAll(".dz-menu").forEach((m) => { m.hidden = true; }); Editor.add(Objects.create("border", Objects.BORDER_PRESETS[btn.dataset.border])); }));
    document.querySelectorAll("[data-divider]").forEach((btn) =>
      btn.addEventListener("click", () => { document.querySelectorAll(".dz-menu").forEach((m) => { m.hidden = true; }); Editor.add(Objects.create("line", { orient: btn.dataset.divider })); }));

    $("dzAddImage").addEventListener("click", () => $("dzFileImage").click());
    $("dzFileImage").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) importFile(f, "image"); e.target.value = ""; });
    const stage = $("dzStage");
    stage.addEventListener("dragover", (e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); stage.classList.add("dz-dragover"); } });
    stage.addEventListener("dragleave", () => stage.classList.remove("dz-dragover"));
    stage.addEventListener("drop", (e) => {
      e.preventDefault(); stage.classList.remove("dz-dragover");
      const file = e.dataTransfer.files[0];
      if (file) importFile(file, "image");
    });
  }

  async function importFile(file, kind) {
    say("Loading…");
    try {
      const imp = await Importer.fromFile(file);
      Editor.addImage(imp, kind);
      say("Image added.");
    } catch (e) { say(e.message, true); }
  }

  /* ---------- logo library ---------- */
  function renderLogoList() {
    const list = $("dzLogoList"); if (!list) return; list.innerHTML = "";
    Store.logos().forEach((l) => {
      const item = document.createElement("div"); item.className = "dz-logo-item";
      const img = document.createElement("img"); img.src = l.dataUrl; img.alt = l.name; img.title = l.name;
      img.addEventListener("click", () => {
        Importer.canvasFromDataUrl(l.dataUrl).then((c) => {
          const imp = { canvas: c, dataUrl: l.dataUrl, name: l.name, width: c.width, height: c.height };
          Editor.addImage(imp, "logo");
        }).catch((e) => say(e.message, true));
      });
      const del = document.createElement("button"); del.type = "button"; del.textContent = "✕"; del.title = "Remove from library";
      del.addEventListener("click", (e) => { e.stopPropagation(); Store.removeLogo(l.id); renderLogoList(); });
      item.appendChild(img); item.appendChild(del); list.appendChild(item);
    });
    if (!list.children.length) { const p = document.createElement("p"); p.className = "dz-note"; p.textContent = "No logos saved yet."; list.appendChild(p); }
  }

  function wireLogoUpload() {
    $("dzUploadLogo").addEventListener("click", () => $("dzFileLogo").click());
    $("dzFileLogo").addEventListener("change", async (e) => {
      const file = e.target.files[0]; if (!file) return; e.target.value = "";
      say("Loading…");
      try {
        const imp = await Importer.fromFile(file);
        const r = Store.addLogo({ name: imp.name, dataUrl: imp.dataUrl });
        if (!r.ok) { say(r.error, true); return; }
        renderLogoList();
        Editor.addImage(imp, "logo");
        say("Logo saved and added to label.");
      } catch (e) { say(e.message, true); }
    });
  }

  function saveToLibrary(o) {
    if (!Editor.assets[o.assetId]) { say("Image not found in design.", true); return; }
    const r = Store.addLogo({ name: o.name || "Logo", dataUrl: Editor.assets[o.assetId] });
    if (r.ok) { renderLogoList(); say(r.duplicate ? "This image is already in the logo library." : "Image saved to logo library."); }
    else say(r.error, true);
  }

  /* ---------- saved designs ---------- */
  function renderDesignList() {
    const list = $("dzDesignList"); if (!list) return; list.innerHTML = "";
    const all = Store.designs();
    if (!all.length) { const p = document.createElement("p"); p.className = "dz-note"; p.textContent = "No saved designs."; list.appendChild(p); return; }
    all.forEach((d) => {
      const item = document.createElement("div"); item.className = "dz-design-item";
      const info = document.createElement("div"); info.className = "dz-design-info";
      const name = document.createElement("span"); name.textContent = d.name;
      const when = document.createElement("small"); when.textContent = new Date(d.updated).toLocaleString([], { dateStyle: "short", timeStyle: "short" });
      info.appendChild(name); info.appendChild(when);
      const actions = document.createElement("div"); actions.className = "dz-design-actions";
      const open = document.createElement("button"); open.type = "button"; open.textContent = "Open";
      open.addEventListener("click", () => { if (!mayDiscard()) return; Editor.loadDoc(d); $("dzName").value = d.name; say("Design loaded."); renderDesignList(); });
      const dup = document.createElement("button"); dup.type = "button"; dup.textContent = "Duplicate";
      dup.addEventListener("click", () => { const r = Store.duplicateDesign(d.id); if (r.ok) renderDesignList(); else say(r.error, true); });
      const del = document.createElement("button"); del.type = "button"; del.textContent = "Delete";
      del.addEventListener("click", () => {
        if (!confirm(`Delete "${d.name}"?`)) return;
        const r = Store.removeDesign(d.id); if (r.ok) renderDesignList(); else say(r.error, true);
      });
      actions.appendChild(open); actions.appendChild(dup); actions.appendChild(del);
      item.appendChild(info); item.appendChild(actions); list.appendChild(item);
    });
  }

  /* ---------- backup file ---------- */
  function wireBackup() {
    $("dzBackup").addEventListener("click", () => {
      const data = Store.exportAll();
      if (!data.designs.length && !data.logos.length) { say("There are no saved designs or logos to back up.", true); return; }
      Exporters.download(new Blob([JSON.stringify(data)], { type: "application/json" }), `label-backup-${formatDate(new Date(), "YYYY-MM-DD")}.json`);
      say(`Backup file created: ${data.designs.length} designs, ${data.logos.length} logos.`
        + (Editor.hasUnsavedChanges() ? " The open label has unsaved changes that are not in it." : ""));
    });
    $("dzRestore").addEventListener("click", () => $("dzFileBackup").click());
    $("dzFileBackup").addEventListener("change", async (e) => {
      const file = e.target.files[0]; if (!file) return;
      let data = null;
      try { data = JSON.parse(await file.text()); } catch (_) { /* reported by importAll */ }
      e.target.value = "";
      const r = Store.importAll(data);
      if (!r.ok) { say(r.error, true); return; }
      renderDesignList(); renderLogoList();
      say(`Restored ${r.designs} designs and ${r.logos} logos.`
        + (r.designs + r.logos === 0 && !r.skipped ? " Everything in the file was already here." : "")
        + (r.skipped ? ` ${r.skipped} damaged items were left out.` : ""), r.skipped > 0);
    });
  }

  /* ---------- toolbar (undo/redo/save/new/name) ---------- */
  function updateHistory() {
    $("dzUndo").disabled = !Editor.canUndo();
    $("dzRedo").disabled = !Editor.canRedo();
  }
  function mayDiscard() { return !Editor.hasUnsavedChanges() || confirm("Discard unsaved changes?"); }
  function updateMeta() {
    const name = Editor.state.designName, dirty = Editor.state.dirty;
    if (document.activeElement !== $("dzName")) $("dzName").value = name;   // do not refill while typing
    $("dzDirty").textContent = dirty ? "(unsaved)" : "";
  }
  function wireMeta() {
    Editor.on("history", updateHistory);
    Editor.on("meta", updateMeta);
    $("dzUndo").addEventListener("click", () => Editor.undo());
    $("dzRedo").addEventListener("click", () => Editor.redo());
    $("dzName").addEventListener("input", () => Editor.setName($("dzName").value || "Untitled label"));
    $("dzName").addEventListener("blur", () => { $("dzName").value = Editor.state.designName; });
    window.addEventListener("beforeunload", (e) => { if (Editor.hasUnsavedChanges()) { e.preventDefault(); e.returnValue = ""; } });
    // Save button is wired in wireSaveConfirm() with visual confirmation.
    $("dzNew").addEventListener("click", () => {
      if (!mayDiscard()) return;
      Editor.newDoc(); say("New label started.");
    });
  }

  /* ---------- arrange panel ---------- */
  function wireArrange() {
    document.querySelectorAll("[data-arrange]").forEach((btn) => btn.addEventListener("click", () => {
      const o = Editor.selected(); if (!o) return;
      const how = btn.dataset.arrange;
      if (how === "delete") { Editor.remove(o.id); return; }
      if (how === "duplicate") { Editor.duplicate(o.id); return; }
      if (how === "centerH") { Editor.center(o.id, "h"); return; }
      if (how === "centerV") { Editor.center(o.id, "v"); return; }
      Editor.reorder(o.id, how);
    }));
    document.addEventListener("keydown", (e) => {
      if ($("modeDesigner").hidden) return;
      const o = Editor.selected();
      // Keys typed into a field, or while the icon picker is open, are not meant for the label.
      const a = document.activeElement;
      if (a && a.closest('#dzProps, .dz-icon-overlay, textarea, select, input:not([type="checkbox"])')) return;
      if ((e.key === "Delete" || e.key === "Backspace") && o) { e.preventDefault(); Editor.remove(o.id); return; }
      if ((e.key === "z" || e.key === "Z") && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.shiftKey ? Editor.redo() : Editor.undo(); }
      if (o && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
        e.preventDefault();
        const d = e.shiftKey ? 8 : 1;
        const { x, y } = Objects.box(o);
        Editor.update(o.id, { x: x + (e.key === "ArrowLeft" ? -d : e.key === "ArrowRight" ? d : 0), y: y + (e.key === "ArrowUp" ? -d : e.key === "ArrowDown" ? d : 0) }, "now");
      }
    });
  }

  /* ---------- print + export bar ---------- */
  function updatePrintButton() { $("dzPrint").disabled = !Shell.isConnected() || Shell.isBusy(); }
  function wirePrintBar() {
    Shell.onState(updatePrintButton);
    Shell.setSink("designer", say);
    $("dzPrint").addEventListener("click", () => {
      if (usesCounter()) { say("This label contains the counter {n}. Use Batch print… to print it.", true); return; }
      const copies = clampInt($("dzCopies").value, 1, 99, 1);
      $("dzCopies").value = copies;
      let bitmap;
      try { bitmap = printableBitmap({}); } catch (e) { say(e.message, true); return; }
      Shell.print(bitmap, {
        copies, density: clampInt($("dzDensity").value, 1, 5, 3),
        onMessage: say,
        doneText: copies === 1 ? "Printed 1 label." : `Printed ${copies} labels.`,
      });
    });
    $("dzExportPng").addEventListener("click", () => exportLabel(Exporters.png));
    $("dzExportPdf").addEventListener("click", () => exportLabel(Exporters.pdf));
  }

  /* ---------- empty-canvas hint ---------- */
  function updateEmptyHint() {
    const hint = document.getElementById("dzEmptyHint");
    if (hint) hint.hidden = Editor.objects().length > 0;
  }

  /* ---------- orientation ---------- */
  function wireOrientation() {
    document.querySelectorAll("[data-orientation]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const to = btn.dataset.orientation;
        if (to === Geo.getOrientation()) return;
        Editor.setOrientation(to);
        document.querySelectorAll("[data-orientation]").forEach((b) =>
          b.setAttribute("aria-pressed", String(b.dataset.orientation === to)));
      });
    });
    Editor.on("orientationchange", () => {
      const o = Geo.getOrientation();
      const sz = document.getElementById("dzSizeText");
      if (sz) sz.innerHTML = o === "portrait" ? "30 &times; 50 mm (portrait, printed rotated)" : "50 &times; 30 mm";
      document.querySelectorAll("[data-orientation]").forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.orientation === o)));
    });
  }

  /* ---------- batch print ---------- */
  let batch = null;          // { stop } while a batch is running
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));

  function printOne(canvas) {
    return new Promise((resolve, reject) => {
      Shell.print(canvas, {
        copies: 1,
        density: clampInt($("dzDensity").value, 1, 5, 3),
        onMessage: (msg, err) => { if (err) reject(new Error(msg)); },
        doneText: "",
      }).then(resolve, reject);
    });
  }

  async function runBatch(start, end, step, count) {
    const btn = $("dzBatchPrint"), original = btn.textContent;
    const job = batch = { stop: false };
    let printed = 0;
    btn.textContent = "Stop batch";
    try {
      for (let n = start; n <= end; n += step) {
        while (Shell.isBusy() && !job.stop) await pause(200);   // a single print was started in between
        if (job.stop) break;
        say(`Printing ${n} of ${end}…`);
        await printOne(printableBitmap({ n }));
        printed++;
        if (n + step <= end) await pause(300);
      }
      say(job.stop ? `Stopped. Printed ${printed} of ${count} labels.` : `Done. Printed ${printed} labels.`);
    } catch (e) {
      say(`${e.message} (${printed} of ${count} labels were printed.)`, true);
    } finally {
      batch = null;
      btn.textContent = original;
    }
  }

  function wireBatchPrint() {
    $("dzBatchPrint").addEventListener("click", () => {
      if (batch) { batch.stop = true; say("Stopping after the current label…"); return; }
      const ask = (question, def) => { const v = prompt(question, def); return v === null ? null : parseInt(v, 10); };
      const start = ask("Start number:", "1"); if (start === null) return;
      const end = ask("End number:", "10"); if (end === null) return;
      const step = ask("Step (usually 1):", "1"); if (step === null) return;
      if (Number.isNaN(start) || Number.isNaN(end) || end < start) { say("Invalid range.", true); return; }
      if (Number.isNaN(step) || step < 1) { say("The step must be 1 or more.", true); return; }
      if (!Shell.isConnected()) { say("Connect the printer first.", true); return; }
      const count = Math.floor((end - start) / step) + 1;
      // Find a bad code before wasting labels; every label is checked again when its turn comes.
      try { [start, start + (count - 1) * step].forEach((n) => printableBitmap({ n })); }
      catch (e) { say(e.message, true); return; }
      if (!confirm(`Print ${count} labels with counter from ${start} to ${end}?`)) return;
      runBatch(start, end, step, count);
    });
  }

  /* ---------- placeholders: {n}, {date}, {date:FORMAT} ---------- */
  const PLACEHOLDER_FIELDS = { text: ["text"], qr: ["content", "captionText"], barcode: ["content"] };

  function fillIn(text, vars) {
    const now = new Date();
    if (vars.n != null) text = text.replace(/\{n\}/g, String(vars.n));
    return text.replace(/\{date(?::([^}]+))?\}/g, (_, fmt) => formatDate(now, fmt || "YYYY-MM-DD"));
  }
  function usesCounter() {
    return Editor.objects().some((o) => (PLACEHOLDER_FIELDS[o.type] || []).some((k) => /\{n\}/.test(o[k] || "")));
  }
  // Copies of the objects with the placeholders filled in; the design itself is not changed.
  function substitutedObjects(vars) {
    return Editor.objects().map((orig) => {
      const o = JSON.parse(JSON.stringify(orig));
      let filled = false;
      (PLACEHOLDER_FIELDS[o.type] || []).forEach((k) => {
        const v = fillIn(o[k] || "", vars);
        if (v !== (o[k] || "")) { o[k] = v; filled = true; }
      });
      return filled ? Objects.constrain(o) : o;      // a code may need another size for the new content
    });
  }
  // The first QR code or barcode that would come out unusable: { id, text }, or null.
  function codeProblem(objects) {
    for (const o of objects) {
      let error = null;
      if (o.type === "qr") {
        const s = Objects.qrInfo(o).status;
        if (s === "empty") error = "It has no content.";
        else if (s !== "ok") error = "Too much data to fit on the label. Shorten the text.";
      } else if (o.type === "barcode") error = Barcode.render(o.format, o.content, o.w, o.h, o.showText).error;
      else continue;
      if (!error) {
        const b = Objects.rotatedAABB(o), P = Geo.PRINTABLE;
        if (b.x < P.x - 1 || b.y < P.y - 1 || b.x + b.w > P.x + P.w + 1 || b.y + b.h > P.y + P.h + 1) error = "It does not fit on the label. Make it smaller or change its rotation.";
      }
      if (error) return { id: o.id, text: `${o.type === "qr" ? "QR code" : "Barcode"} "${(o.content || "").slice(0, 30)}": ${error}` };
    }
    return null;
  }
  // The label ready to print; throws instead of returning a label with an unusable code.
  function printableBitmap(vars) {
    const objects = substitutedObjects(vars), p = codeProblem(objects);
    if (p) { Editor.select(p.id); throw new Error("Not printed. " + p.text); }
    return Render.renderBitmap(objects, { sources: Editor.sources });
  }
  function exportLabel(save) {
    const objects = substitutedObjects({}), p = codeProblem(objects);
    const c = ImageProc.newCanvas(Geo.PAPER_W, Geo.PAPER_H);
    Render.renderPaper(c, objects, { sources: Editor.sources });
    save(c, Editor.state.designName)
      .then(() => { if (p) say("Exported, but a code on it is not usable. " + p.text, true); })
      .catch((e) => say(e.message, true));
  }

  /* ---------- date insertion ---------- */
  const DATE_FORMATS = [
    { label: "YYYY-MM-DD", fmt: "YYYY-MM-DD" },
    { label: "DD-MM-YYYY", fmt: "DD-MM-YYYY" },
    { label: "MM/DD/YYYY", fmt: "MM/DD/YYYY" },
    { label: "DD/MM/YYYY", fmt: "DD/MM/YYYY" },
    { label: "YYYY",       fmt: "YYYY" },
    { label: "DD MMM YYYY",fmt: "DD MMM YYYY" },
  ];
  const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  function formatDate(d, fmt) {
    const y = d.getFullYear(), mo = d.getMonth(), dd = String(d.getDate()).padStart(2,"0");
    const mm = String(mo + 1).padStart(2,"0");
    return fmt.replace(/YYYY|MMM|MM|DD/g, (t) => ({ YYYY: y, MMM: MONTHS[mo], MM: mm, DD: dd })[t]);
  }
  function wireDateInsert() {
    $("dzDateSelect").addEventListener("change", () => {
      const fmt = $("dzDateSelect").value;
      if (!fmt) return;
      $("dzDateSelect").value = "";                  // so the same format can be chosen again
      const sel = Editor.selected();
      const dateStr = formatDate(new Date(), fmt);
      if (sel && sel.type === "text") {
        Editor.update(sel.id, { text: (sel.text ? sel.text + "\n" : "") + dateStr }, "now");
      } else {
        Editor.add(Objects.create("text", { text: dateStr, fontSize: 12 }));
      }
    });
  }

  /* ---------- templates ---------- */
  const TEMPLATES = [
    {
      name: "Plain text",
      build: () => {
        Editor.newDoc();
        Editor.add(Objects.create("text", { text: "Label text", fontSize: 20, bold: true, align: "center" }));
      },
    },
    {
      name: "Product label",
      build: () => {
        Editor.newDoc();
        Editor.add(Objects.create("border", Objects.BORDER_PRESETS.rounded));
        const title = Objects.create("text", { text: "Product Name", fontSize: 14, bold: true, align: "center", w: 200 });
        title.x = Geo.PRINTABLE.x + 4; title.y = 16; Objects.constrain(title); Editor.add(title);
        const sub = Objects.create("text", { text: "Company · 100g", fontSize: 9, align: "center", w: 200 });
        sub.x = Geo.PRINTABLE.x + 4; sub.y = 50; Objects.constrain(sub); Editor.add(sub);
        const qr = Objects.create("qr", { content: "https://example.com", moduleSize: 4 });
        qr.x = Geo.PRINTABLE.x + Geo.PRINTABLE.w - 100; qr.y = 20; Objects.constrain(qr); Editor.add(qr);
      },
    },
    {
      name: "Barcode label",
      build: () => {
        Editor.newDoc();
        const title = Objects.create("text", { text: "Item Description", fontSize: 11, bold: true, align: "left", w: 300 });
        title.x = Geo.PRINTABLE.x + 4; title.y = 16; Objects.constrain(title); Editor.add(title);
        const bc = Objects.create("barcode", { format: "CODE128", content: "ITEM-0001", w: 300, h: 64, showText: true });
        bc.x = Geo.PRINTABLE.x + 4; bc.y = 44; Objects.constrain(bc); Editor.add(bc);
      },
    },
    {
      name: "QR card",
      build: () => {
        Editor.newDoc();
        Editor.add(Objects.create("border", Objects.BORDER_PRESETS.thin));
        const qr = Objects.create("qr", { content: "https://example.com", moduleSize: 5, caption: true, captionText: "Scan me" });
        Editor.add(qr);
      },
    },
    {
      name: "Address label",
      build: () => {
        Editor.newDoc();
        const t = Objects.create("text", { text: "Name Surname\n123 Street Name\nCity, Country", fontSize: 11, align: "left", w: 300 });
        t.x = Geo.PRINTABLE.x + 8; t.y = Geo.PRINTABLE.y + 8; Objects.constrain(t); Editor.add(t);
      },
    },
  ];

  function wireTemplates() {
    const list = $("dzTemplateList");
    if (!list) return;
    TEMPLATES.forEach((tpl) => {
      const btn = document.createElement("button");
      btn.type = "button"; btn.textContent = tpl.name;
      btn.addEventListener("click", () => {
        if (!mayDiscard()) return;
        tpl.build();
        say("Template loaded.");
      });
      list.appendChild(btn);
    });
  }

  /* ---------- save button with visual confirmation ---------- */
  function wireSaveConfirm() {
    const btn = $("dzSave");
    const original = btn.textContent;
    const showSaved = () => {
      btn.textContent = "✓ Saved";
      btn.classList.add("dz-saved");
      clearTimeout(btn._saveTimer);
      btn._saveTimer = setTimeout(() => {
        btn.textContent = original;
        btn.classList.remove("dz-saved");
      }, 2000);
    };
    btn.addEventListener("click", () => {
      const r = Store.saveDesign(Editor.serialize());
      if (r.ok) { Editor.markSaved(r.id); showSaved(); renderDesignList(); }
      else say(r.error, true);
    });
  }

  /* ---------- init / onShow ---------- */
  function init() {
    // Wire the print bar FIRST so the message sink is set before anything else
    // runs. If a later init step throws, the error will be shown in the designer.
    wirePrintBar();
    Icons.load();   // fetches vendor/icons.json in the background

    try { buildSymbolMenu(); } catch (e) {
      say("Symbol palette could not load (" + e.message + "). Other tools still work.", true);
    }
    wireToggles();
    wireAddButtons();
    wireLogoUpload();
    wireMeta();
    wireArrange();
    wireOrientation();
    wireBatchPrint();
    wireDateInsert();
    wireTemplates();
    wireSaveConfirm();
    wireBackup();
    CanvasView.init();
    Panels.init();
    renderLogoList();
    renderDesignList();
    updateHistory();

    // Web fonts arrive late: measure and draw again, or the label keeps the fallback font's layout.
    if (document.fonts) document.fonts.addEventListener("loadingdone", (e) => {
      if (e.fontfaces.length) { Objects.clearTextCache(); Editor.refresh(); }
    });

    Editor.on("change", updateEmptyHint);
    updateEmptyHint();
  }

  function onShow() { renderDesignList(); renderLogoList(); updatePrintButton(); }

  return { init, onShow, saveToLibrary };
})();
