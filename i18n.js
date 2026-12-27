/* i18n.js — the interface in English or Turkish.
 *
 * The English text is the key; further arguments of T() fill in its %1, %2 and so on. Turkish texts are in lang-tr.js;
 * a text that is missing there appears in English. Texts in index.html are translated in place.
 * Elements marked data-dyn are filled in by the code and left alone here.
 * The language can change while the page is open, so nothing unsaved and no connection is lost. */
const Lang = (function () {
  "use strict";
  const KEY = "labelprinter.lang";
  const TABLES = { en: null, tr: typeof LANG_TR === "undefined" ? null : LANG_TR };
  const listeners = [];
  const missing = new Set();         // Turkish texts asked for but not there (checked by the tests)
  const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);

  function preferred() {
    let saved = null;
    try { saved = localStorage.getItem(KEY); } catch (_) { /* not available */ }
    if (own(TABLES, saved)) return saved;
    return /^tr\b/i.test(navigator.language || "") ? "tr" : "en";
  }
  let lang = preferred();

  function t(key, ...values) {
    const table = TABLES[lang];
    let s = key;
    if (table) { if (own(table.texts, key)) s = table.texts[key]; else missing.add(key); }
    return s.replace(/%(\d)/g, (all, n) => (n <= values.length ? String(values[n - 1]) : all));
  }
  // Is this one of the translations of key? (For names that were given automatically.)
  const isAny = (key, s) => s === key || Object.values(TABLES).some((x) => x && x.texts[key] === s);
  const icon = (name) => { const x = TABLES[lang]; return x && own(x.icons, name) ? x.icons[name] : name.replace(/-/g, " "); };
  const months = () => (TABLES[lang] ? TABLES[lang].months : ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);

  /* ---------- the texts in index.html ---------- */
  const fixed = [];                  // { key, set(text) }
  const tidy = (s) => s.replace(/\s+/g, " ").trim();
  const isText = (s) => /[A-Za-z]{2}/.test(s) && !/^[YMD\-\/ ]+$/.test(s);
  function collect(el) {
    if (el.hasAttribute("data-dyn") || /^(SCRIPT|STYLE)$/.test(el.tagName)) return;
    ["title", "aria-label", "placeholder"].forEach((a) => {
      const v = el.getAttribute(a);
      if (v && isText(v)) fixed.push({ key: v, set: (s) => el.setAttribute(a, s) });
    });
    const kids = Array.from(el.children);
    if (kids.length && kids.every((k) => /^(B|BR|STRONG)$/.test(k.tagName)) && isText(el.textContent)) {
      fixed.push({ key: tidy(el.innerHTML), set: (s) => { el.innerHTML = s; } });      // one sentence with bold words
      return;
    }
    el.childNodes.forEach((n) => {
      if (n.nodeType === Node.ELEMENT_NODE) collect(n);
      else if (n.nodeType === Node.TEXT_NODE && isText(n.data)) {
        const [, before, after] = /^(\s*)[^]*?(\s*)$/.exec(n.data);
        fixed.push({ key: tidy(n.data), set: (s) => { n.data = before + s + after; } });
      }
    });
  }
  function apply() {
    document.documentElement.lang = lang;
    document.title = t("Label Printer – NIIMBOT B1");
    fixed.forEach((f) => f.set(t(f.key)));
    const other = document.getElementById("btnLang");
    other.textContent = lang === "tr" ? "English" : "Türkçe";
    other.lang = lang === "tr" ? "en" : "tr";
  }

  function set(next, remember) {
    if (!own(TABLES, next) || next === lang) return;
    lang = next;
    if (remember) { try { localStorage.setItem(KEY, lang); } catch (_) { /* for this visit only */ } }
    apply();
    listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
  }

  collect(document.body);
  apply();
  document.getElementById("btnLang").addEventListener("click", () => set(lang === "tr" ? "en" : "tr", true));

  return { t, set, get: () => lang, onChange: (fn) => { listeners.push(fn); }, isAny, icon, months, missing };
})();
const T = Lang.t;
