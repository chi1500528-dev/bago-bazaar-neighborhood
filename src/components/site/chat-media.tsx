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
import { Dialog, DialogTrigger, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";

function Player({ url, type }: { url: string; type: string }) {
  const { t } = useApp();
  const [seconds, duration] = useState(0);
  if (type.startsWith("image"))
    return (
      <Dialog>
        <DialogTrigger asChild>
          <button type="button" aria-label={t("chat.ui_view_photo")}>
            <img
              className="max-h-44 max-w-full rounded-xl object-contain"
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
  return (
    <>
      <Tag
        src={url}
        controls
        preload="metadata"
        className="max-h-44 w-full min-w-0 max-w-full"
        onLoadedMetadata={(e) => duration(e.currentTarget.duration)}
      />
      {Number.isFinite(seconds) && seconds > 0 && (
        <small>
          {Math.floor(seconds / 60)}:{String(Math.floor(seconds % 60)).padStart(2, "0")}
        </small>
      )}
    </>
  );
}
function Preview({ blob }: { blob: Blob }) {
  const [url, set] = useState("");
  useEffect(() => {
    const u = URL.createObjectURL(blob);
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url ? <Player url={url} type={blob.type} /> : null;
}
export function Attachment({
  c,
  id,
  mime,
  token,
}: {
  c: string;
  id: string;
  mime: string;
  token: string;
}) {
  const { t } = useApp();
  const [blob, set] = useState<Blob>(),
    [busy, loading] = useState(false);
  async function load() {
    loading(true);
    try {
      const r = await fetch("/api/chat-media", {
        cache: "no-store",
        headers: { Authorization: "Bearer " + token, "X-Thread": c, "X-Message": id },
      });
      if (!r.ok || r.headers.get("content-type") !== mime) throw Error();
      set(await r.blob());
    } catch {
      toast.error(t("common.error"));
    } finally {
      loading(false);
    }
  }
  return blob ? (
    <Preview blob={blob} />
  ) : (
    <button type="button" disabled={busy} className="block min-h-11 underline" onClick={load}>
      {busy
        ? t("common.loading")
        : mime.startsWith("image")
          ? t("chat.ui_view_photo")
          : mime.startsWith("audio")
            ? t("chat.ui_load_voice_message")
            : t("chat.ui_load_video")}
    </button>
  );
}
export function useMediaComposer(c: string, token: string, disabled: boolean, refresh: () => void) {
  const { t } = useApp();
  const [item, set] = useState<{ blob: Blob; id: string }>(),
    [progress, setProgress] = useState<number>(),
    [elapsed, tick] = useState<number>(),
    [failed, fail] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    rec = useRef<MediaRecorder | null>(null),
    xhr = useRef<XMLHttpRequest | null>(null),
    clock = useRef<number>(0),
    micRequest = useRef<symbol | null>(null),
    alive = useRef(true);
  const recording = elapsed !== undefined,
    busy = progress !== undefined;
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
    if (xhr.current) {
      xhr.current.onloadend = null;
      xhr.current.abort();
      xhr.current = null;
    }
    tick(undefined);
    set(undefined);
    fail(false);
    setProgress(undefined);
  }, [stop]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      micRequest.current = null;
      if (rec.current) rec.current.onstop = null;
      stop();
      xhr.current?.abort();
    };
  }, [stop]);
  // Android can return the permission result after the user changes conversations.
  useEffect(() => {
    micRequest.current = null;
    if (rec.current) cancel();
  }, [c, cancel]);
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
  const add = (blob: Blob) => {
    if (!blob.size || blob.size > 8 * 1024 * 1024) {
      toast.error(t("chat.ui_choose_a_file_up"));
      return;
    }
    set({ blob, id: crypto.randomUUID() });
    fail(false);
  };
  const record = async () => {
    if (micRequest.current || rec.current) return;
    const request = Symbol();
    micRequest.current = request;
    let stream: MediaStream | undefined;
    try {
      if (!window.MediaRecorder || !navigator.mediaDevices?.getUserMedia) throw Error();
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
        add(new Blob(parts, { type: r.mimeType }));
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
    if (!item || xhr.current || disabled) return;
    const x = new XMLHttpRequest();
    xhr.current = x;
    setProgress(0);
    fail(false);
    x.open("POST", "/api/chat-media");
    x.setRequestHeader("Content-Type", item.blob.type.split(";")[0] || "application/octet-stream");
    x.setRequestHeader("Authorization", "Bearer " + token);
    x.setRequestHeader("X-Thread", c);
    x.setRequestHeader("X-Message", item.id);
    x.timeout = 90000;
    x.upload.onprogress = (e) => {
      if (e.lengthComputable) setProgress(Math.round((e.loaded / e.total) * 100));
    };
    x.onloadend = () => {
      xhr.current = null;
      if (!alive.current) return;
      setProgress(undefined);
      if (x.status === 201) {
        set(undefined);
        refresh();
        toast.success(t("chat.sent"));
      } else {
        if (x.status === 507) toast.error(t("chat.mediaLimit"));
        fail(true);
      }
    };
    x.send(item.blob);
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
    preview: (item || recording) && (
      <div className="flex min-w-0 items-center gap-1 pb-2">
        <div className="min-w-0 flex-1">
          {item && <Preview blob={item.blob} />}
          {recording && (
            <span role="status" className="text-destructive">
              {t("chat.ui_recording")} {elapsed}s
            </span>
          )}
          {busy && <progress className="block w-full" max={100} value={progress} />}
          {failed && (
            <span role="alert" className="text-sm text-destructive">
              {t("chat.send_unconfirmed")}
            </span>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={cancel}
          aria-label={t("chat.remove_attachment")}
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
          }}
        />
        <DropdownMenu>
          <DropdownMenuTrigger
            type="button"
            disabled={disabled || !!item || recording}
            className="grid size-11 shrink-0 place-items-center rounded-full text-primary"
            aria-label={t("chat.ui_attach")}
          >
            <Plus />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem
              className="min-h-11"
              onSelect={() => choose("image/jpeg,image/png,image/webp")}
            >
              <Image />
              {t("chat.ui_photo")}
            </DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" onSelect={() => choose("video/mp4,video/webm")}>
              <Video />
              {t("chat.ui_video")} · 20s
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </>
    ),
    mic: (
      <button
        type="button"
        className="grid size-11 shrink-0 place-items-center rounded-full text-primary"
        aria-label={recording ? t("chat.ui_stop") : t("chat.ui_record_voice")}
        disabled={disabled || !!item}
        onClick={recording ? stop : record}
      >
        {recording ? <Square /> : <Mic />}
      </button>
    ),
  };
}
