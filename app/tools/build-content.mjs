#!/usr/bin/env node
/**
 * build-content.mjs
 *
 * Собирает JSON-файлы игрового контента из markdown-каталога игры.
 *
 * Правила слоя:
 *  - игровой текст не перепечатывается: скрипт только находит и переносит его;
 *    в коде нет литералов с игровым текстом — только структурные метки каталога;
 *  - текст переносится дословно, разрешены лишь: снятие markdown-разметки
 *    заголовков/выделений, склейка переноса строки внутри абзаца в пробел,
 *    превращение списков в массивы items, разбор таблиц на строки;
 *  - если структура раздела не совпала с ожиданием, запись пропускается,
 *    а проблема попадает в warnings (meta.json) и в отчёт.
 *
 * Запуск:
 *   node app/tools/build-content.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');
const ROOT_DIR = path.resolve(APP_DIR, '..');
const CATALOG_DIR = path.join(ROOT_DIR, 'Каталог');
const OUT_DIR = path.join(APP_DIR, 'src', 'content', 'data');

/**
 * Версия набора данных: дата генерации + короткий отпечаток содержимого.
 * Приложение запоминает версию и перезаливает каталог только при её смене,
 * поэтому отпечаток считается по всем JSON-файлам, кроме meta.json
 * (в нём лежит сама версия и время генерации).
 */
function contentVersion(entries) {
  const hash = crypto.createHash('sha1');
  for (const [fileName, text] of entries) hash.update(`${fileName}\n${text}\n`);
  return `${new Date().toISOString().slice(0, 10)}.${hash.digest('hex').slice(0, 8)}`;
}

const warnings = [];
const warn = (message) => {
  const text = String(message);
  if (!warnings.includes(text)) warnings.push(text);
};

/* ------------------------------------------------------------------ */
/* Чтение каталога                                                     */
/* ------------------------------------------------------------------ */

function toLines(raw) {
  return raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
}

const catalogIndex = (() => {
  const names = fs.readdirSync(CATALOG_DIR).filter((n) => n.toLowerCase().endsWith('.md'));
  const map = new Map();
  for (const name of names) {
    const m = /^(\d{2})\s/.exec(name);
    if (m && !map.has(m[1])) map.set(m[1], name);
  }
  return map;
})();

function readCatalog(prefix) {
  const name = catalogIndex.get(prefix);
  if (!name) throw new Error(`Не найден файл каталога с номером ${prefix} в ${CATALOG_DIR}`);
  const full = path.join(CATALOG_DIR, name);
  // В отчётах используем имя без служебного номера, номер добавляется отдельно.
  return { name: name.replace(/^\d{2}\s+/, ''), lines: toLines(fs.readFileSync(full, 'utf8')) };
}

/** Имя файла без служебного номера — для сообщений отчёта. */
const shortName = (name) => name.replace(/^\d{2}\s+/, '');

/* ------------------------------------------------------------------ */
/* Разбор markdown на блоки                                            */
/* ------------------------------------------------------------------ */

const isBlank = (l) => l.trim() === '';
const isHr = (l) => {
  const t = l.trim();
  return /^([-*_])\1{2,}$/.test(t);
};
const headingLevel = (l) => {
  const m = /^(#{1,6})\s+/.exec(l);
  return m ? m[1].length : 0;
};
const isQuoteLine = (l) => /^\s*>/.test(l);
const isUlLine = (l) => /^\s{0,3}[-*+]\s+/.test(l);
const isOlLine = (l) => /^\s{0,3}\d{1,3}[.)]\s+/.test(l);
const isTableLine = (l) => /^\s*\|/.test(l);

/** Снимает markdown-разметку выделения и ссылочную разметку, склеивает пробелы. */
function inline(text) {
  let out = String(text).trim();
  out = out.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  out = out.replace(/\*\*/g, '');
  out = out.replace(/^\*(?!\*)([\s\S]*?)(?<!\*)\*$/, '$1');
  out = out.replace(/[ \t]+/g, ' ');
  return out.trim();
}

function parseTableRow(line) {
  const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|');
  return cells.map((c) => inline(c));
}

const isSeparatorRow = (cells) =>
  cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c.trim()));

function listContinuation(lines, i) {
  // Возвращает индекс следующей строки того же списка, если между элементами
  // стоят только пустые строки; иначе -1.
  let j = i;
  while (j < lines.length && !lines[j].trim()) j += 1;
  return j;
}

/**
 * Разбирает тело раздела в Block[] (см. schema.ts).
 * Порядок блоков и все слова сохраняются; теряется только markdown-разметка.
 */
function parseBlocks(lines) {
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].replace(/\s+$/, '');

    if (!line.trim()) {
      i += 1;
      continue;
    }
    if (isHr(line)) {
      i += 1;
      continue;
    }

    const level = headingLevel(line);
    if (level) {
      blocks.push({
        kind: 'h',
        level: Math.min(Math.max(level, 2), 4),
        text: inline(line.replace(/^#{1,6}\s+/, '')),
      });
      i += 1;
      continue;
    }

    if (isQuoteLine(line)) {
      const parts = [];
      while (i < lines.length && isQuoteLine(lines[i])) {
        parts.push(inline(lines[i].replace(/^\s*>\s?/, '')));
        i += 1;
      }
      const text = parts.filter(Boolean).join(' ');
      if (text) blocks.push({ kind: 'quote', text });
      continue;
    }

    if (isUlLine(line)) {
      const items = [];
      while (i < lines.length) {
        const cur = lines[i];
        if (isUlLine(cur)) {
          items.push(inline(cur.replace(/^\s{0,3}[-*+]\s+/, '')));
          i += 1;
          continue;
        }
        if (!cur.trim()) {
          const j = listContinuation(lines, i);
          if (j < lines.length && isUlLine(lines[j])) {
            i = j;
            continue;
          }
          break;
        }
        if (
          headingLevel(cur) ||
          isQuoteLine(cur) ||
          isOlLine(cur) ||
          isTableLine(cur) ||
          isHr(cur)
        ) {
          break;
        }
        const cont = inline(cur);
        if (cont) items[items.length - 1] = `${items[items.length - 1]} ${cont}`.trim();
        i += 1;
      }
      const clean = items.filter(Boolean);
      if (clean.length) blocks.push({ kind: 'ul', items: clean });
      continue;
    }

    if (isOlLine(line)) {
      const items = [];
      while (i < lines.length) {
        const cur = lines[i];
        if (isOlLine(cur)) {
          items.push(inline(cur.replace(/^\s{0,3}\d{1,3}[.)]\s+/, '')));
          i += 1;
          continue;
        }
        if (!cur.trim()) {
          const j = listContinuation(lines, i);
          if (j < lines.length && isOlLine(lines[j])) {
            i = j;
            continue;
          }
          break;
        }
        if (
          headingLevel(cur) ||
          isQuoteLine(cur) ||
          isUlLine(cur) ||
          isTableLine(cur) ||
          isHr(cur)
        ) {
          break;
        }
        const cont = inline(cur);
        if (cont) items[items.length - 1] = `${items[items.length - 1]} ${cont}`.trim();
        i += 1;
      }
      const clean = items.filter(Boolean);
      if (clean.length) blocks.push({ kind: 'ol', items: clean });
      continue;
    }

    if (isTableLine(line)) {
      const rows = [];
      while (i < lines.length && isTableLine(lines[i])) {
        rows.push(parseTableRow(lines[i]));
        i += 1;
      }
      const data = rows.filter((r) => !isSeparatorRow(r) && r.some((c) => c !== ''));
      if (data.length === 1) {
        blocks.push({ kind: 'p', text: data[0].filter(Boolean).join(' — ') });
      } else if (data.length > 1) {
        // Строка заголовка сохраняется как абзац, строки данных — как список.
        blocks.push({ kind: 'p', text: data[0].filter(Boolean).join(' — ') });
        blocks.push({
          kind: 'ul',
          items: data.slice(1).map((r) => r.filter(Boolean).join(' — ')).filter(Boolean),
        });
      }
      continue;
    }

    const parts = [];
    while (i < lines.length) {
      const cur = lines[i];
      if (!cur.trim()) break;
      if (
        headingLevel(cur) ||
        isQuoteLine(cur) ||
        isUlLine(cur) ||
        isOlLine(cur) ||
        isTableLine(cur) ||
        isHr(cur)
      ) {
        break;
      }
      parts.push(inline(cur));
      i += 1;
    }
    const text = parts.filter(Boolean).join(' ');
    if (text) blocks.push({ kind: 'p', text });
  }

  return blocks;
}

function blocksToText(blocks, separator = '\n') {
  return blocks
    .map((b) => ('items' in b ? b.items.join(' ') : b.text))
    .filter(Boolean)
    .join(separator);
}

/** Абзацы из «сырых» строк: пустые строки разделяют абзацы. */
function paragraphsOf(lines) {
  const out = [];
  let buf = [];
  for (const raw of lines) {
    if (!raw.trim()) {
      if (buf.length) {
        out.push(buf.join(' '));
        buf = [];
      }
      continue;
    }
    buf.push(inline(raw));
  }
  if (buf.length) out.push(buf.join(' '));
  return out.filter(Boolean);
}

/**
 * Поля вида «**Метка:** текст» в теле раздела — по порядку появления.
 * Несколько полей в одной строке разделяются маркерами; строка без маркера
 * продолжает предыдущее поле.
 */
function extractFields(lines) {
  const fields = [];
  let current = null;
  const markerRe = /\*\*([^*]+?):\*\*/g;

  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) continue;
    markerRe.lastIndex = 0;
    let pos = 0;
    let matched = false;
    let m;
    while ((m = markerRe.exec(line)) !== null) {
      matched = true;
      if (current) {
        const before = inline(line.slice(pos, m.index));
        if (before) current.text = `${current.text} ${before}`.trim();
      }
      current = { label: m[1].replace(/\s*-\s*$/, '').trim(), text: '' };
      fields.push(current);
      pos = m.index + m[0].length;
    }
    const rest = inline(line.slice(pos));
    if (current) {
      const piece = matched ? rest : inline(line);
      if (piece) current.text = `${current.text} ${piece}`.trim();
    }
  }

  return fields;
}

/** Поля тела клетки, из которых собирается CellDef.note (в порядке каталога). */
const CELL_NOTE_FIELDS = [
  'Запускается',
  'Описание',
  'Действие',
  'Изменение ресурсов',
  'Следствие',
  'Завершение',
  'Повтор',
];

/** Служебные строки карточки задания для TaskDef.serviceNotes. */
const TASK_SERVICE_FIELDS = [
  'Временные указания из текста',
  'Активация',
  'Цена доступа',
  'Завершение',
];

/* ------------------------------------------------------------------ */
/* Общие помощники поиска                                              */
/* ------------------------------------------------------------------ */

function findMarker(lines, re) {
  for (let i = 0; i < lines.length; i += 1) {
    if (re.test(lines[i])) return i;
  }
  return -1;
}

/**
 * Остаток строки после метки — дословно, вместе с концевой пунктуацией.
 * Если задан stopRe, текст обрезается перед следующим маркером (например,
 * перед «**Вид камня:**» в той же строке).
 */
function restOfLine(line, re, stopRe) {
  const m = re.exec(line);
  if (!m) return null;
  let rest = line.slice(m.index + m[0].length);
  if (stopRe) {
    const stop = stopRe.exec(rest);
    if (stop) rest = rest.slice(0, stop.index);
  }
  return inline(rest).trim();
}

/** Строки после метки до следующей жирной метки или заголовка. */
function linesUntilBold(lines, from) {
  const out = [];
  let i = from;
  while (i < lines.length) {
    const cur = lines[i];
    if (!cur.trim()) {
      out.push('');
      i += 1;
      continue;
    }
    if (/^\*\*/.test(cur.trim()) || headingLevel(cur)) break;
    out.push(cur);
    i += 1;
  }
  return out;
}

