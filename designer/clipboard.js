/* clipboard.js — copy, cut and paste in the Designer, through the browser's own clipboard events, so
 * it needs no permission and also works between two tabs. Text and pictures copied elsewhere can be
 * pasted onto the label too. */
const Clipboard = (function () {
  "use strict";
  const TYPE = "application/x-label-printer";
  const MAX_TEXT = 1000;

  function copy(e) {
    const data = Editor.copySelection();
    if (!data) return false;
    e.clipboardData.setData(TYPE, JSON.stringify(data));
    // What other programs get: the texts and codes.
    e.clipboardData.setData("text/plain", data.objects.map((o) => o.text || o.content || "").filter(Boolean).join("\n"));
    e.preventDefault();
    return true;
  }

  function paste(e, importPicture, say) {
    const c = e.clipboardData, own = c.getData(TYPE), text = c.getData("text/plain").replace(/\r\n?/g, "\n").trim();
    e.preventDefault();
    if (own) {
      let data = null;
      try { data = JSON.parse(own); } catch (_) { /* reported below */ }
      const objects = data && Store.validContent(data.objects, data.assets) ? Editor.paste(data) : [];
      if (!objects.length) say(T("Nothing on the clipboard can be pasted here."), true);
    } else if (text) {
      if (text.length > MAX_TEXT) { say(T("That text is too long for a label."), true); return; }
      Editor.add(Objects.create("text", { text }));
    } else if (c.files.length) importPicture(c.files[0]);
    else say(T("Nothing on the clipboard can be pasted here."), true);
  }

  // active(): are the keys meant for the label right now, and not for a field or a window?
  function init(active, importPicture, say) {
    const pageText = () => String(window.getSelection());        // the user marked text on the page: copy that
    document.addEventListener("copy", (e) => { if (active() && !pageText()) copy(e); });
    document.addEventListener("cut", (e) => { if (active() && !pageText() && copy(e)) Editor.removeSelection(); });
    document.addEventListener("paste", (e) => { if (active()) paste(e, importPicture, say); });
  }

  return { init };
})();
