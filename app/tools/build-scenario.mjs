#!/usr/bin/env node
/**
 * Извлекает сценарий ведущего из каталога 16 в JSON.
 *
 * Текст берётся дословно из файла: скрипт только снимает разметку и кавычки.
 * Отдельный генератор, чтобы не смешивать с build-content.mjs и не зависеть
 * от порядка запуска.
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sourcePath = join(root, 'Каталог', '16 Сценарий и медитации.md');
const outPath = join(root, 'app', 'src', 'content', 'data', 'scenario.json');

const raw = readFileSync(sourcePath, 'utf8').replace(/\r\n/g, '\n');

/** Делит файл на разделы второго уровня. */
function sections(markdown) {
  const result = [];
  const matches = [...markdown.matchAll(/^## (.+)$/gm)];
  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i];
    const start = match.index + match[0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index : markdown.length;
    result.push({ title: match[1].trim(), body: markdown.slice(start, end).trim() });
  }
  return result;
}

function lines(body) {
  return body.split('\n').map((line) => line.trim());
}

function stripQuotes(text) {
  let value = text.trim();
  if (value.startsWith('«')) value = value.slice(1);
  if (value.endsWith('»')) value = value.slice(0, -1);
  return value.trim();
}

function statusOf(body) {
  for (const line of lines(body)) {
    const marker = '**статус текста:**';
    const index = line.indexOf(marker);
    if (index < 0) continue;
    return line
      .slice(index + marker.length)
      .replace(/;\s*см\. происхождение S\d+\.?/i, '')
      .replace(/[.;]\s*$/, '')
      .trim();
  }
  return 'UNKNOWN';
}

const all = sections(raw);
const opening = all.find((section) => section.title.startsWith('У порога земель'));
const po53 = all.find((section) => section.title.startsWith('ПО-53'));

if (!opening || !po53) throw new Error('Не найдены разделы сценария в каталоге 16');

// «У порога земель»: абзацы после строки источника, в кавычках.
const openingParagraphs = lines(opening.body)
  .filter((line) => line.length > 0 && !line.startsWith('**Источник'))
  .join('\n\n');
const openingText = stripQuotes(openingParagraphs);

// ПО-53: текст участникам, примечание ведущей, начисление.
const po53Lines = lines(po53.body);
const taskStart = po53Lines.findIndex((line) => line.startsWith('**Текст для участников'));
const gmStart = po53Lines.findIndex((line) => line.startsWith('**Ведущей:**'));
const awardStart = po53Lines.findIndex((line) => line.startsWith('**Начисление:**'));

if (taskStart < 0 || gmStart < 0 || awardStart < 0) {
  throw new Error('Не удалось разобрать раздел ПО-53');
}

const taskText = stripQuotes(
  po53Lines
    .slice(taskStart + 1, gmStart)
    .filter((line) => line.length > 0)
    .join('\n\n'),
);

const gmNote = po53Lines
  .slice(gmStart, awardStart)
  .join('\n')
  .replace('**Ведущей:**', '')
  .trim();

const award = po53Lines
  .slice(awardStart)
  .join('\n')
  .replace('**Начисление:**', '')
  .trim();

const scenario = [
  {
    id: 'SCENARIO-OPENING',
    title: opening.title.replace(/\s+—\s+зачитать$/, ''),
    kind: 'speech',
    text: openingText,
    status: statusOf(opening.body),
    source: 'Каталог/16 Сценарий и медитации.md',
  },
  {
    id: 'SCENARIO-PO53',
    title: 'ПО-53. Путник без звания',
    kind: 'task',
    text: taskText,
    gmNote,
    award,
    status: statusOf(po53.body),
    source: 'Каталог/16 Сценарий и медитации.md',
  },
];

if (!openingText.startsWith('Добро пожаловать')) throw new Error('Текст вступления не начинается с ожидаемой фразы');
if (!taskText.includes('Назовите имя')) throw new Error('Текст ПО-53 не содержит ожидаемой фразы');
if (!award.includes('жетон Связей')) throw new Error('Начисление ПО-53 не распознано');

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(scenario, null, 2)}\n`, 'utf8');

console.log('scenario.json:');
for (const item of scenario) {
  console.log(` ${item.id}: ${item.text.length} символов, статус ${item.status}`);
}
console.log(`Записано: ${outPath}`);
