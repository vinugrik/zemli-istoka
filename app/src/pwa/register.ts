import { registerSW } from 'virtual:pwa-register';
import { setRegistration } from './update';

/**
 * Регистрация service worker и подготовка хранилища.
 *
 * Обновления проверяются при возврате в приложение: ведущий не должен увидеть
 * принудительную перезагрузку посреди партии.
 */
export function registerPwa(): void {
  if (typeof window === 'undefined') return;

  const updateSW = registerSW({
    immediate: true,
    onRegisteredSW(_url, registration) {
      setRegistration(registration);
    },
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void updateSW(true);
  });

  // Попытка попросить постоянное хранилище: на iOS это не гарантия, но запрос
  // безопасен и не влияет на работу приложения.
  void navigator.storage?.persist?.().catch(() => undefined);
}
