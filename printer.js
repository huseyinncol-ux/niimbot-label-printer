/* printer.js — thin layer over vendor/niimbot.js (niimbot-web-bluetooth, MIT).
 *
 * All Bluetooth and printer-protocol work is done by that driver. This file only
 * (1) supplies the B1 settings, (2) refuses to print on any printer that is not a
 * B1, and (3) turns technical errors into plain sentences.
 *
 * The values below are copied from the driver's registry.json:
 *   models.b1       -> MODEL   (task "b1" = 203 dpi B1 command sequence)
 *   sizes.T50x30_b1 -> SIZE    (50 x 30 mm = 384 x 240 px, offset_y_px 4 was
 *                               measured by the driver's author on a real B1)
 */
const Printer = (function () {
  "use strict";

  const MODEL = {
    name_prefixes: ["B1"],   // Bluetooth name filter in the browser's chooser
    task: "b1",
    density: 3,
    label_type: 1,           // labels with gaps
    speed: 1,
  };
  const SIZE = {
    w_px: 384, h_px: 240, offset_y_px: 4, dpi: 203,
  };
  const B1_MODEL_ID = 4096;  // what a Niimbot B1 reports (a B1 Pro reports 4097)

  let connected = false;
  let info = null;
  let device = null;         // the Bluetooth device in use, to notice when its link drops
  let onLost = () => {};

  function userError(message) {
    const e = new Error(message);
    e.userMessage = true;
    return e;
  }

  // Turn browser / driver errors into something a person can act on.
  function explain(err) {
    if (err && err.userMessage) return err;
    const name = (err && err.name) || "";
    const msg = (err && err.message) || String(err);
    if (name === "NotFoundError" && /cancel|chooser/i.test(msg)) {
      return userError(T("No printer was selected."));
    }
    if (name === "NotFoundError" || /adapter|bluetooth.*(off|unavailable)/i.test(msg)) {
      return userError(T("Bluetooth is not available. Turn Bluetooth on in the Mac menu bar and try again."));
    }
    if (name === "SecurityError" || name === "NotAllowedError") {
      return userError(T("Chrome was not allowed to use Bluetooth. In macOS go to System Settings > Privacy & Security > Bluetooth and allow Google Chrome, then try again."));
    }
    if (name === "NetworkError" || /GATT|connection attempt failed|disconnected/i.test(msg)) {
      return userError(T("Could not connect to the printer. Make sure it is switched on and close to the Mac, and that the NIIMBOT app on a phone is closed (the printer accepts only one connection)."));
    }
    return userError(msg);
  }

  /* The driver keeps its device to itself and only logs a dropped link (printer switched off or
   * asleep, out of range). So look over its shoulder while it asks the browser for the device. */
  function watch(next) {
    if (device) device.removeEventListener("gattserverdisconnected", lost);
    device = next;
    if (device) device.addEventListener("gattserverdisconnected", lost);
  }
  function lost() {
    if (!connected) return;
    connected = false;
    info = null;
    onLost();
  }
  async function identify() {
    const bt = navigator.bluetooth, request = bt.requestDevice;
    try {
      bt.requestDevice = async (options) => { const d = await request.call(bt, options); watch(d); return d; };
    } catch (_) { /* then only the check before each print notices a lost link */ }
    try { return await Niimbot.identify(MODEL); }
    finally { delete bt.requestDevice; }                // back to the browser's own method
  }

  async function connect() {
    if (!Niimbot.isSupported()) {
      throw userError(T("This browser does not support Web Bluetooth. Open this page in Google Chrome on your Mac."));
    }
    try {
      info = await identify();
      if (device && !device.gatt.connected) throw new Error("The printer disconnected");
      if (info && info.modelId != null && info.modelId !== B1_MODEL_ID) {
        const found = info;
        await Niimbot.disconnect();
        info = null;
        throw userError(T("The selected printer is a %1 (model id %2). This tool only supports the Niimbot B1, so it was disconnected.", found.label || T("unknown model"), found.modelId));
      }
      connected = true;
      return {
        name: (info && info.deviceName) || "B1",
        identified: !!(info && info.modelId === B1_MODEL_ID),
      };
    } catch (e) {
      if (!(e && e.userMessage)) { try { await Niimbot.disconnect(); } catch (_) { /* ignore */ } }
      connected = false;
      throw explain(e);
    }
  }

  async function disconnect() {
    connected = false;       // first, so that this is not reported as a lost link
    watch(null);
    try { await Niimbot.disconnect(); } catch (_) { /* ignore */ }
    info = null;
  }

  function isConnected() { return connected; }

  /* Print a canvas (already 384 x 240, black/white).
   * options: { copies, density, onProgress } */
  async function print(canvas, options) {
    if (!connected) throw userError(T("The printer is not connected. Click Connect printer first."));

    // Make sure the Bluetooth link is still alive. After the printer powers down,
    // the driver would otherwise reopen the device chooser in the middle of a print.
    try {
      await Niimbot.probe(0x40, [0x08], 1500);
    } catch (e) {
      connected = false;
      throw userError(T("The printer connection was lost (it may have switched off). Click Connect printer."));
    }

    const blob = await Label.toBlob(canvas);
    const url = URL.createObjectURL(blob);
    try {
      await Niimbot.printImage(url, {
        model: MODEL,
        size: SIZE,
        copies: Math.max(1, options.copies | 0),
        density: options.density,
        onProgress: options.onProgress,
      });
    } catch (e) {
      const msg = (e && e.message) || String(e);
      // Driver errors about unconfirmed jobs mean "check the paper", not "nothing printed".
      if (/not (confirm|acknowledg)|never ack|unconfirmed|stalled|did not confirm/i.test(msg)) {
        throw userError(T("%1 Check the label that came out: some labels may have printed.", msg));
      }
      throw explain(e);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  return { connect, disconnect, isConnected, print, SIZE, MODEL, setOnLost: (fn) => { onLost = fn; } };
})();
