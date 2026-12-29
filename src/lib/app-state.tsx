import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { translate, type Lang, type TKey } from "@/lib/i18n/dict";
import { addToCart as addRule, type CartLine } from "@/lib/domain/rules";
import { subtractPurchase, type OrderIntent } from "@/lib/domain/checkout";
import { rolesQuery, type Role } from "@/lib/roles";

const noRoles: Role[] = [];

interface AppState {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (k: TKey, v?: Record<string, string | number>) => string;
  /** Pick Myanmar or English field, falling back to the other. */
  pick: (my?: string | null, en?: string | null) => string;
  township: string | null;
  setTownship: (id: string | null) => void;
  session: Session | null;
  authReady: boolean;
  authFailed: boolean;
  retryAuth: () => void;
  /** True once the signed-in account's roles are known (always true when signed out). */
  rolesReady: boolean;
  rolesFailed: boolean;
  roles: Role[];
  cart: CartLine[];
  addToCart: (l: CartLine) => "ok" | "out_of_stock";
  setQty: (productId: string, qty: number) => void;
  removeLine: (productId: string) => void;
  /** Empties only the cart in use now (the guest cart, or this account's cart). */
  clearCart: () => void;
  confirmPurchase: (intent: OrderIntent) => boolean;
}

const Ctx = createContext<AppState | null>(null);

