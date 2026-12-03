/**
 * Сохранение файла партии.
 *
 * Почему так, а не «просто share»: в Chrome на Windows `navigator.canShare`
 * может вернуть true, а `navigator.share` затем отклониться (нет жеста,
 * ограничение платформы). Раньше ошибка глушилась — кнопка «не работала».
 *
 * Правило: на iOS пробуем системное «Поделиться» (иначе файл не попадёт в
 * «Файлы»), на остальных платформах сразу скачиваем. Любой отказ «Поделиться»
 * приводит к скачиванию, а не к тишине. Результат возвращается в интерфейс.
 */

export type SaveResult = 'shared' | 'downloaded' | 'cancelled' | 'failed';

interface PlatformInfo {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
}

/** Всё, что нужно для сохранения: подменяется в тестах. */
export interface SaveEnv {
  appleMobile: boolean;
  canShareFiles: (file: File) => boolean;
  shareFiles: (file: File, filename: string) => Promise<void>;
  download: (blob: Blob, filename: string) => boolean;
}

/** iPad в новых версиях представляет себя как Mac: отличаем по числу касаний. */
export function isAppleMobile(info: PlatformInfo = {}): boolean {
  const ua = info.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const platform = info.platform ?? (typeof navigator !== 'undefined' ? navigator.platform ?? '' : '');
  const touch = info.maxTouchPoints ?? (typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0);
  return /iPad|iPhone|iPod/.test(ua) || (platform === 'MacIntel' && touch > 1);
}

export function makeBackupFileName(prefix = 'zemi-istoka', date = new Date()): string {
  const stamp = date.toISOString().slice(0, 16).replace(/[:T]/g, '-');
  return `${prefix}-${stamp}.json`;
}

export function saveResultMessage(result: SaveResult): string {
  switch (result) {
    case 'shared':
      return 'Открылось окно «Поделиться» — сохраните файл в «Файлы».';
    case 'downloaded':
      return 'Файл сохранён в «Загрузки».';
    case 'cancelled':
      return 'Сохранение отменено.';
    default:
      return 'Не удалось сохранить файл. Разрешите скачивание и попробуйте снова.';
  }
}

/** Среда браузера по умолчанию. */
export function defaultSaveEnv(): SaveEnv {
  return {
    appleMobile: isAppleMobile(),
    canShareFiles: (file) => {
      if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') return false;
      try {
        return navigator.canShare({ files: [file] });
      } catch {
        return false;
      }
    },
    shareFiles: (file, filename) => {
      if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
        return Promise.reject(new Error('share недоступен'));
      }
      return navigator.share({ files: [file], title: filename });
    },
    download: (blob, filename) => {
      try {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        anchor.rel = 'noopener';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        // Мгновенный отзыв ссылки иногда прерывает загрузку — освобождаем позже.
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
        return true;
      } catch {
        return false;
      }
    },
  };
}

/** Сохранение с явно переданной средой: так проверяется в тестах. */
export async function saveJsonFileWith(
  text: string,
  filename: string,
  env: SaveEnv,
): Promise<SaveResult> {
  const blob = new Blob([text], { type: 'application/json' });

  if (env.appleMobile) {
    let shareable = false;
    try {
      const file = new File([blob], filename, { type: 'application/json' });
      shareable = env.canShareFiles(file);
      if (shareable) {
        await env.shareFiles(file, filename);
        return 'shared';
      }
    } catch (error) {
      // Пользователь закрыл окно — не ошибка.
      if ((error as { name?: string } | undefined)?.name === 'AbortError') return 'cancelled';
      // Любая другая ошибка не должна оставлять ведущего без файла.
    }
  }

  return env.download(blob, filename) ? 'downloaded' : 'failed';
}

export async function saveJsonFile(text: string, filename: string): Promise<SaveResult> {
  return saveJsonFileWith(text, filename, defaultSaveEnv());
}

/** @deprecated используйте saveJsonFile: он сообщает результат и не теряет ошибки. */
export function downloadJson(text: string, filename: string): void {
  void saveJsonFile(text, filename);
}
