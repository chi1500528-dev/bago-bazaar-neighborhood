import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Briefcase, Home, MapPin, Plus, Users } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { townshipsQuery } from "@/lib/queries";
import { addressesQueryKey, addressesTable, fetchAddresses, type Address } from "@/lib/addresses";
import {
  ADDRESS_TYPES,
  addressLabelFor,
  addressSummary,
  addressType,
  addressTypeLabel,
  composeAddress,
  splitAddress,
  type AddressType,
} from "@/lib/domain/address";
import { useTownshipName } from "@/components/site/cards";
import { BackArrow, EmptyState, ErrorBox, StickyActionBar } from "@/components/site/bits";
import { AccountLayout } from "@/components/site/account-layout";
import { Button } from "@/components/ui/button";
import { Choice } from "@/components/ui/choice";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";

type Draft = {
  id?: string;
  type: AddressType;
  custom: string;
  recipient_name: string;
  phone: string;
  township_id: string;
  street: string;
  ward: string;
  note: string;
  is_default: boolean;
};
const blank: Draft = {
  type: "home",
  custom: "",
  recipient_name: "",
  phone: "",
  township_id: "",
  street: "",
  ward: "",
  note: "",
  is_default: false,
};
const typeIcon = { home: Home, work: Briefcase, family: Users, other: MapPin } as const;
const card = "rounded-2xl border border-hairline bg-card p-3 sm:p-4";
const textAction =
  "relative min-h-9 rounded-full text-xs font-bold after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] hover:underline focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";

/**
 * The Address Book. `edit` (from the page address) opens the separate Add / Edit view: "new" or
 * a saved address id. Leaving that view without Save writes nothing.
 */
