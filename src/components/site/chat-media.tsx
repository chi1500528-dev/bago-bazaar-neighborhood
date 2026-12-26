import { useEffect, useState, useRef } from "react";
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

function Player({ url, type }: { url: string; type: string }) {
  const { lang } = useApp();
  const [seconds, duration] = useState(0);
  if (type.startsWith("image"))
    return (
      <a href={url} target="_blank" rel="noreferrer">
        <img
          className="max-h-44 max-w-full rounded-xl object-contain"
          alt={lang === "my" ? "ဓာတ်ပုံ" : "Photo"}
          src={url}
        />
      </a>
    );
  const Tag = type.startsWith("audio") ? "audio" : "video";
  return (
    <>
      <Tag
        src={url}
        controls
        preload="metadata"
        className="max-h-44 w-full min-w-0"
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
  const { lang, t } = useApp(),
    my = lang === "my";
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
          ? my
            ? "ဓာတ်ပုံကြည့်ရန်"
            : "View photo"
          : mime.startsWith("audio")
            ? my
              ? "အသံဖွင့်ရန်"
              : "Load voice message"
            : my
              ? "ဗီဒီယိုကြည့်ရန်"
              : "Load video"}
    </button>
  );
}
export function useMediaComposer(c: string, token: string, disabled: boolean, refresh: () => void) {
  const { lang, t } = useApp(),
    my = lang === "my";
  const [item, set] = useState<{ blob: Blob; id: string }>(),
    [progress, setProgress] = useState<number>(),
    [elapsed, tick] = useState<number>(),
    [failed, fail] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    rec = useRef<MediaRecorder | null>(null),
    xhr = useRef<XMLHttpRequest | null>(null),
    clock = useRef<number>(0),
    alive = useRef(true);
  const recording = elapsed !== undefined,
    busy = progress !== undefined;
  const stop = () => {
    clearInterval(clock.current);
    const r = rec.current;
    if (r?.state === "recording") r.stop();
    r?.stream.getTracks().forEach((t) => t.stop());
  };
  const cancel = () => {
    if (rec.current) rec.current.onstop = null;
    stop();
    rec.current = null;
    xhr.current?.abort();
    tick(undefined);
    set(undefined);
    fail(false);
    setProgress(undefined);
  };
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (rec.current) rec.current.onstop = null;
      stop();
      xhr.current?.abort();
    };
  }, []);
  const add = (blob: Blob) => {
    if (!blob.size || blob.size > 8 * 1024 * 1024) {
      toast.error(my ? "ဖိုင်အရွယ်အစား 8 MB အထိသာ" : "Choose a file up to 8 MB");
      return;
    }
    set({ blob, id: crypto.randomUUID() });
    fail(false);
  };
  const record = async () => {
    let stream: MediaStream | undefined;
    try {
      if (!window.MediaRecorder || !navigator.mediaDevices?.getUserMedia) throw Error();
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current || rec.current) {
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
      rec.current = null;
      toast.error(
        my
          ? "အသံဖမ်း၍မရပါ။ မိုက်ခရိုဖုန်း ခွင့်ပြုချက်ကို စစ်ပါ။"
          : "Recording unavailable. Check microphone access or send text.",
      );
    }
  };
  const send = () => {
    if (!item || xhr.current || disabled) return;
    const x = new XMLHttpRequest();
    xhr.current = x;
    setProgress(0);
    fail(false);
    x.open("POST", "/api/chat-media");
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
      } else if (x.status !== 0 || item) {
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
              {my ? "အသံဖမ်းနေသည်" : "Recording"} {elapsed}s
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
            aria-label={my ? "တွဲရန်" : "Attach"}
          >
            <Plus />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem
              className="min-h-11"
              onSelect={() => choose("image/jpeg,image/png,image/webp")}
            >
              <Image />
              {my ? "ဓာတ်ပုံ" : "Photo"}
            </DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" onSelect={() => choose("video/mp4,video/webm")}>
              <Video />
              {my ? "ဗီဒီယို" : "Video"} · 20s
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </>
    ),
    mic: (
      <button
        type="button"
        className="grid size-11 shrink-0 place-items-center rounded-full text-primary"
        aria-label={recording ? (my ? "ရပ်ရန်" : "Stop") : my ? "အသံဖမ်းရန်" : "Record voice"}
        disabled={disabled || !!item}
        onClick={recording ? stop : record}
      >
        {recording ? <Square /> : <Mic />}
      </button>
    ),
  };
}
