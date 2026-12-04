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
    <article className="mx-auto max-w-2xl space-y-4 py-8">
      <h1 className="text-2xl font-bold">{c.title}</h1>
      {c.body.map((p, i) => (
        <p key={i} className="text-muted-foreground">
          {p}
        </p>
      ))}
      {props.children}
    </article>
  );
}
