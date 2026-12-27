/* fill.js — placeholders on the label, filled in when printing or exporting:
 *   {n} counter    {date}, {date:DD MMM YYYY} today    {Column name} value from a table (Batch print)
 * They work in texts, QR codes, QR captions and barcodes. */
const Fill = (function () {
  "use strict";
  const FIELDS = { text: ["text"], qr: ["content", "captionText"], barcode: ["content"] };
  const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  function formatDate(d, fmt) {
    const y = d.getFullYear(), mo = d.getMonth(), dd = String(d.getDate()).padStart(2,"0");
    const mm = String(mo + 1).padStart(2,"0");
    return fmt.replace(/YYYY|MMM|MM|DD/g, (t) => ({ YYYY: y, MMM: MONTHS[mo], MM: mm, DD: dd })[t]);
  }

  // vars: { n, row: Map(folded column name -> value) }, both optional. Unknown placeholders stay as they are.
  // One pass, so a value from the table that itself contains braces is not filled in again.
  function text(s, vars) {
    return s.replace(/\{([^{}\n]+)\}/g, (all, name) => {
      const key = Csv.fold(name);
      if (vars.row && vars.row.has(key)) return vars.row.get(key);
      if (key === "n" && vars.n != null) return String(vars.n);
      const d = /^date(?::(.+))?$/.exec(name);
      return d ? formatDate(new Date(), d[1] || "YYYY-MM-DD") : all;
    });
  }

  const fieldsOf = (o) => (FIELDS[o.type] || []).filter((k) => k !== "captionText" || o.caption);
  const has = (s) => /\{[^{}\n:"]{1,60}\}|\{date:[^{}\n]+\}/.test(s || "");

  // Names of all placeholders used, each once ("n", "date", "Price"). Braces with quotes or colons are data, not names.
  function names(objects) {
    const out = [];
    objects.forEach((o) => fieldsOf(o).forEach((k) => {
      for (const m of (o[k] || "").matchAll(/\{(date(?=:)|[^{}\n:"]{1,60}(?=\}))/g)) {
        const name = Csv.fold(m[1]) === "n" ? "n" : m[1].trim();
        if (name && !out.some((x) => Csv.fold(x) === Csv.fold(name))) out.push(name);
      }
    }));
    return out;
  }

  // Copies of the objects with the placeholders filled in; the design itself is not changed.
  function objects(list, vars) {
    return list.map((orig) => {
      const o = JSON.parse(JSON.stringify(orig));
      let filled = false;
      fieldsOf(o).forEach((k) => {
        const v = text(o[k] || "", vars);
        if (v !== (o[k] || "")) { o[k] = v; filled = true; }
      });
      return filled ? Objects.constrain(o) : o;      // a code may need another size for the new content
    });
  }

  // The first QR code or barcode that would come out unusable: { id, text }, or null.
  function codeProblem(objects) {
    for (const o of objects) {
      let error = null;
      if (o.type === "qr") {
        const s = Objects.qrInfo(o).status;
        if (s === "empty") error = "It has no content.";
        else if (s !== "ok") error = "Too much data to fit on the label. Shorten the text.";
      } else if (o.type === "barcode") error = Barcode.render(o.format, o.content, o.w, o.h, o.showText).error;
      else continue;
      if (!error) {
        const b = Objects.rotatedAABB(o), P = Geo.PRINTABLE;
        if (b.x < P.x - 1 || b.y < P.y - 1 || b.x + b.w > P.x + P.w + 1 || b.y + b.h > P.y + P.h + 1) error = "It does not fit on the label. Make it smaller or change its rotation.";
      }
      if (error) return { id: o.id, text: `${o.type === "qr" ? "QR code" : "Barcode"} "${(o.content || "").slice(0, 30)}": ${error}` };
    }
    return null;
  }
  return { objects, names, has, codeProblem, formatDate };
})();
