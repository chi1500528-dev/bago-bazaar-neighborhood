# Android custom source

- Keep MainActivity in the package declared by capacitor.config.ts and copy it after cap sync on every clean Android build; generated Android source is not tracked.
- Disable overscroll only on Capacitor's WebView after BridgeActivity initialization; leave parents and touch handling unchanged until device evidence warrants a separate change.