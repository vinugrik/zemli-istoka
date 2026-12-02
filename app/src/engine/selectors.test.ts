import { describe, expect, it } from 'vitest';
import { buildIndex, loadContentBundle } from '../content';
import { createSession } from './create';
import { roadOptions, roadPosition, lanternEvents } from './selectors';
import type { PlayerState } from './types';

const index = buildIndex(await loadContentBundle());
const AT = '2026-12-01T10:00:00.000Z';

function player(): PlayerState {
  return createSession({
    id: 's',
    playerNames: ['Аня', 'Боря', 'Вера', 'Гоша', 'Даша'],
    at: AT,
    contentVersion: 'test',
    artifacts: [],
  }).players[0]!;
}

function withTraversal(offset: number, increasing: boolean): PlayerState {
  const item = player();
  item.traversal = {
    id: 'tr-test',
    roadId: 'ROAD-1',
    roadCode: 'Д1',
    fromCode: increasing ? 'forest' : 'bridge',
    toCode: increasing ? 'bridge' : 'forest',
    increasing,
    cellCount: 23,
    transport: 'walk',
    paid: true,
    offset,
    firstMoveDone: true,
    hintUsed: false,
    compassUsed: false,
    cloakUsed: false,
    movementDice: [],
  };
  return item;
}

describe('таблица выходов', () => {
  it('для Леса даёт три дороги и покрывает все значения D6', () => {
    const options = roadOptions('forest', index);
    expect(options.map((option) => option.value)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(new Set(options.map((option) => option.roadCode))).toEqual(new Set(['Д1', 'Д3', 'Д2']));
    expect(options.find((option) => option.value === 1)?.toName).toBe('Мост перемен');
    expect(options.find((option) => option.value === 5)?.toName).toBe('Цветочные террасы');
  });

  it('на Базаре каждое значение ведёт на свою дорогу', () => {
    const options = roadOptions('bazaar', index);
    expect(options).toHaveLength(6);
    expect(new Set(options.map((option) => option.roadCode)).size).toBe(6);
  });
});

describe('положение на дороге', () => {
  it('прямое движение: печатный номер совпадает с пройденными шагами', () => {
    const position = roadPosition(withTraversal(5, true), index);
    expect(position?.cellNumber).toBe(5);
    expect(position?.stepsToEntry).toBe(19);
    expect(position?.fromName).toBe('Древний лес');
    expect(position?.toName).toBe('Мост перемен');
  });

  it('обратное движение: номер считается от конца дороги к 1', () => {
    const position = roadPosition(withTraversal(5, false), index);
    expect(position?.cellNumber).toBe(19);
    expect(position?.stepsToEntry).toBe(19);
  });

  it('у границы отправления печатного номера ещё нет', () => {
    const position = roadPosition(withTraversal(0, true), index);
    expect(position?.cellNumber).toBeNull();
    expect(position?.stepsToEntry).toBe(24);
  });

  it('вне дороги положения нет', () => {
    expect(roadPosition(player(), index)).toBeNull();
  });
});

describe('Фонарь следопыта', () => {
  it('показывает встречи в радиусе пяти клеток, ближние первыми', () => {
    const options = lanternEvents(withTraversal(5, true), index);
    expect(options.length).toBeGreaterThan(0);
    for (const option of options) {
      expect(option.distance).toBeLessThanOrEqual(5);
      expect(index.eventById.has(option.eventId)).toBe(true);
    }
    const distances = options.map((option) => option.distance);
    expect([...distances].sort((a, b) => a - b)).toEqual(distances);
  });

  it('исключает уже разыгранные этим путником встречи', () => {
    const base = withTraversal(5, true);
    const all = lanternEvents(base, index);
    const first = all[0]!;
    const played = structuredClone(base);
    played.playedEventIds = [first.eventId];
    expect(lanternEvents(played, index).some((option) => option.eventId === first.eventId)).toBe(false);
  });

  it('на границе отправления и вне дороги список пуст', () => {
    expect(lanternEvents(withTraversal(0, true), index)).toEqual([]);
    expect(lanternEvents(player(), index)).toEqual([]);
  });
});
