/* batch.js — the Batch print window: many labels from one design, numbered by a counter or filled
 * from a table. Every label is checked before the first one is printed. */
const Batch = (function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const MAX = 2000;
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));

  let say = () => {};
  let source = "counter";    // or "table"
  let index = 0;             // the label shown in the preview
  let running = null;        // { stop } while printing
  let checking = null;       // { cancel } while the labels are checked

  const whole = (id) => { const v = $(id).value.trim(); return /^-?\d+$/.test(v) ? parseInt(v, 10) : NaN; };

  /* What the form describes: { count, copies, label(i) -> { name, vars }, columns }. Throws if incomplete. */
  function readJob() {
    const copies = whole("dzBatchCopies");
    if (!(copies >= 1 && copies <= 99)) throw new Error("Copies of each must be 1 to 99.");
    let job;
    if (source === "counter") {
      const start = whole("dzBatchStart"), end = whole("dzBatchEnd"), step = whole("dzBatchStep");
      if (Number.isNaN(start) || Number.isNaN(end)) throw new Error("Enter whole numbers.");
      if (end < start) throw new Error("The last number must not be smaller than the first.");
      if (!(step >= 1)) throw new Error("The step must be 1 or more.");
      job = { count: Math.floor((end - start) / step) + 1, columns: [], label: (i) => ({ name: "number " + (start + i * step), vars: { n: start + i * step } }) };
    } else {
      if (!$("dzBatchTable").value.trim()) throw new Error("Choose a CSV file or paste a table.");
      const table = Csv.parse($("dzBatchTable").value);
      const first = $("dzBatchFirst").value.trim() ? whole("dzBatchFirst") : 2;
      if (!(first >= 2)) throw new Error("The first row to print must be 2 or more (row 1 holds the column names).");
      const all = table.rows.map((r, i) => ({ name: "row " + r.line, line: r.line, vars: { n: i + 1, row: r.values } }));
      const rows = all.filter((r) => r.line >= first);
      if (!rows.length) throw new Error(`There are no rows from row ${first} on.`);
      job = { count: rows.length, columns: table.columns, label: (i) => rows[i] };
    }
    if (job.count > MAX) throw new Error(`That is ${job.count} labels. Print at most ${MAX} at a time.`);
    job.copies = copies;
    return job;
  }

  /* ---------- the window ---------- */
  function message(text, isError) {
    $("dzBatchMessage").textContent = text || "";
    $("dzBatchMessage").className = "dz-message" + (isError ? " error" : "");
  }

  function remarks(job) {
    const objects = Editor.objects(), used = Fill.names(objects);
    if (!objects.length) return "The label is empty.";
    if (!used.length) return "All labels will be the same: nothing on the label changes. Add " + (source === "counter" ? "{n}" : `{${job.columns[0]}}`) + " to a text, QR code or barcode.";
    const known = job.columns.map(Csv.fold).concat("n", "date");
    const missing = used.filter((name) => !known.includes(Csv.fold(name)));
    if (missing.length) return (source === "counter" ? "Only a table can fill in " : "The table has no column for ") + missing.map((m) => `{${m}}`).join(", ") + ".";
    return "";
  }

  function update() {
    if (checking) return;
    document.querySelectorAll("[data-batch-source]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.batchSource === source)));
    $("dzBatchCounter").hidden = source !== "counter";
    $("dzBatchTableBox").hidden = source !== "table";
    let job = null, error = "";
    try { job = readJob(); } catch (e) { error = e.message; }

    $("dzBatchColumns").textContent = job && job.columns.length ? "Use on the label: " + job.columns.map((c) => `{${c}}`).join("  ") : "";
    const canvas = $("dzBatchPreview");
    canvas.width = Geo.PAPER_W; canvas.height = Geo.PAPER_H;
    index = job ? Math.min(Math.max(index, 0), job.count - 1) : 0;
    $("dzBatchPrev").disabled = !job || index === 0;
    $("dzBatchNext").disabled = !job || index === job.count - 1;
    $("dzBatchPos").textContent = job ? `${index + 1} of ${job.count} (${job.label(index).name})` : "";

    let problem = null;
    const objects = job ? Fill.objects(Editor.objects(), job.label(index).vars) : Editor.objects();
    Render.renderPaper(canvas, objects, { sources: Editor.sources });
    if (job) problem = Fill.codeProblem(objects);

    const ready = Shell.isConnected() && !Shell.isBusy();
    $("dzBatchGo").disabled = !job || !ready;
    $("dzBatchGo").textContent = job ? `Print ${job.count * job.copies} label${job.count * job.copies === 1 ? "" : "s"}` : "Print";
    const remark = job ? remarks(job) : "";
    if (error) message(error, true);
    else if (problem) message(problem.text, true);
    else if (remark) message(remark, true);
    else message(ready ? "" : Shell.isBusy() ? "The printer is busy." : "Connect the printer to print. Your entries here are kept.");
  }

  function open() {
    index = 0;
    $("dzBatch").showModal();
    update();
  }

  async function loadFile(file) {
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error("The file is larger than 5 MB.");
      $("dzBatchTable").value = Csv.decode(await file.arrayBuffer());
      $("dzBatchFirst").value = "";
      index = 0; update();
    } catch (e) { message(e.message, true); }
  }

  /* ---------- checking and printing ---------- */
  // The first label with an unusable code: its index, or -1. Pauses now and then so the page stays usable.
  async function findProblem(job, objects, token) {
    for (let i = 0; i < job.count; i++) {
      if (Fill.codeProblem(Fill.objects(objects, job.label(i).vars))) return i;
      if (i % 25 === 24) { message(`Checking ${i + 1} of ${job.count}…`); await pause(0); if (token.cancel) return -1; }
    }
    return -1;
  }

  async function go() {
    if (checking || running) return;
    let job;
    try { job = readJob(); } catch (e) { message(e.message, true); return; }
    const design = { objects: JSON.parse(JSON.stringify(Editor.objects())), orientation: Geo.getOrientation() };
    const token = checking = { cancel: false };
    $("dzBatchGo").disabled = true;
    const bad = await findProblem(job, design.objects, token);
    checking = null;
    if (token.cancel) return;
    if (bad >= 0) {
      index = bad; update();
      message(`Nothing was printed. Problem in ${job.label(bad).name}: ${$("dzBatchMessage").textContent}`, true);
      return;
    }
    if (!Shell.isConnected()) { update(); return; }
    $("dzBatch").close();
    run(job, design);
  }

  // Draws from the design as it was when printing started, so editing meanwhile changes nothing.
  function draw(design, vars) {
    const now = Geo.getOrientation();
    Geo.setOrientation(design.orientation);
    try { return Render.renderBitmap(Fill.objects(design.objects, vars), { sources: Editor.sources }); }
    finally { Geo.setOrientation(now); }
  }

  function printOne(canvas, copies) {
    return new Promise((resolve, reject) => {
      Shell.print(canvas, {
        copies,
        density: parseInt($("dzDensity").value, 10) || 3,
        onMessage: (msg, err) => { if (err) reject(new Error(msg)); },
        doneText: "",
      }).then(resolve, reject);
    });
  }

  async function run(job, design) {
    const btn = $("dzBatchPrint"), original = btn.textContent;
    const token = running = { stop: false };
    const total = job.count * job.copies;
    let i = 0;
    btn.textContent = "Stop batch";
    try {
      for (; i < job.count; i++) {
        while (Shell.isBusy() && !token.stop) await pause(200);   // a single print was started in between
        if (token.stop) break;
        say(`Printing ${job.label(i).name} (${i + 1} of ${job.count})…`);
        await printOne(draw(design, job.label(i).vars), job.copies);
        if (i < job.count - 1) await pause(300);
      }
      say(i < job.count ? `Stopped. Printed ${i * job.copies} of ${total} labels. Next: ${job.label(i).name}.` : `Done. Printed ${total} labels.`);
    } catch (e) {
      say(`${e.message} Printed ${i * job.copies} of ${total} labels before ${job.label(i).name}.`, true);
    } finally {
      running = null;
      btn.textContent = original;
    }
  }

  function init(showMessage) {
    say = showMessage;
    $("dzBatchPrint").addEventListener("click", () => {
      if (running) { running.stop = true; say("Stopping after the current label…"); } else open();
    });
    document.querySelectorAll("[data-batch-source]").forEach((b) => b.addEventListener("click", () => { source = b.dataset.batchSource; index = 0; update(); }));
    ["dzBatchStart", "dzBatchEnd", "dzBatchStep", "dzBatchCopies", "dzBatchTable", "dzBatchFirst"].forEach((id) => $(id).addEventListener("input", update));
    $("dzBatchPrev").addEventListener("click", () => { index--; update(); });
    $("dzBatchNext").addEventListener("click", () => { index++; update(); });
    $("dzBatchChoose").addEventListener("click", () => $("dzBatchFile").click());
    $("dzBatchFile").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) loadFile(f); e.target.value = ""; });
    $("dzBatchGo").addEventListener("click", go);
    $("dzBatchClose").addEventListener("click", () => $("dzBatch").close());
    // The event arrives late: by then the window may be open again with a new job, which must go on.
    $("dzBatch").addEventListener("close", () => { if (checking && !$("dzBatch").open) checking.cancel = true; });
    Shell.onState(() => { if ($("dzBatch").open) update(); });
  }

  return { init };
})();
