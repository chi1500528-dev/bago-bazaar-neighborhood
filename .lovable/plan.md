# Merchant barcode scanning, generation and label printing

Plan only. Nothing has been edited, built, applied or deployed.

## What already works today

- **Barcode field** in Add/Edit Product accepts typing, pasting and USB scanner input. The value is stored as text, so leading zeros are kept.
- **Uniqueness inside one shop** is already enforced by the database (unique index on shop + barcode, blanks ignored, value trimmed on save). Two saves at the same moment cannot both win. The same manufacturer barcode can exist in different shops. A duplicate already shows "This SKU or barcode is already used by another product" and nothing is overwritten.
- **POS Sell** already looks up an exact barcode across the shop's whole catalog (not only what is on screen), includes products hidden online, falls back to exact SKU, queues fast scans one at a time, and refuses a late result that would land in another shop's sale or a locked sale.
- **Printing** exists only for receipts (58/80 mm). There is no label printing.
- **Product variants do not exist** in this app. One product = one barcode. No variant system will be added.
- **Permissions**: only the shop owner (and admin) can edit products or sell. The restricted cashier role is still a deferred Package B item, so nothing new is needed here.
- Live data check: 6 products, 3 have barcodes, no duplicates, no blank values.

## Database change

**None needed.** The existing barcode column, the per-shop unique index and the existing lookup cover every requirement. No SQL will be applied and no data migrated.

## What will be built (after approval)

### 1. Scan with camera in Add/Edit Product
- A "Scan with camera" button beside the Barcode field. Typing, pasting and USB scanners keep working.
- Camera permission is asked only when the button is tapped. Rear camera preferred on phones, webcam on desktop. Decoding happens on the device; no frames are uploaded or stored.
- Reads EAN-13, EAN-8, UPC-A, UPC-E and Code 128. The value is kept exactly as read, as text.
- A successful scan fills only the Barcode field and closes the scanner. It never saves, and never touches SKU, name, price or stock.
- If a different barcode is already in the field, a confirmation asks before replacing it.
- Myanmar and English messages for: permission denied, no camera, device not supported, nothing readable. A "Type it instead" option is always there.
- The camera is switched off on close, on leaving the page and on shop switch.

### 2. Generate barcode
- A "Generate barcode" button, shown only when the field is empty. If a barcode exists it is kept and the button becomes "Print barcode label". Nothing is ever regenerated silently.
- The generated code is a 10-digit shop-internal number starting with 2 (for example `2 048 317 596`). That length is not a valid retail EAN/UPC length, so it cannot be mistaken for a manufacturer code, and digits-only codes are the most reliable with USB scanners and print narrow.
- It is saved with the normal Save button, through the existing product save. If the rare collision happens, the existing duplicate message appears and the owner can generate again.
- Generating, editing the field and printing never change stock or create a sale.

### 3. Print barcode label
- Available for a saved product whose saved barcode matches the field (unsaved changes must be saved first).
- A preview shows the product name, a Code 128 barcode in black on white with clear margins on both sides, and the exact code in readable text underneath. Long names wrap to at most two lines and are cut with "…"; they never shrink or overlap the bars.
- Copies: 1 to 200, with a clear error for anything else. 20 copies = 20 identical labels.
- A label-only print layout using the browser's Print / Save as PDF. Receipt printing is untouched.
- Label size presets: 40 × 30 mm, 50 × 30 mm and an A4 sheet grid. These are preview presets only and are labelled as such in the dialog. No printer or label stock is claimed compatible until you confirm the pilot shop's printer model and label width × height in mm, and one physical label has been printed and scanned.

### 4. Scan with camera in POS Sell
- A "Scan with camera" button next to the search box. Manual search, typed barcodes and USB scanning stay as they are.
- Each read goes through the same existing lookup and safety checks as a USB scan, so shop scoping, hidden-online products, stock limits and the "wrong shop" guard all behave identically.
- One read adds one unit. After each read the scanner pauses and shows what was added with a "Scan next" button, so a label held in view cannot add repeatedly, and scanning the same item again is a deliberate tap.
- Unknown barcode: clear message, nothing added. No sale is ever submitted by scanning, and the current draft sale is kept when the camera opens and closes.

## Technical details

