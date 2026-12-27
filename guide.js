/* guide.js — the user guide: a window opened with the Guide button or the address …/#guide.
 *
 * The texts are here in both languages, one entry per section. [[Save]] stands for the button or
 * field called "Save": it is replaced by the name in the current language, so the guide always
 * uses the words that are on the screen. */
const Guide = (function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const mac = /Mac|iP/.test(navigator.platform || "");
  const keyRows = (rows) => "<table>" + rows.map(([k, what]) => `<tr><th>${k.split(" ").map((x) => (x === "/" || x === "+" ? x : `<kbd>${x}</kbd>`)).join(" ")}</th><td>${what}</td></tr>`).join("") + "</table>";
  const helpRows = (rows) => "<dl>" + rows.map(([q, a]) => `<dt>${q}</dt><dd>${a}</dd>`).join("") + "</dl>";
  const CMD = mac ? "⌘" : "Ctrl";

  const SECTIONS = {
    en: [
      ["start", "Your first label", `
        <p>This page designs and prints 50 × 30 mm labels on a NIIMBOT B1 over Bluetooth. There is nothing to install and no account.</p>
        <ol>
          <li>Open this page in <b>Google Chrome</b> on a computer or an Android phone. Safari and iPhones cannot reach the printer.</li>
          <li>Switch the printer on and load 50 × 30 mm labels.</li>
          <li>Close the NIIMBOT app on your phone. The printer accepts one connection at a time.</li>
          <li>Click [[Connect printer]] and choose the device whose name starts with B1.</li>
          <li>In [[Basic]], click [[Print test label]]. The ruler marks on it should be 10 mm apart.</li>
        </ol>
        <p>No printer at hand? You can still design labels, save them and export them.</p>`],
      ["modes", "Basic or Designer?", `
        <p>[[Basic]] is the quickest way to a label that holds only text: type, choose the size and alignment, print. Your last text is still there next time.</p>
        <p>[[Designer]] is for everything else: codes, pictures, borders, saved designs and printing many different labels. The buttons at the top switch between the two at any time.</p>
        <p>If prints are too pale or too heavy, change [[Darkness]]. 3 is a good start.</p>`],
      ["design", "Designing a label", `
        <p>Add things with the buttons on the left, then drag them into place. The panel on the right shows the settings of whatever you selected.</p>
        <ul>
          <li><b>Resize</b> by dragging the squares, <b>turn</b> with the round handle or [[Rotation (°)]].</li>
          <li><b>Edit a text</b> by double-clicking it. There are eight fonts.</li>
          <li><b>Select several</b> with Shift-click or by drawing a frame around them. Then move, align or duplicate them together.</li>
          <li><b>Line things up</b>: with [[Snap]] on, objects catch on each other and on the centre of the label.</li>
          <li><b>Layers</b>: the list at the bottom right shows what lies on top of what. It is also the easiest way to select something that is covered.</li>
          <li><b>Portrait labels</b>: the buttons at the top turn the label to 30 × 50 mm.</li>
        </ul>
        <p>You can drag things over the edge of the label, for example to print only half of a heart. What is outside is not printed. Something that lies completely outside can still be selected in the list of layers; [[Center ↔]] and [[Center ↕]] bring it back. QR codes and barcodes must be completely on the label.</p>
        <p>The shaded edges, 1 mm wide, cannot be printed. To save time, start from one of the [[Templates]].</p>`],
      ["pictures", "Pictures, logos and icons", `
        <p>Add a picture with [[Image…]], drop the file onto the label, or paste it. The printer knows only black and white, so pictures are converted. For logos and drawings choose [[Threshold (logos, line art)]] under [[Conversion]]; for photos try the other choices.</p>
        <p>Pictures you need often can be kept under [[Logos]]. [[Icon…]] has more than 200 icons with a search field, and [[Symbol]] a few simple solid shapes.</p>
        <p>To make any of them face the other way, select it and click [[Mirror left ↔ right]] or [[Mirror top ↕ bottom]] in the panel on the right.</p>`],
      ["codes", "QR codes and barcodes", `
        <p>[[QR code]] holds a web address or any other text. [[Barcode]] offers Code 128, EAN-13, EAN-8, Code 39 and UPC-A; Code 128 accepts letters and digits and is right for your own item numbers.</p>
        <p>The panel on the right says whether the code is large enough. A label with an unusable code is not printed: the code is selected, and a message says what is wrong. Scan the first printed label before you print many.</p>`],
      ["batch", "Many different labels at once", `
        <p>Write a name in braces on the label, in a text, a QR code or a barcode. It is filled in when the label is printed.</p>
        <table>
          <tr><th><code>{n}</code></th><td>a number that counts up</td></tr>
          <tr><th><code>{date}</code></th><td>today's date, or in your own format: <code>{date:DD MMM YYYY}</code></td></tr>
          <tr><th><code>{Price}</code></th><td>the value in the column “Price” of your table</td></tr>
        </table>
        <p><b>Numbered labels:</b> put <code>{n}</code> on the label, click [[Batch print…]] and enter the first and last number.</p>
        <p><b>Labels from a list:</b> in [[Batch print…]] choose [[CSV / table]], then choose a CSV file or paste the cells from Excel or Google Sheets. The first row must hold the column names; every other row becomes a label:</p>
        <pre>Name;Price;Barcode
Strawberry jam;4.50;ITEM-0001
Honey;7.00;ITEM-0002</pre>
        <p>The arrows under the preview step through the labels. All of them are checked before the first one is printed. If you stop halfway, continue with [[Start at row]].</p>`],
      ["save", "Saving and backing up", `
        <p>[[Save]] keeps the design under [[My designs]], where you can open, rename, duplicate or delete it. [[Export PNG]] and [[Export PDF]] save the label as a file.</p>
        <p><b>Everything stays in this browser.</b> Nothing is uploaded, but another browser or computer does not see your designs, and clearing the browser's data deletes them. So click [[Back up…]] now and then. [[Restore…]] brings everything back, on any computer, and never replaces what is already there.</p>`],
      ["keys", "Keyboard shortcuts", `<p>These work in [[Designer]].</p>` + keyRows([
        [`${CMD} + C / X / V`, "copy, cut, paste, also between two tabs"], [`${CMD} + D`, "duplicate"], [`${CMD} + Z`, "undo"], [`${CMD} + Shift + Z`, "redo"],
        [`${CMD} + A`, "select all"], ["Esc", "select nothing"], ["← ↑ → ↓", "move by one dot"], ["Shift + ←", "move by 8 dots (1 mm)"], ["Delete", "delete"]])],
      ["help", "When something goes wrong", helpRows([
        ["[[Connect printer]] cannot be clicked", "The browser does not support Bluetooth. Use Google Chrome."],
        ["The printer is not in the list", "Switch it off and on, close the phone app and check that Bluetooth is on."],
        ["Chrome is not allowed to use Bluetooth", "On a Mac: System Settings → Privacy &amp; Security → Bluetooth, and allow Chrome."],
        ["The connection drops", "The printer switches itself off after a while. Switch it on and connect again; your label is still here."],
        ["My designs are gone", "They belong to the browser and the address you used. Use the same ones, or restore a backup."]])],
    ],
    tr: [
      ["start", "İlk etiketiniz", `
        <p>Bu sayfa, NIIMBOT B1 yazıcıda Bluetooth ile 50 × 30 mm etiket tasarlayıp basar. Kurulum da hesap da gerekmez.</p>
        <ol>
          <li>Sayfayı bilgisayarda veya Android telefonda <b>Google Chrome</b> ile açın. Safari ve iPhone yazıcıya bağlanamaz.</li>
          <li>Yazıcıyı açın ve 50 × 30 mm etiket takın.</li>
          <li>Telefondaki NIIMBOT uygulamasını kapatın. Yazıcı aynı anda tek bağlantı kabul eder.</li>
          <li>[[Connect printer]] düğmesine tıklayın ve adı B1 ile başlayan cihazı seçin.</li>
          <li>[[Basic]] modunda [[Print test label]] düğmesine tıklayın. Etiketteki cetvel çizgilerinin arası 10 mm olmalı.</li>
        </ol>
        <p>Yanınızda yazıcı yoksa da etiket tasarlayabilir, kaydedebilir ve dosya olarak indirebilirsiniz.</p>`],
      ["modes", "Hangi modu kullanmalı?", `
        <p>[[Basic]], yalnızca yazıdan oluşan bir etiket için en hızlı yoldur: yazın, boyutu ve hizalamayı seçin, yazdırın. Son yazdığınız metin bir dahaki sefere yerinde durur.</p>
        <p>[[Designer]] geri kalan her şey içindir: kodlar, resimler, kenarlıklar, kayıtlı tasarımlar ve çok sayıda farklı etiket basmak. Üstteki düğmelerle istediğiniz an diğerine geçebilirsiniz.</p>
        <p>Baskı çok soluk veya çok koyuysa [[Darkness]] ayarını değiştirin. Başlangıç için 3 uygundur.</p>`],
      ["design", "Etiket tasarlamak", `
        <p>Soldaki düğmelerle nesne ekleyin, sonra sürükleyerek yerleştirin. Sağdaki panel, seçtiğiniz nesnenin ayarlarını gösterir.</p>
        <ul>
          <li><b>Boyutlandırmak</b> için kareleri sürükleyin, <b>döndürmek</b> için yuvarlak tutamacı veya [[Rotation (°)]] alanını kullanın.</li>
          <li><b>Metni düzenlemek</b> için üzerine çift tıklayın. Sekiz yazı tipi vardır.</li>
          <li><b>Birden çok nesne seçmek</b> için Shift ile tıklayın veya çevrelerine çerçeve çizin. Sonra birlikte taşıyın, hizalayın veya çoğaltın.</li>
          <li><b>Düzgün hizalamak</b> için [[Snap]] açık olsun: nesneler birbirine ve etiketin ortasına yapışır.</li>
          <li><b>Katmanlar</b>: sağ alttaki liste neyin üstte olduğunu gösterir. Altta kalan bir nesneyi seçmenin en kolay yolu da budur.</li>
          <li><b>Dikey etiket</b>: üstteki düğmeler etiketi 30 × 50 mm yapar.</li>
        </ul>
        <p>Nesneleri etiketin kenarından taşırabilirsiniz, örneğin bir kalbin yalnızca yarısını basmak için. Dışarıda kalan kısım basılmaz. Tamamen dışarıda kalan bir nesneyi katman listesinden seçebilir, [[Center ↔]] ve [[Center ↕]] ile geri getirebilirsiniz. QR kod ve barkodun tamamı etiketin içinde olmalıdır.</p>
        <p>Kenarlardaki 1 mm'lik gölgeli alan basılamaz. Zaman kazanmak için [[Templates]] bölümündeki hazır düzenlerden başlayabilirsiniz.</p>`],
      ["pictures", "Resim, logo ve ikonlar", `
        <p>Resmi [[Image…]] düğmesiyle ekleyin, dosyayı etiketin üzerine bırakın veya yapıştırın. Yazıcı yalnızca siyah ve beyaz basar, bu yüzden resimler dönüştürülür. Logo ve çizimler için [[Conversion]] altında [[Threshold (logos, line art)]] seçeneğini kullanın; fotoğraflarda diğerlerini deneyin.</p>
        <p>Sık kullandığınız resimleri [[Logos]] bölümünde saklayabilirsiniz. [[Icon…]] düğmesinde aranabilen 200'den fazla ikon, [[Symbol]] düğmesinde birkaç basit dolu şekil vardır.</p>
        <p>Bunlardan birini ters yöne baktırmak için seçin ve sağdaki panelde [[Mirror left ↔ right]] veya [[Mirror top ↕ bottom]] düğmesine tıklayın.</p>`],
      ["codes", "QR kod ve barkod", `
        <p>[[QR code]] bir web adresi veya herhangi bir metin taşır. [[Barcode]] için Code 128, EAN-13, EAN-8, Code 39 ve UPC-A vardır; Code 128 harf ve rakam kabul eder, kendi ürün numaralarınız için uygundur.</p>
        <p>Sağdaki panel, kodun yeterince büyük olup olmadığını söyler. Kullanılamayacak bir kod varsa etiket basılmaz: kod seçilir ve sorunun ne olduğu yazılır. Çok sayıda basmadan önce ilk etiketi telefonunuzla okutun.</p>`],
      ["batch", "Tek seferde çok sayıda farklı etiket", `
        <p>Etikette bir metnin, QR kodun veya barkodun içine süslü parantezle bir ad yazın. Baskı sırasında yerine değeri konur.</p>
        <table>
          <tr><th><code>{n}</code></th><td>artan sayı</td></tr>
          <tr><th><code>{date}</code></th><td>bugünün tarihi; kendi biçiminizle: <code>{date:DD MMM YYYY}</code></td></tr>
          <tr><th><code>{Fiyat}</code></th><td>tablonuzdaki “Fiyat” sütununun değeri</td></tr>
        </table>
        <p><b>Numaralı etiketler:</b> etikete <code>{n}</code> yazın, [[Batch print…]] düğmesine tıklayın, ilk ve son sayıyı girin.</p>
        <p><b>Listeden etiketler:</b> [[Batch print…]] penceresinde [[CSV / table]] seçeneğine geçin, sonra bir CSV dosyası seçin veya hücreleri Excel ya da Google E-Tablolar'dan yapıştırın. İlk satırda sütun adları olmalıdır; diğer her satır bir etiket olur:</p>
        <pre>Ad;Fiyat;Barkod
Çilek reçeli;120;URUN-0001
Bal;250;URUN-0002</pre>
        <p>Önizlemenin altındaki oklarla etiketleri tek tek görebilirsiniz. İlk etiket basılmadan önce hepsi denetlenir. Yarıda durdurursanız [[Start at row]] ile kaldığınız yerden sürdürün.</p>`],
      ["save", "Kaydetmek ve yedeklemek", `
        <p>[[Save]] tasarımı [[My designs]] bölümüne koyar; oradan açabilir, yeniden adlandırabilir, çoğaltabilir veya silebilirsiniz. [[Export PNG]] ve [[Export PDF]] etiketi dosya olarak kaydeder.</p>
        <p><b>Her şey bu tarayıcıda kalır.</b> Hiçbir yere yüklenmez, ama başka bir tarayıcı veya bilgisayar tasarımlarınızı görmez ve tarayıcı verilerini temizlemek onları siler. Bu yüzden ara sıra [[Back up…]] düğmesine tıklayın. [[Restore…]] her şeyi herhangi bir bilgisayarda geri getirir ve var olanların üzerine yazmaz.</p>`],
      ["keys", "Klavye kısayolları", `<p>Bunlar [[Designer]] modunda çalışır.</p>` + keyRows([
        [`${CMD} + C / X / V`, "kopyala, kes, yapıştır; iki sekme arasında da"], [`${CMD} + D`, "çoğalt"], [`${CMD} + Z`, "geri al"], [`${CMD} + Shift + Z`, "yinele"],
        [`${CMD} + A`, "tümünü seç"], ["Esc", "seçimi kaldır"], ["← ↑ → ↓", "bir nokta kaydır"], ["Shift + ←", "8 nokta (1 mm) kaydır"], ["Delete", "sil"]])],
      ["help", "Bir şey ters giderse", helpRows([
        ["[[Connect printer]] düğmesine tıklanamıyor", "Tarayıcı Bluetooth desteklemiyor. Google Chrome kullanın."],
        ["Yazıcı listede yok", "Kapatıp açın, telefondaki uygulamayı kapatın ve Bluetooth'un açık olduğuna bakın."],
        ["Chrome'un Bluetooth izni yok", "Mac'te: Sistem Ayarları → Gizlilik ve Güvenlik → Bluetooth, sonra Chrome'a izin verin."],
        ["Bağlantı kopuyor", "Yazıcı bir süre sonra kendini kapatır. Açıp yeniden bağlanın; etiketiniz yerinde durur."],
        ["Tasarımlarım kayboldu", "Tasarımlar, kullandığınız tarayıcıya ve adrese bağlıdır. Aynılarını kullanın veya yedeği geri yükleyin."]])],
    ],
  };

  const named = (html) => html.replace(/\[\[(.+?)\]\]/g, (_, key) => `<b class="ui">${T(key).replace(/…$/, "")}</b>`);

  function fill() {
    const list = SECTIONS[Lang.get()], nav = $("helpNav"), body = $("helpBody");
    nav.innerHTML = ""; body.innerHTML = "";
    list.forEach(([id, title, html]) => {
      const part = document.createElement("section");
      part.dataset.section = id; part.innerHTML = named(html);
      const h = document.createElement("h3"); h.textContent = title; h.tabIndex = -1; part.prepend(h);
      body.appendChild(part);
      const b = document.createElement("button"); b.type = "button"; b.textContent = title;
      b.addEventListener("click", () => { h.focus({ preventScroll: true }); part.scrollIntoView({ block: "start" }); });
      nav.appendChild(b);
    });
  }

  // While the guide is open the address ends in #guide, so it can be copied and sent to someone.
  function address(hash) { try { history.replaceState(null, "", hash); } catch (_) { /* ignore */ } }
  function open() {
    if ($("help").open) return;
    fill();
    $("help").showModal();
    shown = true;
    $("helpBody").scrollTop = 0;
    address("#guide");
  }

  // Once per opening: the window's own close event comes late, when #guide may already be asked for again.
  let shown = false;
  function closed() {
    if (!shown || $("help").open) return;
    shown = false;
    if (location.hash === "#guide") address($("modeDesigner").hidden ? "#" : "#designer");
  }
  function close() { $("help").close(); closed(); }

  $("btnGuide").addEventListener("click", open);
  $("helpClose").addEventListener("click", close);
  $("help").addEventListener("click", (e) => { if (e.target === $("help")) close(); });      // beside the window
  $("help").addEventListener("close", closed);                                  // also after Esc
  window.addEventListener("hashchange", () => { if (location.hash === "#guide" && !document.querySelector("dialog[open]")) open(); });

  return { open, SECTIONS };
})();
