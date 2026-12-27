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
      btn.type = "button"; btn.title = T(s.label); btn.dataset.label = s.label;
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
    say(T("Loading…"));
    try {
      const imp = await Importer.fromFile(file);
      Editor.addImage(imp, kind);
      say(T("Image added."));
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
      const del = document.createElement("button"); del.type = "button"; del.textContent = "✕"; del.title = T("Remove from library");
      del.addEventListener("click", (e) => { e.stopPropagation(); Store.removeLogo(l.id); renderLogoList(); });
      item.appendChild(img); item.appendChild(del); list.appendChild(item);
    });
    if (!list.children.length) { const p = document.createElement("p"); p.className = "dz-note"; p.textContent = T("No logos saved yet."); list.appendChild(p); }
  }

  function wireLogoUpload() {
    $("dzUploadLogo").addEventListener("click", () => $("dzFileLogo").click());
    $("dzFileLogo").addEventListener("change", async (e) => {
      const file = e.target.files[0]; if (!file) return; e.target.value = "";
      say(T("Loading…"));
      try {
        const imp = await Importer.fromFile(file);
        const r = Store.addLogo({ name: imp.name, dataUrl: imp.dataUrl });
        if (!r.ok) { say(r.error, true); return; }
        renderLogoList();
        Editor.addImage(imp, "logo");
        say(T("Logo saved and added to label."));
      } catch (e) { say(e.message, true); }
    });
  }

  function saveToLibrary(o) {
    if (!Editor.assets[o.assetId]) { say(T("Image not found in design."), true); return; }
    const r = Store.addLogo({ name: o.name || "Logo", dataUrl: Editor.assets[o.assetId] });
    if (r.ok) { renderLogoList(); say(r.duplicate ? T("This image is already in the logo library.") : T("Image saved to logo library.")); }
    else say(r.error, true);
  }

  /* ---------- saved designs ---------- */
  function renameDesign(d) {
    const name = (prompt(T("New name for \"%1\":", d.name), d.name) || "").trim().slice(0, $("dzName").maxLength);
    if (!name || name === d.name) return;                  // cancelled, empty or the same
    const r = Store.renameDesign(d.id, name);
    if (!r.ok) { say(r.error, true); return; }
    // If it is the open label, saving it later must not bring the old name back.
    if (Editor.state.designId === d.id) { Editor.state.designName = name; updateMeta(); }
    renderDesignList(); say(T("Design renamed."));
  }
  function renderDesignList() {
    const list = $("dzDesignList"); if (!list) return; list.innerHTML = "";
    const all = Store.designs();
    if (!all.length) { const p = document.createElement("p"); p.className = "dz-note"; p.textContent = T("No saved designs."); list.appendChild(p); return; }
    all.forEach((d) => {
      const item = document.createElement("div"); item.className = "dz-design-item";
      const info = document.createElement("div"); info.className = "dz-design-info";
      const name = document.createElement("span"); name.textContent = d.name;
      const when = document.createElement("small"); when.textContent = new Date(d.updated).toLocaleString(Lang.get() === "tr" ? "tr" : [], { dateStyle: "short", timeStyle: "short" });
      info.appendChild(name); info.appendChild(when);
      const actions = document.createElement("div"); actions.className = "dz-design-actions";
      const open = document.createElement("button"); open.type = "button"; open.textContent = T("Open");
      open.addEventListener("click", () => { if (!mayDiscard()) return; Editor.loadDoc(d); $("dzName").value = d.name; say(T("Design loaded.")); renderDesignList(); });
      const ren = document.createElement("button"); ren.type = "button"; ren.textContent = T("Rename");
      ren.addEventListener("click", () => renameDesign(d));
      const dup = document.createElement("button"); dup.type = "button"; dup.textContent = T("Duplicate");
      dup.addEventListener("click", () => { const r = Store.duplicateDesign(d.id); if (r.ok) renderDesignList(); else say(r.error, true); });
      const del = document.createElement("button"); del.type = "button"; del.textContent = T("Delete");
      del.addEventListener("click", () => {
        if (!confirm(T("Delete \"%1\"?", d.name))) return;
        const r = Store.removeDesign(d.id); if (r.ok) renderDesignList(); else say(r.error, true);
      });
      actions.appendChild(open); actions.appendChild(ren); actions.appendChild(dup); actions.appendChild(del);
      item.appendChild(info); item.appendChild(actions); list.appendChild(item);
    });
  }

  /* ---------- backup file ---------- */
  function wireBackup() {
    $("dzBackup").addEventListener("click", () => {
      const data = Store.exportAll();
      if (!data.designs.length && !data.logos.length) { say(T("There are no saved designs or logos to back up."), true); return; }
      Exporters.download(new Blob([JSON.stringify(data)], { type: "application/json" }), `label-backup-${Fill.formatDate(new Date(), "YYYY-MM-DD")}.json`);
      say(T("Backup file created: %1 designs, %2 logos.", data.designs.length, data.logos.length)
        + (Editor.hasUnsavedChanges() ? " " + T("The open label has unsaved changes that are not in it.") : ""));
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
      say(T("Restored %1 designs and %2 logos.", r.designs, r.logos)
        + (r.designs + r.logos === 0 && !r.skipped ? " " + T("Everything in the file was already here.") : "")
        + (r.skipped ? " " + T("%1 damaged items were left out.", r.skipped) : ""), r.skipped > 0);
    });
  }

  /* ---------- toolbar (undo/redo/save/new/name) ---------- */
  function updateHistory() {
    $("dzUndo").disabled = !Editor.canUndo();
    $("dzRedo").disabled = !Editor.canRedo();
  }
  function mayDiscard() { return !Editor.hasUnsavedChanges() || confirm(T("Discard unsaved changes?")); }
  function updateMeta() {
    const name = Editor.state.designName, dirty = Editor.state.dirty;
    if (document.activeElement !== $("dzName")) $("dzName").value = name;   // do not refill while typing
    $("dzDirty").textContent = dirty ? T("(unsaved)") : "";
  }
  function wireMeta() {
    Editor.on("history", updateHistory);
    Editor.on("meta", updateMeta);
    $("dzUndo").addEventListener("click", () => Editor.undo());
    $("dzRedo").addEventListener("click", () => Editor.redo());
    $("dzName").addEventListener("input", () => Editor.setName($("dzName").value || T("Untitled label")));
    $("dzName").addEventListener("blur", () => { $("dzName").value = Editor.state.designName; });
    window.addEventListener("beforeunload", (e) => { if (Editor.hasUnsavedChanges()) { e.preventDefault(); e.returnValue = ""; } });
    // Save button is wired in wireSaveConfirm() with visual confirmation.
    $("dzNew").addEventListener("click", () => {
      if (!mayDiscard()) return;
      Editor.newDoc(); say(T("New label started."));
    });
  }

  /* ---------- arrange panel ---------- */
  // Are the keys meant for the label? Not while a field is being edited or a window is open.
  function keysForLabel() {
    if ($("modeDesigner").hidden || document.querySelector("dialog[open], .dz-icon-overlay")) return false;
    const a = document.activeElement;
    return !(a && a.closest('textarea, select, input:not([type="checkbox"])'));
  }
  function wireArrange() {
    document.querySelectorAll("[data-arrange]").forEach((btn) => btn.addEventListener("click", () => {
      if (!Editor.selection().length) return;
      const how = btn.dataset.arrange;
      if (how === "delete") Editor.removeSelection();
      else if (how === "duplicate") Editor.duplicateSelection();
      else if (how === "centerH") Editor.centerSelection("h");
      else if (how === "centerV") Editor.centerSelection("v");
      else Editor.reorderSelection(how);
    }));
    document.querySelectorAll("[data-align-objects]").forEach((btn) => btn.addEventListener("click", () => Editor.align(btn.dataset.alignObjects)));

    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    document.addEventListener("keydown", (e) => {
      if (!keysForLabel()) return;
      const some = Editor.selection().length > 0, key = e.key.toLowerCase();
      if (e.metaKey || e.ctrlKey) {
        if (e.altKey) return;
        if (key === "z") { e.preventDefault(); if (e.shiftKey) Editor.redo(); else Editor.undo(); }
        else if (key === "a") { e.preventDefault(); Editor.selectAll(); }
        else if (key === "d" && some) { e.preventDefault(); Editor.duplicateSelection(); }
        return;                                            // copy, cut and paste: see clipboard.js
      }
      if (!some) return;
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); Editor.removeSelection(); }
      else if (e.key === "Escape") Editor.select(null);
      else if (arrows[e.key]) {
        e.preventDefault();
        const step = e.shiftKey ? 8 : 1, [x, y] = arrows[e.key];
        Editor.moveSelection(x * step, y * step);
      }
    });
    Clipboard.init(keysForLabel, (file) => importFile(file, "image"), say);
  }

  /* ---------- print + export bar ---------- */
  function updatePrintButton() { $("dzPrint").disabled = !Shell.isConnected() || Shell.isBusy(); }
  function wirePrintBar() {
    Shell.onState(updatePrintButton);
    Shell.setSink("designer", say);
    $("dzPrint").addEventListener("click", () => {
      const names = Fill.names(Editor.objects()).filter((n) => n !== "date");
      if (names.includes("n")) { say(T("This label contains the counter {n}. Use Batch print… to print it."), true); return; }
      if (names.length && !confirm(T("Only Batch print fills in %1. Print the label as it is?", names.map((n) => `{${n}}`).join(", ")))) return;
      const copies = clampInt($("dzCopies").value, 1, 99, 1);
      $("dzCopies").value = copies;
      let bitmap;
      try { bitmap = printableBitmap({}); } catch (e) { say(e.message, true); return; }
      Shell.print(bitmap, {
        copies, density: clampInt($("dzDensity").value, 1, 5, 3),
        onMessage: say,
        doneText: copies === 1 ? T("Printed 1 label.") : T("Printed %1 labels.", copies),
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
  function showSize() { $("dzSizeText").textContent = Geo.getOrientation() === "portrait" ? T("30 × 50 mm (portrait, printed rotated)") : T("50 × 30 mm"); }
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
      showSize();
      document.querySelectorAll("[data-orientation]").forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.orientation === o)));
    });
  }

  /* ---------- printing and exporting this label ---------- */
  // The label ready to print; throws instead of returning a label with an unusable code.
  function printableBitmap(vars) {
    const objects = Fill.objects(Editor.objects(), vars), p = Fill.codeProblem(objects);
    if (p) { Editor.select(p.id); throw new Error(T("Not printed. %1", p.text)); }
    return Render.renderBitmap(objects, { sources: Editor.sources });
  }
  function exportLabel(save) {
    const objects = Fill.objects(Editor.objects(), {}), p = Fill.codeProblem(objects);
    const c = ImageProc.newCanvas(Geo.PAPER_W, Geo.PAPER_H);
    Render.renderPaper(c, objects, { sources: Editor.sources });
    save(c, Editor.state.designName)
      .then(() => { if (p) say(T("Exported, but a code on it is not usable. %1", p.text), true); })
      .catch((e) => say(e.message, true));
  }

  /* ---------- date insertion ---------- */
  function wireDateInsert() {
    $("dzDateSelect").addEventListener("change", () => {
      const fmt = $("dzDateSelect").value;
      if (!fmt) return;
      $("dzDateSelect").value = "";                  // so the same format can be chosen again
      const sel = Editor.selected();
      const dateStr = Fill.formatDate(new Date(), fmt);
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
        Editor.add(Objects.create("text", { text: T("Label text"), fontSize: 20, bold: true, align: "center" }));
      },
    },
    {
      name: "Product label",
      build: () => {
        Editor.newDoc();
        Editor.add(Objects.create("border", Objects.BORDER_PRESETS.rounded));
        const title = Objects.create("text", { text: T("Product Name"), fontSize: 14, bold: true, align: "center", w: 200 });
        title.x = Geo.PRINTABLE.x + 4; title.y = 16; Objects.constrain(title); Editor.add(title);
        const sub = Objects.create("text", { text: T("Company · 100g"), fontSize: 9, align: "center", w: 200 });
        sub.x = Geo.PRINTABLE.x + 4; sub.y = 50; Objects.constrain(sub); Editor.add(sub);
        const qr = Objects.create("qr", { content: "https://example.com", moduleSize: 4 });
        qr.x = Geo.PRINTABLE.x + Geo.PRINTABLE.w - 100; qr.y = 20; Objects.constrain(qr); Editor.add(qr);
      },
    },
    {
      name: "Barcode label",
      build: () => {
        Editor.newDoc();
        const title = Objects.create("text", { text: T("Item Description"), fontSize: 11, bold: true, align: "left", w: 300 });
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
        const qr = Objects.create("qr", { content: "https://example.com", moduleSize: 5, caption: true, captionText: T("Scan me") });
        Editor.add(qr);
      },
    },
    {
      name: "Address label",
      build: () => {
        Editor.newDoc();
        const t = Objects.create("text", { text: T("Name Surname\n123 Street Name\nCity, Country"), fontSize: 11, align: "left", w: 300 });
        t.x = Geo.PRINTABLE.x + 8; t.y = Geo.PRINTABLE.y + 8; Objects.constrain(t); Editor.add(t);
      },
    },
  ];

  function wireTemplates() {
    const list = $("dzTemplateList");
    if (!list) return;
    list.innerHTML = "";
    TEMPLATES.forEach((tpl) => {
      const btn = document.createElement("button");
      btn.type = "button"; btn.textContent = T(tpl.name);
      btn.addEventListener("click", () => {
        if (!mayDiscard()) return;
        tpl.build();
        say(T("Template loaded."));
      });
      list.appendChild(btn);
    });
  }

  /* ---------- save button with visual confirmation ---------- */
  function wireSaveConfirm() {
    const btn = $("dzSave");
    const showSaved = () => {
      btn.textContent = T("✓ Saved");
      btn.classList.add("dz-saved");
      clearTimeout(btn._saveTimer);
      btn._saveTimer = setTimeout(() => {
        btn.textContent = T("Save");
        btn.classList.remove("dz-saved");
      }, 2000);
    };
    btn.addEventListener("click", () => {
      const r = Store.saveDesign(Editor.serialize());
      if (r.ok) { Editor.markSaved(r.id); showSaved(); renderDesignList(); }
      else say(r.error, true);
    });
  }

  /* ---------- language ---------- */
  // Everything the code has written (texts in index.html are translated by i18n.js).
  function retranslate() {
    document.querySelectorAll("#dzMenuSymbol [data-label]").forEach((b) => { b.title = T(b.dataset.label); });
    if (Lang.isAny("Untitled label", Editor.state.designName)) Editor.state.designName = T("Untitled label");
    $("dzSave").textContent = T("Save");
    showSize(); updateMeta(); wireTemplates(); renderDesignList(); renderLogoList();
    Panels.rebuild();
  }

  /* ---------- init / onShow ---------- */
  function init() {
    // Wire the print bar FIRST so the message sink is set before anything else
    // runs. If a later init step throws, the error will be shown in the designer.
    wirePrintBar();
    Icons.load();   // fetches vendor/icons.json in the background

    try { buildSymbolMenu(); } catch (e) {
      say(T("Symbol palette could not load (%1). Other tools still work.", e.message), true);
    }
    wireToggles();
    wireAddButtons();
    wireLogoUpload();
    wireMeta();
    wireArrange();
    wireOrientation();
    Batch.init(say);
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

    retranslate();
    Lang.onChange(retranslate);
    Editor.on("change", updateEmptyHint);
    updateEmptyHint();
  }

  function onShow() { renderDesignList(); renderLogoList(); updatePrintButton(); }

  return { init, onShow, saveToLibrary };
})();
