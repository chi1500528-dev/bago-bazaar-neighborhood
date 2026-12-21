import { orderBaseline } from "./order-events";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/app-state";
import {
  conversationCursor,
  getConversationPage,
  isUnread,
  mergeChatRows,
  type Conversation,
} from "@/lib/chat-data";

const SOUND_KEY = "bm.sound";
let ctx: AudioContext | null = null;

function audio() {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  return ctx;
}

export function soundOn() {
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}
export function setSoundOn(on: boolean) {
  try {
    localStorage.setItem(SOUND_KEY, on ? "on" : "off");
  } catch {
    /* ignore */
  }
}

/** Soft two-note bell, generated in code (no file to download). */
export function playChime(kind: "message" | "order" = "message") {
  if (!soundOn()) return;
  const a = audio();
  if (!a) return;
  if (a.state === "suspended") void a.resume();
  const notes = kind === "order" ? [784, 988, 1319] : [880, 1175];
  notes.forEach((f, i) => {
    const t = a.currentTime + i * 0.16;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = "sine";
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + 0.65);
  });
  try {
    navigator.vibrate?.(kind === "order" ? [120, 60, 120] : 80);
  } catch {
    /* ignore */
  }
}

type OrderLite = {
  id: string;
  shop_id: string;
  customer_id: string;
  status: string;
  recipient_name: string;
  created_at: string;
  updated_at: string;
};
type Feed = {
  me: string;
  myShops: string[];
  convs: Conversation[];
  olderConvs: Conversation[];
  olderCheckedAt: number;
  placements: { id: string; shop_id: string; created_at: string; order_no: number }[];
  orders: OrderLite[];
};
const recentCount = 100;

export function useNotifyFeed() {
  const { session } = useApp();
  const me = session?.user.id;
  const qc = useQueryClient();
  const key = ["notify-feed", me] as const;
  return useQuery({
    queryKey: key,
    enabled: !!me,
    refetchInterval: 8000,
    refetchIntervalInBackground: true,
    queryFn: async ({ signal }): Promise<Feed> => {
      const token = session!.access_token;
      const authorization = `Bearer ${token}`;
      const previous = qc.getQueryData<Feed>(key);
      const shops = await supabase
        .from("shops")
        .select("id")
        .eq("owner_id", me!)
        .setHeader("Authorization", authorization)
        .abortSignal(signal);
      if (shops.error || !shops.data) throw shops.error ?? Error("Missing shops");
      const myShops = (shops.data ?? []).map((s) => s.id);
      let oq = supabase
        .from("orders")
        .select("id, shop_id, customer_id, status, recipient_name, created_at, updated_at")
        .order("updated_at", { ascending: false })
        .limit(100);
      oq = myShops.length
        ? oq.or(`customer_id.eq.${me},shop_id.in.(${myShops.join(",")})`)
        : oq.eq("customer_id", me!);
      const [convs, orders, latest] = await Promise.all([
        getConversationPage(token, null, { direction: "latest" }, signal, recentCount).catch(
          () => previous?.convs ?? [],
        ),
        oq.setHeader("Authorization", authorization).abortSignal(signal),
        Promise.all(
          myShops.map(async (shop) => {
            // Stable placement order, independent of the status-change window.
            const since = previous?.placements.find((p) => p.shop_id === shop)?.created_at;
            const result: Feed["placements"] = [];
            for (let offset = 0; ; offset += 100) {
              let q = supabase
                .from("orders")
                .select("id,shop_id,created_at,order_no")
                .eq("shop_id", shop);
              if (since) q = q.gte("created_at", since);
              const { data, error } = await q
                .order("created_at", { ascending: false })
                .order("id")
                .range(offset, offset + 99)
                .setHeader("Authorization", authorization)
                .abortSignal(signal);
              if (error || !data) throw error ?? Error("Missing placements");
              result.push(...data);
              if (
                data.length < 100 ||
                (!since &&
                  !previous?.myShops.includes(shop) &&
                  result[0]?.created_at !== result.at(-1)?.created_at)
              )
                return result;
            }
          }),
        ),
      ]);
      if (orders.error || !orders.data) throw orders.error ?? Error("Missing orders");
      const boundary = convs.at(-1);
      const latestIds = new Set(convs.map((row) => row.id));
      let olderCheckedAt = previous?.olderCheckedAt ?? 0;
      let olderConvs =
        convs.length === recentCount
          ? mergeChatRows(
              conversationCursor,
              previous?.olderConvs ?? [],
              previous?.convs ?? [],
            ).filter((row) => !latestIds.has(row.id))
          : [];
      // Alert at the existing cadence. Read older badges less often and only when visible.
      if (
        convs.length === recentCount &&
        boundary &&
        typeof document !== "undefined" &&
        !document.hidden &&
        Date.now() - olderCheckedAt >= 60_000
      ) {
        olderCheckedAt = Date.now();
        olderConvs = await olderNotificationConversations(token, signal, boundary).catch(
          () => olderConvs,
        );
      }
      return {
        me: me!,
        myShops,
        convs,
        olderConvs,
        olderCheckedAt,
        placements: latest.flat(),
        orders: (orders.data ?? []) as OrderLite[],
      };
    },
  });
}

