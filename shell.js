/* shell.js — what Basic Mode and Designer Mode share:
 *   - the printer bar (connect / disconnect / status)
 *   - switching between the two modes
 *   - one print routine, so both modes go through exactly the same Printer.print()
 *
 * It knows nothing about labels or editing. Each mode registers a "message sink"
 * (a function that shows a line of text) and calls Shell.print() with a finished
 * 1-bit canvas of exactly 384 x 240 px.
 */
const Shell = (function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const el = {
    status: $("printerStatus"),
    connect: $("btnConnect"),
    disconnect: $("btnDisconnect"),
    tabs: Array.from(document.querySelectorAll("[data-mode]")),
    sections: { basic: $("modeBasic"), designer: $("modeDesigner") },
  };

  let busy = false;
  let mode = "basic";
  const sinks = {};          // mode -> function(text, isError)
  const pendingErrors = {};  // mode -> error string, buffered before sink is registered
  const subscribers = [];    // functions called when connection / busy state changes
  const inited = {};

  function message(text, isError) {
    if (sinks[mode]) { sinks[mode](text, isError); return; }
    if (isError && text) pendingErrors[mode] = text;  // shown as soon as the sink registers
  }
  function setSink(forMode, fn) {
    sinks[forMode] = fn;
    if (pendingErrors[forMode]) {
      fn(pendingErrors[forMode], true);
      delete pendingErrors[forMode];
    }
  }
  function onState(fn) { subscribers.push(fn); }
  function isBusy() { return busy; }
  function isConnected() { return Printer.isConnected(); }

  function notify() {
    el.connect.disabled = busy || Printer.isConnected() || !Niimbot.isSupported();
    el.disconnect.disabled = busy || !Printer.isConnected();
    subscribers.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
  }

  let statusText = () => T("not connected");      // a function, so it can be said again in another language
  function setStatus(text) { statusText = text || (() => T("not connected")); el.status.textContent = T("Printer: %1", statusText()); }

  async function onConnect() {
    busy = true; notify();
    message(T("Choose your printer in the Bluetooth window…"));
    try {
      const r = await Printer.connect();
      setStatus(() => (r.identified ? T("connected (Niimbot B1, %1)", r.name) : T("connected (%1, model not confirmed)", r.name)));
      message(T("Connected."));
    } catch (e) {
      setStatus();
      message(e.message, true);
    } finally {
      busy = false; notify();
    }
  }

  async function onDisconnect() {
    busy = true; notify();
    await Printer.disconnect();
    setStatus();
    message(T("Disconnected."));
    busy = false; notify();
  }

  // The printer switched off, fell asleep or went out of range. While printing, print() reports it.
  function onLost() {
    setStatus();
    if (!busy) message(T("The printer disconnected. It may have switched off. Click Connect printer to reconnect."), true);
    notify();
  }

  /* Print a finished 384 x 240 black/white canvas.
   * opts: { copies, density, onMessage(text, isError), doneText } */
  async function print(canvas, opts) {
    const say = opts.onMessage || message;
    if (busy) return;
    busy = true; notify();
    say(T("Preparing…"));
    try {
      await Printer.print(canvas, {
        copies: opts.copies,
        density: opts.density,
        onProgress: (s) => { if (s && s !== "ok") say(T("Printing: %1", s.replace(/[a-z][a-z ]*…/g, (x) => T(x)))); },
      });
      say(opts.doneText || T("Printed."));
    } catch (e) {
      say(e.message, true);
      if (!Printer.isConnected()) setStatus();
    } finally {
      busy = false; notify();
    }
  }

  /* ---------- modes ---------- */

  function setMode(next) {
    if (next !== "basic" && next !== "designer") next = "basic";
    mode = next;
    Object.keys(el.sections).forEach((k) => { el.sections[k].hidden = k !== mode; });
    el.tabs.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
    try { history.replaceState(null, "", mode === "designer" ? "#designer" : "#"); } catch (_) { /* ignore */ }
    if (!inited[mode]) {
      inited[mode] = true;
      // NOTE: use typeof, not window.Designer — 'const Designer' does not set window.Designer.
      const mod = mode === "designer" ? (typeof Designer !== "undefined" ? Designer : null) : null;
      if (mod && mod.init) {
        try { mod.init(); }
        catch (e) {
          console.error(e);
          message(T("Designer Mode failed to start: %1 Basic Mode is not affected.", e.message), true);
        }
      }
    }
    // Same fix for onShow
    if (mode === "designer" && typeof Designer !== "undefined" && Designer.onShow) Designer.onShow();
    notify();
  }

  Lang.onChange(() => {
    setStatus(statusText);
    if (!busy) Object.values(sinks).forEach((sink) => sink(""));       // do not leave a message in the old language
    notify();
  });
  setStatus();
  Printer.setOnLost(onLost);
  el.connect.addEventListener("click", onConnect);
  el.disconnect.addEventListener("click", onDisconnect);
  el.tabs.forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
  window.addEventListener("hashchange", () => {
    if (location.hash !== "#guide") setMode(location.hash === "#designer" ? "designer" : "basic");      // #guide: see guide.js
  });

  function start() {
    if (!Niimbot.isSupported()) {
      // Shown in whichever mode is active; the connect button stays disabled.
      setTimeout(() => message(T("This browser does not support Web Bluetooth. Open this page in Google Chrome."), true), 0);
    }
    setMode(location.hash === "#designer" ? "designer" : "basic");
  }

  return { setSink, onState, isBusy, isConnected, print, start };
})();
