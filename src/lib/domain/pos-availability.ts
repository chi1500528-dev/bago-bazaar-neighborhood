// Staff catalog permission exposes stock but has no server-side stock predicate.
// Filter authorized pages before applying the POS display cap.
export async function availablePage<T extends { stock: number }>(
  fetchPage: (offset: number, limit: number) => Promise<T[]>,
  availability: string,
  signal: AbortSignal,
  cap = Infinity,
) {
  const matches: T[] = [];
  const limit = 250;
  for (let offset = 0; ; offset += limit) {
    signal.throwIfAborted();
    const rows = await fetchPage(offset, limit);
    signal.throwIfAborted();
    for (const row of rows) {
      if (availability === "stock" ? row.stock > 0 : row.stock <= 0) matches.push(row);
      if (matches.length === cap) return matches;
    }
    if (rows.length < limit) return matches;
  }
}