function collectQuotes(lines, from) {
  const parts = [];
  let i = from;
  while (i < lines.length && !isQuoteLine(lines[i])) {
    if (headingLevel(lines[i]) || /^\*\*/.test(lines[i].trim())) return parts;
    i += 1;
  }
  while (i < lines.length && isQuoteLine(lines[i])) {
    parts.push(inline(lines[i].replace(/^\s*>\s?/, '')));
    i += 1;
  }
  return parts;
}

function collectOrderedItems(lines, from) {
  const items = [];
  let i = from;
  while (i < lines.length) {
    const cur = lines[i];
    if (!cur.trim()) {
      const j = listContinuation(lines, i);
      if (j < lines.length && isOlLine(lines[j])) {
        i = j;
        continue;
      }
      break;
    }
    if (isOlLine(cur)) {
      items.push(inline(cur.replace(/^\s{0,3}\d{1,3}[.)]\s+/, '')));
      i += 1;
      continue;
    }
    if (headingLevel(cur) || /^\*\*/.test(cur.trim())) break;
    const cont = inline(cur);
    if (cont) items[items.length - 1] = `${items[items.length - 1]} ${cont}`.trim();
    i += 1;
  }
  return items.filter(Boolean);
}

/** Нарезка на разделы по заголовку; body — строки между заголовками. */
function collectSections(lines, headRe, boundary) {
  const marks = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (headRe.test(lines[i])) marks.push(i);
  }
  return marks.map((start, k) => {
    let end = k + 1 < marks.length ? marks[k + 1] : lines.length;
    if (boundary) {
      for (let i = start + 1; i < end; i += 1) {
        if (boundary(lines[i])) {
          end = i;
          break;
        }
      }
    }
    return { heading: lines[start], body: lines.slice(start + 1, end) };
  });
}

