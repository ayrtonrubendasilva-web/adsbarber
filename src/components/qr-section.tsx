"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import QRCode from "qrcode";
import { Download, Copy, Printer, QrCode, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export function QrSection({
  fidelityUrl,
  bookingUrl,
}: {
  fidelityUrl: string;
  bookingUrl: string;
}) {
  const [target, setTarget] = useState(fidelityUrl);
  const [png, setPng] = useState("");
  const [svg, setSvg] = useState("");

  useEffect(() => {
    QRCode.toDataURL(target, {
      width: 512,
      margin: 2,
      color: { dark: "#0c0a09", light: "#ffffff" },
    }).then(setPng);
    QRCode.toString(target, { type: "svg", width: 512, margin: 2 }).then(setSvg);
  }, [target]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(target);
      toast.success("Enlace copiado");
    } catch {
      toast.error("No se pudo copiar");
    }
  }

  function downloadPng() {
    const a = document.createElement("a");
    a.href = png;
    a.download = "qr-barberia.png";
    a.click();
  }

  function downloadSvg() {
    const blob = new Blob([svg], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "qr-barberia.svg";
    a.click();
    URL.revokeObjectURL(url);
  }

  function print() {
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(
      `<html><head><title>QR</title></head><body style="display:flex;flex-direction:column;align-items:center;gap:16px;font-family:sans-serif;padding:24px">` +
        `<img src="${png}" width="360" height="360" />` +
        `<div style="font-size:16px">${target}</div>` +
        `</body></html>`,
    );
    w.document.close();
    w.print();
  }

  return (
    <div className="max-w-2xl space-y-4">
      <div className="rounded-2xl border bg-card p-6">
        <h3 className="font-semibold">QR de tu barbería</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Al escanearlo, el cliente abre la página de tu negocio y puede
          registrarse o consultar su tarjeta de fidelización.
        </p>

        <Tabs value={target} onValueChange={setTarget} className="mt-4">
          <TabsList>
            <TabsTrigger value={fidelityUrl}>Fidelización</TabsTrigger>
            <TabsTrigger value={bookingUrl}>Reservas</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row">
          <div className="rounded-xl border bg-white p-3">
            {png ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={png} alt="QR" className="h-48 w-48" />
            ) : (
              <div className="flex h-48 w-48 items-center justify-center">
                <QrCode className="h-8 w-8 text-muted-foreground" />
              </div>
            )}
          </div>

          <div className="w-full space-y-2">
            <div className="break-all rounded-lg bg-muted p-2 text-xs text-muted-foreground">
              {target}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" size="sm" onClick={downloadPng} disabled={!png}>
                <Download className="h-4 w-4" /> PNG
              </Button>
              <Button variant="outline" size="sm" onClick={downloadSvg} disabled={!svg}>
                <Download className="h-4 w-4" /> SVG
              </Button>
              <Button variant="outline" size="sm" onClick={copy}>
                <Copy className="h-4 w-4" /> Copiar URL
              </Button>
              <Button variant="outline" size="sm" onClick={print} disabled={!png}>
                <Printer className="h-4 w-4" /> Imprimir
              </Button>
            </div>
            <Button asChild variant="ghost" size="sm" className="w-full">
              <a href={target} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="h-4 w-4" /> Abrir página pública
              </a>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
