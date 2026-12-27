/* tests.js — runs inside the app page (see index.html here). Nothing is printed, and nothing is
 * left in the saved designs: Shell.print and Store.saveDesign are replaced while testing, and the
 * backup tests use a stand-in for the browser's storage. */
(async () => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  Lang.set("en");                    // the tests compare English texts; not remembered
  const lines = [];
  let failed = 0;
  const copy = (o) => JSON.parse(JSON.stringify(o));
  const bitmap = () => Render.renderBitmap(Editor.objects(), { sources: Editor.sources });
  const paper = () => Editor.renderPaper(ImageProc.newCanvas(Geo.PAPER_W, Geo.PAPER_H));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  function assert(ok, detail) { if (!ok) throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail)); }
  function equal(a, b) { assert(JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); }
  async function test(name, fn) {
    if ($("dzBatch").open) $("dzBatch").close();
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

  const real = { print: Shell.print, isConnected: Shell.isConnected, save: Store.saveDesign, confirm: window.confirm };
  Shell.isConnected = () => true;

  await test("landscape → portrait → landscape restores the design", () => {
    ["text", "qr", "barcode", "icon", "shape", "line", "border"].forEach((t) => Editor.add(Objects.create(t)));
    const before = copy(Editor.objects());
    Editor.setOrientation("portrait"); Editor.setOrientation("landscape");
    equal(Editor.objects(), before);
  });
  await test("pictures, icons and symbols are mirrored exactly as seen, also when turned", () => {
    const pic = ImageProc.newCanvas(40, 30), g = pic.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, 40, 30); g.fillStyle = "#000"; g.fillRect(0, 0, 25, 8); g.fillRect(0, 0, 7, 30);      // an F-like corner
    Editor.assets.mirror = pic.toDataURL(); Editor.sources.mirror = pic;
    const kinds = [["image", { assetId: "mirror", w: 80, h: 60, mode: "threshold" }], ["icon", { iconPaths: ["M4 4H18M4 4V20"], strokeWidth: 3, w: 64, h: 64 }], ["shape", { shape: "arrow", w: 80, h: 50 }]];
    const click = (label) => [...document.querySelectorAll("#dzProps button")].find((b) => b.textContent === label).click();
    // The dots of the label around the object's centre, mirrored if asked.
    const dots = (o, how) => {
      const b = Objects.box(o), cx = b.x + b.w / 2, cy = b.y + b.h / 2, d = paper().getContext("2d").getImageData(0, 0, Geo.PAPER_W, Geo.PAPER_H).data, out = [];
      for (let y = cy - 55; y < cy + 55; y++) for (let x = cx - 55; x < cx + 55; x++) {
        const px = how === "h" ? 2 * cx - 1 - x : x, py = how === "v" ? 2 * cy - 1 - y : y;
        out.push(d[(py * Geo.PAPER_W + px) * 4] ? 0 : 1);
      }
      return out;
    };
    const differ = (a, b) => a.reduce((n, v, i) => n + (v !== b[i] ? 1 : 0), 0);
    for (const [type, props] of kinds) for (const rotation of [0, 90, 30]) for (const [how, label] of [["h", "Mirror left ↔ right"], ["v", "Mirror top ↕ bottom"]]) {
      Editor.newDoc();
      const o = Editor.add(Objects.create(type, Object.assign({ rotation }, props)));
      const wanted = dots(o, how), before = dots(o), start = bitmap().toDataURL(), ink = before.reduce((a, b) => a + b, 0);
      click(label);
      const off = differ(dots(o), wanted), moved = differ(before, wanted);
      assert(ink > 100 && off <= ink * (rotation % 90 ? 0.06 : 0.02), { type, rotation, how, off, ink });
      if (type !== "shape" || rotation % 180 || how === "h") assert(moved > ink * 0.1 || (type === "shape" && how === "h" && rotation === 90), { type, rotation, how, moved, ink });
      click(label); equal(bitmap().toDataURL() === start, true); Editor.undo(); assert(Editor.get(o.id)[how === "h" ? "flipH" : "flipV"], "undo");
    }
    delete Editor.assets.mirror; delete Editor.sources.mirror;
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
          if (Objects.isCode(o)) assert(onLabel(next), { h, d, next });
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
    const box = () => /MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(new TextDecoder("latin1").decode(Exporters.pdfBytes(paper()))).slice(1);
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

  const type = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event("input")); };
  const from = (source) => document.querySelector(`[data-batch-source=${source}]`).click();
  const openBatch = () => { if (!$("dzBatch").open) $("dzBatchPrint").click(); };
  const note = () => $("dzBatchMessage").textContent;
  const batch = (start, end, step) => {
    openBatch(); from("counter"); type("dzBatchStart", start); type("dzBatchEnd", end); type("dzBatchStep", step); $("dzBatchGo").click();
  };
  const table = (text) => { openBatch(); from("table"); type("dzBatchFirst", ""); type("dzBatchTable", text); };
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

  await test("CSV: separators, quotes, encodings and Turkish names", () => {
    const rows = (t) => Csv.parse(t).rows.map((r) => [r.line, ...r.values.values()]);
    equal(rows("Ad;Fiyat\r\nÇilek;1,50\r\n;\r\nVişne;2\r\n"), [[2, "Çilek", "1,50"], [4, "Vişne", "2"]]);
    equal(rows('a,b\n"x, ""y""\nz",2'), [[2, 'x, "y"\nz', "2"]]);
    equal(rows("a\tb\n1\t2"), [[2, "1", "2"]]);
    equal(rows("Fiyat\n1,50"), [[2, "1,50"]]);
    equal(rows("\uFEFFsep=;\na;b\n1"), [[2, "1", ""]]);
    for (const bad of ["", "a;b", "a;A\n1;2", "a,b\n1,2,3", 'a;b\n"1;2']) { let e = null; try { Csv.parse(bad); } catch (x) { e = x; } assert(e, "accepted " + JSON.stringify(bad)); }
    equal([Csv.fold("FİYAT"), Csv.fold("ID"), Csv.fold(" Adı ")], [Csv.fold("fiyat"), Csv.fold("id"), Csv.fold("adi")]);
    const bytes = (...b) => Uint8Array.from(b).buffer;
    equal([Csv.decode(bytes(0xFE, 0xFD, 0xF0)), Csv.decode(new TextEncoder().encode("şığ").buffer)], ["şığ", "şığ"]);
    let zip = null; try { Csv.decode(bytes(0x50, 0x4B, 3, 4)); } catch (e) { zip = e.message; } assert(/Excel/.test(zip), "xlsx accepted");
  });
  await test("table: one label per row, values fill text, QR and barcode", async () => {
    const sent = []; Shell.print = (c, o) => { sent.push([c.toDataURL(), o.copies]); return Promise.resolve(); };
    const t = Editor.add(Objects.create("text", { text: "{AD} {fiyat} TL" })), q = Editor.add(Objects.create("qr", { content: "{kod}" }));
    const b = Editor.add(Objects.create("barcode", { format: "EAN13", content: "{Kod}" }));
    const before = copy(Editor.objects());
    table("Ad;Fiyat;Kod\nÇilek;45;5901234123457\nKaya {n};50;590123412345"); type("dzBatchCopies", "2");
    equal(note(), ""); equal($("dzBatchGo").textContent, "Print 4 labels");
    $("dzBatchNext").click(); equal($("dzBatchPos").textContent, "2 of 2 (row 3)");
    $("dzBatchGo").click(); await wait(700); type("dzBatchCopies", "1");
    equal(sent.map((s) => s[1]), [2, 2]); equal(Editor.objects(), before);
    [[t.id, "Kaya {n} 50 TL"], [q.id, "590123412345"], [b.id, "590123412345"]].forEach(([id, v]) => {
      const o = Editor.get(id); o[o.type === "text" ? "text" : "content"] = v; Objects.constrain(o);
    });
    assert(bitmap().toDataURL() === sent[1][0], "row 3 differs from the same label made by hand");
  });
  await test("table: one bad row stops everything and is shown", async () => {
    let n = 0; Shell.print = () => { n++; return Promise.resolve(); };
    Editor.add(Objects.create("barcode", { format: "EAN13", content: "{Kod}" }));
    table("Kod\n5901234123457\n5901234123450\n590123412345"); $("dzBatchGo").click(); await wait(50);
    equal(n, 0); assert($("dzBatch").open && /row 3.*check digit/.test(note()), note()); equal($("dzBatchPos").textContent, "2 of 3 (row 3)");
    type("dzBatchFirst", "4"); $("dzBatchGo").click(); await wait(50); equal(n, 1);
  });
  await test("batch window points out missing columns and labels that are all the same", () => {
    const o = Editor.add(Objects.create("text", { text: "{Fiat}" }));
    table("Ad;Fiyat\nx;1"); assert(/no column for \{Fiat\}/.test(note()), note());
    Editor.update(o.id, { text: "x" }, "now"); type("dzBatchTable", "Ad\nx"); assert(/same/.test(note()), note());
    type("dzBatchTable", "Ad"); assert($("dzBatchGo").disabled, "can print without rows");
  });
  await test("editing the label during a batch does not change it", async () => {
    const sent = []; Shell.print = (c) => { sent.push(c.toDataURL()); return Promise.resolve(); };
    const o = Editor.add(Objects.create("text", { text: "same" })); batch("1", "2", "1"); await wait(50);
    Editor.update(o.id, { text: "other" }, "now"); Editor.setOrientation("portrait"); await wait(700);
    equal(sent.length, 2); assert(sent[0] === sent[1], "second label changed"); equal(Geo.getOrientation(), "portrait");
  });
  await test("a stopped or failed batch says where to continue", async () => {
    let n = 0; Shell.print = (c, o) => { if (++n === 3) o.onMessage("Paper out.", true); return Promise.resolve(); };
    Editor.add(Objects.create("text", { text: "{Ad}" })); table("Ad\na\nb\nc\nd"); $("dzBatchGo").click(); await wait(1000);
    equal(n, 3); equal($("dzMessage").textContent, "Paper out. Printed 2 of 4 labels before row 4.");
  });
  await test("Print asks before printing column names as they are", () => {
    let n = 0, asked = 0; Shell.print = () => { n++; return Promise.resolve(); }; window.confirm = () => { asked++; return false; };
    const o = Editor.add(Objects.create("text", { text: "{Fiyat}" })); printClick(); equal([n, asked], [0, 1]);
    Editor.update(o.id, { text: '{"a":1} {date} {date:YYYY}' }, "now"); printClick(); equal([n, asked], [1, 1]);
  });
  await test("product codes: a given check digit is verified", () => {
    const ok = (f, c) => Barcode.validate(f, c).ok;
    equal([ok("EAN13", "5901234123457"), ok("EAN13", "5901234123450"), ok("EAN8", "96385074"), ok("EAN8", "96385070"), ok("UPC", "036000291452"), ok("UPC", "036000291450")], [true, false, true, false, true, false]);
    const px = (f, c) => Barcode.render(f, c, 384, 72, true).canvas.toDataURL();
    assert(px("EAN13", "590123412345") === px("EAN13", "5901234123457") && px("EAN8", "9638507") === px("EAN8", "96385074") && px("UPC", "03600029145") === px("UPC", "036000291452"), "bars differ");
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
    equal(Store.designs().find((d) => d.id === "d1").objects.length, 1);
    equal(Store.designs().map((d) => d.name).sort(), ["Jam", "Jam (from backup)"]);
  }));
  await test("a saved design can be renamed from the list", () => withStorage(() => {
    const realPrompt = window.prompt, first = () => Store.designs()[0];
    const rename = (answer) => {
      window.prompt = () => answer; Designer.onShow();
      [...document.querySelectorAll("#dzDesignList button")].find((b) => b.textContent === "Rename").click();
    };
    try {
      real.save(sample()); const before = first();
      Editor.newDoc(); rename("Honey");                    // another label is open: it keeps its name
      equal(first(), Object.assign({}, before, { name: "Honey" })); equal(Editor.state.designName, "Untitled label");
      equal($("dzDesignList").querySelector("span").textContent, "Honey");
      Editor.loadDoc(first()); rename("  Tea  ");
      equal([first().name, Editor.state.designName, $("dzName").value, Editor.hasUnsavedChanges()], ["Tea", "Tea", "Tea", false]);
      Editor.add(Objects.create("text")); rename("x".repeat(80));
      equal([first().name.length, Editor.hasUnsavedChanges(), first().objects.length], [60, true, before.objects.length]);
      [null, "", "   "].forEach((a) => { rename(a); equal(first().name.length, 60); });
    } finally { window.prompt = realPrompt; }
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

  // Pointer input on the label, in dots. Pointer capture needs a real pointer, so it is switched off.
  $("dzOverlay").setPointerCapture = () => {};
  const pointer = (kind, x, y, keys) => {
    const r = $("dzOverlay").getBoundingClientRect();
    $("dzOverlay").dispatchEvent(new PointerEvent("pointer" + kind, Object.assign({ clientX: r.left + x / Geo.PAPER_W * r.width, clientY: r.top + y / Geo.PAPER_H * r.height, button: 0, bubbles: true, cancelable: true }, keys)));
  };
  const drag = (x1, y1, x2, y2, keys) => { pointer("down", x1, y1, keys); pointer("move", x2, y2, keys); pointer("up", x2, y2, keys); };
  const click = (x, y, keys) => { pointer("down", x, y, keys); pointer("up", x, y, keys); };
  const key = (k, extra) => document.body.dispatchEvent(new KeyboardEvent("keydown", Object.assign({ key: k, bubbles: true, cancelable: true }, extra)));
  const at = (x, y, w = 40, h = 40) => { const o = Object.assign(Objects.create("shape", { shape: "square", w, h, lockAspect: false }), { x, y }); return Editor.add(Objects.constrain(o)).id; };
  const pos = (...ids) => ids.map((id) => [Editor.get(id).x, Editor.get(id).y]);
  const picked = () => Editor.state.selection.slice().sort();
  const clip = (kind, data) => {
    const e = new ClipboardEvent(kind, { clipboardData: data || new DataTransfer(), bubbles: true, cancelable: true });
    (document.activeElement || document.body).dispatchEvent(e); return e;
  };

  await test("selecting: click, Shift-click, frame, keys and layers", () => {
    const a = at(40, 40), b = at(120, 40), c = at(300, 160); Editor.add(Objects.create("border"));
    click(200, 200); equal(picked(), []);
    click(60, 60); equal(picked(), [a]);
    click(140, 60, { shiftKey: true }); equal(picked(), [a, b].sort());
    equal([$("dzAlign").hidden, document.querySelectorAll(".dz-sel:not([hidden])").length, document.querySelectorAll(".dz-handle").length], [false, 2, 0]);
    click(140, 60, { shiftKey: true }); equal(picked(), [a]);
    drag(20, 20, 130, 100); equal(picked(), [a, b].sort());
    drag(280, 220, 330, 190, { shiftKey: true }); equal(picked(), [a, b, c].sort());
    equal(document.querySelectorAll(".dz-frame").length, 0);
    click(60, 60); equal(picked(), [a]);
    key("a", { metaKey: true }); equal(picked().length, 4); key("Escape"); equal(picked(), []);
    const layers = document.querySelectorAll("#dzLayers button");
    layers[1].click(); layers[2].dispatchEvent(new MouseEvent("click", { shiftKey: true, bubbles: true })); equal(picked(), [b, c].sort());
  });
  await test("a group moves together, keeps its distances at the edge, and undoes in one step", () => {
    const a = at(40, 40), b = at(120, 60); at(300, 180); Editor.selectMany([a, b]); $("dzSnap").checked = false;
    drag(60, 60, 90, 80); equal(pos(a, b), [[70, 60], [150, 80]]);
    drag(90, 80, -200, -200); equal(pos(a, b), [[-120, -60], [-40, -40]]);
    key("ArrowRight", { shiftKey: true }); equal(pos(a, b), [[-112, -60], [-32, -40]]);
    key("ArrowUp"); equal(pos(a, b), [[-112, -60], [-32, -40]]);
    Editor.undo(); Editor.undo(); equal(pos(a, b), [[70, 60], [150, 80]]); equal(picked(), [a, b].sort());
    $("dzSnap").checked = true; drag(90, 80, 30, 80); equal(pos(a, b), [[10 - 2, 60], [88, 80]]);
  });
  await test("anything can be dragged over the edge, prints what is left, and comes back", () => {
    const ink = () => { const c = bitmap(), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0, last = 0; for (let i = 0; i < d.length; i += 4) if (!d[i]) { n++; last = Math.max(last, (i / 4) % c.width); } return [n, last]; };
    for (const turn of ["landscape", "portrait"]) for (const [type, props] of [["shape", {}], ["text", { text: "Reçel", w: 100 }], ["icon", { iconPaths: ["M4 4H20V20H4Z"] }], ["line", { length: 80 }], ["border", { w: 90, h: 60, x: 100, y: 90 }], ["qr", { moduleSize: 2, content: "x" }], ["barcode", { content: "12", w: 100, h: 50 }], ["shape", { rotation: 30 }]]) {
      Editor.newDoc(); Editor.setOrientation(turn);
      const o = Editor.add(Objects.create(type, props)), b0 = Objects.rotatedAABB(o), where = pos(o.id), [cx, cy] = [b0.x + (type === "border" ? 1 : b0.w / 2), b0.y + b0.h / 2];
      for (const [dx, dy] of [[900, 0], [-900, 0], [0, 900], [0, -900], [900, 900]]) {
        drag(cx, cy, cx + dx, cy + dy, { altKey: true }); const b = Objects.rotatedAABB(Editor.get(o.id));
        assert(Objects.isOutside(Editor.get(o.id)) && b.x >= -b.w - 1 && b.x <= Geo.PAPER_W + 1 && b.y >= -b.h - 1 && b.y <= Geo.PAPER_H + 1, { turn, type, dx, dy, b });
        equal(ink()[0], 0); assert(/outside the label/.test($("dzLayers").textContent));
        Editor.undo(); equal(pos(o.id), where);
      }
    }
    Editor.newDoc(); const h = Editor.add(Objects.create("shape", { w: 100, h: 100 })), whole = ink()[0];
    drag(200, 120, 392, 120, { altKey: true }); equal(Editor.get(h.id).x, 342);
    const [half, last] = ink(); assert(Math.abs(half / whole - 0.5) < 0.03 && last === 383, { half, whole, last });
    const doc = Editor.serialize(); assert(Store.validContent(doc.objects, doc.assets)); Editor.setOrientation("portrait"); Editor.setOrientation("landscape"); equal(pos(h.id), [[342, 70]]);
    drag(370, 120, 178, 120, { altKey: true }); equal(pos(h.id), [[150, 70]]); equal(ink()[0], whole);
  });
  await test("objects can be larger than the label; only dragging takes them over the edge", () => {
    const handle = (n, dx, dy, keys) => { const e = document.querySelector(`.dz-handle[data-handle=${n}]`), r = e.getBoundingClientRect(), s = $("dzOverlay").getBoundingClientRect(), k = s.width / Geo.PAPER_W, x = r.left + r.width / 2, y = r.top + r.height / 2;
      const go = (t, kind, X, Y) => t.dispatchEvent(new PointerEvent(kind, Object.assign({ clientX: X, clientY: Y, button: 0, bubbles: true, cancelable: true }, keys)));
      go(e, "pointerdown", x, y); go($("dzOverlay"), "pointermove", x + dx * k, y + dy * k); go($("dzOverlay"), "pointerup", x + dx * k, y + dy * k); };
    const box = (o) => { const b = Objects.box(Editor.get(o.id)); return [b.x, b.y, b.w, b.h]; };
    const o = Editor.add(Objects.create("shape", { shape: "square", w: 40, h: 40, lockAspect: false }));      // at 180, 100
    handle("e", 170, 0); equal(box(o), [180, 100, 212, 40]);                        // catches on the edge
    handle("e", 100, 0); equal(box(o), [180, 100, 312, 40]);
    handle("w", -30, 0); equal(box(o), [150, 100, 342, 40]);                        // the far side stays outside
    handle("w", -5000, 0); equal(box(o), [492 - 800, 100, 800, 40]);
    const t = Editor.add(Objects.create("text", { text: "a", w: 100 })); Editor.update(t.id, { y: 180 }, "now");
    const bottom = () => { const b = Objects.box(Editor.get(t.id)); return b.y + b.h; }; assert(bottom() <= 232, bottom());
    Editor.update(t.id, { text: "a\nb\nc" }, "now"); equal(bottom(), 232);           // longer text moves up, as before
    Editor.update(t.id, { y: 210 }, "now"); assert(bottom() > 232); Editor.update(t.id, { bold: true }, "now"); equal(Editor.get(t.id).y, 210);
    Editor.update(t.id, { text: "{n}", y: 180 }, "now"); const f = Fill.objects([Editor.get(t.id)], { n: "1\n2\n3" })[0]; assert(onLabel(f), f);
  });
  await test("a code over the edge is not printed, and the panel says so", () => {
    for (const type of ["qr", "barcode"]) {
      Editor.newDoc(); const o = Editor.add(Objects.create(type, { content: "12", w: 120 })), note = () => [...document.querySelectorAll("#dzProps .dz-note")].map((n) => n.textContent).join();
      assert(!Fill.codeProblem(Editor.objects()) && !/outside/.test(note()));
      const b = Objects.box(o); drag(200, b.y + 5, 390, b.y + 5, { altKey: true });
      assert(/outside the printable area/.test(Fill.codeProblem(Editor.objects()).text)); assert(/outside/.test(note()), note());
    }
  });
  await test("copies of something over the edge stay beside it", () => {
    const o = Editor.add(Objects.create("shape")); Editor.update(o.id, { x: 370, y: 90 }, "now");
    const [c] = Editor.duplicateSelection(); equal([c.x, c.y], [380, 100]);
    const data = new DataTransfer(); clip("copy", data); Editor.newDoc(); Editor.setOrientation("portrait"); clip("paste", data); assert(onLabel(Editor.objects()[0]), Editor.objects()[0]);
    Editor.newDoc(); Editor.add(Objects.create("text", { w: 380 })); clip("copy", data); Editor.newDoc(); Editor.setOrientation("portrait"); clip("paste", data);
    equal(Editor.objects()[0].w, 224); assert(onLabel(Editor.objects()[0]));
  });
  await test("align, centre, order, duplicate and delete work on the group", () => {
    const a = at(40, 40, 40, 40), b = at(120, 60, 60, 20), c = at(300, 160), order = () => Editor.objects().map((o) => o.id);
    const press = (attr, v) => document.querySelector(`[data-${attr}="${v}"]`).click();
    Editor.selectMany([a, b]);
    press("align-objects", "right"); equal(pos(a, b), [[140, 40], [120, 60]]);
    press("align-objects", "middle"); equal(pos(a, b), [[140, 40], [120, 50]]);
    press("align-objects", "left"); press("align-objects", "bottom"); equal(pos(a, b), [[120, 40], [120, 60]]);
    press("arrange", "centerH"); equal(pos(a, b), [[170, 40], [170, 60]]);
    press("arrange", "forward"); equal(order(), [c, a, b]); press("arrange", "forward"); equal(order(), [c, a, b]);
    press("arrange", "backward"); equal(order(), [a, b, c]); press("arrange", "front"); equal(order(), [c, a, b]); press("arrange", "back"); equal(order(), [a, b, c]);
    press("arrange", "duplicate"); equal(Editor.objects().length, 5); equal(pos(...Editor.state.selection), [[180, 50], [180, 70]]);
    key("Delete"); equal(order(), [a, b, c]); key("d", { metaKey: true }); equal(order(), [a, b, c]);
  });
  await test("copy, cut and paste, also into another design", () => {
    const a = at(40, 40), t = Editor.add(Objects.create("text", { text: "Çilek" })); Editor.add(Objects.create("image", { assetId: "p1" })); Editor.assets.p1 = PNG;
    const image = Editor.selected().id, data = new DataTransfer(); Editor.selectMany([a, t.id, image]);
    const before = pos(a, t.id, image); assert(clip("copy", data).defaultPrevented, "not copied"); equal(data.getData("text/plain"), "Çilek");
    clip("paste", data); equal(Editor.objects().length, 6); equal(pos(...Editor.state.selection), before.map(([x, y]) => [x + 10, y + 10]));
    clip("paste", data); equal(pos(...Editor.state.selection), before.map(([x, y]) => [x + 20, y + 20]));
    equal(new Set(Editor.objects().map((o) => o.id)).size, 9); Editor.undo(); equal(Editor.objects().length, 6);
    Editor.selectMany([a, t.id]); const cut = new DataTransfer(); clip("cut", cut); equal([Editor.get(a), Editor.get(t.id)], [null, null]);
    Editor.newDoc(); Editor.assets.p1 = PNG + "AAAA"; clip("paste", data); equal(pos(...Editor.state.selection), before);
    const o = Editor.objects().find((x) => x.type === "image"); assert(o.assetId !== "p1", "picture was mixed up"); equal(Editor.assets[o.assetId], PNG); equal(Editor.assets.p1, PNG + "AAAA");
    Editor.newDoc(); Editor.setOrientation("portrait"); clip("paste", data); Editor.objects().forEach((x) => assert(onLabel(x), x));
  });
  await test("pasting text from elsewhere, and refusing bad data", () => {
    const give = (type, v) => { const d = new DataTransfer(); d.setData(type, v); return d; };
    clip("paste", give("text/plain", "Vişne\r\nReçeli")); equal(Editor.selected().text, "Vişne\nReçeli");
    const own = "application/x-label-printer";
    ["{", "null", '{"objects":[{"type":"text"}]}', '{"objects":[],"assets":{}}', '{"objects":[{"type":"image","id":"a","assetId":"q","x":9,"y":9,"w":9,"h":9}],"assets":{"q":"https://example.com/a.png"}}'].forEach((v) => clip("paste", give(own, v)));
    clip("paste", give("text/plain", "x".repeat(5000))); clip("paste"); equal(Editor.objects().length, 1);
  });
  await test("fields keep their own keys; clicking the label takes them back", () => {
    const o = Editor.add(Objects.create("text", { text: "abc" })), field = document.querySelector("#dzProps textarea"), d = new DataTransfer();
    field.focus();
    if (document.activeElement !== field) return;            // the page is in the background
    assert(!clip("copy", d).defaultPrevented && !clip("paste", d).defaultPrevented, "clipboard taken from the field");
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true })); assert(Editor.get(o.id), "object deleted while typing");
    click(200, 120); assert(document.activeElement !== field, "field still active");
    openBatch(); key("Delete"); assert(Editor.get(o.id), "object deleted behind the window");
  });

  /* A second copy of the app with its own pretend storage and Bluetooth printer. The real driver
   * runs against that printer, which only answers the question for its model. */
  async function freshApp(storage, language) {
    if (!language && !("labelprinter.lang" in storage)) storage["labelprinter.lang"] = "en";
    const html = await (await fetch("index.html")).text();
    const frame = document.createElement("iframe");
    frame.setPretend = (win) => {
      if (language) Object.defineProperty(win.navigator, "language", { value: language });
      win.Storage.prototype.getItem = (k) => (k in storage ? storage[k] : null);
      win.Storage.prototype.setItem = (k, v) => { storage[k] = v; };
      const char = new win.EventTarget();
      Object.assign(char, {
        properties: { write: true, writeWithoutResponse: true }, startNotifications: async () => char,
        writeValueWithoutResponse: async (b) => {
          const u = new Uint8Array(b.buffer || b, b.byteOffset || 0, b.byteLength);
          if (u[2] !== 0x40 || u[4] !== 0x08) return;
          char.value = new DataView(Uint8Array.from([0x55, 0x55, 0x48, 2, 0x10, 0x00, 0x48 ^ 2 ^ 0x10, 0xAA, 0xAA]).buffer);
          setTimeout(() => char.dispatchEvent(new win.Event("characteristicvaluechanged")), 0);
        },
      });
      const device = new win.EventTarget();
      const drop = () => { if (device.gatt.connected) { device.gatt.connected = false; device.dispatchEvent(new win.Event("gattserverdisconnected")); } };
      device.name = "B1-TEST";
      device.gatt = { connected: false, disconnect: drop, connect: async () => { device.gatt.connected = true; return { getPrimaryService: async () => ({ getCharacteristic: async () => char }) }; } };
      class Bluetooth { async requestDevice() { return device; } }
      Object.defineProperty(win.navigator, "bluetooth", { value: new Bluetooth() });
      win.pretend = { drop };
    };
    frame.srcdoc = html.replace("<head>", `<head><base href="${location.href.split("#")[0]}"><script>frameElement.setPretend(window)<\/script>`);
    const loaded = new Promise((r) => frame.addEventListener("load", r));
    document.body.appendChild(frame);
    await loaded;
    return { frame, $: (id) => frame.contentDocument.getElementById(id), drop: () => frame.contentWindow.pretend.drop() };
  }
  const until = async (fn) => { for (let i = 0; i < 300 && !fn(); i++) await wait(50); assert(fn(), "timed out"); };

  await test("Turkish: every text in the code and the page has a translation with the same blanks", async () => {
    const blanks = (s) => [...new Set(s.match(/%\d/g) || [])].sort().join();
    const bad = Object.entries(LANG_TR.texts).filter(([k, v]) => !v || blanks(k) !== blanks(v)).map(([k]) => k);
    equal(bad, []);
    const files = [...document.scripts].map((s) => s.getAttribute("src")).filter((s) => s && !/^(vendor|tests)\//.test(s));
    const used = new Set();
    for (const code of await Promise.all(files.map(async (f) => (await fetch(f)).text())))
      for (const m of code.matchAll(/\bT\(("(?:[^"\\]|\\.)*")/g)) used.add(JSON.parse(m[1]));
    assert(used.size > 150, "found only " + used.size);
    equal([...used].filter((k) => !(k in LANG_TR.texts)), []);
    const icons = Object.values(await (await fetch("vendor/icons.json")).json()).flatMap((c) => Object.keys(c));
    equal(icons.filter((n) => !LANG_TR.icons[n]), []);
  });
  await test("the guide has the same sections in both languages and names only real buttons", () => {
    const [en, tr] = [Guide.SECTIONS.en, Guide.SECTIONS.tr], named = (list) => list.map(([, , html]) => [...new Set(html.match(/\[\[.+?\]\]/g))].sort());
    equal(en.map((s) => s[0]), tr.map((s) => s[0])); equal(named(en), named(tr));
    equal(named(en).flat().map((x) => x.slice(2, -2)).filter((k) => !(k in LANG_TR.texts)), []);
  });
  await test("the guide opens in the current language and leaves the label alone", async () => {
    const o = Editor.add(Objects.create("text")), titles = () => [...document.querySelectorAll("#helpBody h3")].map((h) => h.textContent);
    const key = (k) => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
    try {
      $("btnGuide").click(); equal([$("help").open, location.hash], [true, "#guide"]); equal(titles(), Guide.SECTIONS.en.map((s) => s[1]));
      key("Delete"); equal(Editor.objects().length, 1);
      $("helpNav").lastChild.click(); assert($("helpBody").scrollTop > 200, "did not scroll");
      $("helpClose").click(); equal([$("help").open, location.hash, Editor.selected().id], [false, "#designer", o.id]);
      Lang.missing.clear(); Lang.set("tr"); location.hash = "#guide"; await until(() => $("help").open);
      equal($("modeDesigner").hidden, false); equal(titles(), Guide.SECTIONS.tr.map((s) => s[1]));
      assert(!/\[\[|\]\]/.test($("helpBody").textContent)); equal([...Lang.missing], []);
    } finally { $("helpClose").click(); Lang.set("en"); }
  });
  await test("Turkish: switching translates everything and loses nothing", async () => {
    const o = Editor.add(Objects.create("text", { text: "fi ffi Işık İĞÜŞ", font: "roboto" })); Editor.setOrientation("portrait");
    const drawn = bitmap().toDataURL(), before = copy(Editor.objects()), wasDirty = Editor.state.dirty;
    Lang.missing.clear(); Lang.set("tr");
    try {
      equal([document.documentElement.lang, $("dzSave").textContent, $("dzPrint").textContent, $("dzBatchPrint").textContent, $("dzName").value], ["tr", "Kaydet", "Yazdır", "Toplu baskı…", "Adsız etiket"]);
      equal([Editor.objects(), Editor.state.dirty, Editor.selected().id], [before, wasDirty, o.id]);
      for (const f of Objects.FONTS) { Editor.update(o.id, { font: f.id }, "now"); await document.fonts.load("20px " + f.css, "fiğ"); Objects.clearTextCache(); const a = bitmap().toDataURL(); Lang.set("en"); Objects.clearTextCache(); assert(a === bitmap().toDataURL(), "label depends on the language: " + f.id); Lang.set("tr"); }
      for (const t of ["text", "image", "shape", "border", "line", "qr", "barcode", "icon"]) Editor.add(Objects.create(t));
      Editor.selectAll(); $("dzNew").focus(); window.confirm = () => true;
      document.querySelectorAll("#dzTemplateList button").forEach((b) => b.click());
      $("dzAddIcon").click(); const search = document.querySelector(".dz-icon-search");
      if (search) {
        for (const [q, n] of [["KALP", "kalp"], ["heart", "kalp"], ["fincan yok", null], ["cicek yok", null]]) { search.value = q; search.dispatchEvent(new Event("input")); const c = document.querySelector(".dz-icon-cell span"); equal(c ? c.textContent : null, n); }
        Icons.closePicker();
      }
      openBatch(); from("table"); type("dzBatchTable", "Ad\nx"); from("counter"); batch("5", "1", "1"); $("dzBatch").close();
      equal(Fill.formatDate(new Date(2026, 11, 27), "DD MMM YYYY"), "27 Ara 2026");
      equal([...Lang.missing], []);
    } finally { Lang.set("en"); }
    equal([$("dzSave").textContent, $("dzPrint").textContent, $("dzSizeText").textContent], ["Save", "Print", "50 × 30 mm"]);
    assert(drawn.length > 100, "nothing drawn");
  });
  await test("the language follows the browser until one is chosen", async () => {
    const storage = {}; let app = await freshApp(storage, "tr-TR");
    equal([app.$("btnConnect").textContent, app.$("text").value, app.$("printerStatus").textContent, app.$("btnLang").textContent], ["Yazıcıya bağlan", "Etiket metni", "Yazıcı: bağlı değil", "English"]);
    app.$("btnConnect").click(); await until(() => !app.$("btnDisconnect").disabled);
    app.$("btnLang").click(); equal([app.$("printerStatus").textContent, app.$("btnConnect").textContent, app.$("text").value], ["Printer: connected (Niimbot B1, B1-TEST)", "Connect printer", "Label text"]);
    app.frame.remove(); app = await freshApp(storage, "tr-TR"); equal(app.$("btnConnect").textContent, "Connect printer"); app.frame.remove();
    app = await freshApp({}, "de-DE"); equal(app.$("btnConnect").textContent, "Connect printer"); app.frame.remove();
  });
  await test("Basic remembers the label, but not the copies", async () => {
    const storage = {}; let app = await freshApp(storage);
    const set = (id, v) => { app.$(id).value = v; app.$(id).dispatchEvent(new Event("input")); };
    equal(app.$("text").value, "Label text");
    set("text", "Çilek\nReçeli"); set("size", "22"); set("density", "4"); set("copies", "50"); app.$("bold").click();
    app.frame.contentDocument.querySelector("[data-align=left]").click();
    const drawn = app.$("preview").toDataURL(); app.frame.remove();
    app = await freshApp(storage);
    equal(["text", "size", "density", "copies"].map((id) => app.$(id).value), ["Çilek\nReçeli", "22", "4", "1"]);
    equal(app.$("bold").checked, true); assert(app.$("preview").toDataURL() === drawn, "preview differs"); app.frame.remove();
    for (const bad of ["{", "null", '{"text":5,"size":"x","align":"up","density":99}']) {
      app = await freshApp({ "labelprinter.basic.v1": bad }); equal([app.$("text").value, app.$("size").value], ["Label text", "16"]); app.frame.remove();
    }
  });
  await test("the printer bar notices when the printer disconnects, and can reconnect", async () => {
    const app = await freshApp({}), status = () => app.$("printerStatus").textContent;
    const state = () => ["btnConnect", "btnDisconnect", "btnPrint"].map((id) => !app.$(id).disabled);
    const connect = async () => { app.$("btnConnect").click(); await until(() => !app.$("btnDisconnect").disabled); };
    await connect(); equal(status(), "Printer: connected (Niimbot B1, B1-TEST)"); equal(state(), [false, true, true]);
    app.drop(); equal(status(), "Printer: not connected"); equal(state(), [true, false, false]);
    assert(/disconnected/.test(app.$("message").textContent), "no message");
    await connect(); equal(state(), [false, true, true]);
    app.$("btnDisconnect").click(); await until(() => !app.$("btnConnect").disabled);
    equal([status(), app.$("message").textContent], ["Printer: not connected", "Disconnected."]); app.frame.remove();
  });

  Shell.print = real.print; Shell.isConnected = real.isConnected; Store.saveDesign = real.save;
  window.confirm = real.confirm;
  Editor.newDoc();
  lines.push("", failed ? `${failed} FAILED` : `All ${lines.length} tests passed`);
  parent.document.getElementById("results").textContent = lines.join("\n");
})();
