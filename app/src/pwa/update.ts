/**
 * Проверка обновлений отдельно от регистрации service worker.
 *
 * Модуль не импортирует виртуальный `virtual:pwa-register`, поэтому его можно
 * безопасно использовать в тестах и в любом экране.
 */

let registration: ServiceWorkerRegistration | undefined;

export function setRegistration(value: ServiceWorkerRegistration | undefined): void {
  registration = value;
}

export type UpdateCheck = 'unsupported' | 'current' | 'update';

/** Ручная проверка обновлений. Ничего не перезагружает сама. */
export async function checkForUpdates(): Promise<UpdateCheck> {
  if (!registration) return 'unsupported';
  try {
    await registration.update();
    return registration.installing || registration.waiting ? 'update' : 'current';
  } catch {
    return 'unsupported';
  }
}
