#!/usr/bin/env node
/**
 * Проверка офлайн-готовности собранного приложения.
 *
 * Читает `dist` и убеждается, что:
 *  - manifest содержит всё нужное для установки на iPhone (standalone, иконки);
 *  - service worker precache-ит каждый файл сборки, включая index.html;
 *  - в HTML и manifest нет обращений к внешним адресам.
 *
 * Скрипт ничего не меняет. Код возврата 1 — найден блокирующий дефект.
 */

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const root = resolve(process.cwd());
const dist = join(root, 'dist');
const problems = [];
const notes = [];

function walk(dir) {
  const entries = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) entries.push(...walk(full));
    else entries.push(full);
  }
  return entries;
}

if (!existsSync(dist)) {
  console.error('Нет папки dist. Сначала выполните сборку: npm run build');
  process.exit(1);
}

const files = walk(dist).map((file) => relative(dist, file).split(sep).join('/'));
const read = (name) => readFileSync(join(dist, name), 'utf8');

// 1. Manifest
if (!files.includes('manifest.webmanifest')) {
  problems.push('в сборке нет manifest.webmanifest');
} else {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  if (!manifest.name) problems.push('manifest: нет name');
  if (!manifest.short_name) problems.push('manifest: нет short_name');
  if (manifest.display !== 'standalone') problems.push('manifest: display должен быть standalone');
  if (!manifest.start_url) problems.push('manifest: нет start_url');
  if (!manifest.theme_color || !manifest.background_color) problems.push('manifest: нет цветов темы и фона');

  const icons = manifest.icons ?? [];
  const sizes = new Set(icons.map((icon) => icon.sizes));
  for (const need of ['192x192', '512x512']) {
    if (!sizes.has(need)) problems.push(`manifest: нет иконки ${need}`);
  }
  if (!icons.some((icon) => (icon.purpose ?? '').includes('maskable'))) {
    problems.push('manifest: нет maskable-иконки');
  }
  for (const icon of icons) {
    if (!files.includes(icon.src)) problems.push(`manifest: иконка ${icon.src} отсутствует в сборке`);
  }
}

// 2. Service worker
if (!files.includes('sw.js')) {
  problems.push('в сборке нет sw.js');
} else {
  const sw = read('sw.js');
  const precached = new Set([...sw.matchAll(/url:"([^"]+)"/g)].map((match) => match[1]));

  if (!precached.has('index.html')) problems.push('sw: index.html не в precache (не будет офлайн-запуска)');

  // Ресурсы сборки обязаны быть в precache. Сам service worker и workbox-рантайм
  // браузер загружает отдельно, их в списке не ждём.
  const mustCache = files.filter(
    (file) => file !== 'sw.js' && !/^workbox-.*\.js$/.test(file) && !file.endsWith('.map'),
  );
  for (const file of mustCache) {
    const key = file.replace(/^\//, '');
    if (!precached.has(key) && !precached.has(`/${key}`)) {
      problems.push(`sw: файл ${file} не попал в precache`);
    }
  }
  notes.push(`precache: ${precached.size} записей, файлов в сборке: ${files.length}`);
}

// 3. Только локальные адреса
for (const file of files.filter((item) => item.endsWith('.html') || item.endsWith('.webmanifest'))) {
  const content = read(file);
  const external = [...content.matchAll(/https?:\/\/[^"'\s)]+/g)]
    .map((match) => match[0])
    .filter((url) => !url.startsWith('http://www.w3.org/'));
  if (external.length > 0) problems.push(`${file}: внешние адреса — ${[...new Set(external)].join(', ')}`);
}

// 4. Ссылки из index.html ведут на существующие файлы
if (files.includes('index.html')) {
  const html = read('index.html');
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const url = match[1];
    if (url.startsWith('data:') || url.startsWith('#')) continue;
    const path = url.replace(/^\//, '').replace(/^\.\//, '');
    if (!files.includes(path)) problems.push(`index.html ссылается на отсутствующий ${url}`);
  }
}

const sizeMb = files
  .map((file) => statSync(join(dist, file)).size)
  .reduce((sum, size) => sum + size, 0) / (1024 * 1024);

console.log('=== Офлайн-проверка сборки ===');
console.log(`Файлов: ${files.length}, объём: ${sizeMb.toFixed(2)} МБ`);
for (const note of notes) console.log(note);

if (problems.length > 0) {
  console.error('\nПроблемы:');
  for (const problem of problems) console.error(` - ${problem}`);
  process.exit(1);
}

console.log('\nВсё в порядке: приложение установится и запустится без сети.');
