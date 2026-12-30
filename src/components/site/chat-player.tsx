import { useEffect, useState, useRef } from "react";
import { Play, Pause, Maximize2, Image, Video, Mic } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { readPart, issue, type Address, type MediaIssue } from "@/lib/chat-transfer";
import { Dialog, DialogTrigger, DialogContent, DialogTitle } from "@/components/ui/dialog";

const clock = (value: number) =>
  Number.isFinite(value)
    ? Math.floor(value / 60) + ":" + String(Math.floor(value % 60)).padStart(2, "0")
    : "–:––";
function Player({ url, type }: { url: string; type: string }) {
  const { t } = useApp();
  const [seconds, duration] = useState(0),
    [at, position] = useState(0),
    [playing, play] = useState(false),
    [broken, fail] = useState(false);
  const ref = useRef<HTMLMediaElement | null>(null);
  if (type.startsWith("image"))
    return (
      <Dialog>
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
          disabled={!seconds}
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

export function Attachment(props: Address & { mime: string }) {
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
  const load = async () => {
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
  const Icon = photo ? Image : voice ? Mic : Video;
  return (
    <div className="min-w-0">
      {url && <Player key={url} url={url} type={mime} />}
      {error && (
        <div className="text-xs leading-relaxed" role="alert">
          {t(error)}
        </div>
      )}
      {busy ? (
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
      ) : (
        !url && (
          <button
            type="button"
            className="flex min-h-10 items-center gap-2 text-left"
            onClick={() => void load()}
          >
            <Icon className="size-4 shrink-0" />
            {t(
              error
                ? "common.retry"
                : photo
                  ? "chat.ui_view_photo"
                  : voice
                    ? "chat.ui_load_voice_message"
                    : "chat.ui_load_video",
            )}
          </button>
        )
      )}
    </div>
  );
}
