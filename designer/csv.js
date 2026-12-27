/* csv.js — reads tables: CSV files (comma, semicolon or tab) and cells pasted from Excel or Sheets.
 * Quoted values may contain separators, line breaks and doubled quotes. */
const Csv = (function () {
  "use strict";

  // Names are compared without regard to case, also for Turkish letters: "FİYAT" = "fiyat", "ID" = "id".
  const fold = (s) => s.trim().normalize("NFC").toLowerCase().replace(/\u0307/g, "").replace(/ı/g, "i");

  // Excel often saves CSV in the old Windows encoding instead of UTF-8.
  function decode(buffer) {
    const b = new Uint8Array(buffer);
    if (b[0] === 0x50 && b[1] === 0x4B) throw new Error(T("This is an Excel workbook. Save it as CSV, or copy the cells and paste them here."));
    if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder("utf-16le").decode(b);
    try { return new TextDecoder("utf-8", { fatal: true }).decode(b); }
    catch (_) { return new TextDecoder("windows-1254").decode(b); }
  }

  // The separator is taken from the header row; a table with one column has none.
  function separatorOf(text) {
    const found = { ";": 0, "\t": 0, ",": 0 };
    let quoted = false;
    for (const ch of text) {
      if (ch === '"') quoted = !quoted;
      else if (!quoted && (ch === "\n" || ch === "\r")) break;
      else if (!quoted && ch in found) found[ch]++;
    }
    const best = Object.keys(found).reduce((a, b) => (found[b] > found[a] ? b : a));
    return found[best] ? best : null;
  }

  function records(text, sep) {
    const out = [];
    let rec = [], val = "", quoted = false, wasQuoted = false;
    const endValue = () => { rec.push(wasQuoted ? val : val.trim()); val = ""; wasQuoted = false; };
    const endRecord = () => { endValue(); out.push(rec); rec = []; };
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch !== '"') val += ch;
        else if (text[i + 1] === '"') { val += '"'; i++; }
        else quoted = false;
      } else if (ch === '"' && !wasQuoted && !val.trim()) { quoted = wasQuoted = true; val = ""; }
      else if (ch === sep) endValue();
      else if (ch === "\n") endRecord();
      else if (ch === "\r") { if (text[i + 1] !== "\n") endRecord(); }
      else if (!wasQuoted || ch.trim()) val += ch;
    }
    if (quoted) throw new Error(T("A quotation mark (\") in the table is never closed."));
    if (val || wasQuoted || rec.length) endRecord();
    return out;
  }

  /* -> { columns: [name], rows: [{ line, values: Map(folded name -> text) }] }
   * line is the row number as a spreadsheet shows it (the header is row 1). Empty rows are left out. */
  function parse(text) {
    text = text.replace(/^\uFEFF/, "");
    let sep;
    const hint = /^sep=(.)\r?\n/i.exec(text);
    if (hint) { sep = hint[1]; text = text.slice(hint[0].length); } else sep = separatorOf(text);
    const recs = records(text, sep);
    if (!recs.length || recs[0].every((v) => !v)) throw new Error(T("The first row must contain the column names."));
    const head = recs[0], keys = head.map(fold);
    keys.forEach((k, i) => { if (k && keys.indexOf(k) !== i) throw new Error(T("Two columns are called \"%1\".", head[i])); });
    const rows = [];
    recs.slice(1).forEach((r, i) => {
      if (r.every((v) => !v)) return;
      const line = i + 2;
      if (r.slice(head.length).some((v) => v)) throw new Error(T("Row %1 has more values than there are columns. Put values that contain \"%2\" in quotation marks.", line, sep || ","));
      const values = new Map();
      keys.forEach((k, c) => { if (k) values.set(k, r[c] || ""); });
      rows.push({ line, values });
    });
    if (!rows.length) throw new Error(T("There are no rows below the column names."));
    return { columns: head.filter((v) => v), rows };
  }

  return { parse, decode, fold };
})();
