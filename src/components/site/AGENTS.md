# src/components/site rules

- `PageShell` switches to the merchant workspace shell only for a `merchant` role on `/merchant`: own header, no shopping bottom bar or Back button, and `.merchant-shell` zeroes `--bottom-nav-height` — shop tools and shopping navigation never mix, and fixed shop bars stay on the screen edge.
- A dialog opened from inside the chat message form must stop its own submit from bubbling — React bubbles portal events to the form and would send a message.
- `BarcodeScanner` is the only camera entry point: it asks for the camera on open, releases it on close/unmount, and pauses after every read. POS camera reads go through the same `scan()` lookup as typed/USB codes — never add a second lookup path.
- Barcode labels print from a `.label-sheet` portal on `<body>` with black-on-white literals (scanners need the contrast); its print rules are separate from `.receipt`, so neither layout can break the other.

- Shop layout options on ProductBrowser/ProductCard are opt-in; public category reads must fail visibly rather than bypass RLS.
- An unpaid Counter POS draft is browser-only, keyed by account + shop, and never blocks leaving; the pending-sale recovery record always wins over a draft on restore — a draft must never create a sale or move stock.
- Counter POS history and full screen live in the outer `PosSell`, outside the keyed sale session, so opening them cannot remount or clear the sale; full screen stays at the dialog layer so pop-ups open above it.
