import { DateChoice } from "@/components/ui/date-choice";
import { Choice } from "@/components/ui/choice";
import { HomeBanner } from "./home-banner";
import { desktopArt, shopTarget, currentBanner } from "@/lib/domain/mobile-home";
import { brandingAssets } from "@/lib/branding-assets";
import { useState, useRef, type ComponentProps } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useApp } from "@/lib/app-state";
import {
  promotionDay,
  promotionDayBoundary,
  promotionDestination,
  validCategoryParent,
  validPromotionWindow,
} from "@/lib/domain/admin-content";
import { yangonToday } from "@/lib/domain/reports";
import type { TKey } from "@/lib/i18n/dict";
import { EmptyState, ErrorBox, MediaImg } from "@/components/site/bits";
import { ImageField } from "@/components/site/upload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type Cat = Database["public"]["Tables"]["categories"]["Row"];
type Promo = Database["public"]["Tables"]["promotions"]["Row"];
export type AdminScope = { account: string; authorization: string };

function useAdminContent<Row>(
  { account }: AdminScope,
  key: "categories" | "promotions",
  load: (
    from: number,
    to: number,
    signal: AbortSignal,
  ) => PromiseLike<{ data: Row[] | null; error: unknown }>,
) {
  return useQuery({
    queryKey: ["admin", account, key],
    retry: false,
    queryFn: async ({ signal }) => {
      const rows: Row[] = [];
      for (let start = 0; ; start += 500) {
        const { data, error } = await load(start, start + 499, signal);
        if (error) throw error;
        rows.push(...(data ?? []));
        if (!data || data.length < 500) return rows;
      }
    },
  });
}

function AdminField({ text, ...props }: ComponentProps<typeof Input> & { text: string }) {
  return (
    <label className="block space-y-1.5 text-sm font-medium">
      <span>{text}</span>
      <Input {...props} />
    </label>
  );
}

