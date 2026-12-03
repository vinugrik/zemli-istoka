#!/usr/bin/env node
/**
 * Отпечаток контента: хеш всех JSON в src/content/data.
 *
 * Нужен, чтобы любое изменение данных (включая intro.json и sphere-spots.json,
 * которые собираются отдельными генераторами) меняло версию контента и
 * вызывало пересев IndexedDB. Иначе приложение остаётся на старом снимке.
 */

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const dataDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'content', 'data');
const files = readdirSync(dataDir)
  .filter((name) => name.endsWith('.json') && name !== 'fingerprint.json')
  .sort();

const hash = createHash('sha1');
for (const name of files) {
  hash.update(name);
  hash.update(readFileSync(join(dataDir, name)));
  hash.update('\n');
}

const fingerprint = { hash: hash.digest('hex').slice(0, 12), files: files.length };
writeFileSync(join(dataDir, 'fingerprint.json'), `${JSON.stringify(fingerprint)}\n`, 'utf8');
console.log(`fingerprint.json: ${fingerprint.hash} (${fingerprint.files} файлов)`);
