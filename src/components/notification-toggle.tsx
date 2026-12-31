"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Bell, BellOff, BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  getPushSetupAction,
  subscribePushAction,
  unsubscribePushAction,
} from "@/lib/actions/notifications";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const rawData = window.atob(base64);
  const output = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

function sameKey(
  current: ArrayBuffer | null | undefined,
  expected: Uint8Array,
): boolean {
  if (!current) return true;
  const bytes = new Uint8Array(current);
  if (bytes.length !== expected.length) return false;
  return bytes.every((value, index) => value === expected[index]);
}

function isIos(): boolean {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function isStandalone(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Botón de la barra superior para activar/desactivar las notificaciones push
 * en este dispositivo (resumen diario 6 a.m. y avisos 10 minutos antes).
 */
export function NotificationToggle() {
  const [ready, setReady] = useState(false);
  const [supported, setSupported] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [denied, setDenied] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const canPush =
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    setSupported(canPush);
    if (!canPush) {
      setReady(true);
      return;
    }

    setDenied(Notification.permission === "denied");

    const check = async () => {
      try {
        const reg =
          (await navigator.serviceWorker.getRegistration()) ??
          (await navigator.serviceWorker.register("/sw.js"));
        const subscription = await reg?.pushManager.getSubscription();
        if (!active) return;
        setSubscribed(
          Boolean(subscription) && Notification.permission === "granted",
        );
      } catch {
        if (active) setSubscribed(false);
      } finally {
        if (active) setReady(true);
      }
    };
    void check();
    return () => {
      active = false;
    };
  }, []);

  async function enable() {
    if (!supported) {
      toast.error(
        "Este navegador no admite notificaciones push. Probá con Chrome, Edge o instalando la app.",
      );
      return;
    }
    if (isIos() && !isStandalone()) {
      toast.error(
        "En iPhone o iPad, primero instalá ADS BARBER en tu pantalla de inicio (Compartir → Agregar a inicio) y activá las notificaciones desde la app instalada.",
      );
      return;
    }
    if (Notification.permission === "denied") {
      setDenied(true);
      toast.error(
        "Las notificaciones están bloqueadas para este sitio. Habilitalas desde la configuración del navegador y volvé a intentar.",
      );
      return;
    }

    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setDenied(permission === "denied");
        toast.error(
          "No se habilitaron las notificaciones. Podés activarlas cuando quieras desde el botón de la campana.",
        );
        return;
      }

      const reg =
        (await navigator.serviceWorker.getRegistration()) ??
        (await navigator.serviceWorker.register("/sw.js"));
      await navigator.serviceWorker.ready;

      const setup = await getPushSetupAction();
      if (!setup.ok) {
        toast.error(setup.error ?? "No se pudieron preparar las notificaciones.");
        return;
      }
      if (!setup.data?.publicKey) {
        toast.error("No se pudieron preparar las notificaciones.");
        return;
      }
      const applicationServerKey = urlBase64ToUint8Array(setup.data.publicKey);

      let subscription = await reg.pushManager.getSubscription();
      if (
        subscription &&
        !sameKey(subscription.options.applicationServerKey, applicationServerKey)
      ) {
        const oldEndpoint = subscription.endpoint;
        await subscription.unsubscribe().catch(() => false);
        await unsubscribePushAction({ endpoint: oldEndpoint }).catch(
          () => undefined,
        );
        subscription = null;
      }
      if (!subscription) {
        subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: applicationServerKey as BufferSource,
        });
      }

      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        await subscription.unsubscribe().catch(() => false);
        toast.error("No se pudo obtener la suscripción del dispositivo.");
        return;
      }

      const saved = await subscribePushAction({
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        userAgent: navigator.userAgent.slice(0, 300),
      });
      if (!saved.ok) {
        await subscription.unsubscribe().catch(() => false);
        toast.error(saved.error ?? "No se pudieron guardar las notificaciones.");
        return;
      }

      setSubscribed(true);
      setDenied(false);
      toast.success(
        "Notificaciones activadas. Vas a recibir el resumen a las 6 a.m. y un aviso 10 minutos antes de cada turno.",
      );
    } catch {
      toast.error("No se pudieron activar las notificaciones en este dispositivo.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const subscription = await reg?.pushManager.getSubscription();
      if (subscription) {
        const endpoint = subscription.endpoint;
        await subscription.unsubscribe().catch(() => false);
        await unsubscribePushAction({ endpoint });
      }
      setSubscribed(false);
      toast.success("Notificaciones desactivadas en este dispositivo.");
    } catch {
      toast.error("No se pudieron desactivar las notificaciones.");
    } finally {
      setBusy(false);
    }
  }

  const label = subscribed
    ? "Notificaciones activadas en este dispositivo. Tocá para desactivarlas."
    : denied
      ? "Notificaciones bloqueadas en el navegador."
      : "Activar notificaciones de turnos";

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => void (subscribed ? disable() : enable())}
      disabled={!ready || busy}
      title={label}
      aria-label={label}
      aria-pressed={subscribed}
    >
      {busy ? (
        <Spinner />
      ) : subscribed ? (
        <BellRing className="h-[18px] w-[18px] text-brand" />
      ) : denied ? (
        <BellOff className="h-[18px] w-[18px]" />
      ) : (
        <Bell className="h-[18px] w-[18px]" />
      )}
    </Button>
  );
}
