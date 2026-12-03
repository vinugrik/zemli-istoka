// Проверка пересева контента на «старой» базе: удаляем часть intro и подменяем версию.
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const url = process.argv[2] ?? 'http://localhost:4178/';
const profile = resolve('.tmp/chrome-reseed');
const chromePaths = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
];
const executablePath = chromePaths.find((path) => existsSync(path));

const context = await chromium.launchPersistentContext(profile, { executablePath, headless: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));

async function mutateDb() {
  return page.evaluate(
    () =>
      new Promise((done) => {
        const request = indexedDB.open('zemi-istoka-console');
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction(['content', 'meta'], 'readwrite');
          tx.objectStore('content').delete('intro');
          tx.objectStore('meta').put({ key: 'contentVersion', value: 'stale-version' });
          tx.oncomplete = () => done(true);
          tx.onerror = () => done(false);
        };
        request.onerror = () => done(false);
      }),
  );
}

await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.getByText('Новая партия', { exact: true }).waitFor({ timeout: 20000 });
const mutated = await mutateDb();

await page.reload({ waitUntil: 'domcontentloaded' });
await page.getByText('Новая партия', { exact: true }).waitFor({ timeout: 20000 });
await page.getByText('Новая партия', { exact: true }).click();
await page.waitForTimeout(1500);
const text = await page.locator('body').innerText();

const report = {
  mutated,
  noError: !text.includes('Вступление не найдено'),
  hasIntro: text.includes('Приветствие и знакомство с игрой Земли истока'),
  errors,
};
console.log(JSON.stringify(report, null, 2));
await context.close();
if (!report.noError || !report.hasIntro) process.exitCode = 1;
