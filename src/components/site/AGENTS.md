# src/components/site rules

- `PageShell` switches to the merchant workspace shell only for a `merchant` role on `/merchant`: own header, no shopping bottom bar or Back button, and `.merchant-shell` zeroes `--bottom-nav-height` — shop tools and shopping navigation never mix, and fixed shop bars stay on the screen edge.
- A dialog opened from inside the chat message form must stop its own submit from bubbling — React bubbles portal events to the form and would send a message.
