/** Сохранение файла: на iOS — через «Поделиться», иначе обычная загрузка. */
export function downloadJson(text: string, filename: string): void {
  const blob = new Blob([text], { type: 'application/json' });
  const file = new File([blob], filename, { type: 'application/json' });
  const share = navigator as Navigator & { canShare?: (data: { files: File[] }) => boolean };
  if (share.canShare?.({ files: [file] })) {
    void navigator.share({ files: [file], title: filename }).catch(() => undefined);
    return;
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
