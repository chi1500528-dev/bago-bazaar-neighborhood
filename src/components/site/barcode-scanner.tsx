import { useEffect, useRef, useState } from "react";
import { Camera, ScanLine } from "lucide-react";
import { useApp } from "@/lib/app-state";
import { cameraProblem, createFrameReader, type CameraProblem } from "@/lib/barcode-decode";
import { gateScan, type ScanGate } from "@/lib/domain/barcode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type ScanOutcome = { ok: boolean; message: string };
type Status = "starting" | "scanning" | CameraProblem;
const SLOW_AFTER_MS = 8000;
const FRAME_GAP_MS = 160;

/**
 * Shared camera barcode dialog. The camera is requested only when this opens and is released when it
 * closes or unmounts. Each read pauses the camera: the caller either closes the dialog or returns an
 * outcome, which is shown with a "Scan next" button — a code held in view is never read twice.
 */
export function BarcodeScanner({
  open,
  onClose,
  onRead,
}: {
  open: boolean;
  onClose: () => void;
  onRead: (code: string) => void | ScanOutcome | Promise<ScanOutcome | void>;
}) {
  const { t } = useApp();
  const videoRef = useRef<HTMLVideoElement>(null);
  const gate = useRef<ScanGate>("armed");
  const onReadRef = useRef(onRead);
  onReadRef.current = onRead;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [status, setStatus] = useState<Status>("starting");
  const [slow, setSlow] = useState(false);
  const [paused, setPaused] = useState(false);
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  const [manual, setManual] = useState("");
  const [attempt, setAttempt] = useState(0);

  const deliver = async (code: string) => {
    const next = gateScan(gate.current, code);
    gate.current = next.gate;
    if (next.accept === null) return;
    setPaused(true);
    setSlow(false);
    const result = await onReadRef.current(next.accept);
    setOutcome(result ?? null);
  };
  const deliverRef = useRef(deliver);
  deliverRef.current = deliver;

  const rearm = () => {
    gate.current = "armed";
    setPaused(false);
    setOutcome(null);
    setSlow(false);
  };

  useEffect(() => {
    if (!open) return;
    let live = true;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let quietSince = Date.now();
    gate.current = "armed";
    setStatus("starting");
    setPaused(false);
    setOutcome(null);
    setSlow(false);
    setManual("");
    const stop = () => {
      live = false;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      const video = videoRef.current;
      if (video && video.srcObject === stream) video.srcObject = null;
      stream = null;
    };
    const background = () => {
      if (!live) return;
      stop();
      closeRef.current();
    };
    const visibility = () => {
      if (document.hidden) background();
    };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", background);
    (async () => {
      if (document.hidden) return background();
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus("unsupported");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
        });
      } catch (error) {
        if (live) setStatus(cameraProblem(error));
        return;
      }
      if (!live) return stop();
      const video = videoRef.current;
      if (!video) return stop();
      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        if (live) setStatus("error");
        return stop();
      }
      let read;
      try {
        read = await createFrameReader();
      } catch {
        if (live) setStatus("unsupported");
        return stop();
      }
      if (!live) return stop();
      setStatus("scanning");
      quietSince = Date.now();
      const tick = async () => {
        if (!live) return;
        if (gate.current === "armed") {
          const code = await read(video);
          if (!live) return;
          if (code) {
            await deliverRef.current(code);
            if (!live) return;
            quietSince = Date.now();
          } else if (Date.now() - quietSince > SLOW_AFTER_MS) setSlow(true);
        } else quietSince = Date.now();
        timer = setTimeout(tick, FRAME_GAP_MS);
      };
      tick();
    })();
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", background);
      stop();
    };
  }, [open, attempt]);

  const problem = status !== "starting" && status !== "scanning" ? status : null;
  const submitManual = () => {
    const code = manual.trim();
    if (!code) return;
    setManual("");
    gate.current = "armed";
    void deliver(code);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-md gap-3">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Camera className="size-5 text-primary" />
            {t("scan.title")}
          </DialogTitle>
        </DialogHeader>
        {problem ? (
          <div
            role="alert"
            className="space-y-3 rounded-xl border border-border bg-muted p-4 text-sm"
          >
            <p>{t(`scan.${problem}`)}</p>
            {problem !== "unsupported" && (
              <Button type="button" variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
                {t("scan.retry")}
              </Button>
            )}
          </div>
        ) : (
          <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-foreground/90">
            <video
              ref={videoRef}
              muted
              playsInline
              className="size-full object-cover"
              aria-label={t("scan.title")}
            />
            {!paused && (
              <div className="pointer-events-none absolute inset-x-6 top-1/2 flex -translate-y-1/2 items-center justify-center rounded-lg border-2 border-gold/90 py-8">
                <ScanLine className="size-6 text-gold" />
              </div>
            )}
            {paused && (
              <div className="absolute inset-0 grid place-items-center bg-background/85 p-4 text-center">
                <div className="space-y-3">
                  <p
                    role="status"
                    className={`text-sm font-medium ${outcome && !outcome.ok ? "text-destructive" : "text-foreground"}`}
                  >
                    {outcome?.message ?? t("scan.reading")}
                  </p>
                  {outcome && (
                    <Button type="button" onClick={rearm}>
                      {t("scan.next")}
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
        {!problem && !paused && (
          <p className="text-xs text-muted-foreground" role="status">
            {status === "starting" ? t("scan.starting") : slow ? t("scan.slow") : t("scan.hint")}
          </p>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="scan-manual" className="text-xs">
            {t("scan.manual")}
          </Label>
          <div className="flex gap-2">
            <Input
              id="scan-manual"
              className="min-w-0 flex-1"
              inputMode="numeric"
              autoComplete="off"
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.stopPropagation();
                  submitManual();
                }
              }}
            />
            <Button
              type="button"
              variant="outline"
              className="shrink-0 whitespace-nowrap"
              disabled={!manual.trim()}
              onClick={submitManual}
            >
              {t("scan.use_code")}
            </Button>
          </div>
        </div>
        <Button type="button" variant="ghost" onClick={onClose}>
          {t("scan.close")}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
