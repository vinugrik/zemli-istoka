import { describe, expect, it } from 'vitest';
import { buildIndex, EXPECTED_COUNTS, loadContentBundle, taskKey } from './index';

const content = await loadContentBundle();
const contentIndex = buildIndex(content);
const eventsWithOptions = content.events.filter((event) => (event.options?.length ?? 0) > 0);

describe('полнота переноса каталога', () => {
  it('контрольные числа совпадают с документацией', () => {
    expect(content.locations.filter((l) => l.kind === 'main')).toHaveLength(EXPECTED_COUNTS.locationsMain);
    expect(content.locations.filter((l) => l.kind === 'extra')).toHaveLength(EXPECTED_COUNTS.locationsExtra);
    expect(content.spheres).toHaveLength(EXPECTED_COUNTS.spheres);
    expect(content.roads).toHaveLength(EXPECTED_COUNTS.roads);
    expect(content.roads.reduce((sum, road) => sum + road.cells.length, 0)).toBe(EXPECTED_COUNTS.cells);
    expect(content.events).toHaveLength(EXPECTED_COUNTS.events);
    expect(content.shortcuts).toHaveLength(EXPECTED_COUNTS.shortcuts);
    expect(content.tasks).toHaveLength(EXPECTED_COUNTS.tasks);
    expect(content.tasks.filter((t) => t.number <= 6 && contentIndex.locationByCode.get(t.locationCode)?.kind === 'extra')).toHaveLength(
      EXPECTED_COUNTS.tasksExtra,
    );
    expect(content.oilSets).toHaveLength(EXPECTED_COUNTS.oilSets);
    expect(content.artifacts).toHaveLength(EXPECTED_COUNTS.artifacts);
    expect(content.values).toHaveLength(EXPECTED_COUNTS.values);
  });

  it('у каждой основной локации двадцать карточек, у дополнительной — шесть', () => {
    for (const location of content.locations) {
      const tasks = contentIndex.tasksByLocation.get(location.code) ?? [];
      if (location.kind === 'main') expect(tasks.length, location.code).toBe(20);
      if (location.kind === 'extra') expect(tasks.length, location.code).toBe(6);
    }
  });

  it('в каждой подборке ровно семь масел и все названия заполнены', () => {
    for (const set of content.oilSets) {
      expect(set.items, set.id).toHaveLength(7);
      for (const item of set.items) {
        expect(item.name.length, set.id).toBeGreaterThan(1);
        expect(item.note.length, set.id).toBeGreaterThan(1);
      }
    }
  });

  it('номера клеток внутри длины дороги, длины совпадают', () => {
    for (const road of content.roads) {
      expect(road.cells.length, road.code).toBe(road.cellCount);
      const numbers = road.cells.map((cell) => cell.number).sort((a, b) => a - b);
      expect(numbers[0], road.code).toBe(1);
      expect(numbers[numbers.length - 1], road.code).toBe(road.cellCount);
    }
  });
});

describe('ссылочная целостность', () => {
  it('каждая клетка-событие ссылается на существующее событие', () => {
    for (const road of content.roads) {
      for (const cell of road.cells) {
        if (cell.kind !== 'event') continue;
        expect(cell.eventId, `${road.code}/${cell.number}`).toBeTruthy();
        expect(contentIndex.eventById.has(cell.eventId!), `${road.code}/${cell.number}`).toBe(true);
      }
    }
  });

  it('каждая дорога соединяет существующие локации', () => {
    for (const road of content.roads) {
      expect(contentIndex.locationByCode.has(road.fromCode), road.code).toBe(true);
      expect(contentIndex.locationByCode.has(road.toCode), road.code).toBe(true);
    }
  });

  it('каждый сход ведёт в существующее дополнительное место', () => {
    for (const road of content.roads) {
      for (const cell of road.cells) {
        if (cell.kind !== 'exit') continue;
        expect(cell.exitLocationCode, `${road.code}/${cell.number}`).toBeTruthy();
        const location = contentIndex.locationByCode.get(cell.exitLocationCode!);
        expect(location, `${road.code}/${cell.number}`).toBeDefined();
        expect(location?.kind).toBe('extra');
      }
    }
  });

  it('ключи карточек уникальны и находятся по адресу', () => {
    const seen = new Set<string>();
    for (const task of content.tasks) {
      const key = taskKey(task.locationCode, task.number);
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
      expect(contentIndex.taskByNumber.get(key)?.id, key).toBe(task.id);
    }
  });
});

