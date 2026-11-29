/* basic.js — Basic Mode: plain text label. Rendering is in label.js, the printer
 * bar and printing are in shell.js. Nothing in here depends on Designer Mode. */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const el = {
    text: $("text"), size: $("size"), bold: $("bold"),
    copies: $("copies"), density: $("density"),
    preview: $("preview"), guide: $("guide"), warning: $("warning"), message: $("message"),
    print: $("btnPrint"), test: $("btnTest"),
    alignButtons: Array.from(document.querySelectorAll("[data-align]")),
  };

  let align = "center";

  function setMessage(text, isError) {
    el.message.textContent = text || "";
    el.message.className = isError ? "error" : "";
  }

  function clampInt(value, min, max, fallback) {
    const n = parseInt(value, 10);
    if (Number.isNaN(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function currentOptions() {
    return {
      text: el.text.value,
      sizePt: clampInt(el.size.value, 5, 120, 16),
      bold: el.bold.checked,
      align,
    };
  }

  function updateButtons() {
    const ready = Shell.isConnected() && !Shell.isBusy();
    el.print.disabled = !ready;
    el.test.disabled = !ready;
  }

  /* ---------- preview ---------- */

  function placeGuide() {
    const px = Label.PADDING;
    el.guide.style.left = (px / Label.WIDTH * 100) + "%";
    el.guide.style.right = (px / Label.WIDTH * 100) + "%";
    el.guide.style.top = (px / Label.HEIGHT * 100) + "%";
    el.guide.style.bottom = (px / Label.HEIGHT * 100) + "%";
  }

  function updatePreview() {
    const opts = currentOptions();
    const result = Label.renderText(el.preview, opts);
    const warnings = [];
    if (result.overflow) warnings.push("Text is too tall for the label. Reduce the font size or remove lines.");
    if (!opts.text.trim()) warnings.push("There is no text to print.");
    if (opts.sizePt < 7) warnings.push("Text this small may be hard to read when printed.");
    el.warning.textContent = warnings.join(" ");
  }

  /* ---------- printing ---------- */

  function runPrint(canvas, copies, doneText) {
    Shell.print(canvas, {
      copies,
      density: clampInt(el.density.value, 1, 5, 3),
      onMessage: setMessage,
      doneText,
    });
  }

  function onPrint() {
    const opts = currentOptions();
    if (!opts.text.trim()) { setMessage("There is no text to print.", true); return; }
    const copies = clampInt(el.copies.value, 1, 99, 1);
    el.copies.value = copies;
    const canvas = Label.newCanvas();
    Label.renderText(canvas, opts);
    runPrint(canvas, copies, copies === 1 ? "Printed 1 label." : `Printed ${copies} labels.`);
  }

  function onTest() {
    const canvas = Label.newCanvas();
    Label.renderTest(canvas);
    runPrint(canvas, 1, "Test label sent.");
  }

  /* ---------- wiring ---------- */

  ["input", "change"].forEach((evt) => {
    el.text.addEventListener(evt, updatePreview);
    el.size.addEventListener(evt, updatePreview);
    el.bold.addEventListener(evt, updatePreview);
  });

  el.alignButtons.forEach((b) => b.addEventListener("click", () => {
    align = b.dataset.align;
    el.alignButtons.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    updatePreview();
  }));

  el.print.addEventListener("click", onPrint);
  el.test.addEventListener("click", onTest);

  Shell.setSink("basic", setMessage);
  Shell.onState(updateButtons);

  placeGuide();
  updatePreview();
  updateButtons();
})();
