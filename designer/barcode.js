/* barcode.js — renders 1-D barcodes onto a canvas using the vendored JsBarcode library.
 *
 * Supported formats and their constraints on a 50 × 30 mm label:
 *   CODE128   Any printable ASCII. Auto-selects the densest sub-set.
 *             Min readable bar width at 203 dpi ≈ 2 dots (0.25 mm). Very flexible size.
 *   EAN13     Exactly 12 digits; the 13th (check digit) is computed automatically.
 *             Standard width at 203 dpi: ~300 px. Minimum scannable: ~200 px wide.
 *   EAN8      Exactly 7 digits; check digit auto-computed.
 *             Fits well on a 50 mm label: ~160 px wide at minimum module size.
 *   CODE39    Uppercase A-Z, 0-9, space, $%+-./ Characters. Wider than Code128.
 *   UPC       Exactly 11 digits; check digit auto-computed.
 *
 * The minimum height rule: the standard recommends height ≥ 15% of the total barcode
 * width, with a minimum of 6.35 mm. At 203 dpi that is at least 51 dots.
 * We enforce a minimum of 40 dots and warn below 60.
 */
const Barcode = (function () {
  "use strict";

  const FORMATS = [
    { id: "CODE128", label: "Code 128 (text / numbers)", example: "HELLO-2026" },
    { id: "EAN13",   label: "EAN-13 (product, 12 digits)", example: "590123412345" },
    { id: "EAN8",    label: "EAN-8 (small product, 7 digits)", example: "1234567" },
    { id: "CODE39",  label: "Code 39 (uppercase / numbers)", example: "HELLO-2026" },
    { id: "UPC",     label: "UPC-A (North America, 11 digits)", example: "03600029145" },
  ];

  // Characters allowed by each format.
  const VALIDATORS = {
    CODE128: { test: (s) => s.length > 0 && /^[\x20-\x7E]+$/.test(s), hint: "Any printable text" },
    EAN13:   { test: (s) => /^\d{12}$/.test(s), hint: "Exactly 12 digits (check digit is added automatically)" },
    EAN8:    { test: (s) => /^\d{7}$/.test(s),  hint: "Exactly 7 digits (check digit is added automatically)" },
    CODE39:  { test: (s) => s.length > 0 && /^[A-Z0-9 $%+\-.\/]+$/.test(s), hint: "Uppercase A–Z, digits 0–9 and  $%+-./" },
    UPC:     { test: (s) => /^\d{11}$/.test(s), hint: "Exactly 11 digits (check digit is added automatically)" },
  };

  const MIN_H = 40;      // dots
  const WARN_H = 56;     // below this, warn about readability
  const MIN_W = { CODE128: 60, EAN13: 180, EAN8: 130, CODE39: 80, UPC: 180 };

  function validate(format, content) {
    const v = VALIDATORS[format];
    if (!v) return { ok: false, error: "Unknown format." };
    if (!content) return { ok: false, error: "Enter a value to encode." };
    if (!v.test(content)) return { ok: false, error: "Invalid content. " + v.hint + "." };
    return { ok: true };
  }

  /* Render a barcode into a new canvas of exactly (w × h) dots.
   * Returns { canvas, error } — error is null on success.
   * The canvas is always pure black and white (no grey). */
  function render(format, content, w, h, showText) {
    const vr = validate(format, content);
    if (!vr.ok) return { canvas: null, error: vr.error };
    if (w < MIN_W[format]) return { canvas: null, error: `Too narrow for ${format}. Minimum width: ${MIN_W[format]} dots (${(MIN_W[format] / (203 / 25.4)).toFixed(0)} mm).` };
    if (h < MIN_H) return { canvas: null, error: `Too short. Minimum height: ${MIN_H} dots.` };

    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;

    // JsBarcode needs document.createElement to create a temporary canvas for text measurement.
    // Provide a minimal stub if needed; in a real browser this is unnecessary.
    try {
      JsBarcode(canvas, content, {
        format,
        width: 1,
        height: h - (showText ? 20 : 4),
        displayValue: !!showText,
        margin: 4,
        marginTop: 2, marginBottom: 2,
        fontSize: 12,
        textMargin: 2,
        lineColor: "#000000",
        background: "#ffffff",
        flat: false,
      });
    } catch (e) {
      return { canvas: null, error: "Could not encode this value: " + e.message };
    }

    // Stretch the barcode from whatever JsBarcode produced to exactly w × h.
    const dest = document.createElement("canvas");
    dest.width = w; dest.height = h;
    const ctx = dest.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(canvas, 0, 0, w, h);

    // Force pure black and white.
    const img = ctx.getImageData(0, 0, w, h), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const v = lum < 160 ? 0 : 255;
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return { canvas: dest, error: null };
  }

  function warnText(format, content, w, h) {
    const vr = validate(format, content);
    if (!vr.ok) return vr.error;
    if (w < MIN_W[format]) return `Barcode may not scan reliably at this width. Minimum: ${MIN_W[format]} dots (${(MIN_W[format] / (203 / 25.4)).toFixed(0)} mm).`;
    if (h < WARN_H) return "Barcode is quite short. Scanners may struggle. Try a taller object.";
    return null;
  }

  return { FORMATS, VALIDATORS, MIN_W, MIN_H, validate, render, warnText };
})();
