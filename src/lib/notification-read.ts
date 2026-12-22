import { useCallback, useEffect, useState } from "react";
import {
  emptyReadState,
  parseReadState,
  type ReadState,
} from "@/lib/domain/notifications";

/**
 * Read marks for the Notifications page: one record per account in this browser. They are not
 * synced between devices (see supabase/pending/notification-reads.sql for the reviewed draft).
 */
const keyFor = (account: string) => "bm.notif-read." + account;

export function useNotificationReads(account: string | undefined) {
  const [state, setState] = useState<ReadState>(emptyReadState);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(false);
    if (!account) return;
    const load = () => {
      try {
        setState(parseReadState(JSON.parse(localStorage.getItem(keyFor(account)) ?? "null")));
      } catch {
        setState(emptyReadState);
      }
      setReady(true);
    };
    load();
    const sync = (event: StorageEvent) => {
      if (event.key === keyFor(account)) load();
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [account]);
  const update = useCallback(
    (change: (previous: ReadState) => ReadState) => {
      if (!account) return;
      setState((previous) => {
        const next = change(previous);
        if (next === previous) return previous;
        try {
          localStorage.setItem(keyFor(account), JSON.stringify(next));
        } catch {
          // Storage is full or blocked: keep showing the item unread rather than pretend.
          return previous;
        }
        return next;
      });
    },
    [account],
  );
  return { state, ready, update };
}
