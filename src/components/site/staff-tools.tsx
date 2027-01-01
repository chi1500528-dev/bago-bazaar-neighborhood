import { ShopShell } from "./shop-shell";
import { shopTabs } from "./shop-tabs";
import { PosSell, confirmLeavePos } from "./pos";
import { MerchantProducts, MerchantOrders } from "@/routes/merchant";
import { ChatInbox } from "./chat";
import { MerchantReports } from "./reports";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { staffAccess, permittedTabs, type StaffTab, type Assignment } from "@/lib/staff-access";
import { staffUnreadKey, workspace, type StaffScope } from "@/lib/staff-workspace";
import { Button } from "@/components/ui/button";
import { useApp } from "@/lib/app-state";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
export function StaffTools({ shop, account, homeRef }: {
  shop: Assignment;
  account: string;
  homeRef: Ref<() => void>;
}) {
  const { t } = useApp();
  const allowed = permittedTabs(shop);
  const [tab, set] = useState<StaffTab>();
  const selected = tab && allowed.includes(tab) ? tab : allowed[0];
  const panel = useRef<HTMLDivElement>(null);
  useImperativeHandle(homeRef, () => () => {
    if (!selected) return;
    if (selected !== allowed[0]) {
      if (panel.current?.querySelector("[data-staff-draft]")) {
        toast.info(t("merchant.unsaved"));
        return;
      }
      set(undefined);
    }
    window.scrollTo(0, 0);
  });
  const cache = useQueryClient();
  const recheck = () => void cache.invalidateQueries({ queryKey: ["staff-workspaces", account] });
  useEffect(() => {
    if (tab && !allowed.includes(tab)) set(undefined);
  }, [tab, allowed]);
  const staff = { account, shop, recheck };
  const shopId = "staff:" + shop.membership;
  const canChat = allowed.includes("chat");
  const unread = useQuery({
    queryKey: staffUnreadKey(staff),
    enabled: canChat,
    queryFn: () => workspace<number>(staff, "unread"),
    refetchInterval: 15000,
    refetchOnWindowFocus: "always",
    gcTime: 0,
    retry: false,
  });
  if (!selected) return <p role="status" className="surface mx-auto my-4 max-w-md p-4 text-center">{t("staff.none")}</p>;
  const tiles = shopTabs(t, {
    newOrders: 0,
    shopMessages: canChat && unread.isSuccess ? unread.data : 0,
  });
  const identity = (
    <div className="min-w-0 wrap-anywhere">
      <h1 className="font-semibold">{shop.shop}</h1>
      <p className="text-sm text-muted-foreground">
        {shop.name} · {t("staff.workspace")}
      </p>
    </div>
  );
  return (
    <ShopShell<StaffTab>
      active={selected}
      tiles={allowed.map((id) => ({
        ...tiles.find((x) => x.id === (id === "pos" ? "sell" : id))!,
        id,
      }))}
      Item={({ id, ...props }) => (
        <button
          type="button"
          onClick={() => {
            if (selected !== "pos" || id === selected || confirmLeavePos(t)) set(id);
          }}
          {...props}
        />
      )}
      identity={identity}
      header={<div className="mb-2 border-b pb-2 md:hidden">{identity}</div>}
    >
      <div ref={panel} key={JSON.stringify([shop.membership, shop.orders, shop.tools])}>
        {selected === "pos" && (
          <div className="pos-page min-w-0">
            <StaffRegister staff={staff} shopId={shopId} />
          </div>
        )}
        {selected === "reports" && <MerchantReports staff={staff} />}
        {selected === "orders" && (
          <MerchantOrders shopId={shopId} initialView={null} staff={staff} />
        )}
        {selected === "products" && (
          <MerchantProducts shop={{ id: shopId }} initialFilter="all" staff={staff} />
        )}
        {selected === "chat" && <ChatInbox side="shop" shopId={shopId} staff={staff} />}
      </div>
    </ShopShell>
  );
}

// Recover a sale frozen by the previous register before starting a new ticket.
function StaffRegister({ staff, shopId }: { staff: StaffScope; shopId: string }) {
  const { t } = useApp();
  const key = "bm.staff.sale." + staff.account + "." + staff.shop.membership;
  const [raw, setRaw] = useState(() => {
    try {
      return localStorage.getItem(key);
    } catch {
      return "";
    }
  });
  const [busy, setBusy] = useState(false);
  if (raw === null) return <PosSell staff={staff} shopId={shopId} />;
  async function recover() {
    setBusy(true);
    try {
      const { op, args } = JSON.parse(raw || "");
      if (
        op !== "sale" ||
        args.membership !== staff.shop.membership ||
        args.slug !== staff.shop.slug ||
        !args.key
      )
        throw new Error();
      const receipt = await staffAccess<{ sale_number: number }>("sale", args);
      if (!receipt?.sale_number || localStorage.getItem(key) !== raw) throw new Error();
      localStorage.removeItem(key);
      toast.success(t("pos.done", { n: receipt.sale_number }));
      setRaw(null);
    } catch {
      staff.recheck();
      toast.error(t("err.generic"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button disabled={busy} onClick={recover}>
      {t("pos.retry")}
    </Button>
  );
}
