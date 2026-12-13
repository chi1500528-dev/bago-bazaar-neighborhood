import { Mail } from "lucide-react";
import { BackArrow } from "./bits";
import { useApp } from "@/lib/app-state";
import type { TKey } from "@/lib/i18n/dict";
import type { LegalCopy } from "@/lib/i18n/dict";
import { SUPPORT_EMAIL } from "@/lib/site";
import type { ReactNode } from "react";

type Copy = { title: string; body: string[] };

export function SupportEmailLink() {
  return (
    <a
      href={`mailto:${SUPPORT_EMAIL}`}
      className="inline-flex min-h-11 max-w-full items-center gap-2 break-all font-semibold text-primary hover:underline"
    >
      <Mail aria-hidden className="size-4 shrink-0" />
      {SUPPORT_EMAIL}
    </a>
  );
}

export function InfoPage(
  props: ({ my: Copy; en: Copy } | { title: TKey; body: TKey[] }) & { children?: ReactNode },
) {
  const { lang, t } = useApp();
  const c =
    "title" in props
      ? { title: t(props.title), body: props.body.map((key) => t(key)) }
      : lang === "my"
        ? props.my
        : props.en;
  return (
    <article className="surface mx-auto my-6 max-w-2xl space-y-4 p-5 shadow-marketplace md:my-8 md:p-8">
      <div className="flex min-w-0 items-center gap-1">
        <BackArrow to="/account" history />
        <h1 className="min-w-0 text-2xl font-bold text-heading">{c.title}</h1>
      </div>
      {c.body.map((p, i) => (
        <p key={i} className="leading-relaxed text-muted-foreground">
          {p}
        </p>
      ))}
      {props.children}
    </article>
  );
}

/** Terms / Privacy: headed sections, open owner decisions marked, optional draft notice. */
export function LegalPage({
  copy,
  draft,
}: {
  copy: Record<"my" | "en", LegalCopy>;
  draft?: boolean;
}) {
  const { lang, t } = useApp();
  const c = copy[lang === "my" ? "my" : "en"];
  return (
    <article className="surface mx-auto my-6 max-w-2xl space-y-5 p-5 shadow-marketplace md:my-8 md:p-8">
      <div className="flex min-w-0 items-center gap-1">
        <BackArrow to="/account" history />
        <h1 className="min-w-0 text-2xl font-bold text-heading">{c.title}</h1>
      </div>
      {draft && (
        <p
          role="note"
          className="rounded-xl border border-gold bg-primary-soft px-3 py-2 text-sm font-semibold leading-relaxed text-heading"
        >
          {t("legal.draft_notice")}
        </p>
      )}
      {c.sections.map((section) => (
        <section key={section.heading} id={section.id} className="scroll-mt-24 space-y-2">
          <h2 className="text-lg font-bold leading-relaxed text-heading">{section.heading}</h2>
          {section.body.map((p, i) => (
            <p key={i} className="leading-relaxed text-muted-foreground">
              {p}
            </p>
          ))}
          {section.pending && (
            <p className="rounded-lg border border-dashed border-gold px-3 py-2 text-sm leading-relaxed text-foreground">
              {section.pending}
            </p>
          )}
          {section.email && <SupportEmailLink />}
          {section.lovablePrivacy && (
            <a href="https://lovable.dev/privacy" className="inline-flex min-h-11 items-center text-primary underline">
              {t("legal.lovable_privacy")}
            </a>
          )}
        </section>
      ))}
    </article>
  );
}