async function olderNotificationConversations(
  token: string,
  signal: AbortSignal,
  boundary: Conversation,
) {
  const rows: Conversation[] = [];
  const batchSize = 500;
  while (true) {
    const last = rows.at(-1) ?? boundary;
    const batch = await getConversationPage(
      token,
      null,
      { direction: "older", cursor: conversationCursor(last) },
      signal,
      batchSize,
    );
    rows.push(...batch);
    if (batch.length < batchSize) return rows;
  }
}

export function sideOf(c: Conversation, me: string): "customer" | "shop" {
  return c.customer_id === me ? "customer" : "shop";
}

/** Counts used by badges. */
export function useUnreadCounts(shopId?: string) {
  const f = useNotifyFeed().data;
  if (!f) return { messages: 0, shopMessages: 0, newOrders: 0 };
  const unread = [...f.convs, ...f.olderConvs].filter((c) => isUnread(c, sideOf(c, f.me)));
  return {
    messages: unread.filter((c) => c.customer_id === f.me).length,
    shopMessages: unread.filter((c) => c.customer_id !== f.me && (!shopId || c.shop_id === shopId))
      .length,
    newOrders: f.orders.filter((o) => f.myShops.includes(o.shop_id) && o.status === "pending")
      .length,
  };
}

/** Mounted once: compares each poll with the last one and alerts on anything new. */
export function Notifier() {
  const { t } = useApp();
  const navigate = useNavigate();
  const feed = useNotifyFeed();
  const baseline = useRef(orderBaseline());
  const prev = useRef<{ me: string; msg: Map<string, string>; ord: Map<string, string> } | null>(
    null,
  );
  const [, force] = useState(0);

  // Unlock audio on first tap (browsers block sound until the user interacts).
  useEffect(() => {
    const unlock = () => {
      const a = audio();
      if (a?.state === "suspended") void a.resume();
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    const f = feed.data;
    if (!f) {
      prev.current = null;
      baseline.current = orderBaseline();
      return;
    }
    const msg = new Map(f.convs.map((c) => [c.id, c.last_message_at]));
    const ord = new Map(f.orders.map((o) => [o.id, o.status]));
    const fresh = baseline.current(f.me, f.myShops, f.placements);
    const p = prev.current;
    prev.current = { me: f.me, msg, ord };
    if (!p || p.me !== f.me) return; // first load: no alerts for old items
    let sound: "message" | "order" | null = null;
    for (const c of f.convs) {
      const side = sideOf(c, f.me);
      if (p.msg.get(c.id) !== c.last_message_at && isUnread(c, side)) {
        const from =
          side === "shop" ? c.customer_name || t("chat.customer") : (c.shops?.name ?? "");
        const viewing =
          typeof window !== "undefined" &&
          (window.location.pathname === "/messages" || window.location.pathname === "/merchant");
        if (!viewing)
          toast(`${t("notify.new_message")} · ${from}`, {
            description: c.last_message ?? "",
            action: {
              label: t("notify.open"),
              onClick: () =>
                side === "shop"
                  ? navigate({ to: "/merchant", search: { tab: "chat" } })
                  : navigate({ to: "/messages" }),
            },
          });
        sound ??= "message";
      }
    }
    for (const o of f.placements) {
      if (!fresh.delete(o.id)) continue;
      toast.success(`${t("notify.new_order")} · ${"#" + o.order_no}`, {
        action: {
          label: t("notify.open"),
          onClick: () =>
            navigate({
              to: "/merchant",
              search: { tab: "orders", orderShop: o.shop_id, orderId: o.id },
            }),
        },
      });
      sound = "order";
    }
    for (const o of f.orders) {
      const before = p.ord.get(o.id);
      const mine = f.myShops.includes(o.shop_id);
      if (o.customer_id === f.me && !mine && before !== undefined && before !== o.status) {
        toast(`${t("notify.order_update")}: ${t(`status.${o.status}` as "status.pending")}`, {
          action: {
            label: t("notify.open"),
            onClick: () => navigate({ to: "/orders/$id", params: { id: o.id } }),
          },
        });
        sound ??= "message";
      }
    }
    if (sound) {
      playChime(sound);
      force((n) => n + 1);
    }
  }, [feed.data, t, navigate]);

  return null;
}
