export type PublicShopFields = {
  public_delivery_note?: string | null;
  public_pickup_note?: string | null;
  maps_embed_url?: string | null;
  maps_open_url?: string | null;
};

// Parse only the quoted src attribute. No DOM parsing, HTML insertion or preview request.
export function mapEmbed(input?: string | null) {
  const raw = input?.trim() ?? "";
  const snippet = /^<iframe\s+([^<>]+)>\s*<\/iframe>$/i.exec(raw);
  const src = snippet ? /(?:^|\s)src\s*=\s*(["'])([^"']+)\1/i.exec(snippet[1]!)?.[2] : raw;
  if (!src || !/^https:\/\/www\.google\.com\/maps\/embed\?pb=![a-zA-Z0-9!%+.,_~:=-]+$/.test(src))
    return null;
  return src;
}

export function mapLink(input?: string | null) {
  const raw = input?.trim() ?? "";
  if (/^https:\/\/maps\.app\.goo\.gl\/[a-zA-Z0-9_-]+(?:\?[a-zA-Z0-9_=&-]+)?$/.test(raw)) return raw;
  if (!/^https:\/\/(?:www\.)?google\.com\/maps\/(?:place\/|search\/|@|\?q=)[^\s<>"'\\]+$/.test(raw))
    return null;
  try {
    const url = new URL(raw);
    if (!/^\/maps\/(?:place\/|search\/|@|$)/.test(url.pathname)) return null;
    return url.href;
  } catch {
    return null;
  }
}
