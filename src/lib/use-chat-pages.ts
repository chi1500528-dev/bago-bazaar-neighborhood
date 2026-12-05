import { useRef, useState } from "react";
import { useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import {
  CHAT_PAGE_SIZE,
  compareCursor,
  mergeChatRows,
  type Cursor,
  type PageRequest,
} from "@/lib/chat-data";

type Newest<Row> = { rows: Row[]; hasOlder: boolean };

export function useChatPages<Row extends { id: string }>(
  key: QueryKey,
  cursorOf: (row: Row) => Cursor,
  getPage: (request: PageRequest, signal?: AbortSignal) => Promise<Row[]>,
  interval: number,
) {
  const qc = useQueryClient();
  const [older, setOlder] = useState<{ rows: Row[]; hasOlder: boolean }>();
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState(false);
  const loading = useRef(false);
  const newest = useQuery({
    queryKey: key,
    refetchInterval: interval,
    refetchOnWindowFocus: true,
    retry: false,
    queryFn: async ({ signal }): Promise<Newest<Row>> => {
      const previous = qc.getQueryData<Newest<Row>>(key);
      const page = await getPage({ direction: "latest" }, signal);
      const head = page.slice(0, CHAT_PAGE_SIZE);
      if (!previous?.rows.length) return { rows: head, hasOlder: page.length > CHAT_PAGE_SIZE };

      // If a burst moved the whole window, fill the gap before merging the windows.
      const bridge: Row[] = [];
      const oldestHead = head.at(-1);
      let after = cursorOf(previous.rows[0]!);
      while (oldestHead && compareCursor(after, cursorOf(oldestHead)) < 0) {
        const next = await getPage({ direction: "newer", cursor: after }, signal);
        if (!next.length) break;
        bridge.push(...next);
        after = cursorOf(next.at(-1)!);
      }
      return {
        rows: mergeChatRows(cursorOf, previous.rows, bridge, head),
        hasOlder: previous.hasOlder,
      };
    },
  });
  const records = mergeChatRows(cursorOf, older?.rows ?? [], newest.data?.rows ?? []);
  const hasOlder = older?.hasOlder ?? newest.data?.hasOlder ?? false;
  const oldest = older?.rows.at(-1) ?? newest.data?.rows.at(-1);
  const loadOlder = async (beforeRender?: () => void) => {
    if (!oldest || !hasOlder || loading.current) return;
    loading.current = true;
    setLoadingOlder(true);
    setOlderError(false);
    try {
      const page = await getPage({ direction: "older", cursor: cursorOf(oldest) });
      beforeRender?.();
      setOlder({
        rows: [...(older?.rows ?? []), ...page.slice(0, CHAT_PAGE_SIZE)],
        hasOlder: page.length > CHAT_PAGE_SIZE,
      });
    } catch {
      setOlderError(true);
    } finally {
      loading.current = false;
      setLoadingOlder(false);
    }
  };
  return { newest, records, hasOlder, loadOlder, loadingOlder, olderError };
}
