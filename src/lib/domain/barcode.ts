/** Platform-neutral barcode rules: Code 128 encoding, shop-internal codes, label copies, camera scan gating. */

// Bar/space widths for Code 128 symbol values 0–105 (bar first), each 11 modules wide.
const PATTERNS =
  "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232".split(
    " ",
  );
const STOP = "2331112";
const START_B = 104;
const START_C = 105;
const TO_C = 99;
/** Clear space on each side of the bars, in modules (the standard asks for at least 10). */
export const QUIET_MODULES = 10;

/** Symbol values for a text, or null when it holds characters Code 128 set B cannot print. */
export function code128Values(text: string): number[] | null {
  if (!text || !/^[\x20-\x7e]+$/.test(text)) return null;
  const pairs = (digits: string) => (digits.match(/\d\d/g) ?? []).map(Number);
  let data: number[];
  if (/^\d+$/.test(text) && text.length >= 4) {
    // Digit pairs halve the width; an odd first digit is sent in set B before switching.
    data =
      text.length % 2 === 0
        ? [START_C, ...pairs(text)]
        : [START_B, text.charCodeAt(0) - 32, TO_C, ...pairs(text.slice(1))];
  } else {
    data = [START_B, ...Array.from(text, (c) => c.charCodeAt(0) - 32)];
  }
  const check = data.reduce((sum, v, i) => sum + v * Math.max(i, 1), 0) % 103;
  return [...data, check];
}

/** Alternating bar/space widths in modules, starting with a bar; null when the text cannot be encoded. */
export function code128Widths(text: string): number[] | null {
  const values = code128Values(text);
  if (!values) return null;
  const symbols = values.map((v) => PATTERNS[v] ?? "");
  return Array.from(symbols.join("") + STOP, Number);
}

export type BarRect = { x: number; width: number };
/** Bars positioned inside their quiet zones, plus the total width in modules. */
export function code128Bars(text: string): { bars: BarRect[]; modules: number } | null {
  const widths = code128Widths(text);
  if (!widths) return null;
  const bars: BarRect[] = [];
  let x = QUIET_MODULES;
  widths.forEach((width, i) => {
    if (i % 2 === 0) bars.push({ x, width });
    x += width;
  });
  return { bars, modules: x + QUIET_MODULES };
}

export const INTERNAL_BARCODE_LENGTH = 10;
/**
 * Shop-internal code: 10 digits starting with 2. Retail EAN/UPC codes are 8, 12, 13 or 14 digits,
 * so a generated code can never be mistaken for a manufacturer barcode.
 * `randomDigit` returns an integer 0–9 (the caller supplies secure randomness).
 */
export function generateInternalBarcode(randomDigit: () => number) {
  let code = "2";
  while (code.length < INTERNAL_BARCODE_LENGTH) code += String(Math.abs(randomDigit()) % 10);
  return code;
}
export const isInternalBarcode = (code: string) => /^2\d{9}$/.test(code);

export const LABEL_COPIES_MAX = 200;
/** Whole number of labels from 1 to 200, or null for anything else. */
export function parseLabelCopies(input: string): number | null {
  const s = input.trim();
  if (!/^\d{1,3}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= LABEL_COPIES_MAX ? n : null;
}

/** Preview presets only — not a claim that any printer or label stock is compatible. */
export const LABEL_SIZES = [
  { id: "40x30", widthMm: 40, heightMm: 30, sheet: false },
  { id: "50x30", widthMm: 50, heightMm: 30, sheet: false },
  { id: "a4", widthMm: 60, heightMm: 30, sheet: true },
] as const;
export type LabelSizeId = (typeof LABEL_SIZES)[number]["id"];

/** The barcode can be printed only when the saved product still carries the code shown in the form. */
export function canPrintLabel(saved: string | null | undefined, field: string) {
  const code = (saved ?? "").trim();
  return code !== "" && code === field.trim() && code128Values(code) !== null;
}

/** A scanned code replaces the field silently only when the field is empty or already the same. */
export function scanNeedsConfirm(field: string, scanned: string) {
  const current = field.trim();
  return current !== "" && current !== scanned;
}

/**
 * Camera gate: one read is accepted, then the camera ignores everything until staff tap "Scan next",
 * so a label held in view adds exactly one unit.
 */
export type ScanGate = "armed" | "paused";
export function gateScan(gate: ScanGate, code: string): { gate: ScanGate; accept: string | null } {
  if (gate !== "armed" || code === "") return { gate, accept: null };
  return { gate: "paused", accept: code };
}
