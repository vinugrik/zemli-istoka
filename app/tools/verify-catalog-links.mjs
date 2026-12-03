// Проверка ссылок из шапки: локация открывает свою карточку, сфера — свою подборку.
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const url = process.argv[2] ?? 'http://localhost:4176/';
const fixture = resolve('.tmp/fixture-early.json');
const chromePaths = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
];
const executablePath = chromePaths.find((path) => existsSync(path));
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));

await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.locator('input[type=file]').setInputFiles(fixture);
await page.getByText('Древний лес', { exact: true }).first().waitFor({ timeout: 15000 });

// Клик по метке земли в шапке.
await page.getByText('Древний лес', { exact: true }).last().click();
await page.getByText('основное место').first().waitFor({ timeout: 10000 });
const locationText = await page.locator('body').innerText();
const locationOk = locationText.includes('Древний лес') && locationText.includes('основное место');

// Назад в ход и клик по метке сферы.
await page.getByText('Ход', { exact: true }).click();
await page.locator('button.tag', { hasText: 'сфера' }).first().click();
await page.getByText('семь масел').first().waitFor({ timeout: 10000 });
const oilText = await page.locator('body').innerText();

const report = {
  locationOk,
  sphereOk: oilText.toLowerCase().includes('сфера 1') && oilText.toLowerCase().includes('семь масел'),
  errors,
};
console.log(JSON.stringify(report, null, 2));
await browser.close();
if (!locationOk || !report.sphereOk) process.exitCode = 1;
