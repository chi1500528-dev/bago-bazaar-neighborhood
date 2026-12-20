export function orderTime(iso: string, lang: string) {
  return new Date(iso).toLocaleString(lang === "my" ? "my-MM" : "en-GB", {
    timeZone: "Asia/Yangon",
    dateStyle: "medium",
    timeStyle: "short",
  });
}
type Row = { id: string; shop_id: string; created_at: string };
export function orderBaseline() {
  const watermarks = new Map<string, { time: number; ids: Set<string> }>();
  return (account: string, shops: string[], rows: Row[] | null) => {
    const fresh = new Set<string>();
    if (!rows) return fresh;
    for (const key of watermarks.keys())
      if (!shops.some((shop) => key === account + ":" + shop)) watermarks.delete(key);
    for (const shop of shops) {
      const key = account + ":" + shop,
        last = watermarks.get(key);
      const current = rows.filter((r) => r.shop_id === shop);
      let time = last?.time ?? -Infinity;
      let ids = new Set(last?.ids);
      for (const row of current) {
        const t = Date.parse(row.created_at);
        if (!Number.isFinite(t)) continue;
        if (last && (t > last.time || (t === last.time && !last.ids.has(row.id))))
          fresh.add(row.id);
        if (t > time) {
          time = t;
          ids.clear();
        }
        if (t === time) ids.add(row.id);
      }
      watermarks.set(key, { time, ids });
    }
    return fresh;
  };
}