- New `src/lib/domain/barcode.ts` (platform-neutral): Code 128 encoder (returns bar widths), internal-code generator, label copy validation, scan de-duplication rule. Covered by unit tests.
- New `src/components/site/barcode-scanner.tsx`: one shared camera dialog used by both the product form and POS. Uses the browser's built-in barcode reader where available and a bundled, self-hosted fallback decoder loaded only when the dialog opens (no third-party CDN, since those are unreliable on Myanmar networks). Client-only; nothing runs during server rendering.
- New `src/components/site/barcode-label.tsx`: SVG barcode, label preview and print sheet, plus a small `@media print` block in `src/styles.css` scoped to labels so the receipt rules are not affected.
- `src/routes/merchant.tsx`: product form only — the three buttons beside the Barcode field and the print dialog.
- `src/components/site/pos.tsx`: the existing Enter handler is split so a scanned code can be passed in directly; the camera button is added. Checkout, void, totals and stock logic are not touched.
- `src/lib/i18n/dict.ts`: new Myanmar and English labels and error messages.
- One new dependency for the fallback decoder.
- Docs: `roadmap.md`, `AGENTS.md` rule for the shared scanner and barcode domain file.
- Not touched: customer pages, checkout, reports, stock ledger, receipts, database, authentication, VPS configuration.

### Android: what I checked

- **Android Chrome (website):** needs no native change. Chrome asks for the camera itself when the button is tapped, and the site is served over HTTPS as the camera requires.
- **Installed Android app:** it does not handle camera permission today. The app is a shell that loads `https://bagomarket.shop`. Its built-in web view already knows how to ask Android for the camera when a page requests it, but Android only allows that for permissions the app declares, and the app currently declares Internet only. Nothing in the app uses the camera yet (photo upload uses the system file picker, which needs no permission).
- **Result:** camera scanning in the installed app needs a native change and a rebuilt, reinstalled APK. Without it, tapping "Scan with camera" in the app shows the "permission denied" message, and typing and USB scanners keep working.
- **What the native change is:** one extra step in the GitHub Actions build that adds the camera permission (marked "camera not required", so phones without one can still install) to the generated Android manifest. No new plugin, no change to app ID, icons, splash or signing. Because it is a new permission, Google Play will show it on the store listing, and users see a one-time "Allow camera?" prompt.
- **Not included in this build.** I will ask you separately before touching the workflow or rebuilding. The website feature does not depend on it.

## Testing

What I will check:
- Unit tests: Code 128 encoding against known reference patterns, generated code format, copy limits (0, 1, 20, 201, text), leading-zero preservation, "held in view adds once" rule, late scan result for another shop is discarded.
- Component tests with a simulated camera: scan fills only the Barcode field; replace confirmation; Cancel leaves the form unchanged; permission denied / no camera / unsupported messages; camera stops on close; POS cart goes 0 → 1 → 2 with a pause between; unknown barcode adds nothing; draft sale kept.
- Browser check of the label preview with 1 and 20 copies in Myanmar and English, desktop and phone width, light and dark, and that the rendered barcode decodes back to the same code.
- Duplicate rejection and shop-scoped lookup are verified against the existing database rules by reading them, and with test doubles; no live merchant records are written.

What I cannot check and will report as not tested:
- A real camera, a real printed label, a USB scanner, the label printer, Android Chrome on a real phone, and the installed Android app. Android Chrome and the installed app are reported as two separate lines, never as one.

### Signed-in testing: blocked for now

You asked for a dedicated test merchant with throwaway products in an isolated environment. I cannot confirm isolation, so no test writes will be made:
- The preview and the live VPS use the same single production database. There is no separate test database in this project.
- A test shop created there would sit beside the live pilot shop in live data, which is not isolated.

Until this is unblocked, checks stay on unit tests, component tests with a simulated camera, and browser checks with sample data that never reach the database. To unblock, one of:
1. You provide a separate test database (a second Supabase project with the same structure) for testing, or
2. You explicitly accept a clearly named test shop and test merchant inside the live database, removed afterwards. This is not isolated, so it needs your decision.

## Still open (not blocking the build)

1. Pilot shop label printer model and label width × height in mm, then one printed and scanned label.
2. Approval for the Android camera permission step and APK rebuild, asked separately after the website feature is reviewed.
3. Which option unblocks signed-in testing.

## Not approved yet

This plan is for review. No build, no production data change, no workflow change, no APK rebuild and no deployment happens until you approve.
