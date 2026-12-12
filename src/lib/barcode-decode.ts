// On-device barcode reading. The decoder library is loaded only when a scan starts and is bundled
// with the app (no third-party CDN). Camera frames never leave the device.

/** Decodes a greyscale image (one byte per pixel); null when no supported barcode is found. */
export async function decodeLuminance(gray: Uint8ClampedArray, width: number, height: number) {
  const z = await import("@zxing/library");
  const reader = new z.MultiFormatReader();
  reader.setHints(
    new Map<unknown, unknown>([
      [
        z.DecodeHintType.POSSIBLE_FORMATS,
        [
          z.BarcodeFormat.EAN_13,
          z.BarcodeFormat.EAN_8,
          z.BarcodeFormat.UPC_A,
          z.BarcodeFormat.UPC_E,
          z.BarcodeFormat.CODE_128,
        ],
      ],
    ]) as Map<never, unknown>,
  );
  try {
    const source = new z.RGBLuminanceSource(gray, width, height);
    return reader.decodeWithState(new z.BinaryBitmap(new z.HybridBinarizer(source))).getText();
  } catch {
    return null;
  }
}

const NATIVE_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128"];
type NativeDetector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type NativeDetectorClass = {
  new (options: { formats: string[] }): NativeDetector;
  getSupportedFormats: () => Promise<string[]>;
};

export type FrameReader = (video: HTMLVideoElement) => Promise<string | null>;

/** Uses the browser's built-in reader when it supports every format we need, otherwise the bundled one. */
export async function createFrameReader(): Promise<FrameReader> {
  const Native = (window as unknown as { BarcodeDetector?: NativeDetectorClass }).BarcodeDetector;
  if (Native) {
    try {
      const supported = await Native.getSupportedFormats();
      if (NATIVE_FORMATS.every((f) => supported.includes(f))) {
        const detector = new Native({ formats: NATIVE_FORMATS });
        return async (video) => {
          try {
            return (await detector.detect(video))[0]?.rawValue ?? null;
          } catch {
            return null;
          }
        };
      }
    } catch {
      /* fall through to the bundled reader */
    }
  }
  const canvas = document.createElement("canvas");
  return async (video) => {
    const scale = Math.min(1, 960 / (video.videoWidth || 1));
    const w = Math.round(video.videoWidth * scale);
    const h = Math.round(video.videoHeight * scale);
    if (!w || !h) return null;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, w, h);
    const rgba = ctx.getImageData(0, 0, w, h).data;
    const gray = new Uint8ClampedArray(w * h);
    for (let i = 0; i < gray.length; i++) {
      const p = i * 4;
      gray[i] = ((rgba[p] ?? 0) * 306 + (rgba[p + 1] ?? 0) * 601 + (rgba[p + 2] ?? 0) * 117) >> 10;
    }
    return decodeLuminance(gray, w, h);
  };
}

export type CameraProblem = "denied" | "no_camera" | "unsupported" | "error";
/** Maps a getUserMedia failure to the message shown to staff. */
export function cameraProblem(error: unknown): CameraProblem {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "no_camera";
  return "error";
}
