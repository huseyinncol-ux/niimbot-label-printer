/* tests.js — runs inside the app page (see index.html here). Nothing is printed, and nothing is
 * left in the saved designs: Shell.print and Store.saveDesign are replaced while testing, and the
 * backup tests use a stand-in for the browser's storage. */
(async () => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const lines = [];
  let failed = 0;
  const copy = (o) => JSON.parse(JSON.stringify(o));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  function assert(ok, detail) { if (!ok) throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail)); }
  function equal(a, b) { assert(JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); }
  async function test(name, fn) {
    Editor.newDoc();
    try { await fn(); lines.push("PASS  " + name); }
    catch (e) { failed++; lines.push("FAIL  " + name + " — " + e.message); }
  }
  const onLabel = (o) => {
    const b = Objects.rotatedAABB(o), P = Geo.PRINTABLE;
    return b.x >= P.x - 1 && b.y >= P.y - 1 && b.x + b.w <= P.x + P.w + 1 && b.y + b.h <= P.y + P.h + 1;
  };
  // Where a point of the object's box (-0.5..0.5 from its centre) is on the label.
  const point = (o, fx, fy) => {
    const b = Objects.box(o), r = (o.rotation || 0) * Math.PI / 180, x = fx * b.w, y = fy * b.h;
    return [b.x + b.w / 2 + x * Math.cos(r) - y * Math.sin(r), b.y + b.h / 2 + x * Math.sin(r) + y * Math.cos(r)];
  };

  const real = { print: Shell.print, isConnected: Shell.isConnected, save: Store.saveDesign, confirm: window.confirm, prompt: window.prompt };
  Shell.isConnected = () => true;

  await test("landscape → portrait → landscape restores the design", () => {
    ["text", "qr", "barcode", "icon", "shape", "line", "border"].forEach((t) => Editor.add(Objects.create(t)));
    const before = copy(Editor.objects());
    Editor.setOrientation("portrait"); Editor.setOrientation("landscape");
    equal(Editor.objects(), before);
  });
  await test("orientation is saved and can be undone", () => {
    Editor.add(Objects.create("text")); Editor.setOrientation("portrait");
    const doc = Editor.serialize();
    Editor.undo(); equal(Geo.getOrientation(), "landscape");
    Editor.loadDoc(doc); equal(Geo.getOrientation(), "portrait");
  });

  for (const type of ["text", "barcode", "qr", "shape", "border", "line"]) for (const rotation of [90, 180, 270, 30]) {
    await test(`resizing a ${type} turned ${rotation}° keeps the opposite side in place`, () => {
      const props = { text: { w: 120 }, barcode: { content: "12", w: 120, h: 60 }, border: { w: 100, h: 60, x: 150, y: 90 }, line: { length: 80 } }[type];
      const o = Object.assign(Objects.create(type, props), { rotation });
      Objects.constrain(o); Editor.add(o);
      Resize.handlesFor(o).filter((h) => h !== "rotate").forEach((h) => {
        const start = copy(o);
        const fx = h.includes("e") ? -0.5 : h.includes("w") ? 0.5 : 0, fy = h.includes("s") ? -0.5 : h.includes("n") ? 0.5 : 0;
        const dx = h.includes("e") ? 1 : -1, dy = h.includes("s") ? 1 : -1;
        for (const d of [1, 10, 2000]) {
          const next = Objects.constrain(Object.assign(copy(start), Resize.compute(start, h, dx * d, dy * d)));
          assert(onLabel(next), { h, d, next });
          const a = point(start, fx, fy), b = point(next, fx, fy);
          // Text grows downwards by itself when a side handle changes how it wraps.
          assert(Math.hypot(a[0] - b[0], a[1] - b[1]) <= 2.5, { h, d, a, b });
          if (d === 1) assert(Math.abs(Objects.box(next).w - Objects.box(start).w) <= 2, { h, start, next });
        }
      });
    });
  }
  await test("a barcode turned with the label does not jump when resized", () => {
    const o = Editor.add(Objects.create("barcode"));
    Editor.setOrientation("portrait");
    const start = copy(Editor.get(o.id));
    const next = Resize.compute(start, "e", 1, 0);
    assert(Math.abs(next.w - start.w) <= 1, { start, next });
  });

  await test("barcode bars are whole multiples of the thinnest bar", () => {
    Barcode.FORMATS.forEach((f) => {
      const r = Barcode.render(f.id, f.example, 384, 72, false);
      assert(!r.error, r.error);
      const d = r.canvas.getContext("2d").getImageData(0, 10, 384, 1).data, runs = [];
      for (let x = 0, n = 0; x <= 384; x++) { if (x < 384 && d[x * 4] < 128) n++; else { if (n) runs.push(n); n = 0; } }
      const min = Math.min(...runs);
      assert(runs.every((n) => n % min === 0), f.id + " " + runs);
    });
  });
  await test("PDF page follows the orientation", () => {
    const box = () => /MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(new TextDecoder("latin1").decode(Exporters.pdfBytes(Editor.paperCanvas()))).slice(1);
    equal(box(), ["141.732", "85.039"]);
    Editor.setOrientation("portrait"); equal(box(), ["85.039", "141.732"]);
  });
  await test("text box height uses the chosen font", () => {
    const o = Objects.create("text", { text: "The quick brown fox jumps over the lazy dog again", font: "courier", w: 200 });
    equal(Objects.box(o).h, Objects.textLayout(o.text, o.fontSize, o.bold, o.w, o.font).height);
  });
  await test("a QR code wider than a portrait label is refused", () => {
    Editor.setOrientation("portrait");
    equal(Objects.qrInfo(Objects.create("qr", { content: "x".repeat(520) })).status, "toolong");
  });
  await test("unprintable strips are at the top and bottom in portrait", () => {
    Editor.setOrientation("portrait");
    equal([...document.querySelectorAll(".dz-dead")].map((d) => d.style.width), ["100%", "100%"]);
  });

  await test("date menu: month names, no empty text, same format twice", () => {
    const s = $("dzDateSelect"), pick = (v) => { s.value = v; s.dispatchEvent(new Event("change")); };
    pick(""); equal(Editor.objects().length, 0);
    pick("DD MMM YYYY"); assert(/^\d\d [A-Z][a-z]{2} \d{4}$/.test(Editor.selected().text), Editor.selected().text);
    equal(s.value, "");
  });
  await test("Print fills in dates and refuses the counter", () => {
    const sent = []; Shell.print = (c) => { sent.push(c.toDataURL()); return Promise.resolve(); };
    const print = () => { $("dzPrint").disabled = false; $("dzPrint").click(); };
    const o = Editor.add(Objects.create("text", { text: "{date:YYYY}" })); print();
    Editor.update(o.id, { text: String(new Date().getFullYear()) }, "now"); print();
    equal(sent.length, 2); assert(sent[0] === sent[1], "date was not filled in");
    Editor.update(o.id, { text: "No. {n}" }, "now"); print();
    equal(sent.length, 2);
  });

  const batch = (...answers) => { window.prompt = () => answers.shift(); window.confirm = () => true; $("dzBatchPrint").click(); };
  await test("batch print: counts correctly and changes text, QR and barcode", async () => {
    ["text", "qr", "barcode"].forEach((t) => Editor.add(Objects.create(t, t === "text" ? { text: "{n}" } : { content: "A{n}" })));
    const before = copy(Editor.objects()), sent = [];
    Shell.print = (c) => { sent.push(c.toDataURL()); return Promise.resolve(); };
    batch("1", "4", "2"); await wait(900);
    equal(sent.length, 2); assert(sent[0] !== sent[1], "labels are identical");
    equal(Editor.objects(), before);
  });
  await test("batch print: a step below 1 is refused", async () => {
    let n = 0; Shell.print = () => (++n > 5 ? Promise.reject(new Error("runaway")) : Promise.resolve());
    batch("1", "3", "-1"); batch("1", "3", "0"); await wait(100);
    equal(n, 0);
  });
  await test("batch print can be stopped", async () => {
    let n = 0; Shell.print = () => { n++; return Promise.resolve(); };
    batch("1", "50", "1"); await wait(100); $("dzBatchPrint").click(); await wait(600);
    equal(n, 1); equal($("dzBatchPrint").textContent, "Batch print…");
  });

  await test("saving right after typing stays saved; New does not claim to save", async () => {
    Store.saveDesign = () => ({ ok: true, id: "test" });
    assert(!/Saved/.test($("dzSave").textContent), "New showed Saved");
    const o = Editor.add(Objects.create("text")); Editor.update(o.id, { text: "abc" }, "later");
    $("dzSave").click(); assert(/Saved/.test($("dzSave").textContent), "no confirmation");
    await wait(900); equal(Editor.state.dirty, false);
  });
  await test("unsaved work is not discarded without asking", () => {
    const o = Editor.add(Objects.create("text")); Editor.markSaved("test");
    Editor.update(o.id, { text: "typed a moment ago" }, "later");
    let asked = 0; window.confirm = () => { asked++; return false; };
    $("dzNew").click(); equal([asked, Editor.objects().length], [1, 1]);
    const designs = Store.designs; Store.designs = () => [{ id: "x", name: "x", updated: 0, objects: [] }];
    try { Designer.onShow(); document.querySelector("#dzDesignList button").click(); }
    finally { Store.designs = designs; Designer.onShow(); }
    equal([asked, Editor.objects().length], [2, 1]);
  });
  const printClick = () => { $("dzPrint").disabled = false; $("dzPrint").click(); };
  await test("unusable codes are not printed; good and merely risky ones are", () => {
    let n = 0; Shell.print = () => { n++; return Promise.resolve(); };
    const bad = [["barcode", { format: "EAN13", content: "123" }], ["barcode", { content: "" }], ["barcode", { content: "x".repeat(70) }],
      ["qr", { content: "" }], ["qr", { content: "x".repeat(2000) }]];
    bad.forEach(([t, p]) => {
      Editor.newDoc(); const o = Editor.add(Objects.create(t, p)); Editor.select(null); printClick();
      equal(n, 0); assert(/^Not printed/.test($("dzMessage").textContent), $("dzMessage").textContent); equal(Editor.state.selectedId, o.id);
    });
    Editor.newDoc(); const o = Editor.add(Objects.create("barcode", { content: "ABCDEFGHIJ-1234567890" }));
    Editor.update(o.id, { rotation: 45 }, "now"); printClick(); equal(n, 0);
    Editor.newDoc(); ["qr", "barcode"].forEach((t) => Editor.add(Objects.create(t))); printClick(); equal(n, 1);
    Editor.setOrientation("portrait"); printClick(); equal(n, 2);
    Editor.newDoc(); Editor.add(Objects.create("barcode", { format: "CODE39", content: "HELLO-2026" })); printClick(); equal(n, 3);
  });
  await test("batch print checks the codes before the first label", async () => {
    let n = 0; Shell.print = () => { n++; return Promise.resolve(); };
    Editor.add(Objects.create("barcode", { format: "EAN8", content: "123456{n}" }));
    batch("8", "12", "1"); await wait(50); equal(n, 0);
    batch("8", "9", "1"); await wait(700); equal(n, 2);
  });

  // A stand-in for localStorage, so the real saved designs are never touched.
  function withStorage(fn) {
    const data = {}, proto = Storage.prototype, get = proto.getItem, set = proto.setItem, box = { data, limit: Infinity };
    proto.getItem = (k) => (k in data ? data[k] : null);
    proto.setItem = (k, v) => { if (v.length > box.limit) throw new DOMException("full", "QuotaExceededError"); data[k] = v; };
    try { return fn(box); } finally { proto.getItem = get; proto.setItem = set; }
  }
  const PNG = "data:image/png;base64,iVBORw0KGgo=";
  const sample = () => {
    ["text", "qr", "barcode", "icon", "shape", "line", "border"].forEach((t) => Editor.add(Objects.create(t)));
    Editor.add(Objects.create("image", { assetId: "a1" })); Editor.assets.a1 = PNG; Editor.setOrientation("portrait");
    return Object.assign(Editor.serialize(), { id: "d1", name: "Jam" });
  };
  await test("backup and restore bring everything back, once", () => withStorage((box) => {
    real.save(sample()); Store.addLogo({ name: "L", dataUrl: PNG });
    const saved = copy(box.data), file = JSON.parse(JSON.stringify(Store.exportAll()));
    Object.keys(box.data).forEach((k) => delete box.data[k]);
    equal(Store.importAll(copy(file)), { ok: true, designs: 1, logos: 1, skipped: 0 });
    equal(Store.designs(), JSON.parse(saved["labelprinter.designs.v1"]).map((d) => Object.assign({}, { id: 0, name: 0, updated: 0, created: 0 }, d)));
    equal(Store.importAll(copy(file)), { ok: true, designs: 0, logos: 0, skipped: 0 });
  }));
  await test("restore keeps a design that changed since the backup", () => withStorage(() => {
    const doc = sample(); real.save(doc); const file = copy(Store.exportAll());
    doc.objects = [doc.objects[0]]; real.save(doc);
    equal(Store.importAll(copy(file)).designs, 1); equal(Store.importAll(copy(file)).designs, 0);
    equal(Store.getDesign("d1").objects.length, 1);
    equal(Store.designs().map((d) => d.name).sort(), ["Jam", "Jam (from backup)"]);
  }));
  await test("restore refuses other files, damaged items and a full storage", () => withStorage((box) => {
    [null, [], {}, { app: "x", version: 1, designs: [], logos: [] }].forEach((d) => equal(Store.importAll(d).ok, false));
    real.save(sample()); const file = copy(Store.exportAll()), good = file.designs[0];
    const change = (fn) => { const d = copy(good); d.id = "bad"; fn(d); return d; };
    file.designs = [change((d) => { d.objects[0].w = "9"; }), change((d) => { d.objects[0].type = "constructor"; }),
      change((d) => { d.objects = null; }), change((d) => { d.assets = { a1: "https://example.com/x.png" }; }), null];
    file.logos = [{ name: "x", dataUrl: "https://example.com/x.png" }];
    equal(Store.importAll(file), { ok: true, designs: 0, logos: 0, skipped: 6 });
    const before = copy(box.data), full = copy(Store.exportAll()); full.designs[0].id = "d2"; box.limit = 10;
    equal(Store.importAll(full).ok, false); equal(box.data, before);
  }));
  await test("fonts come from this site, and load", async () => {
    const list = Objects.FONTS.map((f) => /^'(.+?)'/.exec(f.css)).filter(Boolean).map((m) => m[1]);
    for (const f of list) for (const w of [400, 700]) assert((await document.fonts.load(`${w} 20px '${f}'`, "Ağ")).length >= 2, f + " " + w);
    const outside = performance.getEntriesByType("resource").map((r) => r.name).filter((u) => !u.startsWith(location.origin) && !/^(data|blob):/.test(u));
    equal(outside, []);
  });
  await test("the name field can be emptied while typing", () => {
    const f = $("dzName"); f.focus(); f.value = ""; f.dispatchEvent(new Event("input"));
    if (document.activeElement === f) equal(f.value, "");
    f.dispatchEvent(new Event("blur")); equal(f.value, "Untitled label"); f.blur();
  });

  Shell.print = real.print; Shell.isConnected = real.isConnected; Store.saveDesign = real.save;
  window.confirm = real.confirm; window.prompt = real.prompt;
  Editor.newDoc();
  lines.push("", failed ? `${failed} FAILED` : `All ${lines.length} tests passed`);
  parent.document.getElementById("results").textContent = lines.join("\n");
})();
