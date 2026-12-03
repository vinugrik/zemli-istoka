import { describe, expect, it, vi } from 'vitest';
import {
  isAppleMobile,
  makeBackupFileName,
  saveJsonFileWith,
  saveResultMessage,
  type SaveEnv,
} from './download';

function env(overrides: Partial<SaveEnv> = {}): SaveEnv {
  return {
    appleMobile: false,
    canShareFiles: () => false,
    shareFiles: async () => undefined,
    download: () => true,
    ...overrides,
  };
}

describe('сохранение файла партии', () => {
  it('на настольном браузере сразу скачивает файл, не трогая «Поделиться»', async () => {
    const share = vi.fn(async () => undefined);
    const download = vi.fn(() => true);

    const result = await saveJsonFileWith('{"a":1}', 'backup.json', env({ shareFiles: share, download }));

    expect(result).toBe('downloaded');
    expect(share).not.toHaveBeenCalled();
    expect(download).toHaveBeenCalledOnce();
  });

  it('на iOS использует системное «Поделиться»', async () => {
    const download = vi.fn(() => true);
    const result = await saveJsonFileWith(
      '{}',
      'backup.json',
      env({ appleMobile: true, canShareFiles: () => true, download }),
    );

    expect(result).toBe('shared');
    expect(download).not.toHaveBeenCalled();
  });

  it('если «Поделиться» отказало, файл всё равно скачивается (тот самый баг)', async () => {
    const download = vi.fn(() => true);
    const share = vi.fn(async () => {
      throw new Error('NotAllowedError');
    });

    const result = await saveJsonFileWith(
      '{}',
      'backup.json',
      env({ appleMobile: true, canShareFiles: () => true, shareFiles: share, download }),
    );

    expect(result).toBe('downloaded');
    expect(download).toHaveBeenCalledOnce();
  });

  it('если «Поделиться» недоступно, переходит к скачиванию', async () => {
    const download = vi.fn(() => true);
    const result = await saveJsonFileWith(
      '{}',
      'backup.json',
      env({ appleMobile: true, canShareFiles: () => false, download }),
    );

    expect(result).toBe('downloaded');
    expect(download).toHaveBeenCalledOnce();
  });

  it('проверка доступности «Поделиться» с ошибкой не ломает сохранение', async () => {
    const download = vi.fn(() => true);
    const result = await saveJsonFileWith(
      '{}',
      'backup.json',
      env({
        appleMobile: true,
        canShareFiles: () => {
          throw new Error('canShare упал');
        },
        download,
      }),
    );

    expect(result).toBe('downloaded');
  });

  it('закрытое пользователем окно не считается ошибкой', async () => {
    const download = vi.fn(() => true);
    const share = vi.fn(async () => {
      throw new DOMException('cancelled', 'AbortError');
    });

    const result = await saveJsonFileWith(
      '{}',
      'backup.json',
      env({ appleMobile: true, canShareFiles: () => true, shareFiles: share, download }),
    );

    expect(result).toBe('cancelled');
    expect(download).not.toHaveBeenCalled();
  });

  it('если скачивание недоступно, сообщает об ошибке', async () => {
    const result = await saveJsonFileWith('{}', 'backup.json', env({ download: () => false }));
    expect(result).toBe('failed');
  });

  it('определяет iPhone и iPad по строке браузера', () => {
    expect(
      isAppleMobile({
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
        platform: 'iPhone',
        maxTouchPoints: 5,
      }),
    ).toBe(true);
    expect(
      isAppleMobile({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
        platform: 'MacIntel',
        maxTouchPoints: 5,
      }),
    ).toBe(true);
  });

  it('не считает настольный Chrome или Windows мобильным iOS', () => {
    expect(
      isAppleMobile({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/132.0.0.0',
        platform: 'Win32',
        maxTouchPoints: 0,
      }),
    ).toBe(false);
    expect(
      isAppleMobile({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15',
        platform: 'MacIntel',
        maxTouchPoints: 0,
      }),
    ).toBe(false);
  });

  it('строит имя файла с датой и временем', () => {
    expect(makeBackupFileName('zemi-istoka', new Date('2026-12-03T20:24:00.000Z'))).toBe(
      'zemi-istoka-2026-12-03-20-24.json',
    );
  });

  it('каждому результату соответствует понятное сообщение', () => {
    expect(saveResultMessage('downloaded')).toContain('Загрузки');
    expect(saveResultMessage('shared')).toContain('Файлы');
    expect(saveResultMessage('cancelled')).toContain('отменено');
    expect(saveResultMessage('failed')).toContain('Не удалось');
  });
});
