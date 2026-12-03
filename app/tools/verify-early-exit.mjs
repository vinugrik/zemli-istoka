// Проверка досрочного выхода: сразу показывается личный итог с маслами и встречами.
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
await page.getByText('Завершить путь досрочно').click();
await page.getByText('Да, выходит').click();
await page.getByText('Досрочный выход').first().waitFor({ timeout: 15000 });
const text = await page.locator('body').innerText();
const report = {
  title: text.toLowerCase().includes('досрочный выход · алиша'),
  oils: text.includes('Литсея'),
  events: text.toLowerCase().includes('встречи и решения') && text.includes('Волки у опушки'),
  visits: text.includes('Древний лес'),
  errors,
};
console.log(JSON.stringify(report, null, 2));
await browser.close();
if (!report.title || !report.oils || !report.events) process.exitCode = 1;