function splitHeading(line) {
  const text = inline(line.replace(/^#{1,6}\s+/, ''));
  const idx = text.indexOf(' — ');
  if (idx < 0) return { head: text, title: text };
  return { head: text.slice(0, idx).trim(), title: text.slice(idx + 3).trim() };
}

const STATUS_RE = /\*\*[^*]*?статус[^*]*?:\*\*/i;

function statusFrom(rest) {
  if (!rest) return null;
  const cut = rest.split(/\s+\.\s|[.;]/)[0].trim();
  const m = /^[A-Z][A-Z0-9_]*(?:\s*\/\s*[A-Z][A-Z0-9_]*)*/.exec(cut);
  return m ? m[0].replace(/\s*\/\s*/g, ' / ') : cut || null;
}

function findStatus(lines) {
  const i = findMarker(lines, STATUS_RE);
  if (i < 0) return null;
  return statusFrom(restOfLine(lines[i], STATUS_RE));
}

const SOURCE_RE = /\*\*Источник:\*\*/i;

function findSource(lines) {
  const i = findMarker(lines, SOURCE_RE);
  if (i < 0) return null;
  // Источник в каталоге отделён от следующего поля точкой с запятой.
  const rest = restOfLine(lines[i], SOURCE_RE, /\s*;\s*\*\*/);
  if (!rest) return null;
  return rest.replace(/[.;]\s*$/, '').trim() || null;
}

/* ------------------------------------------------------------------ */
/* Сортировка (естественная: числа численно, строки лексикографически) */
/* ------------------------------------------------------------------ */

function naturalCompare(a, b) {
  const ca = String(a).match(/\d+|\D+/g) || [];
  const cb = String(b).match(/\d+|\D+/g) || [];
  const n = Math.min(ca.length, cb.length);
  for (let i = 0; i < n; i += 1) {
    const x = ca[i];
    const y = cb[i];
    const dx = /^\d+$/.test(x);
    const dy = /^\d+$/.test(y);
    if (dx && dy) {
      const diff = Number(x) - Number(y);
      if (diff !== 0) return diff;
    } else if (x !== y) {
      return x < y ? -1 : 1;
    }
  }
  return ca.length - cb.length;
}

const byId = (a, b) => naturalCompare(a.id, b.id);

/* ------------------------------------------------------------------ */
/* 01. Локации, точки сфер, девять сфер                                */
/* ------------------------------------------------------------------ */

function parseLocations() {
  const { lines, name } = readCatalog('01');
  const sections = collectSections(
    lines,
    /^##\s+(?:LOC|NODE)-/,
    (l) => /^##\s/.test(l),
  );

  const locations = [];

  for (const section of sections) {
    const { head, title } = splitHeading(section.heading);
    const body = section.body;

    if (!head || !title) {
      warn(`01 ${name}: заголовок «${section.heading}» не разобран, запись пропущена`);
      continue;
    }

    const typeLine = body.find((l) => /^\*\*Тип:\*\*/.test(l.trim())) || '';
    let kind;
    if (/основное место/i.test(typeLine)) kind = 'main';
    else if (/дополнительное место/i.test(typeLine)) kind = 'extra';
    else if (/функциональный узел/i.test(typeLine)) kind = 'functional';
    else {
      warn(`01 ${name}: у ${head} не распознан тип локации, запись пропущена`);
      continue;
    }

    const status = findStatus(body);
    if (!status) warn(`01 ${name}: у ${head} не найден статус`);

    let id = head;
    let code;
    if (kind === 'functional') {
      // NODE-START → start, NODE-ALCHEMIST → alchemist, NODE-EXIT → exit
      code = head.replace(/^NODE-/, '').toLowerCase();
    } else {
      code = head.replace(/^LOC-/, '');
    }
    if (!code) {
      warn(`01 ${name}: у ${head} не выведен код локации, запись пропущена`);
      continue;
    }

    const blocks = parseBlocks(body);
    if (!blocks.length) {
      warn(`01 ${name}: у ${head} пустой текст, запись пропущена`);
      continue;
    }

    locations.push({
      id,
      code,
      name: title,
      kind,
      blocks,
      status: status || 'UNKNOWN',
      ...(findSource(body) ? { source: findSource(body) } : {}),
    });
  }

  // Девять сфер: заголовки SPHERE-N в том же файле.
  const sphereSections = collectSections(
    lines,
    /^###\s+SPHERE-\d+\s/,
    (l) => /^##\s/.test(l) || /^###\s/.test(l),
  );
  const spheres = [];
  for (const section of sphereSections) {
    const { head, title } = splitHeading(section.heading);
    const m = /^SPHERE-(\d+)$/.exec(head);
    if (!m) {
      warn(`01 ${name}: заголовок «${section.heading}» не разобран, сфера пропущена`);
      continue;
    }
    spheres.push({ number: Number(m[1]), name: title });
  }

  // Точки сфер: ### SPOT-<code>-<n> внутри локаций. Текст точки у каждой
  // локации свой, поэтому храним все варианты — в spheres.json пойдёт первый.
  const locationHeadings = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (/^##\s+LOC-/.test(lines[i])) {
      locationHeadings.push({ index: i, code: splitHeading(lines[i]).head.replace(/^LOC-/, '') });
    }
  }
  const spotStarts = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (/^###\s+SPOT-/.test(lines[i])) spotStarts.push(i);
  }
  const spotSections = [];
  spotStarts.forEach((start, k) => {
    let end = k + 1 < spotStarts.length ? spotStarts[k + 1] : lines.length;
    for (let i = start + 1; i < end; i += 1) {
      if (/^#{2,3}\s/.test(lines[i])) {
        end = i;
        break;
      }
    }
    const { head, title } = splitHeading(lines[start]);
    const m = /^SPOT-([a-z]+)-(\d+)$/.exec(head);
    if (!m) {
      warn(`01 ${name}: заголовок «${lines[start]}» не разобран, точка сферы пропущена`);
      return;
    }
    const owner = locationHeadings.filter((h) => h.index < start).pop();
    spotSections.push({
      number: Number(m[2]),
      code: m[1],
      locationCode: owner ? owner.code : null,
      title,
      blocks: parseBlocks(lines.slice(start + 1, end)),
    });
  });

  return { locations, spheres, spotSections, fileName: name, lines };
}

/**
 * Короткие названия сфер. В каталоге они встречаются как метки первого столбца
 * таблиц «N. Название». Берём самый частый вариант для каждого номера —
 * это единственный машинно-читаемый источник коротких названий.
 */
function parseSphereShortNames(allLines) {
  const counts = new Map();
  for (const lines of allLines) {
    for (const line of lines) {
      const m = /^\|\s*(\d)\.\s*([^|]+?)\s*\|/.exec(line);
      if (!m) continue;
      const n = Number(m[1]);
      const label = inline(m[2]);
      if (!label) continue;
      if (!counts.has(n)) counts.set(n, new Map());
      const per = counts.get(n);
      per.set(label, (per.get(label) || 0) + 1);
    }
  }
  const out = new Map();
  for (const [n, per] of counts) {
    let best = null;
    for (const [label, count] of per) {
      if (!best || count > best.count) best = { label, count };
    }
    if (best) out.set(n, best.label);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* 02. Дороги и клетки                                                 */
/* ------------------------------------------------------------------ */

const CELL_TYPE_MAP = {
  ordinary: 'ordinary',
  event: 'event',
  shortcut: 'shortcut',
  mini: 'exit',
};

function parseRoads() {
  const { lines, name } = readCatalog('02');
  const roadSections = collectSections(
    lines,
    /^##\s+ROAD-\d+\s/,
    (l) => /^##\s/.test(l),
  );

  const roads = [];

  for (const roadSection of roadSections) {
    const { head, title } = splitHeading(roadSection.heading);
    const body = roadSection.body;
    const headerLine = body.find((l) => /\*\*Длина:\*\*/.test(l)) || '';

    const lenMatch = /\*\*Длина:\*\*\s*(\d+)/.exec(headerLine);
    const linkMatch = /\*\*Связь:\*\*\s*([a-z]+)\s*↔\s*([a-z]+)/.exec(headerLine);

    if (!lenMatch || !linkMatch) {
      warn(`02 ${name}: у ${head} не найдены длина и/или связь, дорога пропущена`);
      continue;
    }

    const cellCount = Number(lenMatch[1]);
    const fromCode = linkMatch[1];
    const toCode = linkMatch[2];

    const cellSections = collectSections(
      body,
      /^###\s+CELL-/,
      (l) => /^##\s/.test(l) || (/^###\s/.test(l) && !/^###\s+CELL-/.test(l)),
    );

    const cells = [];
    let roadCode = null;

    for (const cellSection of cellSections) {
      const cellHead = splitHeading(cellSection.heading).head;
      const cellBody = cellSection.body;
      const addrLine = cellBody.find((l) => /\*\*Адрес:\*\*/.test(l)) || '';
      const addr = /\*\*Адрес:\*\*\s*([^\s;]+)\s*\/\s*(\d+)/.exec(addrLine);
      const typeMatch = /\*\*тип:\*\*\s*([a-z]+)/.exec(addrLine);

      if (!addr || !typeMatch) {
        warn(`02 ${name}: у ${cellHead} не найдены адрес и/или тип, клетка пропущена`);
        continue;
      }
      if (!/^CELL-/.test(cellHead)) {
        warn(`02 ${name}: идентификатор клетки «${cellHead}» не разобран`);
        continue;
      }
      const expectedAddress = /^CELL-D(\d+)-(\d+)$/.exec(cellHead);
      const addressDigits = /^[A-Za-zА-Яа-яЁё]+-?(\d+)$/.exec(addr[1]);
      if (
        expectedAddress &&
        (!addressDigits ||
          addressDigits[1] !== expectedAddress[1] ||
          expectedAddress[2] !== addr[2])
      ) {
        warn(
          `02 ${name}: адрес ${addr[1]}/${addr[2]} не совпадает с идентификатором ${cellHead}`,
        );
      }

      if (roadCode && roadCode !== addr[1]) {
        warn(`02 ${name}: в ${head} встретились разные коды дороги (${roadCode} и ${addr[1]})`);
      }
      roadCode = roadCode || addr[1];

      const kind = CELL_TYPE_MAP[typeMatch[1]];
      if (!kind) {
        warn(`02 ${name}: у ${cellHead} неизвестный тип «${typeMatch[1]}», клетка пропущена`);
        continue;
      }

      const startLine = cellBody.find((l) => /\*\*Запускается:\*\*/.test(l)) || '';
      const cellFields = extractFields(cellBody);
      const note = cellFields
        .filter((f) => CELL_NOTE_FIELDS.includes(f.label) && f.text)
        .map((f) => `${f.label}: ${f.text}`)
        .join(' ');
      if (!note) {
        warn(`02 ${name}: у ${cellHead} не собрано описание клетки (note)`);
      }
      const cell = {
        id: cellHead,
        roadId: head,
        number: Number(addr[2]),
        kind,
        ...(note ? { note } : {}),
      };

      if (kind === 'event') {
        const ev = /EVENT-[A-Z0-9-]+/.exec(startLine);
        if (ev) cell.eventId = ev[0];
        else warn(`02 ${name}: у ${cellHead} тип event без идентификатора события`);
      } else if (kind === 'shortcut') {
        const sh = /SHORT-[A-Z0-9-]+/.exec(startLine);
        if (sh) cell.shortcutId = sh[0];
        else warn(`02 ${name}: у ${cellHead} тип shortcut без идентификатора тропы`);
      } else if (kind === 'exit') {
        const loc = /LOC-([a-z]+)/.exec(startLine);
        if (loc) cell.exitLocationCode = loc[1];
        else warn(`02 ${name}: у ${cellHead} тип mini без кода локации схода`);
      }

      cells.push(cell);
    }

    if (!roadCode) {
      const digits = /^ROAD-(\d+)$/.exec(head);
      if (!digits) {
        warn(`02 ${name}: у ${head} не выведен печатный код дороги, дорога пропущена`);
        continue;
      }
      roadCode = `Д${digits[1]}`;
      warn(`02 ${name}: у ${head} код дороги взят из идентификатора (${roadCode})`);
    }

    if (cells.length !== cellCount) {
      warn(
        `02 ${name}: у ${head} заявлено ${cellCount} клеток, разобрано ${cells.length}`,
      );
    }

    cells.sort((a, b) => a.number - b.number);

    roads.push({ id: head, code: roadCode, fromCode, toCode, cellCount, cells });
  }

  return { roads, name };
}

/* ------------------------------------------------------------------ */
/* 03. Дорожные события и короткие пути                                */
/* ------------------------------------------------------------------ */

function parseEvents(artifacts) {
  const { lines, name } = readCatalog('03');
  const sections = collectSections(
    lines,
    /^##\s+(?:EVENT|SHORT)-/,
    (l) => /^##\s/.test(l),
  );

  const events = [];
  const shortcuts = [];
  const cellAddress = new Map(); // CELL-D1-3 → "Д1/3"

  for (const section of sections) {
    const { head, title } = splitHeading(section.heading);
    const body = section.body;

    if (/^EVENT-/.test(head)) {
      const idm = /^EVENT-(D\d+)-(\d+)$/.exec(head);
      if (!idm) {
        warn(`03 ${name}: идентификатор события «${head}» не разобран, запись пропущена`);
        continue;
      }

      const typeLine = body.find((l) => /^\*\*Тип:\*\*/.test(l.trim())) || '';
      const kindMatch = /\*\*Тип:\*\*\s*([GHN])\b/.exec(typeLine);
      if (!kindMatch) {
        warn(`03 ${name}: у ${head} не распознан вид события, запись пропущена`);
        continue;
      }

      const introIdx = findMarker(body, /\*\*Вступление — прочитать игроку:\*\*/);
      if (introIdx < 0) {
        warn(`03 ${name}: у ${head} нет вступления, запись пропущена`);
        continue;
      }
      const intro = collectQuotes(body, introIdx + 1).join(' ');
      if (!intro) {
        warn(`03 ${name}: у ${head} пустое вступление, запись пропущена`);
        continue;
      }

      const condIdx = findMarker(body, /\*\*Условия и последствия — полный нормативный текст:\*\*/);
      let conditions = '';
      if (condIdx < 0) {
        warn(`03 ${name}: у ${head} нет нормативного текста условий`);
      } else {
        conditions = paragraphsOf(linesUntilBold(body, condIdx + 1)).join('\n');
        if (!conditions) warn(`03 ${name}: у ${head} пустой текст условий`);
      }

      const choiceIdx = findMarker(body, /\*\*Выбор — прочитать до решения:\*\*/);
      const choices = choiceIdx < 0 ? [] : collectOrderedItems(body, choiceIdx + 1);
      if (choiceIdx < 0) {
        const rewardIdx = findMarker(body, /\*\*Награда — прочитать:\*\*/);
        if (rewardIdx < 0) {
          warn(`03 ${name}: у ${head} нет ни выбора, ни награды`);
        }
      }

      const razvIdx = findMarker(body, /\*\*Развязка — прочитать только подходящую:\*\*/);
      const metaIdx = findMarker(body, /\*\*Метафора для ведущей:\*\*/);
      if (razvIdx < 0) warn(`03 ${name}: у ${head} нет развязок`);

      const variants = [];
      if (razvIdx >= 0) {
        const end = metaIdx > razvIdx ? metaIdx : body.length;
        let current = null;
        for (let i = razvIdx + 1; i < end; i += 1) {
          const raw = body[i];
          const line = raw.trim();
          if (!line || headingLevel(line)) continue;
          const labelMatch = /^\*\*(.+?)\*\*:?\s*$/.exec(line);
          if (labelMatch) {
            current = { label: labelMatch[1].replace(/\.\s*$/, '').trim(), ending: '' };
            variants.push(current);
            continue;
          }
          if (isQuoteLine(line)) {
            const text = inline(line.replace(/^\s*>\s?/, ''));
            if (!current) {
              current = { label: '', ending: '' };
              variants.push(current);
            }
            current.ending = current.ending ? `${current.ending} ${text}` : text;
            continue;
          }
          const text = inline(line);
          if (!text) continue;
          if (!current) {
            current = { label: '', ending: '' };
            variants.push(current);
          }
          current.ending = current.ending ? `${current.ending} ${text}` : text;
        }
      }

      const cleanVariants = [];
      variants.forEach((v, idx) => {
        if (!v.ending) {
          warn(`03 ${name}: у ${head} развязка «${v.label}» без текста, вариант пропущен`);
          return;
        }
        if (!v.label) warn(`03 ${name}: у ${head} развязка без подписи`);
        cleanVariants.push({
          key: `v${idx + 1}`,
          label: v.label || `Вариант ${idx + 1}`,
          ending: v.ending,
        });
      });

      let metaphor;
      if (metaIdx >= 0) {
        const lineText = restOfLine(body[metaIdx], /\*\*Метафора для ведущей:\*\*/) || '';
        const tail = [];
        let i = metaIdx + 1;
        while (i < body.length && body[i].trim() && !/^\*\*/.test(body[i].trim())) {
          tail.push(inline(body[i]));
          i += 1;
        }
        metaphor = [lineText, ...tail].filter(Boolean).join(' ');
        if (!metaphor) warn(`03 ${name}: у ${head} пустая метафора`);
        if (!metaphor) metaphor = undefined;
      } else {
        warn(`03 ${name}: у ${head} нет метафоры для ведущей`);
      }

      const status = findStatus(body);
      if (!status) warn(`03 ${name}: у ${head} не найден статус`);

      const cellMatch = body
        .map((l) => /\*\*Клетка\s+(\d+)\s*·/.exec(l))
        .find(Boolean);
      if (cellMatch && Number(cellMatch[1]) !== Number(idm[2])) {
        warn(
          `03 ${name}: ${head} — номер клетки в тексте (${cellMatch[1]}) не совпадает с идентификатором (${idm[2]})`,
        );
      }

      cellAddress.set(`CELL-${idm[1]}-${idm[2]}`, Number(cellMatch ? cellMatch[1] : idm[2]));

      // Автонаграда — только у подарков (G) со строго однозначным пакетом.
      let autoReward;
      let autoRewardText;
      if (kindMatch[1] === 'G') {
        const gift = parseGiftReward(conditions);
        if (gift.reward) {
          autoReward = gift.reward;
          autoRewardText = gift.text;
        } else {
          giftSkipped.push({ id: head, reason: gift.error });
          warn(`03 ${name}: ${head} — автонаграда не заполнена (${gift.error})`);
        }
      }

      // Разметка вариантов: только если все варианты разобраны в числа.
      let options;
      if (choices.length) {
        const parsedOptions = parseEventOptions(choices, conditions, artifacts);
        if (parsedOptions.options) {
          options = parsedOptions.options;
          optionMarked.push(head);
          if (parsedOptions.split) {
            optionSplits.push({ id: head, choice: parsedOptions.split.choice });
            warn(
              `03 ${name}: ${head} — пункт ${parsedOptions.split.choice} разделён на два взаимоисключающих способа ` +
                `(options ${options.length} при choices ${choices.length})`,
            );
          }
        } else {
          optionSkipped.push({ id: head, reason: parsedOptions.error });
          warn(`03 ${name}: ${head} — варианты не размечены (${parsedOptions.error})`);
        }
      }

      events.push({
        id: head,
        address: '',
        title,
        kind: kindMatch[1],
        cellNumber: Number(idm[2]),
        intro,
        conditions,
        choices,
        variants: cleanVariants,
        ...(metaphor ? { metaphor } : {}),
        blocks: parseBlocks(body),
        status: status || 'UNKNOWN',
        ...(findSource(body) ? { source: findSource(body) } : {}),
        ...(autoReward ? { autoReward } : {}),
        ...(autoRewardText ? { autoRewardText } : {}),
        ...(options ? { options } : {}),
      });
    } else if (/^SHORT-/.test(head)) {
      const idm = /^SHORT-(D\d+)-(\d+)$/.exec(head);
      if (!idm) {
        warn(`03 ${name}: идентификатор тропы «${head}» не разобран, запись пропущена`);
        continue;
      }
      const status = findStatus(body);
      if (!status) warn(`03 ${name}: у ${head} не найден статус`);

      shortcuts.push({
        id: head,
        roadCode: '',
        fromNumber: Number(idm[2]),
        title,
        targets: [],
        blocks: parseBlocks(body),
        status: status || 'UNKNOWN',
      });
    } else {
      warn(`03 ${name}: заголовок «${head}» не разобран, раздел пропущен`);
    }
  }

  return { events, shortcuts, cellAddress, name };
}

/* ------------------------------------------------------------------ */
/* 04–11. Карточки заданий                                             */
/* ------------------------------------------------------------------ */

const REWARD_WORDS = [
  [/^энерг/i, 'energy'],
  [/^деньг/i, 'money'],
  [/^врем/i, 'time'],
  [/^знани/i, 'knowledge'],
  [/^связ/i, 'connections'],
];

function parseReward(text) {
  if (!text) return null;
  const normalized = text.replace(/\s*\.\s*$/, '').trim();
  const parts = normalized.split(/\s*\+\s*/);
  const out = {};
  for (const part of parts) {
    const m = /^(\d+)\s+([А-Яа-яЁёA-Za-z]+)$/.exec(part.trim());
    if (!m) return null;
    const hit = REWARD_WORDS.find(([re]) => re.test(m[2]));
    if (!hit) return null;
    out[hit[1]] = (out[hit[1]] || 0) + Number(m[1]);
  }
  return Object.keys(out).length ? out : null;
}

/* ------------------------------------------------------------------ */
/* 03. Автонаграда событий-подарков (тип G)                            */
/* ------------------------------------------------------------------ */

/** Слова, которые указывают на выбор, бросок, условие или предмет вместо пакета. */
const GIFT_BAD_MARKERS = /либо|D6|артефакт|выбер|выбор|брос|если/i;

/** Все пары «число + ресурс» в тексте — для независимой сверки. */
function extractResourcePairs(text) {
  const pairs = [];
  const re = /(\d+)\s+([А-Яа-яЁё-]+)/g;
  let m;
  while ((m = re.exec(String(text))) !== null) {
    const hit = REWARD_WORDS.find(([stem]) => stem.test(m[2]));
    if (hit) pairs.push({ key: hit[1], value: Number(m[1]) });
  }
  return pairs;
}

/**
 * Автонаграда события G: только строго однозначная формулировка
 * «Получи <пакет>» без альтернатив.
 * Возвращает { reward, text } либо { error } с краткой причиной.
 */
function parseGiftReward(conditions) {
  const text = String(conditions || '').trim();
  if (!text) return { error: 'пустой нормативный текст' };
  if (/либо|D6|артефакт|выбер/i.test(text)) {
    return { error: 'в тексте есть альтернатива, D6 или артефакт' };
  }

  // Награда описывается первым предложением нормативного текста.
  const dot = text.indexOf('.');
  const sentence = dot >= 0 ? text.slice(0, dot + 1) : text;

  const head = /^Получи\s+((?:\d+\s+[А-Яа-яЁё-]+)(?:\s*(?:,|\s+и\s+|\+)\s*\d+\s+[А-Яа-яЁё-]+)*)/.exec(
    sentence,
  );
  if (!head) return { error: 'нет однозначной формулировки «Получи …»' };

  // Хвост предложения не должен вводить выбор, бросок или предмет; отрицания
  // «без платы, броска и задания» условием не являются.
  const tail = sentence
    .slice(head[0].length)
    .replace(/(?:^|[\s,])без\s+[^.;]+/gi, ' ')
    .replace(/^[\s.,]+/, '');
  if (GIFT_BAD_MARKERS.test(tail)) {
    return { error: 'награда зависит от условия, броска или выбора' };
  }

  const reward = {};
  for (const part of head[1].split(/\s*,\s*|\s+и\s+|\s*\+\s*/)) {
    const partMatch = /^(\d+)\s+([А-Яа-яЁё-]+)$/.exec(part.trim());
    if (!partMatch) return { error: 'не разобраны числа и ресурсы пакета' };
    const hit = REWARD_WORDS.find(([stem]) => stem.test(partMatch[2]));
    if (!hit) return { error: 'неизвестный ресурс в пакете' };
    reward[hit[1]] = (reward[hit[1]] || 0) + Number(partMatch[1]);
  }
  if (!Object.keys(reward).length) return { error: 'пакет не разобран' };

  return { reward, text: sentence };
}

/** Сводка чисел награды — для сверки «сумма совпадает с текстом». */
function rewardTotals(reward) {
  const totals = {};
  for (const [key, value] of Object.entries(reward || {})) {
    totals[key] = (totals[key] || 0) + Number(value);
  }
  return totals;
}

/* ------------------------------------------------------------------ */
/* 03. Разметка вариантов событий с выбором (EventOptionDef)           */
/* ------------------------------------------------------------------ */

/** Пакет «1 Энергию и 1 Время» в начале фрагмента → ResourceDelta. */
function parsePack(fragment) {
  const m = /^\s*((?:\d+\s+[А-Яа-яЁё-]+)(?:\s*(?:,|\s+и\s+|\+)\s*\d+\s+[А-Яа-яЁё-]+)*)/.exec(
    String(fragment || ''),
  );
  if (!m) return null;
  const out = {};
  for (const part of m[1].split(/\s*,\s*|\s+и\s+|\s*\+\s*/)) {
    const pm = /^(\d+)\s+([А-Яа-яЁё-]+)$/.exec(part.trim());
    if (!pm) return null;
    const hit = REWARD_WORDS.find(([stem]) => stem.test(pm[2]));
    if (!hit) return null;
    out[hit[1]] = (out[hit[1]] || 0) + Number(pm[1]);
  }
  return Object.keys(out).length ? out : null;
}

/**
 * Эффект из фрагмента текста: «получи …» → reward, «потеряй …» → loss,
 * «получи <название артефакта>» → artifact (id из каталога 13).
 * Возвращает { effect, artifact } либо { error }.
 */
function parseEffectText(fragment, artifacts) {
  const text = String(fragment || '');
  const effect = {};
  let artifact;
  const rewardMatch = /получи(?:ть|л|ла)?\s+([^.;]+)/i.exec(text);
  if (rewardMatch) {
    const pack = parsePack(rewardMatch[1]);
    if (pack) {
      effect.reward = pack;
    } else {
      const artifactId = matchArtifactName(rewardMatch[1], artifacts);
      if (!artifactId) return { error: 'награда задана не числами' };
      artifact = artifactId;
    }
  }
  const lossMatch = /потеря(?:й|ть|л|ла)?\s+([^.;]+)/i.exec(text);
  if (lossMatch) {
    const pack = parsePack(lossMatch[1]);
    if (!pack) return { error: 'потеря задана не числами' };
    effect.loss = pack;
  }
  return { effect, artifact };
}

/**
 * Узнаёт артефакт по названию с учётом падежа: сравниваются основы слов
 * (допускается расхождение в окончании до трёх букв).
 */
function matchArtifactName(fragment, artifacts) {
  const list = artifacts || [];
  const tokenize = (value) =>
    inline(String(value || ''))
      .toLowerCase()
      .split(/[^a-zа-яё0-9]+/i)
      .filter(Boolean);
  const tokens = tokenize(fragment);
  if (!tokens.length) return null;

  for (const artifact of list) {
    const nameTokens = tokenize(artifact.name);
    if (!nameTokens.length || tokens.length < nameTokens.length) continue;
    let matched = true;
    for (let i = 0; i < nameTokens.length; i += 1) {
      const a = tokens[i];
      const b = nameTokens[i];
      let prefix = 0;
      while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix += 1;
      if (prefix < Math.min(a.length, b.length) - 3 || prefix < 4) {
        matched = false;
        break;
      }
    }
    if (matched) return artifact.id;
  }
  return null;
}

/** Слияние пакетов в одну сводку для сверки «ничего не потеряли». */
function mergeTotals(list) {
  const totals = {};
  for (const item of list) {
    for (const [key, value] of Object.entries(item || {})) {
      totals[key] = (totals[key] || 0) + Number(value);
    }
  }
  return totals;
}

function totalsEqual(a, b) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((key) => (a[key] || 0) === (b[key] || 0));
}

/**
 * Разбирает один пункт выбора в EventOptionDef.
 * Возвращает { option } либо { error } с короткой причиной.
 */
function parseChoice(text, artifacts) {
  const label = String(text).trim();
  const body = label.replace(/^Либо\s+/i, '');
  if (/либо/i.test(body)) return { error: 'составной вариант («либо… либо…»)' };
  if (/(^|[^а-яё])иначе/i.test(body)) {
    return { error: 'в одном пункте два разных исхода («иначе»)' };
  }
  if (/столько же/i.test(body)) {
    return { error: 'цена или потеря заданы словами («столько же»)' };
  }
  const allMoney = /оставь\s+все(?:\s+свои)?\s+Деньги|все\s+свои\s+Деньги/i.test(body);
  if (/оставь/i.test(body) && !allMoney) {
    return { error: 'цена задана словами («оставь …»)' };
  }

  const option = { label };
  const parsedPieces = [];

  const requiresMatch = /При\s+(\d+)\s+([А-Яа-яЁё-]+)\s+или\s+больше/i.exec(body);
  if (requiresMatch) {
    const key = REWARD_WORDS.find(([stem]) => stem.test(requiresMatch[2]));
    if (!key) return { error: 'порог задан не ресурсом' };
    option.requires = { [key[1]]: Number(requiresMatch[1]) };
    parsedPieces.push(option.requires);
  } else {
    const haveMatch = /если есть хотя бы\s+(\d+)\s+([А-Яа-яЁё-]+)/i.exec(body);
    if (haveMatch) {
      const key = REWARD_WORDS.find(([stem]) => stem.test(haveMatch[2]));
      if (!key) return { error: 'порог задан не ресурсом' };
      option.requires = { [key[1]]: Number(haveMatch[1]) };
      parsedPieces.push(option.requires);
    }
  }

  if (allMoney) {
    option.costAllMoney = true;
  }

  const packSource = '(?:\\d+\\s+[А-Яа-яЁё-]+)(?:\\s*(?:,|\\s+и\\s+|\\+)\\s*\\d+\\s+[А-Яа-яЁё-]+)*';
  let costMatch = new RegExp(`отда(?:й|ть|ю|дим|дите)\\s+(${packSource})`, 'i').exec(body);
  if (!costMatch) costMatch = new RegExp(`(?:^|\\s)за\\s+(${packSource})`, 'i').exec(body);
  if (costMatch) {
    const pack = parsePack(costMatch[1]);
    if (!pack) return { error: 'цена задана не числами' };
    option.cost = pack;
    parsedPieces.push(option.cost);
  }

  const checkMatch =
    /D6:\s*(\d)\s*[–—-]\s*(\d)\s*[—–-]\s*([^;]*);\s*(\d)\s*[–—-]\s*(\d)\s*[—–-]\s*([\s\S]*)$/i.exec(
      body,
    );

  if (checkMatch) {
    const range = (from, to) => {
      const out = [];
      for (let n = Number(from); n <= Number(to) && out.length < 10; n += 1) out.push(n);
      return out;
    };
    option.check = { success: range(checkMatch[1], checkMatch[2]), failure: range(checkMatch[4], checkMatch[5]) };

    const success = parseEffectText(checkMatch[3], artifacts);
    if (success.error) return { error: `успех: ${success.error}` };
    const failure = parseEffectText(checkMatch[6], artifacts);
    if (failure.error) return { error: `провал: ${failure.error}` };
    if (failure.artifact) return { error: 'артефакт в ветке провала' };
    option.success = success.effect;
    option.failure = failure.effect;
    if (success.artifact) option.grantsArtifact = success.artifact;
    if (success.effect.reward) parsedPieces.push(success.effect.reward);
    if (success.effect.loss) parsedPieces.push(success.effect.loss);
    if (failure.effect.reward) parsedPieces.push(failure.effect.reward);
    if (failure.effect.loss) parsedPieces.push(failure.effect.loss);
  } else {
    const single = parseEffectText(body, artifacts);
    if (single.error) return { error: single.error };
    if (Object.keys(single.effect).length) option.success = single.effect;
    if (single.artifact) option.grantsArtifact = single.artifact;
    if (single.effect.reward) parsedPieces.push(single.effect.reward);
    if (single.effect.loss) parsedPieces.push(single.effect.loss);
  }

  // Каждое число в варианте должно быть объяснено разобранными пакетами.
  const fromText = {};
  for (const pair of extractResourcePairs(body)) {
    fromText[pair.key] = (fromText[pair.key] || 0) + pair.value;
  }
  if (!totalsEqual(fromText, mergeTotals(parsedPieces))) {
    return { error: 'в варианте остались неразобранные числа' };
  }

  return { option };
}

/**
 * Пункт выбора с «Иначе» описывает два взаимоисключающих способа.
 * Возвращает { before, otherwise, shared } — дословные фрагменты текста.
 */
function splitConditional(choice) {
  const sentences = String(choice)
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const otherwiseIdx = sentences.findIndex((s) => /^Иначе(?=\s|$)/i.test(s));
  if (otherwiseIdx <= 0) return null;
  const sharedIdx = sentences.findIndex(
    (s, i) => i > otherwiseIdx && /^В обоих случаях(?=\s|$)/i.test(s),
  );
  return {
    before: sentences.slice(0, otherwiseIdx).join(' ').trim(),
    otherwise: sentences[otherwiseIdx],
    shared: sharedIdx >= 0 ? sentences[sharedIdx] : '',
  };
}

/** Общая сборка EventOptionDef из разобранных частей. */
function toOptionDef(source, key) {
  return {
    key,
    label: source.label,
    sourceText: source.sourceText || source.label,
    ...(source.requires ? { requires: source.requires } : {}),
    ...(source.cost ? { cost: source.cost } : {}),
    ...(source.costAllMoney ? { costAllMoney: true } : {}),
    ...(source.grantsArtifact ? { grantsArtifact: source.grantsArtifact } : {}),
    ...(source.check ? { check: source.check } : {}),
    ...(source.success ? { success: source.success } : {}),
    ...(source.failure ? { failure: source.failure } : {}),
  };
}

/** Один из двух взаимоисключающих способов внутри пункта с «Иначе». */
function parseConditionalPart(text, shared, artifacts, mode) {
  const body = String(text).trim();
  const option = { label: body };
  const parsedPieces = [];

  const requiresMatch = /При\s+(\d+)\s+([А-Яа-яЁё-]+)\s+или\s+больше/i.exec(body);
  if (requiresMatch) {
    const key = REWARD_WORDS.find(([stem]) => stem.test(requiresMatch[2]));
    if (!key) return { error: 'порог задан не ресурсом' };
    option.requires = { [key[1]]: Number(requiresMatch[1]) };
    parsedPieces.push(option.requires);
  }

  const packSource = '(?:\\d+\\s+[А-Яа-яЁё-]+)(?:\\s*(?:,|\\s+и\\s+|\\+)\\s*\\d+\\s+[А-Яа-яЁё-]+)*';
  const costMatch = new RegExp(`отда(?:й|ть|ю|дим|дите)\\s+(${packSource})`, 'i').exec(body);
  if (costMatch) {
    const pack = parsePack(costMatch[1]);
    if (!pack) return { error: 'цена задана не числами' };
    option.cost = pack;
    parsedPieces.push(option.cost);
  }

  // «В обоих случаях получи …» — общая награда обоих способов.
  if (shared) {
    const sharedReward = /получи(?:ть|л|ла)?\s+([^.;]+)/i.exec(shared);
    if (sharedReward) {
      const pack = parsePack(sharedReward[1]);
      if (pack) {
        option.success = { reward: pack };
        parsedPieces.push(pack);
      } else {
        const artifactId = matchArtifactName(sharedReward[1], artifacts);
        if (!artifactId) return { error: 'общая награда задана не числами' };
        option.grantsArtifact = artifactId;
      }
    }
  }

  const fromText = {};
  for (const pair of extractResourcePairs(body)) {
    fromText[pair.key] = (fromText[pair.key] || 0) + pair.value;
  }
  if (!totalsEqual(fromText, mergeTotals(parsedPieces))) {
    return { error: 'в варианте остались неразобранные числа' };
  }

  option.key =
    mode === 'otherwise'
      ? 'otherwise'
      : option.requires
        ? Object.keys(option.requires)[0]
        : `o-${mode}`;
  if (mode === 'otherwise' && shared) option.sourceText = `${body} ${shared}`;
  return { option };
}

/**
 * Разметка события, где один пункт описывает два взаимоисключающих способа.
 * Число options на единицу больше числа choices — это фиксируется в warnings.
 */
function parseConditionalOptions(list, conditions, artifacts) {
  const options = [];
  let split = null;

  for (let i = 0; i < list.length; i += 1) {
    const parts = splitConditional(list[i]);
    if (parts) {
      const first = parseConditionalPart(parts.before, parts.shared, artifacts, 'first');
      if (first.error) return { error: `вариант ${i + 1}: ${first.error}` };
      const second = parseConditionalPart(parts.otherwise, parts.shared, artifacts, 'otherwise');
      if (second.error) return { error: `вариант ${i + 1}: ${second.error}` };
      for (const built of [first.option, second.option]) {
        if (!String(conditions || '').includes(built.label.replace(/\.$/, ''))) {
          return { error: `вариант ${i + 1}: формулировка не найдена в conditions` };
        }
      }
      options.push(toOptionDef(first.option, first.option.key));
      options.push(toOptionDef(second.option, second.option.key));
      split = { choice: i + 1 };
      continue;
    }

    const parsed = parseChoice(list[i], artifacts);
    if (parsed.error) return { error: `вариант ${i + 1}: ${parsed.error}` };
    const label = parsed.option.label;
    if (!String(conditions || '').includes(label.replace(/\.$/, ''))) {
      return { error: `вариант ${i + 1}: формулировка не найдена в conditions` };
    }
    const pure =
      !parsed.option.requires &&
      !parsed.option.cost &&
      !parsed.option.costAllMoney &&
      !parsed.option.check &&
      !parsed.option.success &&
      !parsed.option.failure &&
      !parsed.option.grantsArtifact;
    options.push(toOptionDef(parsed.option, pure ? 'pass' : `o${i + 1}`));
  }

  return { options, split };
}

/**
 * Разметка события целиком: только если все варианты разобраны без остатка.
 * Возвращает { options, split? } либо { error }.
 */
function parseEventOptions(choices, conditions, artifacts) {
  const list = choices || [];
  if (!list.length) return { error: 'нет блока выбора' };
  if (list.length > 3) return { error: `вариантов больше трёх (${list.length})` };

  // Пункт с «Иначе» — это два способа в одном пункте, разбираем отдельной ветвью.
  if (list.some((choice) => splitConditional(choice))) {
    return parseConditionalOptions(list, conditions, artifacts);
  }

  const options = [];
  for (let i = 0; i < list.length; i += 1) {
    const parsed = parseChoice(list[i], artifacts);
    if (parsed.error) return { error: `вариант ${i + 1}: ${parsed.error}` };
    const label = parsed.option.label;
    if (!String(conditions || '').includes(label.replace(/\.$/, ''))) {
      return { error: `вариант ${i + 1}: формулировка не найдена в conditions` };
    }
    options.push(toOptionDef(parsed.option, `o${i + 1}`));
  }
  return { options };
}

/** Компактная сводка варианта для печати в отчёте. */
function optionSummary(option) {
  const pack = (delta) =>
    delta && Object.keys(delta).length
      ? Object.entries(delta)
          .map(([key, value]) => `${key[0]}${value}`)
          .join('+')
      : '—';
  const effect = (delta) => {
    if (!delta) return '—';
    const parts = [];
    if (delta.reward) parts.push(`+${pack(delta.reward)}`);
    if (delta.loss) parts.push(`-${pack(delta.loss)}`);
    return parts.length ? parts.join(' ') : '—';
  };
  const parts = [];
  if (option.requires) parts.push(`req:${pack(option.requires)}`);
  if (option.cost) parts.push(`cost:${pack(option.cost)}`);
  if (option.costAllMoney) parts.push('cost:все Деньги');
  if (option.grantsArtifact) parts.push(`art:${option.grantsArtifact}`);
  if (option.check) parts.push(`check:${option.check.success.join('')}/${option.check.failure.join('')}`);
  if (option.check) {
    parts.push(`ok:${effect(option.success)}`);
    parts.push(`fail:${effect(option.failure)}`);
  } else if (option.success) {
    parts.push(`ok:${effect(option.success)}`);
  }
  return `${option.key}{${parts.join(' ')}}`;
}

/**
 * Формат карточки выводится из строки «формат».
 * Первое поле до «·» — это и есть указание формата, поэтому оно решает
 * в первую очередь: иначе «Самостоятельно · Разбор совместного дела»
 * попал бы в group из-за слова «совместного».
 */
const formatKind = (text) => {
  if (!text) return 'unknown';
  const firstField = text.split('·')[0].trim();
  if (/Совместно/i.test(firstField)) return 'group';
  if (/Самостоятельно/i.test(firstField)) return 'solo';
  if (/Совместно/i.test(text)) return 'group';
  if (/Самостоятельно/i.test(text)) return 'solo';
  return 'unknown';
};

/** Карточки, у которых в каталоге есть «Альтернатива вместо базы» (есть поле в TaskDef). */
const altRewardTasks = [];

/** Подарки (G), у которых автонаграда не разобрана: {id, reason}. */
const giftSkipped = [];

/** Размеченные события с выбором и пропущенные — для отчёта. */
const optionMarked = [];
const optionSkipped = [];
/** События, где пункт с «Иначе» разделён на два способа. */
const optionSplits = [];

function parseTaskFile(prefix, opts) {
  const { lines, name } = readCatalog(prefix);
  const sections = collectSections(
    lines,
    /^##\s+TASK-/,
    (l) => /^##\s+TASK-/.test(l),
  );
  const tasks = [];

  for (const section of sections) {
    const { head, title } = splitHeading(section.heading);
    const body = section.body;

    const idm = /^TASK-(.+)-(\d+)$/.exec(head);
    if (!idm) {
      warn(`${prefix} ${shortName(name)}: идентификатор «${head}» не разобран, карточка пропущена`);
      continue;
    }
    const locationCode = idm[1];
    const numberFromId = Number(idm[2]);

    const playerIdx = findMarker(body, /\*\*Текст игрока — полностью:\*\*/);
    if (playerIdx < 0) {
      warn(`${prefix} ${shortName(name)}: у ${head} нет отметки «Текст игрока — полностью», карточка пропущена`);
      continue;
    }
    const gmIdx = body.findIndex((l) => /^###\s+Информация ведущему/.test(l));
    if (gmIdx < 0) {
      warn(`${prefix} ${shortName(name)}: у ${head} нет раздела «Информация ведущему», карточка пропущена`);
      continue;
    }
    const playerLines = body.slice(playerIdx + 1, gmIdx);
    const gmLines = body.slice(gmIdx + 1);

    const playerBlocks = parseBlocks(playerLines);
    if (!playerBlocks.length) {
      warn(`${prefix} ${shortName(name)}: у ${head} пустой текст игрока, карточка пропущена`);
      continue;
    }
    const gmBlocks = parseBlocks(gmLines);
    if (playerBlocks.length < 3) {
      warn(
        `${prefix} ${shortName(name)}: у ${head} подозрительно короткий текст игрока (${playerBlocks.length} блоков)`,
      );
    }
    if (!gmBlocks.length) {
      warn(`${prefix} ${shortName(name)}: у ${head} пустой блок «Информация ведущему»`);
    }

    const typeLine = body.find((l) => /^\*\*Тип:\*\*/.test(l.trim())) || '';
    const formatText = restOfLine(typeLine, /\*\*формат:\*\*/) || undefined;
    const numberField = Number(
      (/\*\*номер:\*\*\s*(\d+)/.exec(typeLine) || [])[1] || NaN,
    );
    if (Number.isFinite(numberField) && numberField !== numberFromId) {
      warn(
        `${prefix} ${shortName(name)}: ${head} — номер в тексте (${numberField}) не совпадает с идентификатором (${numberFromId})`,
      );
    }

    const rewardLine = body.find((l) => /^\*\*Базовая награда:\*\*/.test(l.trim())) || '';
    const rewardText = restOfLine(rewardLine, /\*\*Базовая награда:\*\*/) || undefined;
    const reward = parseReward(rewardText);
    if (rewardText && !reward) {
      warn(
        `${prefix} ${shortName(name)}: ${head} — награда не разобрана как числа ресурсов, reward не заполнен`,
      );
    }
    if (!rewardText) warn(`${prefix} ${shortName(name)}: у ${head} нет строки базовой награды`);

    const altRewardLine = body.find((l) => /^\*\*Альтернатива вместо базы:\*\*/.test(l.trim()));
    let alternativeText;
    let alternativeReward;
    if (altRewardLine) {
      alternativeText = restOfLine(altRewardLine, /\*\*Альтернатива вместо базы:\*\*/) || undefined;
      // Пакет альтернативы заканчивается перед «**Условие:**» в той же строке.
      const packageText = restOfLine(
        altRewardLine,
        /\*\*Альтернатива вместо базы:\*\*/,
        /\s*\*\*Условие:\*\*/,
      );
      alternativeReward = parseReward(packageText) || undefined;
      altRewardTasks.push({ id: head, text: alternativeText || '', reward: alternativeReward });
      if (!alternativeReward) {
        warn(
          `${prefix} ${shortName(name)}: ${head} — альтернативная награда не разобрана как числа ресурсов`,
        );
      }
    }

    // Служебные строки карточки: указания, активация, цена доступа, завершение.
    const headerFields = extractFields(body.slice(0, playerIdx));
    const serviceNotes = headerFields
      .filter((f) => TASK_SERVICE_FIELDS.includes(f.label) && f.text)
      .map((f) => ({ label: f.label, text: f.text }));
    if (!serviceNotes.length) {
      warn(`${prefix} ${shortName(name)}: у ${head} не собраны служебные строки карточки`);
    }

    const starLine = body.find((l) => /\*\*★:\*\*/.test(l.trim())) || '';
    const starValueRaw = starLine ? restOfLine(starLine, /\*\*★:\*\*/) : null;
    const starAlternative = playerLines.find((l) => /^\*\*★/.test(l.trim()));
    const starMeaningful =
      !!starValueRaw && !/^не\s+предусмотрен/i.test(starValueRaw);
    const star = starMeaningful || !!starAlternative;
    const starText = starMeaningful
      ? starValueRaw
      : starAlternative
        ? inline(starAlternative)
        : starValueRaw || undefined;
    if (!starLine && !starAlternative) {
      warn(`${prefix} ${shortName(name)}: у ${head} нет строки про ★`);
    }

    const helperLine = body.find((l) => /^\*\*Помощники:\*\*/.test(l.trim())) || '';
    const helperText = helperLine ? restOfLine(helperLine, /\*\*Помощники:\*\*/) : undefined;

    const status = findStatus(body);
    if (!status) warn(`${prefix} ${shortName(name)}: у ${head} не найден статус`);
    const source = findSource(body);
    if (!source) warn(`${prefix} ${shortName(name)}: у ${head} не найден источник`);

    const gmDraft = /\bDRAFT\b/.test(blocksToText(gmBlocks, '\n'));

    tasks.push({
      id: head,
      locationCode,
      number: numberFromId,
      title,
      ...(formatText ? { formatText } : {}),
      format: formatKind(formatText),
      playerBlocks,
      ...(rewardText ? { rewardText } : {}),
      ...(reward ? { reward } : {}),
      ...(alternativeText ? { alternativeText } : {}),
      ...(alternativeReward ? { alternativeReward } : {}),
      ...(serviceNotes.length ? { serviceNotes } : {}),
      star,
      ...(starText ? { starText } : {}),
      ...(helperText ? { helperText } : {}),
      gmBlocks,
      gmDraft,
      status: status || 'UNKNOWN',
      ...(source ? { source } : {}),
    });
  }

  if (tasks.length !== opts.expected) {
    warn(
      `${prefix} ${shortName(name)}: разобрано карточек ${tasks.length}, ожидалось ${opts.expected}`,
    );
  }

  return { tasks, name };
}

/* ------------------------------------------------------------------ */
/* 12. Ресурсы и обмены                                                */
/* ------------------------------------------------------------------ */

const RESOURCE_KEYS = {
  E: 'energy',
  D: 'money',
  T: 'time',
  K: 'knowledge',
  S: 'connections',
};

function parseResources() {
  const { lines, name } = readCatalog('12');
  const sections = collectSections(
    lines,
    /^##\s+RESOURCE-[A-Z]\s/,
    (l) => /^##\s/.test(l),
  );
  const resources = [];

  for (const section of sections) {
    const { head, title } = splitHeading(section.heading);
    const m = /^RESOURCE-([A-Z])$/.exec(head);
    if (!m) {
      warn(`12 ${name}: идентификатор «${head}» не разобран, ресурс пропущен`);
      continue;
    }
    const key = RESOURCE_KEYS[m[1]];
    if (!key) {
      warn(`12 ${name}: у ${head} неизвестный код ресурса, запись пропущена`);
      continue;
    }
    const purposeLine = section.body.find((l) => /\*\*Назначение:\*\*/.test(l)) || '';
    const meaning = restOfLine(purposeLine, /\*\*Назначение:\*\*/, /\s\*\*/);
    if (!meaning) {
      warn(`12 ${name}: у ${head} не найдено назначение, запись пропущена`);
      continue;
    }
    resources.push({ key, id: head, name: title, meaning });
  }

  return { resources, name };
}

/**
 * Правила каталога 12: все разделы, кроме RESOURCE-* и служебной шапки файла.
 * Раздел без текста (в каталоге есть пустой заголовок перед новой частью
 * документа) пропускается с предупреждением.
 */
function parseRules() {
  const { lines, name } = readCatalog('12');
  const sections = collectSections(
    lines,
    /^#{1,2}\s+/,
    (l) => /^#{1,2}\s/.test(l),
  );
  const rules = [];
  let index = 0;

  sections.forEach((section, position) => {
    const level = headingLevel(section.heading);
    // Заголовки правил — обычный текст без служебного идентификатора,
    // поэтому тире внутри названия не делит его на id и title.
    const rawTitle = inline(section.heading.replace(/^#{1,6}\s+/, ''));

    // Первый заголовок файла — служебная шапка каталога.
    if (position === 0 && level === 1) return;
    if (/^RESOURCE-/.test(rawTitle)) return;

    const blocks = parseBlocks(section.body);
    if (!blocks.length) {
      warn(`12 ${shortName(name)}: раздел «${rawTitle}» без текста — пропущен`);
      return;
    }

    const text = blocksToText(blocks, '\n');
    const flags = [];
    if (/\bUNKNOWN\b/.test(text)) flags.push('UNKNOWN');
    if (/\bDRAFT\b/.test(text)) flags.push('DRAFT');

    index += 1;
    rules.push({
      id: `RULES-${String(index).padStart(2, '0')}`,
      title: rawTitle,
      blocks,
      status: flags.length ? flags.join(' / ') : 'CONFIRMED',
    });
  });

  return { rules, name };
}

/* ------------------------------------------------------------------ */
/* 13. Артефакты                                                       */
/* ------------------------------------------------------------------ */

function keepLineKind(text) {
  if (!text) return null;
  if (/^\*\*Сохрани/.test(text)) return 'keep';
  if (/^\*\*После[\s\S]*сдай/.test(text)) return 'keep';
  if (/^\*\*Верни/.test(text)) return 'keep';
  if (/^\*\*Сдай/.test(text)) return 'keep';
  return null;
}

function parseArtifacts() {
  const { lines, name } = readCatalog('13');
  const sections = collectSections(
    lines,
    /^##\s+ARTIFACT-\d+\s/,
    (l) => /^##\s/.test(l),
  );
  const artifacts = [];

  for (const section of sections) {
    const { head, title } = splitHeading(section.heading);
    const body = section.body;
    const idm = /^ARTIFACT-(\d+)$/.exec(head);
    if (!idm) {
      warn(`13 ${name}: идентификатор «${head}» не разобран, артефакт пропущен`);
      continue;
    }

    const powerIdx = findMarker(body, /^\*\*Сила артефакта[^*]*\*\*\s*$/);
    const whenIdx = findMarker(body, /\*\*Когда использовать:\*\*/);
    if (powerIdx < 0) {
      warn(`13 ${name}: у ${head} не найден блок «Сила артефакта», артефакт пропущен`);
      continue;
    }

    const effectEnd = whenIdx > powerIdx ? whenIdx : body.length;
    const effectBlocks = parseBlocks(body.slice(powerIdx + 1, effectEnd));
    if (!effectBlocks.length) {
      warn(`13 ${name}: у ${head} пустой блок «Сила артефакта»`);
    }

    const whenText = whenIdx >= 0 ? restOfLine(body[whenIdx], /\*\*Когда использовать:\*\*/) : undefined;
    if (whenIdx < 0) warn(`13 ${name}: у ${head} нет строки «Когда использовать»`);

    // Строка срока хранения идёт сразу после «Когда использовать».
    let keepText;
    if (whenIdx >= 0) {
      for (let i = whenIdx + 1; i < body.length; i += 1) {
        const t = body[i].trim();
        if (!t) continue;
        if (!/^\*\*/.test(t)) break;
        if (/^\*\*Повтор\/совместимость/.test(t) || /^\*\*Последнее уточнение/.test(t)) break;
        if (keepLineKind(t)) {
          keepText = inline(t.replace(/^\*\*/, '').replace(/\*\*$/, ''));
        }
        break;
      }
    }
    if (!keepText) warn(`13 ${name}: у ${head} нет строки срока хранения`);

    const text = blocksToText(parseBlocks(body), '\n');
    const oneShot = /(верни карту|сдай)/i.test(text) && !/до конца игры/i.test(text);

    const status = findStatus(body);
    if (!status) warn(`13 ${name}: у ${head} не найден статус`);

    artifacts.push({
      id: head,
      number: Number(idm[1]),
      name: title,
      effectBlocks,
      ...(whenText ? { whenText } : {}),
      ...(keepText ? { keepText } : {}),
      blocks: parseBlocks(body),
      status: status || 'UNKNOWN',
      ...(findSource(body) ? { source: findSource(body) } : {}),
      oneShot,
    });
  }

  return { artifacts, name };
}

/* ------------------------------------------------------------------ */
/* 14. Ценности                                                        */
/* ------------------------------------------------------------------ */

function parseValues() {
  const { lines, name } = readCatalog('14');
  const sections = collectSections(
    lines,
    /^##\s+VALUE-\d+\s/,
    (l) => /^##\s/.test(l),
  );
  const values = [];

  for (const section of sections) {
    const { head, title } = splitHeading(section.heading);
    const idm = /^VALUE-(\d+)$/.exec(head);
    if (!idm) {
      warn(`14 ${name}: идентификатор «${head}» не разобран, ценность пропущена`);
      continue;
    }
    const blocks = parseBlocks(section.body);
    if (!blocks.length) {
      warn(`14 ${name}: у ${head} пустой текст, ценность пропущена`);
      continue;
    }
    const status = findStatus(section.body);
    if (!status) warn(`14 ${name}: у ${head} не найден статус`);
    values.push({
      id: head,
      number: Number(idm[1]),
      title,
      blocks,
      status: status || 'UNKNOWN',
    });
  }

  return { values, name };
}

/* ------------------------------------------------------------------ */
/* 15. Масла                                                           */
/* ------------------------------------------------------------------ */

function parseOilSets() {
  const { lines, name } = readCatalog('15');
  const sections = collectSections(
    lines,
    /^##\s+OIL-[a-z]+-s\d+\s/,
    (l) => /^##\s/.test(l),
  );
  const oilSets = [];

  for (const section of sections) {
    const { head } = splitHeading(section.heading);
    const body = section.body;
    const idm = /^OIL-([a-z]+)-s(\d+)$/.exec(head);
    if (!idm) {
      warn(`15 ${name}: идентификатор «${head}» не разобран, подборка пропущена`);
      continue;
    }

    const questionLine = body.find((l) => /\*\*Вопрос:\*\*/.test(l)) || '';
    const question = restOfLine(questionLine, /\*\*Вопрос:\*\*/);
    if (!question) {
      warn(`15 ${name}: у ${head} нет вопроса, подборка пропущена`);
      continue;
    }

    const tableRows = [];
    let inTable = false;
    for (const line of body) {
      if (isTableLine(line)) {
        inTable = true;
        tableRows.push(parseTableRow(line));
      } else if (inTable) {
        if (!line.trim()) continue;
        break;
      }
    }

    const data = tableRows.filter((r) => !isSeparatorRow(r) && r.some((c) => c !== ''));
    // Первая строка таблицы — заголовок («Масло | О чём подумать»), она не масло.
    const rows = data.slice(1);
    const items = [];
    for (const row of rows) {
      if (row.length < 2) {
        warn(`15 ${name}: у ${head} строка таблицы без двух ячеек, строка пропущена`);
        continue;
      }
      const itemName = row[0];
      const note = row.slice(1).join(' — ');
      if (!itemName || !note) continue;
      items.push({ name: itemName, note });
    }
    if (items.length !== 7) {
      warn(`15 ${name}: у ${head} разобрано масел ${items.length}, ожидалось 7`);
    }
    if (!items.length) {
      warn(`15 ${name}: у ${head} не разобрана таблица масел, подборка пропущена`);
      continue;
    }

    const status = findStatus(body);
    if (!status) warn(`15 ${name}: у ${head} не найден статус`);

    oilSets.push({
      id: head,
      locationCode: idm[1],
      sphere: Number(idm[2]),
      question,
      items,
      status: status || 'UNKNOWN',
      ...(findSource(body) ? { source: findSource(body) } : {}),
    });
  }

  return { oilSets, name };
}

/* ------------------------------------------------------------------ */
/* 16. Медитации                                                       */
/* ------------------------------------------------------------------ */

function parseMeditations() {
  const { lines, name } = readCatalog('16');
  const sections = collectSections(
    lines,
    /^##\s+MEDITATION-[A-Z]+\s/,
    (l) => /^##\s/.test(l),
  );
  const meditations = [];

  for (const section of sections) {
    const { head, title } = splitHeading(section.heading);
    const body = section.body;
    const idm = /^MEDITATION-([A-Z]+)$/.exec(head);
    if (!idm) {
      warn(`16 ${name}: идентификатор «${head}» не разобран, медитация пропущена`);
      continue;
    }
    const locationCode = idm[1].toLowerCase();

    const recordLine = body.find((l) => /\*\*Запись:\*\*/.test(l)) || '';
    const urlMatch = /(https?:\/\/\S+)/.exec(recordLine);
    const cardLine = body.find((l) => /\*\*Карточка:\*\*/.test(l)) || '';
    const taskMatch = /TASK-[a-z]+-(\d+)/.exec(cardLine);
    const editionLine = body.find((l) => /\*\*текстовая редакция:\*\*/.test(l)) || '';
    const editionMatch = /текстовая редакция:\*\*\s*([a-z_]+)/i.exec(editionLine);
    const unknownLine = body.find((l) => /^\*\*UNKNOWN:\*\*/.test(l.trim())) || '';
    const note = unknownLine ? inline(unknownLine.replace(/^\*\*UNKNOWN:\*\*/, '')) : undefined;

    if (!urlMatch) {
      warn(`16 ${name}: у ${head} нет URL записи, медитация пропущена`);
      continue;
    }

    // Полный текст раздела медитации — только если в каталоге есть сам текст.
    // Отсутствие текста отмечается одним сводным предупреждением ниже.
    const hasText = body.some((l) => /^###\s+Текст медитации/.test(l));
    const blocks = hasText ? parseBlocks(body) : undefined;

    meditations.push({
      id: head,
      locationCode,
      ...(taskMatch ? { taskNumber: Number(taskMatch[1]) } : {}),
      title,
      url: urlMatch[1],
      ...(note ? { note } : {}),
      ...(blocks && blocks.length ? { blocks } : {}),
      status: editionMatch ? editionMatch[1] : 'UNKNOWN',
    });
  }

  return { meditations, name };
}

/* ------------------------------------------------------------------ */
/* Запись файлов                                                       */
/* ------------------------------------------------------------------ */

/** Сериализация в тот же вид, что попадает на диск: UTF-8, отступ 2. */
function serializeJson(data) {
  return `${JSON.stringify(data, null, 2)}\n`;
}

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

function main() {
  if (!fs.existsSync(CATALOG_DIR)) throw new Error(`Нет папки каталога: ${CATALOG_DIR}`);
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const loc = parseLocations();
  const roadData = parseRoads();
  // Артефакты разбираются раньше событий: по их названиям определяется
  // grantsArtifact в вариантах выбора.
  const artifactData = parseArtifacts();
  const eventData = parseEvents(artifactData.artifacts);
  const taskMain = [4, 5, 6, 7, 8, 9, 10].map((n) =>
    parseTaskFile(String(n).padStart(2, '0'), { expected: 20 }),
  );
  const taskExtra = parseTaskFile('11', { expected: 36 });
  const resourceData = parseResources();
  const rulesData = parseRules();
  const valueData = parseValues();
  const oilData = parseOilSets();
  const meditationData = parseMeditations();

  const allCatalogLines = [4, 5, 6, 7, 8, 9, 10, 11].map(
    (n) => readCatalog(String(n).padStart(2, '0')).lines,
  );
  const shortNames = parseSphereShortNames([
    ...allCatalogLines,
    loc.lines,
  ]);

  /* --- девять сфер --- */
  const spotByNumber = new Map();
  for (const spot of loc.spotSections) {
    if (!spotByNumber.has(spot.number)) spotByNumber.set(spot.number, []);
    spotByNumber.get(spot.number).push(spot);
  }
  const differingSphereTexts = [];

  const spheres = loc.spheres
    .map((s) => {
      const short = shortNames.get(s.number);
      if (!short) warn(`01 ${loc.fileName}: нет короткого названия сферы ${s.number}`);
      const variants = spotByNumber.get(s.number) || [];
      const first = variants[0];
      if (!first) {
        warn(`01 ${loc.fileName}: для сферы ${s.number} не найдена ни одна точка SPOT, blocks не заполнен`);
        return { number: s.number, name: s.name, short: short || s.name };
      }
      const firstText = blocksToText(first.blocks, '|');
      const same = variants.every((v) => blocksToText(v.blocks, '|') === firstText);
      if (!same) differingSphereTexts.push(s.number);
      return {
        number: s.number,
        name: s.name,
        short: short || s.name,
        blocks: first.blocks,
      };
    })
    .sort((a, b) => a.number - b.number);

  for (const sphere of spheres) {
    if (sphere.short.length >= sphere.name.length) {
      warn(
        `Сферы: короткое название сферы ${sphere.number} («${sphere.short}») не короче полного («${sphere.name}»); ` +
          'в каталоге встречаются оба варианта — нужно решение вручную',
      );
    }
  }
  if (differingSphereTexts.length) {
    const firstLocations = new Map();
    for (const spot of loc.spotSections) {
      if (!firstLocations.has(spot.number)) firstLocations.set(spot.number, spot.code);
    }
    warn(
      `Сферы: тексты точек SPOT различаются по локациям у сфер ${differingSphereTexts.join(', ')}; ` +
        'в spheres.json взят первый вариант по порядку каталога' +
        ` (${[...new Set(firstLocations.values())].join(', ')}). ` +
        'Варианты остальных локаций сохраняются внутри locations.json',
    );
  }

  /* --- адреса событий и троп --- */
  const addressByCell = new Map(); // CELL-D1-3 → "Д1/3"
  for (const road of roadData.roads) {
    for (const cell of road.cells) {
      addressByCell.set(cell.id, `${road.code}/${cell.number}`);
    }
  }

  const events = eventData.events
    .map((e) => {
      const cellId = e.id.replace(/^EVENT-/, 'CELL-');
      const address = addressByCell.get(cellId) || null;
      if (!address) warn(`03 ${eventData.name}: для ${e.id} не найден адрес клетки`);
      return { ...e, address: address || `${e.id.replace(/^EVENT-D(\d+)-(\d+)$/, 'Д$1/$2')}` };
    })
    .sort(byId);

  const shortcuts = eventData.shortcuts
    .map((s) => {
      const cellId = s.id.replace(/^SHORT-/, 'CELL-');
      const addr = addressByCell.get(cellId);
      if (!addr) warn(`03 ${eventData.name}: для ${s.id} не найден адрес клетки`);
      return { ...s, roadCode: addr ? addr.split('/')[0] : s.id.replace(/^SHORT-(D\d+)-.*$/, 'Д$1') };
    })
    .sort(byId);

  const tasks = [...taskMain.flatMap((r) => r.tasks), ...taskExtra.tasks].sort(byId);

  const locations = loc.locations.sort(byId);
  const roads = roadData.roads.sort(byId);
  const cells = roads.flatMap((r) => r.cells);

  const counts = {
    locations: locations.length,
    locationsMain: locations.filter((l) => l.kind === 'main').length,
    locationsExtra: locations.filter((l) => l.kind === 'extra').length,
    locationsFunctional: locations.filter((l) => l.kind === 'functional').length,
    spheres: spheres.length,
    roads: roads.length,
    cells: cells.length,
    events: events.length,
    eventsGift: events.filter((e) => e.kind === 'G').length,
    eventsAutoReward: events.filter((e) => e.autoReward).length,
    eventsWithChoice: events.filter((e) => e.choices.length).length,
    eventsWithOptions: events.filter((e) => e.options && e.options.length).length,
    optionsTotal: events.reduce((sum, e) => sum + (e.options ? e.options.length : 0), 0),
    optionsWithArtifact: events.reduce(
      (sum, e) => sum + (e.options ? e.options.filter((o) => o.grantsArtifact).length : 0),
      0,
    ),
    optionsWithAllMoney: events.reduce(
      (sum, e) => sum + (e.options ? e.options.filter((o) => o.costAllMoney).length : 0),
      0,
    ),
    shortcuts: shortcuts.length,
    tasks: tasks.length,
    tasksMain: tasks.filter((t) => locations.some((l) => l.code === t.locationCode && l.kind === 'main')).length,
    tasksExtra: tasks.filter((t) => locations.some((l) => l.code === t.locationCode && l.kind === 'extra')).length,
    oilSets: oilData.oilSets.length,
    oilItems: oilData.oilSets.reduce((sum, o) => sum + o.items.length, 0),
    artifacts: artifactData.artifacts.length,
    values: valueData.values.length,
    meditations: meditationData.meditations.length,
    meditationsWithText: meditationData.meditations.filter((m) => m.blocks && m.blocks.length).length,
    resources: resourceData.resources.length,
    rules: rulesData.rules.length,
    cellsWithNote: cells.filter((c) => c.note).length,
    spheresWithBlocks: spheres.filter((s) => s.blocks && s.blocks.length).length,
    tasksWithServiceNotes: tasks.filter((t) => t.serviceNotes && t.serviceNotes.length).length,
    tasksWithAlternative: tasks.filter((t) => t.alternativeText).length,
  };

  /* --- проверки целостности --- */
  const locationCodes = new Set(locations.map((l) => l.code));
  const eventIds = new Set(events.map((e) => e.id));
  const shortcutIds = new Set(shortcuts.map((s) => s.id));

  const checks = [];

  // Разметка вариантов: число опций, дословность подписей и диапазоны D6.
  const optionProblems = [];
  const splitIds = new Set(optionSplits.map((item) => item.id));
  for (const event of events) {
    if (!event.options) continue;
    const expectedOptions = event.choices.length + (splitIds.has(event.id) ? 1 : 0);
    if (event.options.length !== expectedOptions) {
      optionProblems.push(`${event.id}: опций ${event.options.length}, ожидалось ${expectedOptions}`);
    }
    for (const option of event.options) {
      if (!event.conditions.includes(option.label.replace(/\.$/, ''))) {
        optionProblems.push(`${event.id}/${option.key}: подпись не найдена в conditions`);
      }
      if (option.check) {
        const all = [...option.check.success, ...option.check.failure].sort((a, b) => a - b);
        const unique = new Set(all).size === all.length;
        const full = all.length === 6 && all.every((n, i) => n === i + 1);
        if (!unique || !full) optionProblems.push(`${event.id}/${option.key}: диапазон D6 не покрывает 1–6`);
      }
    }
  }
  checks.push({
    label: 'options: число опций, дословность подписей, диапазоны D6',
    ok: optionProblems.length === 0,
    detail: optionProblems.length
      ? optionProblems.join('; ')
      : `${counts.eventsWithOptions} событий, ${events.reduce((sum, e) => sum + (e.options ? e.options.length : 0), 0)} вариантов`,
  });
  for (const problem of optionProblems) warn(`Варианты: ${problem}`);

  // Сверка автонаград с текстом: независимо вытаскиваем все пары «число + ресурс»
  // из autoRewardText и сравниваем с разобранным autoReward.
  const autoRewardMismatch = [];
  for (const event of events) {
    if (!event.autoReward) continue;
    const pairs = extractResourcePairs(event.autoRewardText || '');
    const fromText = {};
    for (const pair of pairs) fromText[pair.key] = (fromText[pair.key] || 0) + pair.value;
    const parsed = rewardTotals(event.autoReward);
    const keys = new Set([...Object.keys(fromText), ...Object.keys(parsed)]);
    const same = [...keys].every((key) => (fromText[key] || 0) === (parsed[key] || 0));
    if (!same) {
      autoRewardMismatch.push(
        `${event.id}: из текста ${JSON.stringify(fromText)}, в autoReward ${JSON.stringify(parsed)}`,
      );
    }
  }
  checks.push({
    label: 'autoReward совпадает с текстом autoRewardText',
    ok: autoRewardMismatch.length === 0,
    detail: autoRewardMismatch.length
      ? autoRewardMismatch.join('; ')
      : `${counts.eventsAutoReward} из ${counts.eventsGift} подарков` +
        (giftSkipped.length
          ? `; без автонаграды: ${giftSkipped.map((g) => `${g.id} (${g.reason})`).join(', ')}`
          : ''),
  });
  for (const item of autoRewardMismatch) warn(`Автонаграда: ${item}`);

  const missingLocation = [];
  for (const road of roads) {
    if (!locationCodes.has(road.fromCode)) missingLocation.push(`${road.id}.fromCode=${road.fromCode}`);
    if (!locationCodes.has(road.toCode)) missingLocation.push(`${road.id}.toCode=${road.toCode}`);
  }
  for (const cell of cells) {
    if (cell.kind === 'exit' && cell.exitLocationCode && !locationCodes.has(cell.exitLocationCode)) {
      missingLocation.push(`${cell.id}.exitLocationCode=${cell.exitLocationCode}`);
    }
  }
  checks.push({
    label: 'RoadDef.fromCode/toCode и CellDef.exitLocationCode есть в locations.json',
    ok: missingLocation.length === 0,
    detail: missingLocation.length ? missingLocation.join(', ') : `${roads.length} дорог, ${cells.filter((c) => c.kind === 'exit').length} сходов`,
  });
  for (const item of missingLocation) warn(`Ссылочная целостность: ${item} отсутствует в locations.json`);

  const missingEvents = cells.filter((c) => c.eventId && !eventIds.has(c.eventId));
  checks.push({
    label: 'CellDef.eventId есть в events.json',
    ok: missingEvents.length === 0,
    detail: missingEvents.length
      ? missingEvents.map((c) => `${c.id}→${c.eventId}`).join(', ')
      : `${cells.filter((c) => c.eventId).length} ссылок`,
  });
  for (const cell of missingEvents) warn(`Ссылочная целостность: ${cell.eventId} из ${cell.id} отсутствует в events.json`);

  const missingShortcuts = cells.filter((c) => c.shortcutId && !shortcutIds.has(c.shortcutId));
  checks.push({
    label: 'CellDef.shortcutId есть в shortcuts.json',
    ok: missingShortcuts.length === 0,
    detail: missingShortcuts.length
      ? missingShortcuts.map((c) => `${c.id}→${c.shortcutId}`).join(', ')
      : `${cells.filter((c) => c.shortcutId).length} ссылок`,
  });
  for (const cell of missingShortcuts) warn(`Ссылочная целостность: ${cell.shortcutId} из ${cell.id} отсутствует в shortcuts.json`);

  const cellCountMismatch = roads.filter((r) => r.cells.length !== r.cellCount);
  checks.push({
    label: 'RoadDef.cellCount совпадает с числом клеток',
    ok: cellCountMismatch.length === 0,
    detail: cellCountMismatch.length
      ? cellCountMismatch.map((r) => `${r.id}: ${r.cellCount}≠${r.cells.length}`).join(', ')
      : `${roads.length} дорог`,
  });
  for (const road of cellCountMismatch) {
    warn(`02: ${road.id} — заявлено ${road.cellCount} клеток, собрано ${road.cells.length}`);
  }

  const perLocationTask = new Map();
  for (const loc of locations) perLocationTask.set(loc.code, []);
  for (const task of tasks) {
    if (!perLocationTask.has(task.locationCode)) {
      warn(`Задание ${task.id} ссылается на неизвестный код локации ${task.locationCode}`);
      continue;
    }
    perLocationTask.get(task.locationCode).push(task.id);
  }
  const taskCountProblems = [];
  for (const loc of locations) {
    const list = perLocationTask.get(loc.code) || [];
    const expected = loc.kind === 'main' ? 20 : loc.kind === 'extra' ? 6 : null;
    if (expected === null) continue;
    if (list.length !== expected) {
      taskCountProblems.push(`${loc.code} (${loc.kind}): ${list.length} вместо ${expected}`);
    }
  }
  checks.push({
    label: 'в локации main ровно 20 карточек, в extra — 6',
    ok: taskCountProblems.length === 0,
    detail: taskCountProblems.length ? taskCountProblems.join(', ') : '13 локаций',
  });
  for (const p of taskCountProblems) warn(`Состав карточек: ${p}`);

  /* --- всё ли содержимое каталога теперь имеет поле в schema.ts --- */
  if (altRewardTasks.length !== counts.tasksWithAlternative) {
    warn(
      `Альтернативы: размечено ${altRewardTasks.length}, в tasks.json попало ${counts.tasksWithAlternative}`,
    );
  }
  const meditationsWithoutText = meditationData.meditations.filter(
    (m) => !(m.blocks && m.blocks.length),
  );
  if (meditationsWithoutText.length) {
    warn(
      `16 ${shortName(meditationData.name)}: у ${meditationsWithoutText.length} медитаций нет текста в каталоге ` +
        `(${meditationsWithoutText.map((m) => m.id).join(', ')}) — blocks не заполнен`,
    );
  }
  warn(
    'Схема: у MeditationDef в schema.ts нет поля blocks — текст медитаций записан в meditations.json, ' +
      'но типизированный слой его не увидит, пока поле не добавлено в интерфейс',
  );
  warn(
    `Схема: сценарий каталога 16 (речи ведущей, «Путник без звания», итоги) не переносится — для него нет типа; ` +
      'шапки файлов каталога (вступления) тоже не переносятся',
  );

  /* --- ожидаемые числа --- */
  const expected = {
    locations: 13,
    spheres: 9,
    roads: 12,
    cells: 149,
    events: 46,
    shortcuts: 2,
    tasks: 176,
    oilSets: 63,
    artifacts: 14,
    values: 60,
    resources: 5,
    rules: 13,
    cellsWithNote: 149,
    spheresWithBlocks: 9,
    tasksWithServiceNotes: 176,
    tasksWithAlternative: 18,
  };

  const factVsExpected = Object.entries(expected).map(([key, want]) => ({
    key,
    want,
    got: counts[key],
    ok: counts[key] === want,
  }));
  for (const row of factVsExpected) {
    if (row.key === 'locations') continue;
    if (!row.ok) warn(`Контрольное число ${row.key}: получено ${row.got}, ожидалось ${row.want}`);
  }
  if (counts.locations !== expected.locations + counts.locationsFunctional) {
    warn(
      `Контрольное число locations: получено ${counts.locations}, ожидалось ${expected.locations} + ${counts.locationsFunctional} служебных`,
    );
  }
  const oilSizeProblems = oilData.oilSets.filter((o) => o.items.length !== 7);
  if (oilSizeProblems.length) {
    warn(
      `Масла: у ${oilSizeProblems.length} подборок не 7 масел (${oilSizeProblems
        .map((o) => `${o.id}:${o.items.length}`)
        .join(', ')})`,
    );
  }

  /* --- запись --- */
  const contentFiles = [
    ['locations.json', locations],
    ['spheres.json', spheres],
    ['roads.json', roads],
    ['events.json', events],
    ['shortcuts.json', shortcuts],
    ['tasks.json', tasks],
    ['oilsets.json', oilData.oilSets.sort(byId)],
    ['artifacts.json', artifactData.artifacts.sort(byId)],
    ['values.json', valueData.values.sort(byId)],
    ['meditations.json', meditationData.meditations.sort(byId)],
    ['resources.json', resourceData.resources.sort(byId)],
    ['rules.json', rulesData.rules.sort(byId)],
  ];

  const serialized = contentFiles.map(([fileName, data]) => [fileName, serializeJson(data)]);
  const version = contentVersion(serialized);

  const meta = {
    version,
    generatedAt: new Date().toISOString(),
    counts,
    warnings,
  };

  const files = [
    ...serialized.map(([fileName, text]) => ({
      fileName,
      text,
      size: contentFiles.find(([n]) => n === fileName)[1].length,
    })),
    { fileName: 'meta.json', text: serializeJson(meta), size: null },
  ];

  const written = files.map((file) => {
    const target = path.join(OUT_DIR, file.fileName);
    fs.writeFileSync(target, file.text, { encoding: 'utf8' });
    return { fileName: file.fileName, target, bytes: Buffer.byteLength(file.text, 'utf8'), size: file.size };
  });

  /* --- отчёт --- */
  const expectedLabels = {
    locations: `${expected.locations} (+${counts.locationsFunctional} служебных)`,
    spheres: String(expected.spheres),
    roads: String(expected.roads),
    cells: String(expected.cells),
    events: String(expected.events),
    shortcuts: String(expected.shortcuts),
    tasks: String(expected.tasks),
    oilSets: String(expected.oilSets),
    artifacts: String(expected.artifacts),
    values: String(expected.values),
    resources: String(expected.resources),
    rules: String(expected.rules),
    cellsWithNote: String(expected.cellsWithNote),
    spheresWithBlocks: String(expected.spheresWithBlocks),
    tasksWithServiceNotes: String(expected.tasksWithServiceNotes),
    tasksWithAlternative: String(expected.tasksWithAlternative),
    meditations: 'сколько найдено',
    meditationsWithText: 'сколько найдено',
  };

  const log = [];
  log.push('=== build-content: контрольные числа ===');
  log.push(`  версия контента: ${version}`);
  log.push('');
  for (const [key, label] of Object.entries(expectedLabels)) {
    const got = counts[key];
    log.push(`  ${key}: ${got}  (ожидание: ${label})`);
  }
  log.push('');
  log.push(`  разбивка локаций: main ${counts.locationsMain}, extra ${counts.locationsExtra}, functional ${counts.locationsFunctional}`);
  log.push(`  разбивка карточек: main ${counts.tasksMain}, extra ${counts.tasksExtra}`);
  log.push(`  масел всего: ${counts.oilItems}`);
  log.push(`  служебных строк в serviceNotes: ${tasks.reduce((sum, t) => sum + (t.serviceNotes ? t.serviceNotes.length : 0), 0)}`);
  log.push(`  точек SPOT в каталоге 01: ${loc.spotSections.length}`);
  log.push(
    `  подарки (G): всего ${counts.eventsGift}, с автонаградой ${counts.eventsAutoReward}, ` +
      `без автонаграды ${counts.eventsGift - counts.eventsAutoReward}`,
  );
  if (giftSkipped.length) {
    for (const skipped of giftSkipped) log.push(`    - ${skipped.id}: ${skipped.reason}`);
  }
  log.push('');
  log.push(
    `=== варианты событий: размечено ${counts.eventsWithOptions} из ${counts.eventsWithChoice} событий с выбором ===`,
  );
  for (const event of events) {
    if (!event.options) continue;
    log.push(`  ${event.id} (${event.options.length})`);
    for (const option of event.options) log.push(`    ${optionSummary(option)}`);
  }
  if (optionSkipped.length) {
    log.push('  без разметки:');
    for (const skipped of optionSkipped) log.push(`    - ${skipped.id}: ${skipped.reason}`);
  }
  log.push('');
  log.push('=== проверка ссылочной целостности ===');
  for (const check of checks) {
    log.push(`  [${check.ok ? 'OK' : 'FAIL'}] ${check.label}: ${check.detail}`);
  }
  log.push('');
  log.push('=== клетки по дорогам ===');
  for (const road of roads) {
    log.push(
      `  ${road.id} (${road.code}) ${road.fromCode} ↔ ${road.toCode}: клеток ${road.cells.length} из ${road.cellCount}` +
        `, events ${road.cells.filter((c) => c.kind === 'event').length}` +
        `, exits ${road.cells.filter((c) => c.kind === 'exit').length}` +
        `, short ${road.cells.filter((c) => c.kind === 'shortcut').length}`,
    );
  }
  log.push('');
  log.push('=== записанные файлы ===');
  for (const file of written) {
    log.push(`  ${path.relative(ROOT_DIR, file.target)}  ${file.bytes} байт${file.size === null ? '' : `, записей ${file.size}`}`);
  }
  log.push('');
  log.push(`=== warnings (${warnings.length}) ===`);
  if (!warnings.length) log.push('  нет');
  for (const w of warnings) log.push(`  - ${w}`);

  // eslint-disable-next-line no-console
  console.log(log.join('\n'));

  if (checks.some((c) => !c.ok)) process.exitCode = 1;
}

main();
