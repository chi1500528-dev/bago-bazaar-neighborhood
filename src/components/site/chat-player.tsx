import { useEffect, useState, useRef } from "react";
import { Play, Pause, Maximize2, Mic } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { readPart, poster, issue, type Address, type MediaIssue } from "@/lib/chat-transfer";
import { Dialog, DialogTrigger, DialogContent, DialogTitle } from "@/components/ui/dialog";

const clock = (value: number) =>
  Number.isFinite(value)
    ? Math.floor(value / 60) + ":" + String(Math.floor(value % 60)).padStart(2, "0")
    : "–:––";
function Player({
  url,
  type,
  requested = false,
  buffering = false,
}: {
  url: string;
  type: string;
  requested?: boolean;
  buffering?: boolean;
}) {
  const { t } = useApp();
  const [seconds, duration] = useState(0),
    [at, position] = useState(0),
    [playing, play] = useState(false),
    [broken, fail] = useState(false);
  const ref = useRef<HTMLMediaElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && requested)
      void el.play().catch(() => {
        /* WebView may require a second gesture. */
      });
  }, [requested, url]);
  if (type.startsWith("image"))
    return (
      <Dialog defaultOpen={requested}>
        <DialogTrigger asChild>
          <button type="button" aria-label={t("chat.ui_view_photo")}>
            <img
              className="max-h-[min(11rem,27dvh)] max-w-full rounded-xl object-contain"
              alt={t("chat.ui_photo")}
              src={url}
            />
          </button>
        </DialogTrigger>
        <DialogContent aria-describedby={undefined} className="max-w-[94vw] sm:max-w-3xl">
          <DialogTitle className="sr-only">{t("chat.ui_photo")}</DialogTitle>
          <img src={url} alt={t("chat.ui_photo")} className="w-full max-h-[80dvh] object-contain" />
        </DialogContent>
      </Dialog>
    );
  const Tag = type.startsWith("audio") ? "audio" : "video";
  const toggle = () => {
    const el = ref.current;
    if (!el) return;
    if (el.paused) {
      fail(false);
      void el.play().catch(() => fail(true));
    } else el.pause();
  };
  const update = () => {
    const el = ref.current;
    if (el && Number.isFinite(el.duration)) duration(el.duration);
  };
  return (
    <div className="w-60 max-w-full rounded-xl bg-card text-foreground p-1 fullscreen:flex fullscreen:flex-col fullscreen:justify-center">
      <Tag
        ref={(el) => {
          ref.current = el;
        }}
        src={url}
        preload="metadata"
        playsInline
        className={
          Tag === "audio"
            ? "hidden"
            : "max-h-[min(11rem,26dvh)] w-full rounded-lg bg-black object-contain [*:fullscreen_&]:max-h-[85dvh]"
        }
        onClick={toggle}
        onLoadedMetadata={update}
        onDurationChange={update}
        onPlay={() => play(true)}
        onPause={() => play(false)}
        onError={() => fail(true)}
        onTimeUpdate={(e) => position(e.currentTarget.currentTime)}
      />
      <div className="flex items-center gap-1 px-0.5">
        <button
          type="button"
          aria-label={t(playing ? "chat.media.pause" : "chat.media.play")}
          onClick={toggle}
          className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"
        >
          {playing ? <Pause size={17} /> : <Play fill="currentColor" size={16} />}
        </button>
        <input
          type="range"
          min={0}
          max={seconds || 1}
          step={0.1}
          value={Math.min(at, seconds)}
          disabled={buffering || !seconds}
          aria-label={t("chat.media.seek")}
          className="h-10 w-0 min-w-0 flex-1 accent-primary"
          onChange={(e) => {
            if (ref.current) ref.current.currentTime = Number(e.target.value);
          }}
        />
        <span className="text-xs tabular-nums">{clock(playing || at ? at : seconds || NaN)}</span>
        {Tag === "video" && (
          <button
            type="button"
            className="grid size-9 place-items-center"
            aria-label={t("chat.media.expand")}
            onClick={() => {
              const el = ref.current;
              if (el) void el.parentElement?.requestFullscreen?.().catch(() => fail(true));
            }}
          >
            <Maximize2 size={16} />
          </button>
        )}
      </div>
      {broken && (
        <span role="alert" className="block px-2 text-xs text-destructive">
          {t("chat.media.playError")}
        </span>
      )}
    </div>
  );
}
export function Preview({ blob }: { blob: Blob }) {
  const [url, set] = useState("");
  useEffect(() => {
    const u = URL.createObjectURL(blob);
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url ? <Player key={url} url={url} type={blob.type} /> : null;
}

// Fragmented H.264/AAC can start before the rest arrives. Other browsers
// get the bounded blob path. Neither branch puts a bearer in a player URL.
async function startStream(
  head: ArrayBuffer,
  mime: string,
  signal: AbortSignal,
  show: (url: string) => void,
) {
  if (typeof MediaSource === "undefined") return;
  const audio = mime.startsWith("audio");
  const probe = new TextDecoder("latin1").decode(head.slice(0, 8192));
  if (!probe.includes("mvex")) return;
  const avc = probe.indexOf("avcC");
  const codec = audio
    ? "mp4a.40.2"
    : "avc1." +
      Array.from(new Uint8Array(head.slice(avc + 5, avc + 8)))
        .map((n) => n.toString(16).padStart(2, "0"))
        .join("") +
      (probe.includes("mp4a") ? ",mp4a.40.2" : "");
  const type = mime + '; codecs="' + codec + '"';
  if ((!audio && avc < 0) || !MediaSource.isTypeSupported(type)) return;
  const src = new MediaSource();
  const wait = (node: EventTarget, event: string) =>
    new Promise<void>((ok, fail) => {
      const stop = () => finish(true),
        done = () => finish(false);
      const timer = setTimeout(stop, 5000);
      function finish(bad: boolean) {
        clearTimeout(timer);
        signal.removeEventListener("abort", stop);
        node.removeEventListener(event, done);
        node.removeEventListener("error", stop);
        if (bad) fail(Error("format"));
        else ok();
      }
      signal.addEventListener("abort", stop, { once: true });
      node.addEventListener(event, done);
      node.addEventListener("error", stop);
    });
  const ready = wait(src, "sourceopen");
  show(URL.createObjectURL(src));
  await ready;
  const buf = src.addSourceBuffer(type);
  const append = async (bytes: ArrayBuffer) => {
    buf.appendBuffer(bytes);
    await wait(buf, "updateend");
  };
  await append(head);
  return async (rest: ArrayBuffer) => {
    await append(rest);
    src.endOfStream();
  };
}

// Bound the number of open, decoded full attachments across threads.
const opened = new Set<() => void>();
const thumbnails = new Set<() => void>();
export function Attachment(props: Address & { mime: string }) {
  // The parent thread is keyed by account, role, shop and conversation.
  return <PrivateAttachment key={JSON.stringify([props.c, props.id, props.mime])} {...props} />;
}

function PrivateAttachment(props: Address & { mime: string }) {
  const { t } = useApp(),
    { mime } = props;
  const [url, set] = useState(""),
    [busy, loading] = useState(false),
    [error, fail] = useState<MediaIssue>();
  const request = useRef<AbortController | null>(null),
    current = useRef("");
  const clear = () => {
    if (current.current) URL.revokeObjectURL(current.current);
    current.current = "";
  };
  useEffect(
    () => () => {
      request.current?.abort();
      clear();
    },
    [],
  );
  const photo = mime.startsWith("image"),
    voice = mime.startsWith("audio");
  const tile = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ url: string; seconds: number }>();
  const [attempt, retry] = useState(0);
  const { c, id, token } = props;
  useEffect(() => {
    if (voice || !tile.current) return;
    setThumb(undefined);
    const controller = new AbortController();
    let src = "";
    function evict() {
      thumbnails.delete(evict);
      URL.revokeObjectURL(src);
      setThumb(undefined);
      if (tile.current) observer?.observe(tile.current);
    }
    function loadPoster() {
      poster({ c, id, token }, controller.signal)
        .then(({ blob, seconds }) => {
          if (controller.signal.aborted) return;
          if (thumbnails.size >= 32) thumbnails.values().next().value?.();
          thumbnails.add(evict);
          src = URL.createObjectURL(blob);
          setThumb({ url: src, seconds });
        })
        .catch((e) => {
          if (!controller.signal.aborted) fail(issue(e));
        });
    }
    const observer =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver((entries) => {
            if (!entries.some((e) => e.isIntersecting)) return;
            observer?.disconnect();
            loadPoster();
          })
        : null;
    if (observer) observer.observe(tile.current);
    else loadPoster();
    return () => {
      observer?.disconnect();
      controller.abort();
      thumbnails.delete(evict);
      if (src) URL.revokeObjectURL(src);
    };
  }, [c, id, token, voice, attempt]);
  useEffect(() => {
    if (!url) return;
    const release = () => {
      request.current?.abort();
      clear();
      set("");
      loading(false);
      opened.delete(release);
    };
    if (opened.size >= 3) opened.values().next().value?.();
    opened.add(release);
    const expiry = setTimeout(release, 300000);
    return () => {
      clearTimeout(expiry);
      opened.delete(release);
    };
  }, [url]);
  const load = async () => {
    if (request.current && !request.current.signal.aborted && busy) return;
    const controller = new AbortController(),
      signal = controller.signal;
    request.current = controller;
    loading(true);
    fail(undefined);
    const show = (value: string) => {
      clear();
      if (signal.aborted) URL.revokeObjectURL(value);
      else {
        current.current = value;
        set(value);
      }
    };
    try {
      const { bytes, total } = await readPart(props, mime, signal, photo ? undefined : 0);
      signal.throwIfAborted();
      if (bytes.byteLength < total) {
        const append = await startStream(bytes, mime, signal, show).catch(() => undefined);
        signal.throwIfAborted();
        const rest = await readPart(props, mime, signal, bytes.byteLength);
        if (rest.total !== total || rest.bytes.byteLength + bytes.byteLength !== total)
          throw Error("storage");
        if (
          append &&
          (await append(rest.bytes).then(
            () => true,
            () => false,
          ))
        )
          return;
        show(URL.createObjectURL(new Blob([bytes, rest.bytes], { type: mime })));
      } else show(URL.createObjectURL(new Blob([bytes], { type: mime })));
    } catch (e) {
      if (!signal.aborted) {
        clear();
        set("");
        fail(issue(e));
      }
    } finally {
      if (!signal.aborted) loading(false);
    }
  };
  return (
    <div ref={tile} className="min-w-0 max-w-full">
      {url ? (
        <Player key={url} url={url} type={mime} requested buffering={busy} />
      ) : voice ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void load()}
          className="flex min-h-11 w-48 max-w-full items-center gap-2 rounded-full bg-card p-1 text-primary"
          aria-label={t("chat.media.play")}
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
            <Play size={16} fill="currentColor" />
          </span>
          <Mic size={16} />
          <span className="text-sm">{t("chat.media.voice")}</span>
        </button>
      ) : (
        <button
          type="button"
          disabled={busy || !thumb}
          onClick={() => void load()}
          aria-label={t(photo ? "chat.ui_view_photo" : "chat.media.play")}
          className="relative block w-56 max-w-full overflow-hidden rounded-xl bg-muted"
        >
          {thumb ? (
            <img className="max-h-48 w-full object-contain" alt="" src={thumb.url} />
          ) : (
            <span className="block aspect-video motion-safe:animate-pulse" />
          )}
          {!photo && thumb && (
            <>
              <span className="absolute inset-0 grid place-items-center">
                <Play
                  className="size-11 rounded-full bg-black/60 p-3 text-white"
                  fill="currentColor"
                />
              </span>
              {thumb.seconds > 0 && (
                <span className="absolute bottom-1 right-1 rounded-full bg-black/70 px-2 text-xs tabular-nums text-white">
                  {clock(Math.round(thumb.seconds))}
                </span>
              )}
            </>
          )}
        </button>
      )}
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
          {t(error)}
          <button
            type="button"
            className="min-h-10 underline"
            onClick={() => {
              fail(undefined);
              if (voice || thumb) void load();
              else retry((n) => n + 1);
            }}
          >
            {t("common.retry")}
          </button>
        </div>
      )}
      {busy && (
        <button
          type="button"
          className="min-h-10 text-sm"
          onClick={() => {
            request.current?.abort();
            clear();
            set("");
            loading(false);
          }}
        >
          {t("common.loading")} · {t("common.cancel")}
        </button>
      )}
    </div>
  );
}
