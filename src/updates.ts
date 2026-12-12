import { registerSW } from 'virtual:pwa-register';

export const APP_VERSION = __APP_VERSION__;

let registration: ServiceWorkerRegistration | undefined;

/** Regista o service worker (app offline). Novas versões ativam-se sozinhas. */
export function initServiceWorker() {
  registerSW({
    immediate: true,
    onRegisteredSW(_url, reg) {
      registration = reg;
    },
  });
}

/** Compara versões "x.y.z". */
export function isNewer(a: string, b: string): boolean {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  }
  return false;
}

export type UpdateResult =
  | { status: 'latest'; latest: string }
  | { status: 'updating'; latest: string }
  | { status: 'offline' };

/**
 * Pergunta ao servidor qual é a versão publicada. Se for mais recente, descarrega
 * a nova versão e recarrega a app (o modelo fica guardado no browser).
 */
export async function checkForUpdates(): Promise<UpdateResult> {
  let latest: string;
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    latest = ((await res.json()) as { version: string }).version;
  } catch {
    return { status: 'offline' };
  }
  if (!isNewer(latest, APP_VERSION)) return { status: 'latest', latest };

  // Quando o novo service worker assume o controlo, a página recarrega.
  navigator.serviceWorker?.addEventListener('controllerchange', () => window.location.reload(), { once: true });
  try {
    await registration?.update();
  } catch {
    /* segue para o recarregamento forçado */
  }
  // Se o service worker não trocar em poucos segundos, recarrega na mesma.
  setTimeout(() => window.location.reload(), 6000);
  return { status: 'updating', latest };
}
