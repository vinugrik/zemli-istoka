// Проверка кнопки «Экспортировать партию» в настоящем Chrome.
// Запускается вручную: node tools/verify-export.mjs [url]
// Требует playwright-core и установленный Chrome.

import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const url = process.argv[2] ?? 'http://localhost:4173/';
const chromePaths = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
];
const executablePath = chromePaths.find((path) => existsSync(path));
if (!executablePath) {
  console.error('Chrome не найден');
  process.exit(1);
}

const outDir = resolve('.tmp');
mkdirSync(outDir, { recursive: true });
const downloadPath = join(outDir, 'backup-check.json');

const browser = await chromium.launch({ executablePath, headless: true });
const context = await browser.newContext({ acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});
page.on('pageerror', (error) => errors.push(String(error)));

try {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.getByText('Новая партия', { exact: true }).click();
  await page.getByText('Дальше: имена путников').click();
  await page.getByText('Создать партию', { exact: true }).click();

  // Экран подготовки: сразу переходим в «Ещё».
  await page.getByText('Ещё', { exact: true }).click();
  await page.getByText('Экспортировать партию в файл').waitFor({ timeout: 15000 });

  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 20000 }),
    page.getByText('Экспортировать партию в файл').click(),
  ]);
  await download.saveAs(downloadPath);

  const json = JSON.parse(readFileSync(downloadPath, 'utf8'));
  const summary = {
    suggestedFilename: download.suggestedFilename(),
    format: json.format,
    players: json.session?.players?.length,
    history: Array.isArray(json.history) ? json.history.length : null,
    schemaVersion: json.schemaVersion,
  };
  const note = await page.getByText(/Файл сохранён|Поделиться|Не удалось|отменено/).first().textContent().catch(() => '');
  console.log(JSON.stringify({ ok: true, summary, note, errors }, null, 2));

  if (json.format !== 'zemi-istoka-backup' || json.session?.players?.length !== 5) {
    console.error('Содержимое копии неверное');
    process.exitCode = 1;
  }
} catch (error) {
  console.log(JSON.stringify({ ok: false, error: String(error), errors }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
}
