import {ReviewGrant} from "./manual-payments"
import { useState, useEffect, type FormEvent } from "react";
import { UserPlus, UserCheck, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useApp } from "@/lib/app-state";
import {
  staffAccess,
  permissionGroups,
  staffTools,
  toolLabels,
  type Tool,
} from "@/lib/staff-access";
import { toast } from "sonner";

type Member = {
  id: string;
  email: string;
  active: boolean;
  name: string;
  orders: boolean;
  tools: Tool[];
};
type List = { members: Member[] };
export function StaffManagement({ shop }: { shop: string }) {
  const { session, t } = useApp();
  const [data, setData] = useState<List>();
  const [busy, setBusy] = useState(false);
  const [editor, edit] = useState(false);
  const [error, setError] = useState(false);
  const [refresh, again] = useState(0);
  const token = session?.access_token;
  useEffect(() => {
    let live = true;
    if (!token) return;
    staffAccess<List>("list", { shop })
      .then((d) => {
        if (live) {
          setData(d ?? undefined);
          setError(!d);
        }
      })
      .catch(() => {
        if (live) {
          setData(undefined);
          setError(true);
        }
      });
    return () => {
      live = false;
    };
  }, [shop, token, refresh]);
  useEffect(() => {
    const reload = () => again((n) => n + 1);
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, []);
  async function change(action: string, fields: Record<string, unknown>) {
    if (busy || !token) return;
    setBusy(true);
    try {
      const result = await staffAccess<
        List | { setup: true } | { duplicate: true } | { limited: true }
      >(action, { shop, ...fields });
      if (!result) throw Error();
      if ("setup" in result) return void toast.error(t("staff.setup"));
      if ("duplicate" in result) return void toast.error(t("staff.duplicate"));
      if ("limited" in result) return void toast.error(t("auth.rate_limited"));
      setData(result);
      edit(false);
    } catch {
      toast.error(t("common.error"));
    } finally {
      again((n) => n + 1);
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void change("add", {
      name: form.get("name"),
      email: form.get("email"),
      value: form.has("orders"),
      tools: staffTools.filter((k) => k !== "orders" && form.has(k)),
    });
  }
  if (!token || !data)
    return error ? (
      <Button variant="outline" onClick={() => again((n) => n + 1)}>
        {t("common.retry")}
      </Button>
    ) : (
      <p role="status">{t("common.loading")}</p>
    );
  return (
    <section className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">{t("staff.title")}</h2>
        <Button onClick={() => edit(true)} disabled={busy}>
          <UserPlus />
          {t("staff.add")}
        </Button>
      </div>
      {!data.members.length && (
        <p className="py-8 text-center text-muted-foreground">{t("staff.empty")}</p>
      )}
      {data.members.map((m) => (
        <article key={m.id} className="surface space-y-4 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 wrap-anywhere">
              <h3 className="font-semibold">{m.name}</h3>
              <p className="text-sm text-muted-foreground">{m.email}</p>
            </div>
            <span className={m.active ? "text-primary" : "text-destructive"}>
              {t(m.active ? "common.active" : "staff.disabled")}
            </span>
          </div>
          <div className="grid gap-x-6 divide-y border-y">
            {m.active&&m.orders&&<ReviewGrant id={shop} member={m.id}/>}
            {permissionGroups.map((group) => (
              <div key={group[0]}>
                {group.map((k, i) => (
                  <div
                    key={k}
                    className={
                      "flex min-h-12 items-center justify-between gap-2 py-2 text-sm " +
                      (i ? "pl-6" : "font-semibold")
                    }
                  >
                    <label className="flex-1" htmlFor={m.id + k}>
                      {t(k === "orders" ? "staff.view" : toolLabels[k])}
                    </label>
                    <Switch
                      id={m.id + k}
                      disabled={busy}
                      checked={k === "orders" ? m.orders : m.tools.includes(k)}
                      onCheckedChange={(value) =>
                        change("permission", { id: m.id, tool: k, value })
                      }
                    />
                  </div>
                ))}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              disabled={busy}
              variant="outline"
              onClick={() => {
                if (!m.active || window.confirm(t("staff.confirm")))
                  void change("enabled", { id: m.id, value: !m.active });
              }}
            >
              {m.active ? <UserX /> : <UserCheck />}
              {t(m.active ? "staff.disable" : "staff.enable")}
            </Button>
          </div>
        </article>
      ))}
      <Dialog
        open={editor}
        onOpenChange={(o) => {
          if (!busy) edit(o);
        }}
      >
        <DialogContent
          aria-describedby={undefined}
          className="max-h-[90dvh] max-w-md overflow-auto"
        >
          <DialogTitle>{t("staff.add")}</DialogTitle>
          <form onSubmit={submit} className="grid gap-4 text-sm">
            <label>
              {t("staff.name")}
              <Input placeholder={t("ph.name")} required pattern=".*\S.*" name="name" maxLength={80} autoComplete="off" />
            </label>
            <label>
              {t("staff.email")}
              <Input
                name="email"
                type="email"
                required
                maxLength={74}
                pattern="[a-zA-Z0-9][a-zA-Z0-9._+\-]{0,63}@[gG][mM][aA][iI][lL]\.[cC][oO][mM]"
                autoComplete="off"
                placeholder={t("ph.email")}
              />
            </label>
            <fieldset className="divide-y">
              <legend className="font-semibold">{t("staff.permissions")}</legend>
              {permissionGroups.map((group) => (
                <div key={group[0]}>
                  {group.map((k, i) => (
                    <label
                      key={k}
                      className={
                        "flex min-h-11 items-center gap-3 " + (i ? "pl-6" : "font-semibold")
                      }
                    >
                      <input type="checkbox" name={k} className="size-5 accent-primary" />
                      {t(k === "orders" ? "staff.view" : toolLabels[k])}
                    </label>
                  ))}
                </div>
              ))}
            </fieldset>
            <Button disabled={busy}>{t("common.save")}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