export function AddressBook({
  edit,
  onEdit,
  onClose,
}: {
  edit?: string | undefined;
  onEdit: (id: string) => void;
  onClose: () => void;
}) {
  const { t, session } = useApp();
  const qc = useQueryClient();
  const twName = useTownshipName();
  const q = useQuery({ queryKey: addressesQueryKey(session?.user.id), queryFn: fetchAddresses });
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<Address | null>(null);
  const [removing, setRemoving] = useState(false);
  const userId = session?.user.id;
  const refresh = () => qc.invalidateQueries({ queryKey: addressesQueryKey(userId) });

  const clearOtherDefaults = async (keep: string) => {
    const { error } = await addressesTable()
      .update({ is_default: false })
      .eq("user_id", userId)
      .eq("is_default", true)
      .neq("id", keep);
    if (error) throw error;
  };
  const save = async (draft: Draft) => {
    if (!userId || busy || removing || !q.isSuccess) return;
    const address = composeAddress(draft);
    if (!draft.recipient_name.trim() || !address || !draft.township_id) {
      toast.error(t("checkout.required"));
      return;
    }
    if (!/^[0-9+\-\s]{6,20}$/.test(draft.phone.trim())) {
      toast.error(t("checkout.phone_invalid"));
      return;
    }
    setBusy(true);
    const first = !(q.data ?? []).length;
    const payload = {
      label: addressLabelFor(draft.type, draft.custom),
      recipient_name: draft.recipient_name.trim(),
      phone: draft.phone.trim(),
      township_id: draft.township_id,
      address,
      is_default: draft.is_default || first,
    };
    try {
      const { data, error } = draft.id
        ? await addressesTable()
            .update(payload)
            .eq("user_id", userId)
            .eq("id", draft.id)
            .select("id")
            .single()
        : await addressesTable()
            .insert({ ...payload, user_id: userId })
            .select("id")
            .single();
      if (error || !data) throw error ?? new Error("Address write returned no row");
      onClose();
      if (payload.is_default) {
        try {
          await clearOtherDefaults(data.id);
        } catch {
          toast.error(t("addr.default_cleanup_failed"));
          return;
        }
      }
      toast.success(t("account.saved"));
    } catch {
      toast.error(t("err.generic"));
    } finally {
      setBusy(false);
      void refresh();
    }
  };
  const remove = async (a: Address) => {
    if (!userId || busy || removing) return;
    setRemoving(true);
    try {
      const { error } = await addressesTable().delete().eq("user_id", userId).eq("id", a.id);
      if (error) throw error;
      setDeleting(null);
      refresh();
    } catch {
      toast.error(t("err.generic"));
    } finally {
      setRemoving(false);
    }
  };
  const makeDefault = async (a: Address) => {
    if (!userId || busy || removing) return;
    setBusy(true);
    try {
      // Keep the previous default until the replacement is confirmed.
      const { data, error } = await addressesTable()
        .update({ is_default: true })
        .eq("user_id", userId)
        .eq("id", a.id)
        .select("id")
        .single();
      if (error || !data) throw error ?? new Error("Default address write returned no row");
      try {
        await clearOtherDefaults(a.id);
      } catch {
        toast.error(t("addr.default_cleanup_failed"));
      }
    } catch {
      toast.error(t("err.generic"));
    } finally {
      setBusy(false);
      void refresh();
    }
  };
  const multipleDefaults = (q.data ?? []).filter((address) => address.is_default).length > 1;

  if (edit) {
    if (q.isLoading)
      return (
        <p className="py-6 text-center text-[15px] text-muted-foreground">{t("common.loading")}</p>
      );
    if (q.isError) return <ErrorBox onRetry={() => q.refetch()} />;
    const saved = edit === "new" ? undefined : (q.data ?? []).find((a) => a.id === edit);
    if (edit !== "new" && !saved)
      return (
        <EmptyState
          text={t("addr.not_found")}
          action={
            <Button variant="outline" onClick={onClose}>
              {t("addr.title")}
            </Button>
          }
        />
      );
    const type = addressType(saved?.label);
    const initial: Draft = saved
      ? {
          id: saved.id,
          type,
          custom: type === "other" ? (saved.label ?? "") : "",
          recipient_name: saved.recipient_name,
          phone: saved.phone,
          township_id: saved.township_id ?? "",
          ...splitAddress(saved.address),
          is_default: saved.is_default,
        }
      : blank;
    return <AddressForm key={edit} initial={initial} saving={busy} onSave={save} />;
  }

  return (
    <AccountLayout>
      <div className="mx-auto w-full max-w-3xl space-y-3">
        <AlertDialog
          open={!!deleting}
          onOpenChange={(open) => {
            if (!open && !removing) setDeleting(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("addr.delete_confirm")}</AlertDialogTitle>
              <AlertDialogDescription>
                {deleting ? addressTypeLabel(deleting.label, t) || deleting.address : ""}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={removing}>{t("common.cancel")}</AlertDialogCancel>
              <Button
                variant="destructive"
                disabled={removing}
                onClick={() => {
                  if (deleting) void remove(deleting);
                }}
              >
                {removing ? t("common.loading") : t("common.delete")}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <div className="flex min-w-0 items-center gap-1">
          <BackArrow to="/account" />
          <h1 className="min-w-0 flex-1 wrap-anywhere text-lg font-bold text-heading desk:text-xl">
            {t("addr.title")}
          </h1>
          <Button
            size="sm"
            className="min-h-11 shrink-0 rounded-full px-3 text-xs font-bold"
            disabled={!q.isSuccess || busy || removing}
            onClick={() => onEdit("new")}
          >
            <Plus className="size-4" />
            {t("addr.add")}
          </Button>
        </div>
        {q.isLoading ? (
          <p className="py-6 text-center text-[15px] text-muted-foreground">{t("common.loading")}</p>
        ) : q.isError ? (
          <ErrorBox onRetry={() => q.refetch()} />
        ) : !(q.data ?? []).length ? (
          <EmptyState text={t("addr.empty")} />
        ) : (
          <ul className="grid gap-3 desk:grid-cols-2">
            {(q.data ?? []).map((a) => {
              const TypeIcon = typeIcon[addressType(a.label)];
              const summary = addressSummary(a.address ?? "");
              return (
                <li
                  key={a.id}
                  className={cn(card, "space-y-1", a.is_default && "border-2 border-primary")}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <TypeIcon aria-hidden className="size-[18px] shrink-0 text-primary" />
                    <p className="min-w-0 wrap-anywhere text-[15px] font-semibold text-foreground">
                      {addressTypeLabel(a.label, t) || a.recipient_name}
                    </p>
                    {a.is_default && (
                      <span className="shrink-0 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold text-primary">
                        {t("addr.default")}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={busy || removing}
                      onClick={() => onEdit(a.id)}
                      className={cn(textAction, "ml-auto shrink-0 text-primary")}
                    >
                      {t("common.edit")}
                    </button>
                  </div>
                  <p className="break-words text-sm">
                    {a.recipient_name} · {a.phone}
                  </p>
                  <p className="break-words text-sm text-muted-foreground">
                    {[summary.line, twName(a.township_id)].filter(Boolean).join(", ")}
                  </p>
                  {summary.note && (
                    <p className="break-words text-xs text-muted-foreground">{summary.note}</p>
                  )}
                  <div className="flex items-center justify-between gap-3 pt-0.5">
                    {!a.is_default || multipleDefaults ? (
                      <button
                        type="button"
                        disabled={busy || removing}
                        onClick={() => makeDefault(a)}
                        className={cn(textAction, "text-primary")}
                      >
                        {t("addr.make_default")}
                      </button>
                    ) : (
                      <span />
                    )}
                    <button
                      type="button"
                      disabled={busy || removing}
                      onClick={() => setDeleting(a)}
                      className={cn(textAction, "text-destructive")}
                    >
                      {t("common.delete")}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </AccountLayout>
  );
}

function AddressForm({
  initial,
  saving,
  onSave,
}: {
  initial: Draft;
  saving: boolean;
  onSave: (draft: Draft) => void;
}) {
  const { t, pick } = useApp();
  const towns = useQuery(townshipsQuery);
  const [draft, setDraft] = useState(initial);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((previous) => ({ ...previous, [key]: value }));
  const field = "space-y-1.5";
  const saveButton = (className: string) => (
    <Button type="submit" disabled={saving} className={className}>
      {saving ? t("common.loading") : t("addr.save")}
    </Button>
  );
  return (
    <form
      className="mx-auto w-full max-w-3xl space-y-3 pt-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(draft);
      }}
    >
      <section className={card}>
        <h2 id="address-type" className="mb-2 text-sm font-bold text-heading">
          {t("addr.type")}
        </h2>
        <div role="radiogroup" aria-labelledby="address-type" className="flex flex-wrap gap-2">
          {ADDRESS_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={draft.type === type}
              onClick={() => set("type", type)}
              className={cn(
                "relative h-8 rounded-full border px-3.5 text-xs font-bold after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] focus-visible:outline-2 focus-visible:outline-ring",
                draft.type === type
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-hairline bg-card text-foreground",
              )}
            >
              {t(`addr.type_${type}`)}
            </button>
          ))}
        </div>
        {draft.type === "other" && (
          <div className={cn(field, "mt-3")}>
            <Label htmlFor="address-label">
              {t("addr.custom_label")} {t("common.optional")}
            </Label>
            <Input
              id="address-label"
              maxLength={40}
              placeholder={t("ph.addr_label")}
              value={draft.custom}
              onChange={(e) => set("custom", e.target.value)}
            />
          </div>
        )}
      </section>
      <section className={card}>
        <h2 className="mb-2 text-sm font-bold text-heading">{t("addr.contact")}</h2>
        <div className="grid gap-3 desk:grid-cols-2">
          <div className={field}>
            <Label htmlFor="address-name">{t("checkout.name")}</Label>
            <Input
              id="address-name"
              autoComplete="name"
              placeholder={t("ph.name")}
              value={draft.recipient_name}
              onChange={(e) => set("recipient_name", e.target.value)}
            />
          </div>
          <div className={field}>
            <Label htmlFor="address-phone">{t("checkout.phone")}</Label>
            <Input
              id="address-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder={t("ph.phone")}
              value={draft.phone}
              onChange={(e) => set("phone", e.target.value)}
            />
          </div>
        </div>
      </section>
      <section className={card}>
        <h2 className="mb-2 text-sm font-bold text-heading">{t("addr.location")}</h2>
        <div className="grid gap-3 desk:grid-cols-2">
          <div className={field}>
            <Label id="address-township">{t("checkout.township")}</Label>
            <Choice
              aria-labelledby="address-township"
              className="field-select w-full"
              value={draft.township_id}
              onValueChange={(value) => set("township_id", value)}
            >
              <option value="">—</option>
              {towns.data?.map((town) => (
                <option key={town.id} value={town.id}>
                  {pick(town.name_my, town.name_en)}
                </option>
              ))}
            </Choice>
          </div>
          <div className={field}>
            <Label htmlFor="address-ward">
              {t("addr.ward")} {t("common.optional")}
            </Label>
            <Input
              id="address-ward"
              placeholder={t("ph.ward")}
              value={draft.ward}
              onChange={(e) => set("ward", e.target.value)}
            />
          </div>
          <div className={cn(field, "desk:col-span-2")}>
            <Label htmlFor="address-street">{t("addr.street")}</Label>
            <Textarea
              id="address-street"
              rows={2}
              autoComplete="street-address"
              placeholder={t("ph.street")}
              value={draft.street}
              onChange={(e) => set("street", e.target.value)}
            />
          </div>
          <div className={cn(field, "desk:col-span-2")}>
            <Label htmlFor="address-note">
              {t("addr.note")} {t("common.optional")}
            </Label>
            <Input
              id="address-note"
              maxLength={200}
              placeholder={t("ph.delivery_note")}
              value={draft.note}
              onChange={(e) => set("note", e.target.value)}
            />
          </div>
        </div>
      </section>
      <section className={cn(card, "flex min-h-12 items-center justify-between gap-3 py-2")}>
        <span id="address-default" className="min-w-0 text-sm font-medium">
          {t("addr.make_default")}
        </span>
        <Switch
          aria-labelledby="address-default"
          className="relative shrink-0 after:absolute after:-inset-3 after:content-['']"
          checked={draft.is_default}
          onCheckedChange={(value) => set("is_default", value)}
        />
      </section>
      <div className="hidden justify-end desk:flex">
        {saveButton("h-11 rounded-full px-6 text-sm font-bold")}
      </div>
      <StickyActionBar>{saveButton("h-11 w-full rounded-full text-sm font-bold")}</StickyActionBar>
    </form>
  );
}