describe('качество текстов', () => {
  it('у карточек есть текст игрока, у событий — вступление и развязки', () => {
    for (const task of content.tasks) {
      expect(task.playerBlocks.length, task.id).toBeGreaterThan(0);
      expect(task.title.length, task.id).toBeGreaterThan(2);
    }
    for (const event of content.events) {
      expect(event.intro.length, event.id).toBeGreaterThan(20);
      expect(event.conditions.length, event.id).toBeGreaterThan(5);
      expect(event.variants.length, event.id).toBeGreaterThan(0);
      for (const variant of event.variants) expect(variant.ending.length, event.id).toBeGreaterThan(10);
    }
  });

  it('девять сфер описаны, звёздных карточек двадцать одна', () => {
    expect(content.spheres).toHaveLength(9);
    const stars = content.tasks.filter((task) => task.star);
    expect(stars.length, 'по три ★ в каждой из семи колод').toBe(21);
  });

  it('нормативные тексты перенесены: условия карточек, альтернативы, клетки, сферы, правила', () => {
    expect(content.tasks.filter((task) => (task.serviceNotes?.length ?? 0) > 0)).toHaveLength(EXPECTED_COUNTS.tasks);
    expect(content.tasks.filter((task) => task.alternativeText).length).toBe(18);
    expect(content.roads.every((road) => road.cells.every((cell) => (cell.note?.length ?? 0) > 3))).toBe(true);
    expect(content.spheres.every((sphere) => (sphere.blocks?.length ?? 0) > 0)).toBe(true);
    expect((content.rules ?? []).length).toBeGreaterThanOrEqual(10);
  });

  it('подарки имеют разобранную автонаграду, события с выбором — нет', () => {
    const gifts = content.events.filter((event) => event.kind === 'G');
    expect(gifts.length).toBeGreaterThan(10);
    for (const gift of gifts) {
      expect(gift.autoReward, gift.id).toBeDefined();
      expect(gift.autoRewardText, gift.id).toBeTruthy();
      expect(Object.keys(gift.autoReward ?? {}).length, gift.id).toBeGreaterThan(0);
    }
    for (const event of content.events.filter((item) => item.kind !== 'G')) {
      expect(event.autoReward, event.id).toBeUndefined();
    }
  });

  it.skipIf(eventsWithOptions.length === 0)('разобранные варианты событий корректны', () => {
    const words: Record<string, RegExp> = {
      energy: /Энерги/,
      money: /Деньг|Денег/,
      time: /Врем/,
      knowledge: /Знани/,
      connections: /Связ/,
    };

    for (const event of eventsWithOptions) {
      const options = event.options ?? [];
      expect(options.length, event.id).toBeGreaterThanOrEqual(2);
      const keys = new Set(options.map((option) => option.key));
      expect(keys.size, event.id).toBe(options.length);

      for (const option of options) {
        expect(option.label.length, `${event.id}/${option.key}`).toBeGreaterThan(3);
        expect(option.sourceText.length, `${event.id}/${option.key}`).toBeGreaterThan(5);
        expect(event.conditions, `${event.id}/${option.key}`).toContain(option.label);
        expect(event.conditions, `${event.id}/${option.key}`).toContain(option.sourceText);

        if (option.check) {
          const all = [...option.check.success, ...option.check.failure].sort((a, b) => a - b);
          expect(all, `${event.id}/${option.key}`).toEqual([1, 2, 3, 4, 5, 6]);
        }

        if (option.costAllMoney) {
          expect(option.sourceText, `${event.id}/${option.key}`).toMatch(/все\s+свои\s+Деньги|все\s+Деньги/i);
        }

        if (option.grantsArtifact) {
          const artifact = content.artifacts.find((item) => item.id === option.grantsArtifact);
          expect(artifact, `${event.id}/${option.key}`).toBeDefined();
          // Награда может быть описана общей фразой события («в обоих случаях»),
          // поэтому упоминание проверяем по нормативному тексту, а не по фрагменту варианта.
          const stem = artifact!.name.slice(0, 5).toLowerCase();
          expect(event.conditions.toLowerCase(), `${event.id}/${option.key}`).toContain(stem);
        }

        const deltas = [
          option.requires,
          option.cost,
          option.success?.reward,
          option.success?.loss,
          option.failure?.reward,
          option.failure?.loss,
        ];
        for (const delta of deltas) {
          if (!delta) continue;
          for (const [key, value] of Object.entries(delta)) {
            expect(typeof value, `${event.id}/${option.key}`).toBe('number');
            expect(value as number, `${event.id}/${option.key}`).toBeGreaterThan(0);
            // Число и название ресурса должны буквально встречаться в источнике.
            expect(option.sourceText, `${event.id}/${option.key}/${key}`).toContain(String(value));
            expect(option.sourceText, `${event.id}/${option.key}/${key}`).toMatch(words[key] ?? /./);
          }
        }
      }
    }
  });

  it('вступление владельца и сферы по землям загружены', () => {
    expect(content.intro?.title).toContain('Приветствие и знакомство');
    expect(content.intro?.sections.length).toBeGreaterThanOrEqual(7);
    expect(content.intro?.sections[0]?.paragraphs.some((item) => item.text.includes('Добро пожаловать'))).toBe(
      true,
    );
    expect(content.intro?.sections.some((section) => section.paragraphs.some((item) => item.gm))).toBe(true);

    const spots = content.sphereSpots ?? [];
    expect(spots.length).toBeGreaterThanOrEqual(60);
    expect(spots.filter((spot) => spot.sphere === 1).length).toBeGreaterThanOrEqual(7);
    const forest = spots.find((spot) => spot.locationCode === 'forest' && spot.sphere === 1);
    expect(forest?.blocks.length ?? 0).toBeGreaterThan(0);
  });

  it('награда помощнику разобрана там, где она есть в тексте', () => {
    const withHelper = contentIndex.tasks.filter((task) => (task.helperLimit ?? 0) > 0);
    expect(withHelper.length).toBeGreaterThanOrEqual(10);
    for (const task of withHelper) {
      expect(task.helperText, task.id).toBeTruthy();
      expect(Object.keys(task.helperReward ?? {}).length, task.id).toBeGreaterThan(0);
      expect([1, 2], task.id).toContain(task.helperLimit);
    }
  });

  it('сценарий ведущего извлечён из каталога дословно', () => {
    const scenario = content.scenario ?? [];
    const opening = scenario.find((item) => item.kind === 'speech');
    const po53 = scenario.find((item) => item.id === 'SCENARIO-PO53');

    expect(opening?.text.startsWith('Добро пожаловать')).toBe(true);
    expect(opening?.text).toContain('Алхимик');
    expect(opening?.text.length).toBeGreaterThan(2000);

    expect(po53?.text).toContain('Назовите имя');
    expect(po53?.text).toContain('без профессии');
    expect(po53?.award).toContain('жетон Связей');
    expect(po53?.gmNote?.length ?? 0).toBeGreaterThan(50);
  });

  it('награда разобрана в числа у большинства карточек', () => {
    const withReward = content.tasks.filter((task) => task.reward);
    expect(withReward.length / content.tasks.length).toBeGreaterThan(0.95);
  });
});