export function Categories(scope: AdminScope) {
  const { t, pick } = useApp();
  const qc = useQueryClient();
  const [edit, setEdit] = useState<Partial<Cat> | null>(null);
  const [issue, setIssue] = useState<TKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const inFlight = useRef(false);
  const q = useAdminContent(scope, "categories", (from, to, signal) =>
    supabase
      .from("categories")
      .select("*")
      .order("sort")
      .order("id")
      .range(from, to)
      .setHeader("Authorization", scope.authorization)
      .abortSignal(signal),
  );
  const all = q.data ?? [];
  const roots = all.filter((category) => category.parent_id === null);
  const rootIds = new Set(roots.map(({ id }) => id));
  const legacy = all.filter((category) => category.parent_id && !rootIds.has(category.parent_id));
  const parents = roots.filter((category) => validCategoryParent(all, edit?.id, category.id));
  const open = (record: Partial<Cat> | null) => {
    setIssue(null);
    setEdit(record);
  };
  const save = async () => {
    if (!edit || inFlight.current || uploading) return;
    const nameMy = edit.name_my?.trim();
    const nameEn = edit.name_en?.trim();
    if (!nameMy || !nameEn) {
      setIssue("admin.category_names_required");
      return;
    }
    if (!validCategoryParent(all, edit.id, edit.parent_id ?? null)) {
      setIssue("admin.category_parent_invalid");
      return;
    }
    const slugBase = nameEn
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const payload = {
      name_my: nameMy,
      name_en: nameEn,
      parent_id: edit.parent_id ?? null,
      sort: edit.sort ?? 0,
      is_active: edit.is_active ?? true,
      image_url: edit.image_url ?? null,
      slug: edit.slug ?? `${slugBase || "category"}-${crypto.randomUUID().slice(0, 8)}`,
    };
    setIssue(null);
    inFlight.current = true;
    setBusy(true);
    try {
      const request = edit.id
        ? supabase.from("categories").update(payload).eq("id", edit.id)
        : supabase.from("categories").insert(payload);
      const { data, error } = await request
        .select("id")
        .maybeSingle()
        .setHeader("Authorization", scope.authorization);
      if (error || !data) setIssue("admin.write_unconfirmed");
      else {
        open(null);
        toast.success(t("admin.saved"));
      }
      void qc.invalidateQueries({ queryKey: ["admin", scope.account, "categories"] });
      void qc.invalidateQueries({ queryKey: ["categories"] });
    } catch {
      setIssue("admin.write_unconfirmed");
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  };
  const row = (category: Cat, depth = 0) => (
    <li
      key={category.id}
      className="flex items-center gap-3 p-3"
      style={{ paddingInlineStart: 12 + depth * 16 }}
    >
      <span className="w-6 shrink-0 text-xs text-muted-foreground">{category.sort}</span>
      <span className="min-w-0 flex-1 break-words text-sm">
        {pick(category.name_my, category.name_en)}
      </span>
      {!category.is_active && (
        <span className="text-xs text-muted-foreground">{t("common.inactive")}</span>
      )}
      <Button size="sm" variant="outline" onClick={() => open(category)}>
        {t("common.edit")}
      </Button>
    </li>
  );
  if (q.isPending) return <p role="status">{t("common.loading")}</p>;
  if (q.isError) return <ErrorBox onRetry={() => void q.refetch()} />;
  return (
    <div>
      <Button className="mb-3" onClick={() => open({ is_active: true, sort: 0 })}>
        {t("common.add")}
      </Button>
      {!all.length && <EmptyState text={t("common.none_yet")} />}
      {roots.length > 0 && (
        <ul className="surface divide-y shadow-marketplace">
          {roots.flatMap((root) => [
            row(root),
            ...all
              .filter((category) => category.parent_id === root.id)
              .map((category) => row(category, 1)),
          ])}
        </ul>
      )}
      {legacy.length > 0 && (
        <div className="mt-4 space-y-2">
          <h2 className="text-sm font-semibold">{t("admin.category_recovery")}</h2>
          <p className="text-sm text-muted-foreground">{t("admin.category_recovery_help")}</p>
          <ul className="surface divide-y shadow-marketplace">
            {legacy.map((category) => row(category))}
          </ul>
        </div>
      )}
      <Dialog
        open={!!edit}
        onOpenChange={(visible) => {
          if (!visible && !busy && !uploading) open(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("admin.categories")}</DialogTitle>
          </DialogHeader>
          {edit && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <fieldset className="min-w-0 space-y-3" disabled={busy || uploading}>
                <AdminField
                  text={t("admin.name_my")}
                  placeholder={t("ph.category")}
                  value={edit.name_my ?? ""}
                  onChange={(event) => setEdit({ ...edit, name_my: event.target.value })}
                />
                <AdminField
                  text={t("admin.name_en")}
                  placeholder={t("ph.category")}
                  value={edit.name_en ?? ""}
                  onChange={(event) => setEdit({ ...edit, name_en: event.target.value })}
                />
                <label className="block space-y-1.5 text-sm font-medium">
                  <span>{t("admin.parent")}</span>
                  <Choice aria-label={t("admin.parent")}
                    className="field-select w-full"
                    value={edit.parent_id ?? ""}
                    onValueChange={(v) =>
                      setEdit({ ...edit, parent_id: v || null })
                    }
                  >
                    <option value="">{t("admin.category_root")}</option>
                    {edit.parent_id && !parents.some((parent) => parent.id === edit.parent_id) && (
                      <option value={edit.parent_id} disabled>
                        {t("admin.category_parent_invalid")}
                      </option>
                    )}
                    {parents.map((parent) => (
                      <option key={parent.id} value={parent.id}>
                        {pick(parent.name_my, parent.name_en)}
                      </option>
                    ))}
                  </Choice>
                </label>
                <AdminField
                  text={t("admin.sort")}
                  placeholder={t("ph.quantity")}
                  type="number"
                  min={0}
                  max={2147483647}
                  value={edit.sort ?? 0}
                  onChange={(event) => setEdit({ ...edit, sort: Number(event.target.value) })}
                />
                <ImageField
                  label={t("admin.image")}
                  value={edit.image_url ? [edit.image_url] : []}
                  disabled={busy}
                  onBusyChange={setUploading}
                  onChange={(paths) =>
                    setEdit((current) => current && { ...current, image_url: paths[0] ?? null })
                  }
                />
                <label className="flex items-center gap-2 text-sm">
                  <Switch
                    checked={edit.is_active ?? true}
                    onCheckedChange={(active) => setEdit({ ...edit, is_active: active })}
                  />
                  {t("common.active")}
                </label>
                {issue && (
                  <p role="alert" className="text-sm text-destructive">
                    {t(issue)}
                  </p>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => open(null)}>
                    {t("common.cancel")}
                  </Button>
                  <Button type="submit">{busy ? t("common.loading") : t("common.save")}</Button>
                </div>
              </fieldset>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function Promotions(scope: AdminScope) {
  const { t, pick } = useApp();
  const qc = useQueryClient();
  const [edit, setEdit] = useState<Partial<Promo> | null>(null);
  const [remove, setRemove] = useState<Promo | null>(null);
  const [issue, setIssue] = useState<TKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const inFlight = useRef(false);
  const q = useAdminContent(scope, "promotions", (from, to, signal) =>
    supabase
      .from("promotions")
      .select("*")
      .order("sort")
      .order("id")
      .range(from, to)
      .setHeader("Authorization", scope.authorization)
      .abortSignal(signal),
  );
  const open = (record: Partial<Promo> | null) => {
    setIssue(null);
    setEdit(record);
  };
  const closeRemove = () => {
    setIssue(null);
    setRemove(null);
  };
  const live = currentBanner(q.data ?? [], Date.now());
  const replacement = (id: string) => {
    const next = currentBanner(q.data ?? [], Date.now(), id);
    return next
      ? t("feed.next") + " · " + pick(next.title_my, next.title_en)
      : t("feed.defaultBanner");
  };
  const save = async () => {
    if (!edit || inFlight.current || uploading) return;
    const titleMy = edit.title_my?.trim();
    const titleEn = edit.title_en?.trim();
    if (!titleMy || !titleEn || !edit.image_url) {
      setIssue("admin.promo_required");
      return;
    }
    const link = promotionDestination(edit.link ?? "");
    if (!link && edit.link?.trim()) {
      setIssue("admin.promo_destination");
      return;
    }
    const starts = edit.starts_at;
    const ends = edit.ends_at;
    if (!starts || !validPromotionWindow(starts, ends)) {
      setIssue("admin.promo_dates");
      return;
    }
    const original = q.data?.find((row) => row.id === edit.id);
    if (original?.is_home_banner && original.is_active) {
      const leaving =
        live?.id === original.id &&
        (!edit.is_active ||
          Date.parse(starts) > Date.now() ||
          (ends && Date.parse(ends) <= Date.now()));
      if (
        (!edit.is_active || leaving) &&
        !window.confirm(t("feed.disable") + (leaving ? "\n" + replacement(original.id) : ""))
      )
        return;
    }
    const payload = {
      ...(edit.is_home_banner ? { is_home_banner: true } : {}),
      title_my: titleMy,
      title_en: titleEn,
      subtitle_my: edit.subtitle_my?.trim() || null,
      subtitle_en: edit.subtitle_en?.trim() || null,
      image_url: edit.image_url,
      link,
      sort: edit.sort ?? 0,
      starts_at: starts,
      ends_at: ends ?? null,
      is_active: edit.is_active ?? false,
    };
    const request = edit.id
      ? supabase.from("promotions").update(payload).eq("id", edit.id)
      : supabase.from("promotions").insert(payload);
    await mutate(
      request.select("id").maybeSingle().setHeader("Authorization", scope.authorization),
      () => open(null),
    );
  };
  const mutate = async (
    request: PromiseLike<{ data: { id: string } | null; error: unknown }>,
    onSuccess: () => void,
  ) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setIssue(null);
    setBusy(true);
    try {
      const { data, error } = await request;
      if (error || !data) setIssue("admin.write_unconfirmed");
      else {
        onSuccess();
        toast.success(t("admin.saved"));
      }
      void qc.invalidateQueries({ queryKey: ["admin", scope.account, "promotions"] });
      void qc.invalidateQueries({ queryKey: ["promos"] });
    } catch {
      setIssue("admin.write_unconfirmed");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  if (q.isPending) return <p role="status">{t("common.loading")}</p>;
  if (q.isError) return <ErrorBox onRetry={() => void q.refetch()} />;
  const now = new Date().toISOString();
  return (
    <div>
      <Button
        className="mb-3"
        onClick={() => open({ is_active: false, starts_at: promotionDayBoundary(yangonToday())! })}
      >
        {t("common.add")}
      </Button>
      <Button
        variant="outline"
        className="mb-3 ml-2"
        onClick={() =>
          open({
            is_home_banner: true,
            image_url: desktopArt,
            link: shopTarget,
            is_active: false,
            starts_at: promotionDayBoundary(yangonToday())!,
          })
        }
      >
        + {t("feed.banner")}
      </Button>
      <section className="mb-4 w-full max-w-[358px] space-y-2">
        <h2 className="font-semibold">{t(live ? "feed.live" : "feed.defaultBanner")}</h2>
        <HomeBanner banner={live} preview />
      </section>
      {!q.data?.length ? (
        <EmptyState text={t("common.none_yet")} />
      ) : (
        <ul className="surface divide-y shadow-marketplace">
          {q.data.map((promotion) => {
            const state = !promotion.is_active
              ? "common.inactive"
              : Date.parse(promotion.starts_at) > Date.parse(now)
                ? "admin.promo_scheduled"
                : promotion.ends_at && Date.parse(promotion.ends_at) <= Date.parse(now)
                  ? "admin.promo_ended"
                  : "admin.promo_public";
            return (
              <li key={promotion.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3">
                {promotion.is_home_banner && promotion.image_url === desktopArt ? (
                  <img alt="" src={brandingAssets.hero.desktop[0].src} className="w-24" />
                ) : (
                  <MediaImg
                    path={promotion.image_url}
                    alt=""
                    className="h-12 w-20 shrink-0 rounded-lg sm:w-24"
                  />
                )}
                <div className="min-w-0 flex-1 basis-40 wrap-anywhere text-sm">
                  <p className="font-semibold text-heading">
                    {pick(promotion.title_my, promotion.title_en)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {promotionDay(promotion.starts_at)} →{" "}
                    {promotionDay(promotion.ends_at, true) || "∞"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {promotion.is_home_banner && t("feed.banner") + " · "}
                    {t(
                      promotion.id === live?.id
                        ? "feed.live"
                        : promotion.is_home_banner && state === "admin.promo_public"
                          ? "feed.standby"
                          : state,
                    )}
                  </p>
                </div>
                <div className="ml-auto flex shrink-0 gap-1">
                  <Button size="sm" variant="outline" onClick={() => open(promotion)}>
                    {t("common.edit")}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setIssue(null);
                      setRemove(promotion);
                    }}
                  >
                    {t("common.delete")}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Dialog
        open={!!edit}
        onOpenChange={(visible) => {
          if (!visible && !busy && !uploading) open(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {t(edit?.is_home_banner ? "feed.banner" : "admin.promotions")}
            </DialogTitle>
          </DialogHeader>
          {edit && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <fieldset className="min-w-0 space-y-3" disabled={busy || uploading}>
                <ImageField
                  banner={!!edit.is_home_banner}
                  label={t("admin.image")}
                  value={edit.image_url && !edit.is_home_banner ? [edit.image_url] : []}
                  disabled={busy}
                  onBusyChange={setUploading}
                  onChange={(paths) =>
                    setEdit((current) => current && { ...current, image_url: paths[0] ?? null })
                  }
                />
                <AdminField
                  text={t("admin.title_my")}
                  placeholder={t("ph.promo")}
                  value={edit.title_my ?? ""}
                  onChange={(event) => setEdit({ ...edit, title_my: event.target.value })}
                />
                <AdminField
                  text={t("admin.title_en")}
                  placeholder={t("ph.promo")}
                  value={edit.title_en ?? ""}
                  onChange={(event) => setEdit({ ...edit, title_en: event.target.value })}
                />
                <AdminField
                  text={t(edit.is_home_banner ? "feed.ctaMy" : "admin.subtitle_my")}
                  placeholder={t("ph.promo_sub")}
                  value={edit.subtitle_my ?? ""}
                  onChange={(event) => setEdit({ ...edit, subtitle_my: event.target.value })}
                />
                <AdminField
                  text={t(edit.is_home_banner ? "feed.ctaEn" : "admin.subtitle_en")}
                  placeholder={t("ph.promo_sub")}
                  value={edit.subtitle_en ?? ""}
                  onChange={(event) => setEdit({ ...edit, subtitle_en: event.target.value })}
                />
                <AdminField
                  text={t("admin.link")}
                  placeholder="/categories?category=food"
                  value={edit.link ?? ""}
                  onChange={(event) => setEdit({ ...edit, link: event.target.value })}
                />
                <p className="text-sm text-muted-foreground">{t("admin.promo_timezone")}</p>
                <label className="block space-y-1.5 text-sm font-medium"><span>{t("admin.starts")}</span><DateChoice className="h-11 w-full" label={t("admin.starts")}
                  value={promotionDay(edit.starts_at)}
                  onValueChange={(v) =>
                    setEdit({ ...edit, starts_at: promotionDayBoundary(v) ?? "" })
                  }
                /></label>
                <label className="block space-y-1.5 text-sm font-medium"><span>{t("admin.ends")}</span><DateChoice className="h-11 w-full" label={t("admin.ends")}
                  value={promotionDay(edit.ends_at, true)}
                  onValueChange={(v) =>
                    setEdit({ ...edit, ends_at: promotionDayBoundary(v, true) })
                  }
                /></label>
                <AdminField
                  text={t("admin.sort")}
                  placeholder={t("ph.quantity")}
                  type="number"
                  min={0}
                  max={2147483647}
                  value={edit.sort ?? 0}
                  onChange={(event) => setEdit({ ...edit, sort: Number(event.target.value) })}
                />
                <label className="flex items-center gap-2 text-sm">
                  <Switch
                    checked={edit.is_active ?? false}
                    onCheckedChange={(active) => setEdit({ ...edit, is_active: active })}
                  />
                  {t("common.active")}
                </label>
                {(edit.image_url || edit.title_my || edit.title_en) && (
                  <section
                    className="surface space-y-2 p-3 shadow-marketplace"
                    aria-label={t("admin.promo_preview")}
                  >
                    <h2 className="text-sm font-semibold">{t("admin.promo_preview")}</h2>
                    {edit.is_home_banner ? (
                      <div className="max-w-[358px]">
                        <HomeBanner banner={edit} preview />
                      </div>
                    ) : (
                      <>
                        {edit.image_url && (
                          <MediaImg
                            path={edit.image_url}
                            alt={pick(edit.title_my, edit.title_en)}
                            className="aspect-[2.2/1] w-full object-contain"
                          />
                        )}
                        <p className="font-medium">{pick(edit.title_my, edit.title_en)}</p>
                        <p className="text-sm text-muted-foreground">
                          {pick(edit.subtitle_my, edit.subtitle_en)}
                        </p>
                      </>
                    )}
                  </section>
                )}
                {issue && (
                  <p role="alert" className="text-sm text-destructive">
                    {t(issue)}
                  </p>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => open(null)}>
                    {t("common.cancel")}
                  </Button>
                  <Button type="submit">{busy ? t("common.loading") : t("common.save")}</Button>
                </div>
              </fieldset>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={!!remove}
        onOpenChange={(visible) => {
          if (!visible && !busy) closeRemove();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("common.delete")}</AlertDialogTitle>
            <AlertDialogDescription>
              {remove && t("admin.promo_delete", { name: pick(remove.title_my, remove.title_en) })}
              {remove && remove.id === live?.id && (
                <strong className="mt-2 block">{replacement(remove.id)}</strong>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {issue && (
            <p role="alert" className="text-sm text-destructive">
              {t(issue)}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("common.cancel")}</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => {
                if (!remove || inFlight.current) return;
                void mutate(
                  supabase
                    .from("promotions")
                    .delete()
                    .eq("id", remove.id)
                    .select("id")
                    .maybeSingle()
                    .setHeader("Authorization", scope.authorization),
                  closeRemove,
                );
              }}
            >
              {busy ? t("common.loading") : t("common.delete")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
