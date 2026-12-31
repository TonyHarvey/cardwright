# Cardwright

An open source ID card designer. Design a card, merge it with your records, and print to a card printer, PDF or PNG. MIT licence.

It runs as a desktop app on Windows and Linux, or as one HTML file in any current browser.

**[Download the latest version](https://github.com/TonyHarvey/cardwright/releases/latest)**

![The Cardwright designer, showing the front and back of a staff pass side by side, with records below and object settings on the right](docs/designer.png)

## A quick look

| | |
|---|---|
| ![Choosing a starting design](docs/start.png) | ![The print window, with ticked records and a warning about missing photos](docs/print.png) |
| **Start from a blank card or a sample.** Your own templates, and ID-ALL's, open from File, Templates. | **Print the cards you ticked.** Problems such as a missing photo are listed before anything prints. |
| ![The clip art window](docs/clipart.png) | ![The backdrop window with a ready-made background](docs/backdrop.png) |
| **Clip art** in any colour. | **Backgrounds** in your own two colours, including fine-line security patterns. |

The people and organisations in these pictures are made up.

## Run it

| | |
|---|---|
| **Windows** | Run `Cardwright-Setup.exe`. It needs no administrator rights. It is not code-signed, so SmartScreen warns the first time. |
| **Debian, Ubuntu, Mint** | `sudo apt install ./cardwright_0.7.1_amd64.deb` |
| **Any computer** | Open `cardwright.html` in Chrome or Edge. Firefox works, but has no installed-font list. |
| **Your own server** | `docker compose up -d`, then put it behind HTTPS. Browsers only allow camera access over HTTPS. |

The installed app updates itself. See [Updates](#updates).

The desktop app adds live PostgreSQL, MySQL, SQL Server, ODBC and Active Directory connections, chip card encoding, direct printing, auto-print and user accounts, and opens `.card` and `.cardw` files directly.

## Importing cardPresso and ID-ALL files

| File | What happens |
|---|---|
| ID-ALL `.cardTemplate`, `.cardModel` | Opened in full: text, pictures, vector artwork, shapes, barcodes, both sides. Checked against ID-ALL's own previews on 61 real templates. |
| Unlocked `.card` in the same format | Opened the same way. None was available to test. |
| cardPresso `.card` | cardPresso locks these when saving, and Cardwright does not break the lock. It can place the preview picture stored in the file on a new card as a tracing guide that never prints. |
| Anything else | An experimental importer looks for objects by name and position, and lists what it could not map. |

Not carried over from ID-ALL: database connections, scripts, card encoding and struck-out text. No design with a database link was available, so field links are untested. Fonts must be installed on the computer.

`src/idall.js` holds the ID-ALL format and `src/cardpresso.js` the experimental importer. Files are only read; designs are saved as `.cardw`. The files in `test/` are made up to exercise the importers and contain nothing from either program.

## Features

- **Design:** front and back, layers, snapping, alignment, rotation, gradients, opacity, templates, generated guilloche backgrounds, microtext
- **Drag and drop:** drag tools, column headings and picture files onto the card, drop a column on a photo or barcode to link it, drag layers to reorder, right-click for menus
- **Record view:** fill in one person's details, take the photo and print, with printed cards tracked so none are missed or repeated
- **Front and back side by side**, millimetre rulers, layers always in view
- **Templates:** save your own, or browse a folder of templates with previews
- **Paste** pictures, text and rows straight from Excel. Double-click a field on the card to change it for that person.
- **Text effects:** fades, letter spacing and curved text
- **Tracing:** place a scan of an old card, show it on screen only, and build over it
- **Several layouts per file**, chosen per record by a field
- **Barcodes:** Code 128, 39 and 93, GS1-128, ITF, ITF-14, EAN, UPC, Codabar, MSI, QR, Data Matrix, PDF417, Aztec. Bars are drawn on whole printer dots.
- **Records:** CSV, Excel `.xls` and `.xlsx`, SQLite and Access (with photos), Google Sheets, search, edit in place
- **Photos:** from file or webcam, matched by file name, face cropping, backdrop removal, brightness, contrast and colour
- **Signatures** by pen, touch or mouse
- **Printing:** all, one or chosen records, conditional objects, problem check before printing, A4 sheets with crop marks
- **Ribbon panels:** resin black for chosen objects; overlay and UV artwork saved as separate PNGs

### Field formatting

Write a field as `{Surname}`. Filters are added with `|`:

| Example | Result |
|---|---|
| `{Surname\|upper}`, `lower`, `title`, `trim` | Change case or spacing |
| `{Issued\|date:D MMMM YYYY}` | 2 November 2026 |
| `{#\|pad:6}` | Record number, 000001 |
| `{counter\|pad:6}` | A number that carries on between print runs |
| `{Price\|num:2}` | 1,234.50 |
| `{today}`, `{time}` | When the card is printed |
| `{ID\|last:6}`, `first:3` | Part of a value |
| `{ID\|mod10}` | Adds a Luhn check digit |
| `{Type\|if:Staff:Blue:Red}` | One value or another |
| `{Dept\|default:Visitor}`, `replace:old:new` | Fill in or replace |

- **Encoding** (Tools, Encode cards): magnetic stripes with MSR206/MSR605 USB writers; NFC tags (web address or text), MIFARE Classic blocks, card numbers into records, and custom commands for contact and contactless cards through any PC/SC reader
- **Scripts** in JavaScript that work out extra fields, run in a sealed sandbox
- **Password-protected designs** (AES-256)
- **Desktop production tools:** print straight to a chosen printer, auto-print new database records, a print server for other software, user accounts with roles, and an activity log

## Card printers

On Windows, choosing a printer in the print window sends cards straight to its driver. The design is drawn at the printer's own dot size, black text and barcodes go as separate black shapes so the driver can use the resin panel, and stripe data goes as tagged text.

Made with the **Magicard Enduro+** in mind (1016 × 642 dots, `~1%DATA?` stripe text). Any printer with a normal Windows driver should work.

1. Install the Magicard driver, set the card size to CR80 and check that it matches the film fitted.
2. In Cardwright choose Print, pick the printer and choose **Print a test card**. Barcode A should be blacker and sharper than B, and both frames should show on all four sides.
3. If A and B look the same, open **Printer settings** and check Card Front, Black Options.
4. For two-sided cards on a Duo model, set the driver to print both sides. On a single-sided model, print Fronts only, reload the cards, then print Backs only.

Turn on **Encode the magnetic stripe in the printer** only if the printer has a stripe encoder. Other models may print the data on the card.

On Linux, Cardwright prints through CUPS as a normal page. Black resin separation and stripe encoding are Windows only.

## Not included

- Chip and RFID encoding inside the card printer. Separate USB readers work.
- MIFARE DESFire applications and keys. Custom commands can be sent, but not DESFire's encrypted sessions.
- Fingerprint readers and signature-pad SDKs. Any pen, touchscreen or mouse works for signatures.
- Sending overlay and UV panels straight to a printer. Use the exported artwork in the printer driver.
- Interface languages other than English

## Updates

The installed Windows and Linux apps look for a new version shortly after starting and every 12 hours. File, Updates shows the state and turns this off.

- **Windows:** downloaded in the background and installed when you close Cardwright, or straight away with **Restart and update**.
- **Linux:** downloaded in the background and installed when you press **Install and restart**, which asks for your password.
- **Other copies** (an unzipped folder, or the single HTML file) are not changed. The desktop app shows a link; the HTML file does not check.

Updates come from this project's GitHub releases over HTTPS, and each file must match the SHA-256 in the release. The installers are not code-signed, so an update is as trustworthy as the GitHub account that publishes it. Protect that account with two-factor sign-in.

### Publishing a version

1. Raise `version` in `package.json` and add a section at the top of `CHANGELOG.md`. Its text is shown to users.
2. Push to `main`. `.github/workflows/release.yml` tests, builds and publishes it, unless that version is already out.

To host releases elsewhere, change `REPO` in `desktop/update.cjs`.

## Print server

Tools, Print server shows the address, access key and an example. `POST /print` with `{"records": [{...}], "copies": 1, "output": "print"}` uses the design that is open. `output` can also be `pdf` or `png`. `GET /status` lists the design's fields.

## Users and the log

User accounts control what the app allows. They do not encrypt files, and someone with full access to the computer can edit the app's data folder. Use Windows or Linux accounts, and password-protected designs, for stronger protection.

## Build

```
npm install
npm run build                 # dist/cardwright.html
npm run desktop               # run the desktop app
sh desktop/release.sh         # everything for a release, in release/publish (needs nsis and dpkg)
CHROMIUM=/path/to/chrome npm test
```

Other checks: `test/scan.py` reads every barcode type back with a separate reader, `test/native.cjs` covers ODBC, MariaDB and card encoding with an emulated card, `test/desktop.mjs` drives the desktop app, `test/update.mjs` runs updates against a stand-in release page, and `test/db.cjs` covers PostgreSQL and LDAP.

`node test/bench.mjs` times the app with 5,000 records and 1,000 photos.

`test/direct.mjs` checks what is sent to an Enduro+ sized printer. The Windows printing code has been run under Wine to a virtual printer.

Not yet tested on real equipment: card printers, magnetic writers and smart card readers. SQL Server, Google Sheets and a real Active Directory are also untested.

## Database connections

Use an account that can only read. PostgreSQL and MySQL queries run in read-only transactions, and SQL Server and ODBC queries are rolled back. Passwords are not saved.

## Trademarks

cardPresso and ID-ALL are trademarks of their owner. This project is independent and contains none of their code or artwork.
