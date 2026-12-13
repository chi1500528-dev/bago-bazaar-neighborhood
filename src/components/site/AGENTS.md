# src/components/site rules

- `PageShell` picks the workspace (Marketplace, My Shop, Admin) with `workspaceForPath` in `src/lib/domain/workspace.ts`: My Shop and Admin get their own header, no shopping bottom bar, and `.merchant-shell` zeroes `--bottom-nav-height` — shop/admin tools and shopping navigation never mix, and fixed shop bars stay on the screen edge. Until roles are known those paths render a neutral header, never shopping navigation.
- `WorkspaceSwitcher` is the only cross-workspace link (header, all widths); it lists workspaces from `availableWorkspaces(roles)` and is not authorization — routes and RLS still decide access.
- There is no shared Back row. Detail screens put `BackArrow` beside their title: `history` mode returns to the originating list (router restores scroll), with an in-app fallback for direct links. List state that Back must restore lives in the URL and changes with `replace` so filters never add Back steps.
- Rows that stay reachable while a list scrolls use `.sticky-controls` (under the header via `--shell-header-height`); pin only the compact search/filter row, never covers, titles or secondary actions.
- A dialog opened from inside the chat message form must stop its own submit from bubbling — React bubbles portal events to the form and would send a message.
- `BarcodeScanner` is the only camera entry point: it asks for the camera on open, releases it on close/unmount, and pauses after every read. POS camera reads go through the same `scan()` lookup as typed/USB codes — never add a second lookup path.
- Barcode labels print from a `.label-sheet` portal on `<body>` with black-on-white literals (scanners need the contrast); its print rules are separate from `.receipt`, so neither layout can break the other.

- Shop layout options on ProductBrowser/ProductCard are opt-in; public category reads must fail visibly rather than bypass RLS.
- An unpaid Counter POS draft is browser-only, keyed by account + shop, and never blocks leaving; the pending-sale recovery record always wins over a draft on restore — a draft must never create a sale or move stock.
- Counter POS history and full screen live in the outer `PosSell`, outside the keyed sale session, so opening them cannot remount or clear the sale; full screen stays at the dialog layer so pop-ups open above it.
- A customer's `OrderDetail` renders nothing from the query cache: it re-reads the order on every open and shows loading (or retry on failure) until that read succeeds — a remembered status must never flash. The customer list keys its open order to the tab/filter/page it was picked from.
- `ProductQuickView` opens only from public shop pages (`ProductCard` `onOpen` is opt-in; the card link still points at `/p/$id`). The open product is the shop URL's `view` param pushed as its own history step, so phone Back closes it first; closing steps back only when this page pushed that step, otherwise it replaces. Filter changes keep using `replace`.
