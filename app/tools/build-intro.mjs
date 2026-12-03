#!/usr/bin/env node
/**
 * Разбирает отредактированный владельцем сценарий вступления в intro.json.
 * Текст берётся дословно: снимаются только markdown-заголовки и кавычки.
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sourcePath = join(root, 'Каталог', '17 Вступление.md');
const outPath = join(root, 'app', 'src', 'content', 'data', 'intro.json');

const raw = readFileSync(sourcePath, 'utf8').replace(/\r\n/g, '\n');

const [head, ...rest] = raw.split(/^## /m);
const titleLine = head
  .split('\n')
  .map((line) => line.trim())
  .find(Boolean);
if (!titleLine) throw new Error('Не найден заголовок вступления');

const noteMatch = head.match(/^\*.*\*$/m);

function paragraphsOf(body) {
  return body
    .split(/\n{2,}/)
    .map((item) => item.trim())
    .filter(Boolean)
    .map((text) => {
      const gm = /^\*[^*].*\*$/.test(text);
      return { text: gm ? text.slice(1, -1).trim() : text, ...(gm ? { gm: true } : {}) };
    });
}

const sections = rest.map((chunk, index) => {
  const [sectionTitle, ...bodyLines] = chunk.split('\n');
  const title = sectionTitle.trim();
  if (!title) throw new Error(`Пустой заголовок раздела ${index + 1}`);
  return {
    id: `INTRO-${index + 1}`,
    title,
    paragraphs: paragraphsOf(bodyLines.join('\n')),
  };
});

const script = {
  title: titleLine,
  note: noteMatch ? noteMatch[0].slice(1, -1).trim() : undefined,
  sections,
};

if (sections.length < 5) throw new Error(`Слишком мало разделов: ${sections.length}`);
if (!script.sections[0]?.paragraphs.some((item) => item.text.includes('Добро пожаловать'))) {
  throw new Error('Первое приветствие не найдено');
}

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(script, null, 2)}\n`, 'utf8');

console.log(`intro.json: «${script.title}», разделов ${sections.length}`);
for (const section of sections) {
  const gm = section.paragraphs.filter((item) => item.gm).length;
  console.log(` ${section.id} ${section.title} — абзацев ${section.paragraphs.length}${gm ? `, ведущей ${gm}` : ''}`);
}
