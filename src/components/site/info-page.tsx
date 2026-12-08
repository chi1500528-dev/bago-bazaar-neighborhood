import { useApp } from "@/lib/app-state";
import type { TKey } from "@/lib/i18n/dict";
import type { ReactNode } from "react";

type Copy = { title: string; body: string[] };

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
      <h1 className="text-2xl font-bold text-heading">{c.title}</h1>
      {c.body.map((p, i) => (
        <p key={i} className="leading-relaxed text-muted-foreground">
          {p}
        </p>
      ))}
      {props.children}
    </article>
  );
}
