import { useState, useEffect } from "react";
import { Copy, Download, Printer } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/lib/app-state";
import { siteUrl } from "@/lib/site";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

export async function shopQR(url: string) {
  const { QRCodeWriter, BarcodeFormat, EncodeHintType } = await import("@zxing/library");
  const bits = new QRCodeWriter().encode(
    url,
    BarcodeFormat.QR_CODE,
    0,
    0,
    new Map([[EncodeHintType.MARGIN, 4]]),
  );
  const canvas = document.createElement("canvas");
  const n = bits.getWidth(),
    scale = 16;
  canvas.width = canvas.height = n * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "black";
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      if (bits.get(x, y)) ctx.fillRect(x * scale, y * scale, scale, scale);
  return canvas.toDataURL("image/png");
}

export function ShareShop({
  slug,
  name,
  close,
}: {
  slug: string;
  name: string;
  close: () => void;
}) {
  const { t } = useApp();
  const url = siteUrl("/shops/" + encodeURIComponent(slug));
  const [png, setPng] = useState<string | null>();
  useEffect(() => {
    let active = true;
    shopQR(url).then(
      (value) => {
        if (active) setPng(value);
      },
      () => {
        if (active) setPng(null);
      },
    );
    return () => {
      active = false;
    };
  }, [url]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("merchant.link_copied"));
    } catch {
      toast.error(t("merchant.link_copy_failed", { url }));
    }
  }
  const [preview, setPreview] = useState(false);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="shop-qr-dialog max-h-[90dvh] max-w-sm overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t(preview ? "merchant.preview_qr" : "merchant.share")}</DialogTitle>
          <DialogDescription className={preview ? "sr-only" : "break-words"}>
            {name}
          </DialogDescription>
        </DialogHeader>
        {preview && png ? (
          <>
            <div className="shop-qr-paper min-w-0 bg-white py-4 text-center text-black">
              <h2 className="text-xl font-bold wrap-anywhere">{name}</h2>
              <img src={png} alt={name} className="mx-auto w-[75mm] max-w-full" />
              <p className="break-all text-sm">{url}</p>
            </div>
            <Button onClick={() => window.print()}>
              <Printer />
              {t("merchant.print_qr")}
            </Button>
            <Button variant="outline" onClick={() => setPreview(false)}>
              {t("common.back")}
            </Button>
          </>
        ) : (
          <div className="grid min-w-0 justify-items-center gap-3">
            {png ? (
              <img src={png} alt={name} className="w-52 max-w-full" />
            ) : (
              <p role="status">{t(png === null ? "common.error" : "common.loading")}</p>
            )}
            <p className="break-all text-center text-sm select-all">{url}</p>
            <Button className="w-full" onClick={copy}>
              <Copy />
              {t("merchant.copy_link")}
            </Button>
            {png && (
              <>
                <Button className="w-full" variant="outline" asChild>
                  <a href={png} download={slug + ".png"}>
                    <Download />
                    {t("merchant.png")}
                  </a>
                </Button>
                <Button className="w-full" variant="outline" onClick={() => setPreview(true)}>
                  <Printer />
                  {t("merchant.preview_qr")}
                </Button>
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
