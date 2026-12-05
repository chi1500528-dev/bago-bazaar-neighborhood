/* eslint-disable @typescript-eslint/no-explicit-any */
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Printer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { RequireAuth } from "@/components/site/shell";
import { useApp } from "@/lib/app-state";
import { normalizeReceipt } from "@/lib/domain/reports";
import { ReceiptPaper, type PaperShop } from "@/components/site/receipt-paper";
import { pos } from "@/lib/pos";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/site/bits";

export const Route = createFileRoute("/receipt/$id")({
  head: () => ({
    meta: [
      { title: "Receipt · Bago Market" },
      { name: "description", content: "Printable in-store sale receipt for Bago Market shops." },
      { property: "og:title", content: "Receipt · Bago Market" },
      { property: "og:description", content: "In-store sale receipt." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireAuth>
      <Receipt />
    </RequireAuth>
  ),
});

function Receipt() {
  const { id } = Route.useParams();
  const { t, session } = useApp();
  const [w, setW] = useState<58 | 80 | null>(null);
  const q = useQuery({
    queryKey: ["receipt", id, session?.user.id],
    enabled: !!session,
    staleTime: 0,
    retry: false,
    queryFn: async () => {
      const token = session!.access_token;
      const authorization = `Bearer ${token}`;
      const r = await pos.sale(id, token);
      if (!r.sale) return { issue: "err.generic" as const };
      if (!r.complete) return { issue: "rcpt.incomplete" as const };

      const full = await (supabase.from("shops") as any)
        .select("name,phone,address,logo_url,receipt_settings")
        .eq("id", r.sale.shop_id)
        .maybeSingle()
        .setHeader("Authorization", authorization);
      let shop: (PaperShop & { receipt_settings?: unknown }) | null = full.data;
      // Older databases may not have the receipt-settings column.
      if (full.error?.code === "42703") {
        const fallback = await supabase
          .from("shops")
          .select("name,phone,address,logo_url")
          .eq("id", r.sale.shop_id)
          .maybeSingle()
          .setHeader("Authorization", authorization);
        shop = fallback.error ? null : fallback.data;
      }
      if (!shop || (full.error && full.error.code !== "42703")) {
        return { issue: "err.generic" as const };
      }
      return { ...r, shop, settings: normalizeReceipt(shop?.receipt_settings) };
    },
  });
  if (q.isFetching)
    return <p className="py-16 text-center text-sm text-muted-foreground">{t("common.loading")}</p>;
  if (q.isError || !q.data || q.data.issue)
    return (
      <div className="no-print">
        <EmptyState
          text={t(q.data?.issue ?? "err.generic")}
          action={
            <Button variant="outline" onClick={() => void q.refetch()}>
              {t("common.retry")}
            </Button>
          }
        />
      </div>
    );
  const width = w ?? q.data.settings.paper_width;
  return (
    <div className="sale-receipt mx-auto max-w-md py-6">
      <div className="no-print mb-4 flex flex-wrap items-center gap-2">
        <span className="ml-auto text-sm text-muted-foreground">{t("pos.width")}</span>
        {([58, 80] as const).map((x) => (
          <Button
            key={x}
            size="sm"
            variant={width === x ? "default" : "outline"}
            aria-pressed={width === x}
            onClick={() => setW(x)}
          >
            {x}mm
          </Button>
        ))}
        <Button size="sm" onClick={() => window.print()}>
          <Printer className="size-4" />
          {t("pos.print")}
        </Button>
      </div>
      <ReceiptPaper
        shop={q.data.shop}
        sale={q.data.sale}
        items={q.data.items}
        s={q.data.settings}
        width={width}
      />
    </div>
  );
}
