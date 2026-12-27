/* icons.js — icon picker backed by Lucide icons (ISC licence, vendor/icons.json).
 * Icons are stored as arrays of SVG path `d` strings from a 24×24 viewBox.
 * Rendering uses Path2D — synchronous, no Image loading, scales to any object size.
 *
 * Public API
 *   Icons.load()                     → Promise  (call once at startup)
 *   Icons.render(ctx, o)             → draws the icon into the label canvas
 *   Icons.openPicker(callback)       → shows the modal; callback(iconName, paths)
 *   Icons.closePicker()
 *   Icons.isReady()                  → boolean
 */
const Icons = (function () {
  "use strict";

  let _data = null;      // { category: { name: [path_d, ...] } }
  let _flat  = null;     // [{ name, cat, paths }]  for search
  let _ready = false;

  /* ── load ── */
  async function load() {
    if (_ready) return;
    try {
      const r = await fetch("vendor/icons.json");
      _data = await r.json();
      _flat = [];
      for (const [cat, icons] of Object.entries(_data)) {
        for (const [name, paths] of Object.entries(icons)) {
          _flat.push({ name, cat, paths });
        }
      }
      _ready = true;
    } catch (e) {
      console.error("Icons: could not load vendor/icons.json —", e.message);
    }
  }
  function isReady() { return _ready; }

  /* ── rendering (synchronous, Path2D) ── */
  const _cache = new Map();

  function _cacheKey(o) {
    return [o.iconName, o.w, o.h, o.strokeWidth, o.filled ? 1 : 0].join("|");
  }

  /* Returns a canvas of exactly o.w × o.h pixels, pure black on transparent. */
  function _renderToCanvas(o) {
    const key = _cacheKey(o);
    if (_cache.has(key)) return _cache.get(key);

    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(o.w));
    c.height = Math.max(1, Math.round(o.h));
    const ctx = c.getContext("2d", { willReadFrequently: true });

    const pad = o.strokeWidth * 0.5 + 0.5;
    const sx = (c.width  - pad * 2) / 24;
    const sy = (c.height - pad * 2) / 24;

    ctx.save();
    ctx.translate(pad, pad);
    ctx.scale(sx, sy);
    ctx.fillStyle   = "#000";
    ctx.strokeStyle = "#000";
    ctx.lineWidth   = (o.strokeWidth || 2) / Math.min(sx, sy);
    ctx.lineCap     = "round";
    ctx.lineJoin    = "round";

    for (const d of (o.iconPaths || [])) {
      const p = new Path2D(d);
      if (o.filled) ctx.fill(p);
      else          ctx.stroke(p);
    }
    ctx.restore();

    // threshold to pure black / transparent
    const img = ctx.getImageData(0, 0, c.width, c.height);
    const px  = img.data;
    for (let i = 0; i < px.length; i += 4) {
      const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      if (px[i + 3] > 20 && lum < 180) {
        px[i] = px[i + 1] = px[i + 2] = 0;
        px[i + 3] = 255;
      } else {
        px[i + 3] = 0;
      }
    }
    ctx.putImageData(img, 0, 0);

    if (_cache.size > 200) _cache.delete(_cache.keys().next().value);
    _cache.set(key, c);
    return c;
  }

  /* Draw into the label canvas (called from render.js drawObjectCore). */
  function render(ctx, o) {
    if (!o.iconPaths || !o.iconPaths.length) {
      // placeholder
      ctx.strokeStyle = "#000"; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.strokeRect(o.x + 0.5, o.y + 0.5, o.w - 1, o.h - 1);
      ctx.setLineDash([]);
      return;
    }
    const c = _renderToCanvas(o);
    ctx.drawImage(c, o.x, o.y, o.w, o.h);
  }

  /* ── picker UI ── */
  let _pickerEl = null;
  let _callback = null;

  function _buildPicker() {
    const overlay = document.createElement("div");
    overlay.id = "dzIconOverlay";
    overlay.className = "dz-icon-overlay";
    overlay.addEventListener("click", (e) => { if (e.target === overlay) closePicker(); });

    const box = document.createElement("div");
    box.className = "dz-icon-box";

    const header = document.createElement("div");
    header.className = "dz-icon-header";
    header.innerHTML = '<span></span><button type="button" class="dz-icon-close">✕</button>';
    header.querySelector("span").textContent = T("Choose an icon");
    header.querySelector("button").addEventListener("click", closePicker);

    const search = document.createElement("input");
    search.type = "text";
    search.placeholder = T("Search icons…");
    search.className = "dz-icon-search";
    search.setAttribute("autocomplete","off");

    const grid = document.createElement("div");
    grid.className = "dz-icon-grid";

    function renderGrid(filter) {
      grid.innerHTML = "";
      const q = Csv.fold(filter || "").replace(/-/g," ");
      const items = q
        ? _flat.filter(ic => [ic.name.replace(/-/g," "), ic.cat, Lang.icon(ic.name), T(ic.cat)].some((s) => Csv.fold(s).includes(q)))
        : _flat;

      if (!q && _data) {
        // grouped by category
        for (const [cat, icons] of Object.entries(_data)) {
          const catHead = document.createElement("div");
          catHead.className = "dz-icon-cat";
          catHead.textContent = T(cat);
          grid.appendChild(catHead);
          for (const [name, paths] of Object.entries(icons)) {
            grid.appendChild(_makeCell(name, paths));
          }
        }
      } else {
        items.forEach(ic => grid.appendChild(_makeCell(ic.name, ic.paths)));
        if (!items.length) {
          const p = document.createElement("p");
          p.className = "dz-note"; p.style.padding = "16px";
          p.textContent = T("No icons match \"%1\".", filter);
          grid.appendChild(p);
        }
      }
    }

    search.addEventListener("input", () => renderGrid(search.value));

    box.appendChild(header);
    box.appendChild(search);
    box.appendChild(grid);
    overlay.appendChild(box);
    document.body.appendChild(overlay);

    renderGrid("");
    setTimeout(() => search.focus(), 50);
    return overlay;
  }

  function _makeCell(name, paths) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dz-icon-cell";
    btn.title = Lang.icon(name);

    // mini preview canvas (32×32)
    const preview = document.createElement("canvas");
    preview.width = preview.height = 32;
    const pc = preview.getContext("2d");
    pc.strokeStyle = "#000"; pc.lineWidth = 2; pc.lineCap = "round"; pc.lineJoin = "round";
    const sc = 28 / 24;
    pc.save(); pc.translate(2, 2); pc.scale(sc, sc);
    for (const d of paths) pc.stroke(new Path2D(d));
    pc.restore();

    const lbl = document.createElement("span");
    lbl.textContent = Lang.icon(name);

    btn.appendChild(preview);
    btn.appendChild(lbl);
    btn.addEventListener("click", () => {
      if (_callback) _callback(name, paths);
      closePicker();
    });
    return btn;
  }

  function openPicker(callback) {
    closePicker();
    if (!_ready) { alert(T("Icons are still loading, please try again.")); return; }
    _callback = callback;
    _pickerEl = _buildPicker();
  }

  function closePicker() {
    if (_pickerEl) { _pickerEl.remove(); _pickerEl = null; }
    _callback = null;
  }

  return { load, isReady, render, openPicker, closePicker };
})();
