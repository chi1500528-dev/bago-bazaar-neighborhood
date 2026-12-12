import { describe, expect, it } from "vitest";
import {
  LABEL_COPIES_MAX,
  QUIET_MODULES,
  canPrintLabel,
  code128Bars,
  code128Values,
  code128Widths,
  gateScan,
  generateInternalBarcode,
  isInternalBarcode,
  parseLabelCopies,
  scanNeedsConfirm,
} from "@/lib/domain/barcode";
import { decodeLuminance } from "@/lib/barcode-decode";

/** Draws the bars as a greyscale picture, the way a printed label looks to a camera. */
function rasterize(code: string, px = 3, height = 60) {
  const drawn = code128Bars(code)!;
  const width = drawn.modules * px;
  const gray = new Uint8ClampedArray(width * height).fill(255);
  for (const bar of drawn.bars)
    for (let y = 0; y < height; y++)
      gray.fill(0, y * width + bar.x * px, y * width + (bar.x + bar.width) * px);
  return { gray, width, height };
}

describe("Code 128 labels", () => {
  it.each(["2048317596", "0885123456789", "00123", "BW-80 a", "8851234567890", "12345678"])(
    "prints %s so an independent reader gets the same text back",
    async (code) => {
      const { gray, width, height } = rasterize(code);
      expect(await decodeLuminance(gray, width, height)).toBe(code);
    },
  );

  it("matches the published check digit for a known example", () => {
    // Published worked example "PJJ123C": weighted data sum 2008; with start B (104) the check is 2112 % 103.
    expect(code128Values("PJJ123C")).toEqual([104, 48, 42, 42, 17, 18, 19, 35, 55]);
  });

  it("keeps clear space on both sides and uses whole modules", () => {
    const drawn = code128Bars("2048317596")!;
    const widths = code128Widths("2048317596")!;
    const total = widths.reduce((a, b) => a + b, 0);
    expect(drawn.bars[0]!.x).toBe(QUIET_MODULES);
    expect(drawn.modules).toBe(total + 2 * QUIET_MODULES);
    expect(total).toBe(11 * 7 + 13); // start + 5 digit pairs + check, then the stop pattern
  });

  it("refuses text a label cannot carry", () => {
    expect(code128Values("")).toBeNull();
    expect(code128Values("ဘားကုဒ်")).toBeNull();
    expect(canPrintLabel("ဘားကုဒ်", "ဘားကုဒ်")).toBe(false);
  });
});

describe("shop barcodes", () => {
  it("generates 10 digits starting with 2, never a retail length", () => {
    const digits = [0, 4, 8, 3, 1, 7, 5, 9, 6];
    let i = 0;
    const code = generateInternalBarcode(() => digits[i++]!);
    expect(code).toBe("2048317596");
    expect(isInternalBarcode(code)).toBe(true);
    expect([8, 12, 13, 14]).not.toContain(code.length);
  });

  it("prints only the code that is saved on the product", () => {
    expect(canPrintLabel("2048317596", " 2048317596 ")).toBe(true);
    expect(canPrintLabel("2048317596", "2048317597")).toBe(false);
    expect(canPrintLabel(null, "2048317596")).toBe(false);
    expect(canPrintLabel("", "")).toBe(false);
  });

  it("asks before replacing a different barcode, and keeps leading zeros as text", () => {
    expect(scanNeedsConfirm("", "00123")).toBe(false);
    expect(scanNeedsConfirm("00123", "00123")).toBe(false);
    expect(scanNeedsConfirm("123", "00123")).toBe(true);
  });
});

describe("label copies", () => {
  it("accepts 1 and 20 and the maximum", () => {
    expect(parseLabelCopies("1")).toBe(1);
    expect(parseLabelCopies(" 20 ")).toBe(20);
    expect(parseLabelCopies(String(LABEL_COPIES_MAX))).toBe(200);
  });
  it.each(["0", "201", "", "abc", "2.5", "-3", "1e2"])("rejects %s", (input) => {
    expect(parseLabelCopies(input)).toBeNull();
  });
});

describe("camera gate", () => {
  it("accepts one read, then ignores the same label until re-armed", () => {
    const first = gateScan("armed", "00123");
    expect(first).toEqual({ gate: "paused", accept: "00123" });
    expect(gateScan(first.gate, "00123").accept).toBeNull();
    expect(gateScan("armed", "00123").accept).toBe("00123");
    expect(gateScan("armed", "").accept).toBeNull();
  });
});
