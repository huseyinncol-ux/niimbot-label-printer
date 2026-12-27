# Label Printer for NIIMBOT B1

Design and print labels on a **NIIMBOT B1** from your browser, over Bluetooth. No app, no account, no install.

I built this after watching a friend try to print jam-jar labels with the official phone app. This is the tool I wished they had.

### [Open the label printer](https://huseyinncol-ux.github.io/niimbot-label-printer/) · [Read the guide](https://huseyinncol-ux.github.io/niimbot-label-printer/#guide)

Needs **Google Chrome** (Mac, Windows, Linux, ChromeOS, Android). Safari and iPhone do not support Web Bluetooth. You can design, save and export labels without a printer.

![The Designer with a jam label: text, QR code, barcode, icon and border](docs/designer.png)

---

## Two modes

**Basic** — type text, pick size, bold, alignment, copies, print. Fastest way to a label. Your last text is still there next time.

![Basic mode: text and settings on the left, the exact print preview on the right](docs/basic.png)

**Designer** — drag-and-drop editor for 50 × 30 mm labels (landscape or portrait):

- Text with 8 fonts, rotation, wrapping
- QR codes and barcodes (Code 128, EAN-13, EAN-8, Code 39, UPC-A)
- 200+ icons with search, plus 11 simple symbols
- Images and logos converted to black and white (threshold, Floyd–Steinberg, Atkinson, ordered dots)
- Pictures, icons and symbols can be mirrored
- Borders (solid, dashed, dotted, rounded) and divider lines
- Snap guides, undo/redo, layers
- Objects can hang over the edge of the label
- Select several objects (Shift-click or draw a frame) to move, align, duplicate or delete them together
- Copy, cut and paste, also between tabs; text and pictures from other programs can be pasted onto the label
- Batch printing with a counter `{n}`, or one label per row of a CSV file or a table pasted from Excel; dates `{date}` or `{date:DD MMM YYYY}` are filled in when printing (both work in text, QR codes and barcodes)
- Templates, saved designs, logo library, export as PNG / PDF

The interface is in English and Turkish. It follows your browser; the button at the top right switches. The **Guide** button next to it explains every feature, in both languages:

![The guide, opened over the Designer](docs/guide.png)

Everything is stored in your own browser. Nothing is uploaded anywhere, and fonts are included, so no other site is contacted. Use **My designs → Back up…** to save your designs and logos to a file, and **Restore…** to bring them back on any computer. Restoring never replaces what is already there.

---

## Run it on your own computer

Chrome only allows Bluetooth from `localhost` or HTTPS, so a tiny local server is needed.

**Mac:** unzip, double-click `start.command` (first time: right-click → Open). Chrome opens at `http://localhost:8080/`.

**Or in Terminal:**
```
cd path/to/this/folder
python3 -m http.server 8080
```
then open `http://localhost:8080/`.

## Printing for the first time

1. Switch the B1 on, load 50 × 30 mm labels.
2. Close the NIIMBOT app on your phone (the printer accepts only one Bluetooth connection).
3. Click **Connect printer**, choose the device starting with `B1`.
4. In Basic mode click **Print test label** and check the ruler marks are 10 mm apart.

## Printing from a list

1. Save your list as CSV, or copy the cells in Excel or Google Sheets. The first row must hold the column names, for example `Name;Price;Barcode`.
2. On the label, put a column name in braces where its value belongs: `{Name}`, `{Price}`. This works in texts, QR codes and barcodes.
3. Click **Batch print… → CSV / table**, choose the file or paste the cells, and step through the preview.

![Batch print: a table with three products and the preview of the first label](docs/batch.png)

All labels are checked before the first one is printed. After a stop, use **Start at row** to continue.

## Keyboard in the Designer (Ctrl instead of ⌘ on Windows)

| Keys | |
|---|---|
| ⌘C, ⌘X, ⌘V, ⌘D | copy, cut, paste, duplicate |
| ⌘A, Esc | select all, select nothing |
| Shift-click | add to or remove from the selection |
| Arrows, Shift+arrows | move by 1 dot, by 8 dots (1 mm) |
| Delete | delete |
| ⌘Z, ⇧⌘Z | undo, redo |

## Troubleshooting

| Problem | What to do |
|---|---|
| "Connect printer" is greyed out | Use Chrome, and open the page via `https://` or `http://localhost`. |
| Printer not in the list | Switch it off and on, close the phone app, enable Mac Bluetooth. |
| "Chrome was not allowed to use Bluetooth" | System Settings → Privacy & Security → Bluetooth → allow Chrome. |
| Icons list empty | The page must be served over http(s); opening `index.html` directly (file://) blocks loading `vendor/icons.json`. |
| Saved designs vanished | Storage belongs to the browser and address you used. Use the same ones, or restore a backup file. |
| "Not printed" message | A QR code or barcode on the label is invalid or does not fit. It is selected for you; the panel on the right says why. |

## Known limits

- B1 only (203 dpi, 50 × 30 mm labels). Other NIIMBOT models are untested.
- PDF import is not built yet.

## Project layout

```
index.html, style.css, designer.css   page and styles
i18n.js, lang-tr.js    language switch, Turkish texts
shell.js     printer bar, mode switch, shared print routine
basic.js     Basic mode
guide.js     the guide, in both languages
docs/        pictures for this page
label.js, printer.js   Basic rendering and B1 settings
designer/    Designer mode modules (editor, renderer, QR, barcode, icons, ...)
tests/       browser tests: open http://localhost:8080/tests/
vendor/      third-party libraries (unmodified) and licences
```

## Credits

- Bluetooth protocol: [niimbot-web-bluetooth](https://github.com/iscarelli/niimbot-web-bluetooth) (MIT)
- QR codes: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT)
- Barcodes: [JsBarcode](https://github.com/lindell/JsBarcode) (MIT)
- Icons: [Lucide](https://lucide.dev) (ISC)
- Fonts: Roboto, Roboto Condensed, Oswald, Playfair Display, Dancing Script, Courier Prime (SIL OFL 1.1)

Not affiliated with NIIMBOT. "NIIMBOT" is a trademark of its owner.

## Licence

MIT, see `LICENSE`.
