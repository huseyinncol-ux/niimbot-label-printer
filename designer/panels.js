/* panels.js — the "Selected object" panel (built from a small description per object type) and the layers list. */
const Panels = (function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  let fields = [];           // { sync(o) } for the currently built panel
  let builtFor = null;

  function mk(tag, attrs, text) {
    const e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach((k) => { if (k === "class") e.className = attrs[k]; else e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  }

  const ALIGN = [{ value: "left", label: "Left" }, { value: "center", label: "Center" }, { value: "right", label: "Right" }];
  const LINESTYLE = [{ value: "solid", label: "Solid" }, { value: "dashed", label: "Dashed" }, { value: "dotted", label: "Dotted" }];

  function qrStatus(o) {
    const i = Objects.qrInfo(o);
    if (i.status === "ok" && !Objects.isInside(o)) return Fill.outside();
    if (i.status === "empty") return T("Enter some text or a web address.");
    if (i.status === "toolong") return T("Too much data to fit on a 30 mm label at a size that scans reliably. Shorten the text.");
    const head = T("%1 × %1 modules, %2 dots each (%3 mm). Code is %4 mm wide.", i.n, i.m, i.moduleMm.toFixed(2), i.mm.toFixed(1)) + " ";
    if (i.m <= QR.MIN_MODULE) return head + T("This is the smallest size that can scan. Test it with your phone before printing many.");
    if (i.m < 5) return head + T("Good size. Test-scan the first label.");
    return head + T("Large and easy to scan.");
  }

  // Rotation field shared by all types.
  const ROT_FIELD = { k: "rotation", t: "rotation", label: "Rotation (°)" };

  // Mirrors what is seen on the label: a turned object leans the other way afterwards, like in a real mirror.
  const flip = (k) => (o) => Editor.update(o.id, { [k]: !o[k], rotation: (360 - (o.rotation || 0)) % 360 }, "now");
  const FLIP_FIELDS = [
    { t: "button", label: "Mirror left ↔ right", on: flip("flipH") },
    { t: "button", label: "Mirror top ↕ bottom", on: flip("flipV") },
  ];

  function barcodeStatus(o) {
    if (!Objects.isInside(o)) return Fill.outside();
    if (Fill.has(o.content)) return T("The content is filled in when printing. Batch print shows and checks every label first.");
    const w = Barcode.warnText(o.format, o.content, o.w, o.h);
    return w || T("Barcode looks good. Test-scan the first label you print.");
  }

  const SCHEMAS = {
    text: [
      { k: "text", t: "textarea", label: "Text", rows: 3 },
      { k: "font", t: "select", label: "Font",
        options: Objects.FONTS.map(f => ({ value: f.id, label: f.label })) },
      { k: "fontSize", t: "number", label: "Font size (pt)", min: 4, max: 120, step: 1 },
      { k: "bold", t: "checkbox", label: "Bold" },
      { k: "align", t: "seg", label: "Alignment", options: ALIGN },
      ROT_FIELD,
      { t: "note", fn: () => T("Drag the side squares to change the line width. Drag a corner to scale the text.") },
    ],
    image: [
      { k: "brightness", t: "range", label: "Brightness", min: -100, max: 100 },
      { k: "contrast", t: "range", label: "Contrast", min: -100, max: 100 },
      { k: "mode", t: "select", label: "Conversion", options: ImageProc.MODES.map((m) => ({ value: m.id, label: m.label })) },
      { k: "threshold", t: "range", label: "Black level", min: 20, max: 235, when: (o) => o.mode === "threshold" },
      { k: "invert", t: "checkbox", label: "Invert (swap black and white)" },
      { k: "transparent", t: "checkbox", label: "White is transparent" },
      { k: "lockAspect", t: "checkbox", label: "Keep proportions" },
      ROT_FIELD,
      ...FLIP_FIELDS,
      { t: "button", label: "Reset proportions", on: (o) => { const a = Editor.sourceAspect(o.assetId); if (a) Editor.update(o.id, { h: Math.round(o.w / a) }, "now"); } },
      { t: "button", label: "Save to logo library", on: (o) => Designer.saveToLibrary(o) },
    ],
    shape: [
      { k: "shape", t: "select", label: "Symbol", options: Shapes.LIST.map((s) => ({ value: s.id, label: s.label })) },
      { k: "dir", t: "select", label: "Direction", options: [{ value: "right", label: "Right" }, { value: "left", label: "Left" }, { value: "up", label: "Up" }, { value: "down", label: "Down" }], when: (o) => o.shape === "arrow" },
      { k: "filled", t: "checkbox", label: "Filled" },
      { k: "strokeWidth", t: "number", label: "Outline (dots)", min: 1, max: 12, step: 1, when: (o) => !o.filled },
      { k: "lockAspect", t: "checkbox", label: "Keep proportions" },
      ROT_FIELD,
      ...FLIP_FIELDS,
    ],
    icon: [
      { k: "filled", t: "checkbox", label: "Filled (solid shapes)" },
      { k: "strokeWidth", t: "number", label: "Line thickness (dots)", min: 1, max: 12, step: 1, when: (o) => !o.filled },
      { k: "lockAspect", t: "checkbox", label: "Keep proportions" },
      ROT_FIELD,
      ...FLIP_FIELDS,
      { t: "button", label: "Change icon…", on: (o) => Icons.openPicker((name, paths) => Editor.update(o.id, { iconName: name, iconPaths: paths }, "now")) },
      { t: "note", fn: () => T("Line icons work best at 40 dots (5 mm) or larger. Thin lines under 2 dots may fade when printed.") },
    ],
    border: [
      { k: "style", t: "select", label: "Style", options: LINESTYLE },
      { k: "thickness", t: "number", label: "Thickness (dots)", min: 1, max: 12, step: 1 },
      { k: "radius", t: "number", label: "Corner radius (dots)", min: 0, max: 80, step: 1 },
      ROT_FIELD,
      { t: "note", fn: () => T("8 dots = 1 mm. Thin lines below 2 dots can fade on some label stock.") },
    ],
    line: [
      { k: "style", t: "select", label: "Style", options: LINESTYLE },
      { k: "thickness", t: "number", label: "Thickness (dots)", min: 1, max: 12, step: 1 },
      { k: "length", t: "number", label: "Length (dots)", min: 4, max: 800, step: 1 },
      ROT_FIELD,
    ],
    qr: [
      { k: "content", t: "textarea", label: "Content (web address or text)", rows: 2 },
      { k: "ecc", t: "select", label: "Error correction", options: [{ value: "L", label: "Low (smaller code)" }, { value: "M", label: "Medium" }, { value: "Q", label: "Quartile" }, { value: "H", label: "High (larger code)" }] },
      { k: "moduleSize", t: "number", label: "Dot size per module", min: QR.MIN_MODULE, max: 16, step: 1 },
      { t: "note", fn: qrStatus },
      { k: "caption", t: "checkbox", label: "Caption below" },
      { k: "captionText", t: "text", label: "Caption", when: (o) => o.caption },
      { k: "captionSize", t: "number", label: "Caption size (pt)", min: 5, max: 24, step: 1, when: (o) => o.caption },
      ROT_FIELD,
    ],
    barcode: [
      { k: "format", t: "select", label: "Format",
        options: Barcode.FORMATS.map((f) => ({ value: f.id, label: f.label })) },
      { k: "content", t: "text", label: "Content" },
      { k: "showText", t: "checkbox", label: "Show text below barcode" },
      { t: "note", fn: barcodeStatus },
      ROT_FIELD,
    ],
  };

  /* ---------- field builders ---------- */
  function build(o, f) {
    const wrap = mk("div", { class: "dz-field" });
    const id = "dzf_" + (f.k || Math.random().toString(36).slice(2));
    let input;
    const set = (v) => Editor.update(o.id, { [f.k]: v }, "later");

    if (f.t === "note") {
      const p = mk("p", { class: "dz-note" });
      wrap.appendChild(p);
      return { el: wrap, sync: (cur) => { p.textContent = f.fn(cur); } };
    }
    if (f.t === "button") {
      const b = mk("button", { type: "button" }, T(f.label));
      b.addEventListener("click", () => f.on(Editor.get(o.id)));
      wrap.appendChild(b);
      return { el: wrap, sync: () => {} };
    }
    if (f.t === "rotation") {
      wrap.appendChild(mk("span", { class: "dz-label" }, T(f.label)));
      const row = mk("div", { class: "dz-rot-row" });
      const minus = mk("button", { type: "button", class: "dz-rot-btn" }, "−15°");
      const inp   = mk("input",  { type: "number", id, min: 0, max: 359, step: 1 });
      const plus  = mk("button", { type: "button", class: "dz-rot-btn" }, "+15°");
      const reset = mk("button", { type: "button", class: "dz-rot-btn" }, T("Reset"));
      inp.style.width = "58px";
      inp.addEventListener("input", () => { const v = parseInt(inp.value, 10); if (!Number.isNaN(v)) set(((v % 360) + 360) % 360); });
      inp.addEventListener("blur",  () => { const cur = Editor.get(o.id); if (cur) inp.value = cur[f.k] || 0; });
      minus.addEventListener("click", () => { const cur = Editor.get(o.id); if (cur) set(((( (cur[f.k]||0) - 15) % 360) + 360) % 360); });
      plus.addEventListener( "click", () => { const cur = Editor.get(o.id); if (cur) set((( cur[f.k]||0) + 15) % 360); });
      reset.addEventListener("click",() => set(0));
      row.appendChild(minus); row.appendChild(inp); row.appendChild(plus); row.appendChild(reset);
      wrap.appendChild(row);
      return { el: wrap, sync: (cur) => { if (document.activeElement !== inp) inp.value = cur[f.k] || 0; } };
    }
    if (f.t === "seg") {
      wrap.appendChild(mk("span", { class: "dz-label" }, T(f.label)));
      const seg = mk("div", { class: "segmented" });
      const btns = f.options.map((opt) => {
        const b = mk("button", { type: "button" }, T(opt.label));
        b.addEventListener("click", () => set(opt.value));
        seg.appendChild(b);
        return { b, v: opt.value };
      });
      wrap.appendChild(seg);
      return { el: wrap, sync: (cur) => btns.forEach((x) => x.b.setAttribute("aria-pressed", String(cur[f.k] === x.v))) };
    }

    const label = mk("label", { for: id }, T(f.label));
    if (f.t === "checkbox") {
      input = mk("input", { type: "checkbox", id });
      input.addEventListener("change", () => set(input.checked));
      label.className = "check";
      label.insertBefore(input, label.firstChild);
      wrap.appendChild(label);
      return { el: wrap, sync: (cur) => { input.checked = !!cur[f.k]; } };
    }
    wrap.appendChild(label);
    if (f.t === "textarea") {
      input = mk("textarea", { id, rows: f.rows || 2, spellcheck: "false" });
      input.addEventListener("input", () => set(input.value));
    } else if (f.t === "text") {
      input = mk("input", { type: "text", id, maxlength: 80 });
      input.addEventListener("input", () => set(input.value));
    } else if (f.t === "select") {
      input = mk("select", { id });
      f.options.forEach((opt) => input.appendChild(mk("option", { value: opt.value }, T(opt.label))));
      input.addEventListener("change", () => set(input.value));
    } else if (f.t === "range") {
      input = mk("input", { type: "range", id, min: f.min, max: f.max, step: 1 });
      const val = mk("span", { class: "dz-rangeval" });
      input.addEventListener("input", () => { val.textContent = input.value; set(parseInt(input.value, 10)); });
      wrap.appendChild(input); wrap.appendChild(val);
      return { el: wrap, sync: (cur) => { if (document.activeElement !== input) input.value = cur[f.k]; val.textContent = cur[f.k]; } };
    } else {                                           // number
      input = mk("input", { type: "number", id, min: f.min, max: f.max, step: f.step || 1 });
      input.addEventListener("input", () => { const v = parseFloat(input.value); if (!Number.isNaN(v)) set(v); });
      input.addEventListener("blur", () => { const cur = Editor.get(o.id); if (cur) input.value = cur[f.k]; });
    }
    wrap.appendChild(input);
    return { el: wrap, sync: (cur) => { if (document.activeElement !== input) input.value = cur[f.k]; } };
  }

  function buildPanel(o) {
    const host = $("dzProps");
    host.innerHTML = "";
    fields = [];
    builtFor = null;
    const several = Editor.selection().length;
    $("dzArrange").hidden = !several;
    $("dzAlign").hidden = several < 2;
    if (several > 1) { host.appendChild(mk("p", { class: "dz-note" }, T("%1 objects selected. Drag one to move them together. Select a single object to edit it.", several))); return; }
    if (!o) { host.appendChild(mk("p", { class: "dz-note" }, T("Nothing selected. Click an object on the label, or add one from the left."))); return; }
    builtFor = o.id;
    (SCHEMAS[o.type] || []).forEach((f) => {
      const b = build(o, f);
      host.appendChild(b.el);
      fields.push({ el: b.el, sync: b.sync, when: f.when });
    });
  }

  function syncPanel() {
    const o = Editor.selected();
    if (!o) return;
    fields.forEach((f) => {
      f.el.hidden = f.when ? !f.when(o) : false;
      f.sync(o);
    });
  }

  function focusText() {
    const t = document.querySelector("#dzProps textarea");
    if (t) { t.focus(); t.select(); }
  }

  /* ---------- layers ---------- */
  function renderLayers() {
    const ol = $("dzLayers");
    ol.innerHTML = "";
    const objs = Editor.objects();
    if (!objs.length) { ol.appendChild(mk("li", { class: "dz-note" }, T("No objects yet."))); return; }
    for (let i = objs.length - 1; i >= 0; i--) {
      const o = objs[i];
      const li = mk("li");
      const b = mk("button", { type: "button", "aria-pressed": String(Editor.isSelected(o.id)) }, Objects.label(o) + (Objects.isOutside(o) ? " – " + T("outside the label") : ""));
      b.addEventListener("click", (e) => { if (e.shiftKey || e.metaKey || e.ctrlKey) Editor.toggle(o.id); else Editor.select(o.id); });
      li.appendChild(b);
      ol.appendChild(li);
    }
  }

  function rebuild() { buildPanel(Editor.selected()); syncPanel(); renderLayers(); }

  function init() {
    Editor.on("select", rebuild);
    Editor.on("change", () => {
      const o = Editor.selected();
      if (o && builtFor !== o.id) buildPanel(o);
      syncPanel();
      renderLayers();
    });
    buildPanel(null);
    renderLayers();
  }

  return { init, focusText, rebuild };
})();
