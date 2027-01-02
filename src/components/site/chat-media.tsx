import { useCallback, useEffect, useState, useRef } from "react";
import { Mic, Plus, Square, X, Image, Video } from "lucide-react";
import { useApp } from "@/lib/app-state";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { available, prepare, transfer, issue, type MediaIssue } from "@/lib/chat-transfer";
import { Preview } from "./chat-player";

export function useMediaComposer(
  c: string,
  token: string,
  disabled: boolean,
  refresh: () => void,
  reply?: string,
  caption = "",
) {
  const { t } = useApp();
  const [item, set] = useState<{ blob: Blob; id: string }>(),
    [elapsed, tick] = useState<number>(),
    [progress, setProgress] = useState<number>(),
    [phase, stage] = useState<"check" | "prepare" | "send">(),
    [failed, fail] = useState<MediaIssue>(),
    [menuOpen, openMenu] = useState(false),
    [warning, warn] = useState<MediaIssue>();
  const background = useRef<AbortController | null>(null);
  const prepared = useRef<Blob | null>(null);
  const active = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null),
    rec = useRef<MediaRecorder | null>(null),
    clock = useRef(0),
    micRequest = useRef<symbol | null>(null);
  const recording = elapsed !== undefined,
    busy = !!phase;
  const stop = useCallback(() => {
    clearInterval(clock.current);
    const r = rec.current;
    if (r?.state === "recording") r.stop();
    r?.stream.getTracks().forEach((t) => t.stop());
  }, []);
  const cancel = useCallback(() => {
    if (rec.current) rec.current.onstop = null;
    stop();
    rec.current = null;

    active.current?.abort();
    active.current = null;
    micRequest.current = null;
    tick(undefined);
    set(undefined);
    fail(undefined);
    stage(undefined);
    prepared.current = null;
    background.current?.abort();
    setProgress(undefined);
  }, [stop]);
  useEffect(() => {
    cancel();
    return () => {
      background.current?.abort();
      active.current?.abort();
      micRequest.current = null;
      if (rec.current) rec.current.onstop = null;
      stop();
    };
  }, [c, cancel, stop]);
  useEffect(() => {
    const release = () => {
      micRequest.current = null;
      // Keep file selections and uploads intact when the system picker opens.
      if (rec.current?.state === "recording") cancel();
    };
    const visibility = () => {
      if (document.hidden) release();
    };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", release);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", release);
    };
  }, [cancel]);

  const work = async (
    kind: NonNullable<typeof phase>,
    fn: (signal: AbortSignal) => Promise<void>,
  ) => {
    if (active.current || disabled) return;
    const controller = new AbortController();
    active.current = controller;
    stage(kind);
    fail(undefined);
    try {
      await fn(controller.signal);
    } catch (e) {
      if (!controller.signal.aborted) fail(issue(e));
    } finally {
      if (active.current === controller) {
        active.current = null;
        stage(undefined);
        setProgress(undefined);
      }
    }
  };
  const probe = (signal: AbortSignal) =>
    available({ c, token, id: crypto.randomUUID(), reply }, signal);
  function add(blob: Blob) {
    if (active.current || disabled) return;
    fail(undefined);
    if (!blob.size || blob.size > 8388608) return fail("chat.media.size");
    prepared.current = null;
    set({ id: crypto.randomUUID(), blob });
  }
  const record = async () => {
    if (active.current || disabled) return;
    if (micRequest.current || rec.current) return;
    const request = Symbol();
    micRequest.current = request;
    let stream: MediaStream | undefined;
    try {
      if (!window.MediaRecorder || !navigator.mediaDevices?.getUserMedia) throw Error();
      await work("check", async (signal) => {
        try {
          await probe(signal);
        } catch (e) {
          micRequest.current = null;
          throw e;
        }
      });
      if (micRequest.current !== request) return;
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (micRequest.current !== request) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const r = new MediaRecorder(stream, { audioBitsPerSecond: 48000 });
      rec.current = r;
      const parts: Blob[] = [];
      r.ondataavailable = (e) => parts.push(e.data);
      r.onstop = () => {
        clearInterval(clock.current);
        r.stream.getTracks().forEach((t) => t.stop());
        rec.current = null;
        tick(undefined);
        void add(new Blob(parts, { type: r.mimeType }));
      };
      r.start();
      tick(0);
      let n = 0;
      clock.current = window.setInterval(() => {
        tick(++n);
        if (n >= 60) stop();
      }, 1000);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      if (micRequest.current !== request) return;
      rec.current = null;
      toast.error(t("chat.ui_recording_unavailable_check_microphone"));
    } finally {
      if (micRequest.current === request) micRequest.current = null;
    }
  };

  const send = () => {
    if (!item) return;
    void work("check", async (signal) => {
      const address = { c, token, id: item.id, reply };
      if (!prepared.current) {
        await available(address, signal);
        signal.throwIfAborted();
        stage("prepare");
        const bytes = await prepare(item.blob, signal);
        signal.throwIfAborted();
        prepared.current = bytes;
      }
      stage("send");
      await transfer(
        address,
        prepared.current,
        signal,
        (v) => {
          if (!signal.aborted) setProgress(v);
        },
        caption.trim(),
      );
      if (!signal.aborted) prepared.current = null;
      if (signal.aborted) return;
      set(undefined);
      refresh();
      toast.success(t("chat.sent"));
    });
  };
  const choose = (types: string) => {
    const el = input.current;
    if (el) {
      el.accept = types;
      el.value = "";
      el.click();
    }
  };
  return {
    send,
    item,
    recording,
    busy,
    failed,
    preview: !menuOpen && (item || recording || busy || failed) && (
      <div className="flex min-w-0 items-start gap-1 pb-2">
        <div className="min-w-0 flex-1 space-y-1">
          {item && (
            <div className="[&_img]:max-h-28 [&_video]:max-h-24">
              <Preview blob={item.blob} />
            </div>
          )}
          {recording && (
            <span role="status" className="inline-flex min-h-10 items-center gap-2 text-sm">
              <Mic className="size-4 text-destructive" />
              {t("chat.ui_recording")} · {elapsed}s
            </span>
          )}
          {busy && (
            <div role="status" className="text-xs leading-relaxed text-muted-foreground">
              <svg aria-hidden viewBox="0 0 24 24" className="mr-2 inline size-6 text-primary">
                <circle
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="none"
                  opacity=".2"
                />
                <circle
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  fill="none"
                  pathLength="100"
                  className={
                    progress === undefined || progress === 100
                      ? "origin-center motion-safe:animate-spin"
                      : "-rotate-90 origin-center"
                  }
                  strokeDasharray={`${progress === undefined || progress === 100 ? 30 : progress} 100`}
                />
              </svg>
              {phase === "prepare"
                ? t("chat.media.preparing")
                : progress === undefined
                  ? t("chat.media.checking")
                  : progress === 100
                    ? t("chat.media.processing")
                    : t("chat.media.uploading") + " " + progress + "%"}
              <progress
                aria-label={t("chat.media.uploading")}
                className="sr-only"
                max={100}
                value={progress === 100 ? undefined : progress}
              />
            </div>
          )}
          {failed && (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-x-2 text-sm leading-relaxed"
            >
              <span className="min-w-0 text-destructive">{t(failed)}</span>
              {item && (
                <Button variant="outline" size="sm" type="button" onClick={send}>
                  {t("common.retry")}
                </Button>
              )}
            </div>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="shrink-0"
          onClick={() => {
            if (!item || !busy) return cancel();
            active.current?.abort();
            active.current = null;
            stage(undefined);
            setProgress(undefined);
            fail("chat.media.cancelled");
          }}
          aria-label={t(busy || recording || !item ? "common.cancel" : "chat.remove_attachment")}
        >
          <X />
        </Button>
      </div>
    ),
    plus: (
      <>
        <input
          hidden
          ref={input}
          type="file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) add(file);
            e.target.value = "";
          }}
        />
        <DropdownMenu
          onOpenChange={(open) => {
            openMenu(open);
            background.current?.abort();
            warn(undefined);
            if (open) {
              const ctrl = new AbortController();
              background.current = ctrl;
              void probe(ctrl.signal).catch((e) => {
                if (!ctrl.signal.aborted) warn(issue(e));
              });
            }
          }}
        >
          <DropdownMenuTrigger
            type="button"
            disabled={disabled || !!item || recording || busy}
            className="grid size-11 shrink-0 place-items-center rounded-full text-primary"
            aria-label={t("chat.ui_attach")}
          >
            <Plus />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            side="top"
            sideOffset={8}
            className="min-w-40 max-w-[min(19rem,86vw)] rounded-2xl border-hairline bg-card p-1.5 shadow-md"
          >
            <DropdownMenuItem
              className="min-h-11 gap-3 rounded-xl px-3 text-sm [&_svg]:text-primary"
              onSelect={() => choose("image/jpeg,image/png,image/webp")}
            >
              <Image />
              {t("chat.ui_photo")}
            </DropdownMenuItem>
            <DropdownMenuItem
              className="min-h-11 gap-3 rounded-xl px-3 text-sm [&_svg]:text-primary"
              onSelect={() => choose("video/mp4,video/webm")}
            >
              <Video />
              {t("chat.ui_video")} · 20s
            </DropdownMenuItem>
            {warning && (
              <p className="max-w-56 px-2 py-1 text-xs text-muted-foreground">{t(warning)}</p>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </>
    ),
    mic: (
      <button
        type="button"
        className="grid size-11 shrink-0 place-items-center rounded-full text-primary"
        aria-label={recording ? t("chat.ui_stop") : t("chat.ui_record_voice")}
        disabled={disabled || !!item || busy}
        onClick={recording ? stop : record}
      >
        {recording ? <Square /> : <Mic />}
      </button>
    ),
  };
}