function readLS<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [lang, setLangState] = useState<Lang>("my");
  const [township, setTownshipState] = useState<string | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authFailed, setAuthFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retryAuth = useCallback(() => {
    setAuthFailed(false);
    setAttempt((n) => n + 1);
  }, []);
  const currentCart = useRef<CartLine[]>([]);
  const cartKey = useRef("bm.cart");
  const pendingCarts = useRef(new Map<string, CartLine[]>());
  const unsaved = useRef(false);
  const updateCart = useCallback((change: (lines: CartLine[]) => CartLine[], confirmed = false) => {
    // Include additions from other tabs while checkout was open.
    const base = unsaved.current
      ? currentCart.current
      : readLS(cartKey.current, currentCart.current);
    const next = change(base);
    if (next === base) return true;
    try {
      localStorage.setItem(cartKey.current, JSON.stringify(next));
      pendingCarts.current.delete(cartKey.current);
      unsaved.current = false;
    } catch {
      // Keep the recovery key and original quantities together on failure.
      if (confirmed) return false;
      unsaved.current = true;
      pendingCarts.current.set(cartKey.current, next);
    }
    currentCart.current = next;
    setCart(next);
    return true;
  }, []);

  useEffect(() => {
    setLangState(readLS<Lang>("bm.lang", "my"));
    setTownshipState(readLS<string | null>("bm.township", null));
    const syncCart = (event?: StorageEvent) => {
      if (unsaved.current || (event?.key && event.key !== cartKey.current)) return;
      currentCart.current = readLS<CartLine[]>(cartKey.current, []);
      setCart(currentCart.current);
    };
    function restoreCart(account?: string) {
      const key = account ? "bm.cart." + account : "bm.cart";
      const switching = cartKey.current !== key;
      cartKey.current = key;
      const pending = pendingCarts.current.get(key);
      const saved = pending ?? readLS<CartLine[]>(key, []);
      unsaved.current = !!pending;
      currentCart.current = saved;
      setCart(saved);
      if (!account || !switching) return;
      // Bring the legacy/guest basket through sign-in once. Keep the original
      // line identity for any signed-in checkout already awaiting recovery.
      const guest = pendingCarts.current.get("bm.cart") ?? readLS<CartLine[]>("bm.cart", []);
      if (!guest.length) return;
      const combined = [...saved];
      for (const item of guest) {
        const i = combined.findIndex(
          (line) => line.shopId === item.shopId && line.productId === item.productId,
        );
        const prior = combined[i];
        if (!prior) combined.push(item);
        else if (!item.lineId || prior.lineId !== item.lineId)
          combined[i] = { ...prior, quantity: prior.quantity + item.quantity };
      }
      // Do not clear the source until the destination has been saved.
      if (updateCart(() => combined, true)) {
        pendingCarts.current.delete("bm.cart");
        try {
          localStorage.removeItem("bm.cart");
        } catch {
          /* keep the saved account basket */
        }
      }
    }
    window.addEventListener("storage", syncCart);
    // "Remember me" off: end the session when the browser was closed (sessionStorage gone).
    if (localStorage.getItem("bm.no-remember") && !sessionStorage.getItem("bm.alive")) {
      localStorage.removeItem("bm.no-remember");
      void supabase.auth.signOut({ scope: "local" });
    }
    sessionStorage.setItem("bm.alive", "1");
    let active = true;
    let observed = false;
    // Bound SDK initialization too (session lock, storage, token rotation). A null
    // INITIAL_SESSION can also mean a failed refresh. Wait for getSession's error.
    const fail = () => {
      if (!active || observed) return;
      active = false;
      setAuthFailed(true);
    };
    const deadline = setTimeout(fail, 15000);
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active || observed) return;
      clearTimeout(deadline);
      if (error) return fail();
      restoreCart(data.session?.user.id);
      setSession(data.session);
      setAuthReady(true);
    }, fail);
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (!active || (event === "INITIAL_SESSION" && !s)) return;
      observed = true;
      clearTimeout(deadline);
      setAuthReady(true);
      if (event === "SIGNED_OUT") sessionStorage.removeItem("bm-owner-landed");
      restoreCart(s?.user.id);
      setSession(s);
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        if (event !== "SIGNED_OUT") qc.invalidateQueries();
      }
    });
    return () => {
      active = false;
      clearTimeout(deadline);
      window.removeEventListener("storage", syncCart);
      data.subscription.unsubscribe();
    };
  }, [qc, updateCart, attempt]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const uid = session?.user.id;
  const roleResult = useQuery(rolesQuery(session));
  const rolesReady = authReady && (!session || roleResult.isFetchedAfterMount);
  const roles = rolesReady && roleResult.isSuccess ? roleResult.data : noRoles;
  const previousUid = useRef(uid);
  useEffect(() => {
    const previous = previousUid.current;
    previousUid.current = uid;
    if (!previous || previous === uid) return;
    qc.removeQueries({ queryKey: ["roles", previous], exact: true });
    qc.removeQueries({ queryKey: ["staff-landing", previous] });
    qc.removeQueries({ queryKey: ["staff-workspaces", previous] });
    qc.removeQueries({ queryKey: ["admin", previous] });
    for (const key of ["chat-inbox", "chat-thread", "chat-conversation", "notify-feed"]) {
      qc.removeQueries({ queryKey: [key, previous] });
    }
  }, [qc, uid]);

  // Load saved profile language once signed in.
  useEffect(() => {
    if (!uid) return;
    supabase
      .from("profiles")
      .select("language, township_id")
      .eq("id", uid)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.language === "my" || data?.language === "en") {
          setLangState(data.language);
          localStorage.setItem("bm.lang", JSON.stringify(data.language));
        }
      });
  }, [uid]);

  const setLang = useCallback(
    (l: Lang) => {
      setLangState(l);
      localStorage.setItem("bm.lang", JSON.stringify(l));
      if (uid)
        supabase
          .from("profiles")
          .update({ language: l })
          .eq("id", uid)
          .then(() => {});
    },
    [uid],
  );

  const setTownship = useCallback((id: string | null) => {
    setTownshipState(id);
    localStorage.setItem("bm.township", JSON.stringify(id));
  }, []);

  const value = useMemo<AppState>(
    () => ({
      lang,
      setLang,
      t: (k, v) => translate(lang, k, v),
      pick: (my, en) => (lang === "my" ? my || en || "" : en || my || ""),
      township,
      setTownship,
      session,
      authReady,
      authFailed,
      retryAuth,
      rolesReady,
      rolesFailed: roleResult.isError,
      roles,
      cart,
      addToCart: (l) => {
        let added = false;
        updateCart((lines) => {
          const result = addRule(lines, l);
          added = result.ok;
          return result.ok ? result.lines : lines;
        });
        return added ? "ok" : "out_of_stock";
      },
      setQty: (id, q) =>
        updateCart((lines) =>
          lines.map((line) => {
            if (line.productId !== id) return line;
            const quantity = Math.max(1, Math.min(q, line.stock));
            return {
              ...line,
              quantity,
              removed: (line.removed ?? 0) + Math.max(0, line.quantity - quantity),
            };
          }),
        ),
      removeLine: (id) => updateCart((lines) => lines.filter((line) => line.productId !== id)),
      clearCart: () => void updateCart((lines) => (lines.length ? [] : lines)),
      confirmPurchase: (intent) =>
        cartKey.current ===
          (intent.accountId === "guest" ? "bm.cart" : "bm.cart." + intent.accountId) &&
        updateCart((lines) => subtractPurchase(lines, intent), true),
    }),
    [
      lang,
      setLang,
      township,
      setTownship,
      session,
      authReady,
      authFailed,
      retryAuth,
      rolesReady,
      roleResult.isError,
      roles,
      cart,
      updateCart,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}
