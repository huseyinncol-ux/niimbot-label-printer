/* barcode.js — renders 1-D barcodes onto a canvas using the vendored JsBarcode library.
 *
 * Supported formats and their constraints on a 50 × 30 mm label:
 *   CODE128   Any printable ASCII. Auto-selects the densest sub-set.
 *             Min readable bar width at 203 dpi ≈ 2 dots (0.25 mm). Very flexible size.
 *   EAN13     12 digits; the 13th (check digit) is computed, or checked if it is given.
 *             Standard width at 203 dpi: ~300 px. Minimum scannable: ~200 px wide.
 *   EAN8      7 digits; check digit computed, or checked if it is given.
 *             Fits well on a 50 mm label: ~160 px wide at minimum module size.
 *   CODE39    Uppercase A-Z, 0-9, space, $%+-./ Characters. Wider than Code128.
 *   UPC       11 digits; check digit computed, or checked if it is given.
 *
 * The minimum height rule: the standard recommends height ≥ 15% of the total barcode
 * width, with a minimum of 6.35 mm. At 203 dpi that is at least 51 dots.
 * We enforce a minimum of 40 dots and warn below 60.
 */
const Barcode = (function () {
  "use strict";

  const FORMATS = [
    { id: "CODE128", label: "Code 128 (text / numbers)", example: "HELLO-2026" },
    { id: "EAN13",   label: "EAN-13 (product, 12 or 13 digits)", example: "590123412345" },
    { id: "EAN8",    label: "EAN-8 (small product, 7 or 8 digits)", example: "1234567" },
    { id: "CODE39",  label: "Code 39 (uppercase / numbers)", example: "HELLO-2026" },
    { id: "UPC",     label: "UPC-A (North America, 11 or 12 digits)", example: "03600029145" },
  ];

  // Characters allowed by each format.
  const VALIDATORS = {
    CODE128: { test: (s) => s.length > 0 && /^[\x20-\x7E]+$/.test(s), hint: "Any printable text" },
    EAN13:   { test: (s) => /^\d{12,13}$/.test(s), hint: "12 digits (the check digit is added), or all 13" },
    EAN8:    { test: (s) => /^\d{7,8}$/.test(s),  hint: "7 digits (the check digit is added), or all 8" },
    CODE39:  { test: (s) => s.length > 0 && /^[A-Z0-9 $%+\-.\/]+$/.test(s), hint: "Uppercase A–Z, digits 0–9 and  $%+-./" },
    UPC:     { test: (s) => /^\d{11,12}$/.test(s), hint: "11 digits (the check digit is added), or all 12" },
  };

  const MIN_H = 40;      // dots
  const WARN_H = 56;     // below this, warn about readability
  const MIN_W = { CODE128: 60, EAN13: 180, EAN8: 130, CODE39: 80, UPC: 180 };

  const GOOD_MODULE = 2; // dots per module for bars that scan reliably
  const QUIET = 10;      // clear modules wanted on each side
  const MIN_QUIET = 4;   // clear modules always kept inside the box
  const TEXT_H = 18;     // dots reserved for the text line
  const TOO_LONG = () => T("Too much data for a barcode this wide, so it will not be printed. Make it wider, shorten the content, or use a QR code.");

  // Product codes may be entered with or without their check digit. Full length including it:
  const GTIN = { EAN13: 13, EAN8: 8, UPC: 12 };
  function checkDigitOk(s) {
    let sum = 0;
    for (let i = s.length - 2, w = 3; i >= 0; i--, w = 4 - w) sum += w * s[i];
    return (10 - sum % 10) % 10 === +s[s.length - 1];
  }

  function validate(format, content) {
    const v = VALIDATORS[format];
    if (!v) return { ok: false, error: T("Unknown format.") };
    if (!content) return { ok: false, error: T("Enter a value to encode.") };
    if (GTIN[format] === content.length && /^\d+$/.test(content) && !checkDigitOk(content)) return { ok: false, error: T("The last digit (check digit) is wrong. Check the number, or leave the last digit out.") };
    if (!v.test(content)) return { ok: false, error: T("Invalid content. %1.", T(v.hint)) };
    return { ok: true };
  }

  /* The bars as a string of modules ("1101…") plus the text to show, or null if not encodable. */
  const encCache = new Map();
  function encode(format, content) {
    const key = format + "|" + content;
    if (encCache.has(key)) return encCache.get(key);
    let result = null;
    if (validate(format, content).ok) {
      try {
        const out = {};
        JsBarcode(out, content, { format, flat: true, displayValue: true });
        const bits = out.encodings.map((e) => e.data).join("");
        if (bits) result = { bits, text: out.encodings.map((e) => e.text || "").join("") };
      } catch (e) { result = null; }
    }
    encCache.set(key, result);
    if (encCache.size > 30) encCache.delete(encCache.keys().next().value);
    return result;
  }

  /* Dots per module that fit in w. Always a whole number: stretching to a fraction makes
   * equal bars unequal, and shrinking drops bars altogether. 0 = does not fit. */
  function moduleDots(enc, w) { return Math.floor(w / (enc.bits.length + 2 * MIN_QUIET)); }

  /* Width a barcode needs for reliable bars and a full quiet zone, at most maxW. */
  function minWidth(format, content, maxW) {
    const enc = encode(format, content);
    const need = enc ? (enc.bits.length + 2 * QUIET) * GOOD_MODULE : 0;
    return Math.min(maxW, Math.max(MIN_W[format] || 60, need));
  }

  /* Render a barcode into a new canvas of exactly (w × h) dots, centred, never stretched.
   * Returns { canvas, error } — error is null on success. */
  function render(format, content, w, h, showText) {
    const vr = validate(format, content);
    if (!vr.ok) return { canvas: null, error: vr.error };
    if (h < MIN_H) return { canvas: null, error: T("Too short. Minimum height: %1 dots.", MIN_H) };
    const enc = encode(format, content);
    if (!enc) return { canvas: null, error: T("Could not encode this value.") };
    const m = moduleDots(enc, w);
    if (m < 1) return { canvas: null, error: TOO_LONG() };

    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#000";
    const x0 = Math.floor((w - enc.bits.length * m) / 2);
    const barH = h - 4 - (showText ? TEXT_H : 0);
    for (let i = 0; i < enc.bits.length; i++) if (enc.bits[i] === "1") ctx.fillRect(x0 + i * m, 2, m, barH);
    if (showText) {
      ctx.font = "16px Helvetica, Arial, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(enc.text, w / 2, h - TEXT_H / 2, w - 4);
    }
    return { canvas, error: null };
  }

  function warnText(format, content, w, h) {
    const vr = validate(format, content);
    if (!vr.ok) return vr.error;
    const enc = encode(format, content);
    if (!enc) return T("Could not encode this value.");
    const m = moduleDots(enc, w);
    if (m < 1) return TOO_LONG();
    if (m < GOOD_MODULE) return T("The thinnest bars are only 1 dot wide and may not scan. Make the barcode wider, shorten the content, or use a QR code.");
    if (h < WARN_H) return T("Barcode is quite short. Scanners may struggle. Try a taller object.");
    return null;
  }

  return { FORMATS, VALIDATORS, MIN_W, MIN_H, minWidth, validate, render, warnText };
})();
