import { Choice } from "@/components/ui/choice";
import { useState } from "react";
import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import { useApp } from "@/lib/app-state";
import {
  LABEL_COPIES_MAX,
  LABEL_SIZES,
  code128Bars,
  parseLabelCopies,
  type LabelSizeId,
} from "@/lib/domain/barcode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Code 128 bars as crisp vector rectangles; the quiet zones are part of the drawing. */
export function BarcodeSvg({ code }: { code: string }) {
  const drawn = code128Bars(code);
  if (!drawn) return null;
  return (
    <svg
      className="barcode-bars"
      viewBox={`0 0 ${drawn.modules} 10`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      role="img"
      aria-label={code}
    >
      <rect x="0" y="0" width={drawn.modules} height="10" fill="#fff" />
      {drawn.bars.map((bar) => (
        <rect key={bar.x} x={bar.x} y="0" width={bar.width} height="10" fill="#000" />
      ))}
    </svg>
  );
}

function LabelCard({ name, code, size }: { name: string; code: string; size: LabelSizeId }) {
  const preset = LABEL_SIZES.find((s) => s.id === size) ?? LABEL_SIZES[0];
  return (
    <div
      className="barcode-label"
      style={{ width: `${preset.widthMm}mm`, height: `${preset.heightMm}mm` }}
    >
      <p className="barcode-label-name">{name}</p>
      <BarcodeSvg code={code} />
      <p className="barcode-label-code">{code}</p>
    </div>
  );
}

/** Preview + print for one saved product's barcode. Printing never changes the product or its stock. */
export function BarcodeLabelDialog({
  open,
  onClose,
  name,
  code,
}: {
  open: boolean;
  onClose: () => void;
  name: string;
  code: string;
}) {
  const { t } = useApp();
  const [copiesText, setCopiesText] = useState("1");
  const [size, setSize] = useState<LabelSizeId>("40x30");
  const copies = parseLabelCopies(copiesText);
  const preset = LABEL_SIZES.find((s) => s.id === size) ?? LABEL_SIZES[0];
  const printable = code128Bars(code) !== null;
  const page = preset.sheet
    ? "@page { size: A4; margin: 10mm; }"
    : `@page { size: ${preset.widthMm}mm ${preset.heightMm}mm; margin: 0; }`;
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-md gap-3">
        <DialogHeader>
          <DialogTitle>{t("bc.label_title")}</DialogTitle>
        </DialogHeader>
        {!printable ? (
          <p role="alert" className="text-sm text-destructive">
            {t("bc.cannot_print")}
          </p>
        ) : (
          <>
            <div className="grid place-items-center overflow-x-auto rounded-xl border border-border bg-muted p-4">
              <LabelCard name={name} code={code} size={size} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="label-copies" className="text-xs">
                  {t("bc.copies")}
                </Label>
                <Input
                  id="label-copies"
                  inputMode="numeric"
                  value={copiesText}
                  aria-invalid={copies === null}
                  onChange={(e) => setCopiesText(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="label-size" className="text-xs">
                  {t("bc.size")}
                </Label>
                <Choice
                  id="label-size"
                  value={size}
                  onValueChange={(v) => setSize(v as LabelSizeId)}
                  className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
                >
                  {LABEL_SIZES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {t(`bc.size_${s.id}`)}
                    </option>
                  ))}
                </Choice>
              </div>
            </div>
            {copies === null && (
              <p role="alert" className="text-sm text-destructive">
                {t("bc.copies_invalid", { max: LABEL_COPIES_MAX })}
              </p>
            )}
            <p className="text-xs text-muted-foreground">{t("bc.preset_note")}</p>
            <Button type="button" disabled={copies === null} onClick={() => window.print()}>
              <Printer className="size-4" />
              {t("bc.print_n", { n: copies ?? 0 })}
            </Button>
          </>
        )}
        {open &&
          printable &&
          copies !== null &&
          createPortal(
            <div className="label-sheet" data-sheet={preset.sheet} data-testid="label-sheet">
              <style>{page}</style>
              {Array.from({ length: copies }, (_, i) => (
                <LabelCard key={i} name={name} code={code} size={size} />
              ))}
            </div>,
            document.body,
          )}
      </DialogContent>
    </Dialog>
  );
}
