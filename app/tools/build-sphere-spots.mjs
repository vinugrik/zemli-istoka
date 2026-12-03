#!/usr/bin/env node
/**
 * Извлекает описания сфер по землям из «Каталог/01 Локации и сферы.md».
 *
 * В каталоге сферы расписаны внутри каждой земли (SPOT-<земля>-<номер>).
 * Скрипт собирает их в отдельный список для раздела «Сферы».
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sourcePath = join(root, 'Каталог', '01 Локации и сферы.md');
const outPath = join(root, 'app', 'src', 'content', 'data', 'sphere-spots.json');

const raw = readFileSync(sourcePath, 'utf8').replace(/\r\n/g, '\n');

const header = /^### SPOT-([a-z]+)-(\d+)\s+—\s+(.+)$/gm;
const headers = [...raw.matchAll(header)];
if (headers.length === 0) throw new Error('Не найдены разделы SPOT');

const blocksOf = (text) =>
  text
    .split(/\n{2,}/)
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => ({ kind: 'p', text: item.replace(/\n/g, ' ') }));

const spots = headers.map((match, index) => {
  const start = match.index + match[0].length;
  const end = index + 1 < headers.length ? headers[index + 1].index : raw.length;
  const body = raw.slice(start, end);
  return {
    id: `SPOT-${match[1]}-${match[2]}`,
    locationCode: match[1],
    sphere: Number(match[2]),
    title: match[3].trim(),
    blocks: blocksOf(body),
  };
});

const withContent = spots.filter((spot) => spot.blocks.length > 0);
if (withContent.length < 30) throw new Error(`Слишком мало сфер: ${withContent.length}`);

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(withContent, null, 2)}\n`, 'utf8');

const bySphere = new Map();
for (const spot of withContent) bySphere.set(spot.sphere, (bySphere.get(spot.sphere) ?? 0) + 1);
console.log(`sphere-spots.json: ${withContent.length} описаний по ${bySphere.size} сферам`);
console.log(
  [...bySphere.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([sphere, count]) => `${sphere}: ${count}`)
    .join(', '),
);
