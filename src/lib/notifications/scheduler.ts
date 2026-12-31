import { processScheduledNotifications } from "@/lib/services/notifications";

const INTERVAL_MS = 30_000;
const INITIAL_DELAY_MS = 5_000;

type SchedulerGlobal = typeof globalThis & {
  __adsNotificationTimer?: ReturnType<typeof setInterval>;
  __adsNotificationRunning?: boolean;
};

/**
 * Arranca el planificador de notificaciones dentro del servidor Next.js.
 * Se ejecuta cada 30 segundos y se apoya en NotificationDelivery para no
 * duplicar envíos entre vueltas, reinicios o instancias.
 */
export function startNotificationScheduler(): void {
  if (process.env.DISABLE_NOTIFICATION_SCHEDULER === "1") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const g = globalThis as SchedulerGlobal;
  if (g.__adsNotificationTimer) return;

  const tick = async () => {
    if (g.__adsNotificationRunning) return;
    g.__adsNotificationRunning = true;
    try {
      await processScheduledNotifications();
    } catch (e) {
      console.warn(
        "[notifications] Error al procesar notificaciones:",
        e instanceof Error ? e.message : e,
      );
    } finally {
      g.__adsNotificationRunning = false;
    }
  };

  const initial = setTimeout(() => void tick(), INITIAL_DELAY_MS);
  initial.unref?.();
  const timer = setInterval(() => void tick(), INTERVAL_MS);
  timer.unref?.();
  g.__adsNotificationTimer = timer;
}
