// Проверка экранов по фикстуре партии: тропа, ранний выход, итог с встречами.
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const url = process.argv[2] ?? 'http://localhost:4176/';
const fixture = resolve('.tmp/fixture-shortcut.json');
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
await page.getByText('Тропа').first().waitFor({ timeout: 15000 });
const text = await page.locator('body').innerText();
const report = {
  hasRoad: text.includes('Дорога Д1: Древний лес — Мост перемен'),
  hasCell: /клетка Д1\/\d+/.test(text),
  hasPrompt: text.includes('нашли короткий путь'),
  farButton: text.includes('К дальнему концу · Мост перемен'),
  nearButton: text.includes('К ближнему концу · Древний лес'),
  errors,
};
console.log(JSON.stringify(report, null, 2));
await browser.close();
if (!report.hasRoad || !report.hasCell || !report.hasPrompt || !report.farButton || !report.nearButton) {
  process.exitCode = 1;
}
