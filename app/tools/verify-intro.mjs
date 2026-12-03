// Проверка вводного потока: «Новая партия» → вступление → имена → подготовка.
// Запускается вручную: node tools/verify-intro.mjs [url]
// Требует playwright-core и установленный Chrome, а также запущенный preview.

import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';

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

const browser = await chromium.launch({ executablePath, headless: true });
const context = await browser.newContext();
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});

try {
  await page.goto(url, { waitUntil: 'domcontentloaded' });

  await page.getByText('Новая партия', { exact: true }).click();
  await page.getByText('Путник без звания').first().waitFor({ timeout: 15000 });
  const introText = await page.locator('body').innerText();
  const hasOpening = introText.includes('Добро пожаловать');
  const hasScroll = introText.toLowerCase().includes('путевой свиток');
  const hasLocations = introText.includes('Древнем лесу') && introText.includes('Тихой заводи');
  const hasResources = introText.includes('Энергия') && introText.includes('Связи');
  const hasOwnerTitle = introText.includes('Приветствие и знакомство с игрой Земли истока');
  const lower = introText.toLowerCase();
  const hasSections = lower.includes('с чем вы пришли') && lower.includes('начинаем путешествие');

  await page.getByText('Дальше: имена путников').click();
  const inputs = page.locator('input[id^="name-"]');
  const count = await inputs.count();
  for (let i = 0; i < count; i += 1) {
    await inputs.nth(i).fill(['Аня', 'Боря', 'Вера', 'Гоша', 'Даша'][i] ?? `Игрок ${i + 1}`);
  }
  await page.getByText('Создать партию', { exact: true }).click();

  await page.getByText('Подготовка', { exact: true }).waitFor({ timeout: 15000 });
  const setupText = await page.locator('body').innerText();
  const introAwarded = (setupText.match(/пройдено · Связь \+1/g) ?? []).length;

  await page.getByText('Путники', { exact: true }).click();
  const playersText = await page.locator('body').innerText();
  const connectionsShown = playersText.includes('🤝1');

  console.log(
    JSON.stringify(
      {
        ok: true,
        intro: { hasOpening, hasScroll, hasLocations, hasResources, hasOwnerTitle, hasSections },
        fields: count,
        setup: { introAwarded, expected: 5 },
        connectionsShown,
        errors,
      },
      null,
      2,
    ),
  );

  if (!hasOpening || !hasScroll || !hasLocations || !hasResources || !hasOwnerTitle || !hasSections) process.exitCode = 1;
  if (count !== 5 || introAwarded !== 5 || !connectionsShown) process.exitCode = 1;
} catch (error) {
  console.log(JSON.stringify({ ok: false, error: String(error), errors }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
}
