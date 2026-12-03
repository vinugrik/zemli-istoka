/**
 * Производные данные для интерфейса. Логика правил остаётся в движке:
 * здесь только чтение состояния и подписи.
 */

import { oilKey, taskKey, type ContentIndex } from '../content/build';
import type { OilSetDef, TaskDef } from '../content/schema';
import { LANTERN_RADIUS, MAX_MAIN_VISITS, ROAD_CHOICES, TRANSPORT } from './tables';
import type { GameSession, PlayerState, Transport } from './types';

export function activePlayer(state: GameSession): PlayerState | undefined {
  if (!state.activePlayerId) return undefined;
  return state.players.find((p) => p.id === state.activePlayerId);
}

export function mainVisitCount(player: PlayerState): number {
  return player.visits.filter((v) => v.countsAsMain && v.completed).length;
}

export function pendingVisit(player: PlayerState) {
  return player.visits.find((v) => v.id === player.currentVisitId);
}

export function taskFor(player: PlayerState, index: ContentIndex): TaskDef | undefined {
  const execution = player.pendingTask;
  if (!execution) return undefined;
  return index.taskByNumber.get(taskKey(execution.locationCode, execution.number));
}

export function oilSetFor(player: PlayerState, index: ContentIndex): OilSetDef | undefined {
  const pending = player.pendingOil;
  if (!pending) return undefined;
  return index.oilSetByLocationSphere.get(oilKey(pending.locationCode, pending.sphere));
}

export function travelCost(transport: Transport) {
  return TRANSPORT[transport];
}

export interface RoadOption {
  value: number;
  roadCode: string;
  toName: string;
}

/** Таблица выходов D6 для земли: что выпадет при каждом значении. */
export function roadOptions(locationCode: string, index: ContentIndex): RoadOption[] {
  const rules = ROAD_CHOICES[locationCode] ?? [];
  const options: RoadOption[] = [];
  for (let value = 1; value <= 6; value += 1) {
    const rule = rules.find((item) => value >= item.from && value <= item.to);
    if (!rule) continue;
    options.push({
      value,
      roadCode: rule.roadCode,
      toName: index.locationByCode.get(rule.toCode)?.name ?? rule.toCode,
    });
  }
  return options;
}

export interface RoadPosition {
  roadCode: string;
  fromName: string;
  toName: string;
  /** Печатный номер клетки; null — фишка ещё не вышла за границу отправления. */
  cellNumber: number | null;
  cellCount: number;
  /** Сколько шагов осталось до входа в землю. */
  stepsToEntry: number;
}

export function roadPosition(player: PlayerState, index: ContentIndex): RoadPosition | null {
  const traversal = player.traversal;
  if (!traversal) return null;
  const cellNumber =
    traversal.offset === 0 ? null : traversal.increasing ? traversal.offset : traversal.cellCount - traversal.offset + 1;
  return {
    roadCode: traversal.roadCode,
    fromName: index.locationByCode.get(traversal.fromCode)?.name ?? traversal.fromCode,
    toName: index.locationByCode.get(traversal.toCode)?.name ?? traversal.toCode,
    cellNumber,
    cellCount: traversal.cellCount,
    stepsToEntry: traversal.cellCount + 1 - traversal.offset,
  };
}

export interface LanternOption {
  eventId: string;
  title: string;
  cellNumber: number;
  distance: number;
}

/** Встречи, которые Фонарь может открыть: рядом и ещё не разыграны этим путником. */
export function lanternEvents(player: PlayerState, index: ContentIndex): LanternOption[] {
  const traversal = player.traversal;
  if (!traversal || traversal.offset === 0) return [];
  const road = index.roadByCode.get(traversal.roadCode);
  if (!road) return [];

  const current = traversal.increasing ? traversal.offset : traversal.cellCount - traversal.offset + 1;
  return road.cells
    .filter(
      (cell) =>
        cell.kind === 'event' &&
        !!cell.eventId &&
        Math.abs(cell.number - current) <= LANTERN_RADIUS &&
        !player.playedEventIds.includes(cell.eventId),
    )
    .map((cell) => ({
      eventId: cell.eventId!,
      title: index.eventById.get(cell.eventId!)?.title ?? cell.eventId!,
      cellNumber: cell.number,
      distance: Math.abs(cell.number - current),
    }))
    .sort((a, b) => a.distance - b.distance);
}

export function doneTaskNumbers(player: PlayerState, locationCode: string): number[] {
  return player.completedTaskNumbers[locationCode] ?? [];
}

export function lastVisitAt(player: PlayerState, locationCode: string) {
  return [...player.visits].reverse().find((v) => v.completed && v.countsAsMain && v.locationCode === locationCode);
}

export interface Situation {
  title: string;
  detail?: string;
  /** Коды открытых вопросов, если шаг опирается на неопределённое правило. */
  openQuestions?: string[];
}

/** Что происходит у путника сейчас — для главного экрана. */
export function describeSituation(player: PlayerState, index: ContentIndex): Situation {
  const place = player.locationCode ? index.locationByCode.get(player.locationCode)?.name : undefined;
  switch (player.phase) {
    case 'idle':
      return { title: 'Очередь не начата', detail: 'Нажмите «Начать очередь»' };
    case 'awaitStartLocation':
      return { title: 'Стартовый бросок', detail: 'D6 определяет первую землю. Базар в стартовом броске не участвует.' };
    case 'awaitSphere':
      return {
        title: place ? `Нужна сфера · ${place}` : 'Нужна сфера',
        detail: 'D9: 1…9. Ключ девяти дверей можно применить вместо броска.',
      };
    case 'awaitTask':
      return {
        title: place ? `Нужна карточка · ${place}` : 'Нужна карточка',
        detail: pendingVisit(player)?.kind === 'extra' ? 'D6: одна из шести карточек места' : 'D20: номер карточки этой земли',
      };
    case 'practice': {
      const execution = player.pendingTask;
      const task = execution ? index.taskByNumber.get(taskKey(execution.locationCode, execution.number)) : undefined;
      const sphere = player.visits.find((visit) => visit.id === player.pendingTask?.visitId)?.sphere;
      const sphereName = sphere ? index.spheres.find((item) => item.number === sphere)?.name : undefined;
      const where = execution ? index.locationByCode.get(execution.locationCode)?.name : place;
      const details = [sphereName ? `сфера ${sphere} «${sphereName}»` : '', task ? `карточка ${execution?.number} «${task.title}»` : '']
        .filter(Boolean)
        .join(' · ');
      return {
        title: task ? `Практика: «${task.title}»${where ? ` · ${where}` : ''}` : 'Практика идёт',
        detail: [details, 'Самостоятельную практику можно закончить в начале своей очереди или позже — награда только после выполнения.']
          .filter(Boolean)
          .join(' '),
      };
    }
    case 'oil': {
      const pending = player.pendingOil;
      const place = pending ? index.locationByCode.get(pending.locationCode)?.name : undefined;
      const sphere = pending ? index.spheres.find((item) => item.number === pending.sphere) : undefined;
      return {
        title: place ? `Масло за ${place}` : 'Нужно масло',
        detail: sphere ? `Подборка масла сферы ${sphere.number} «${sphere.name}».` : 'Выберите масло из подборки.',
      };
    }
    case 'atLocation':
      return player.deferredTask
        ? {
            title: place ? `Быстрое прибытие · ${place}` : 'Быстрое прибытие',
            detail: 'Сфера и карточка новой земли — в следующую свою очередь. Сейчас очередь можно передать.',
          }
        : {
            title: place ? `Путник в локации · ${place}` : 'Путник в локации',
            detail: `Посещений: ${mainVisitCount(player)} из ${MAX_MAIN_VISITS}. Дальше — дорога, пауза или подработка.`,
          };
    case 'road':
      return {
        title: player.traversal ? `Дорога ${player.traversal.roadCode}` : 'На дороге',
        detail: player.traversal
          ? 'Бросьте кубики движения и введите результат.'
          : 'Выберите направление броском D6.',
      };
    case 'event': {
      const event = player.activeEvent ? index.eventById.get(player.activeEvent.eventId) : undefined;
      return { title: event ? `Встреча: «${event.title}»` : 'Встреча', detail: 'Разрешите событие по тексту.' };
    }
    case 'shortcut': {
      const road = player.traversal ? index.roadByCode.get(player.traversal.roadCode) : undefined;
      if (!road) return { title: 'Тропа', detail: 'Куда ведёт перенос: к дальнему концу дороги или обратно к ближнему.' };
      const from = index.locationByCode.get(road.fromCode)?.name ?? road.fromCode;
      const to = index.locationByCode.get(road.toCode)?.name ?? road.toCode;
      const position = roadPosition(player, index);
      return {
        title: `Тропа на ${road.code}`,
        detail: `Дорога ${road.code}: ${from} — ${to}${
          position?.cellNumber ? `, клетка ${road.code}/${position.cellNumber}` : ''
        }. Выберите, к какому концу перенестись.`,
      };
    }
    case 'miniPlace':
      return {
        title: place ? `Сход: ${place}` : 'Сход на дополнительное место',
        detail: 'D6: одна из шести карточек дополнительного места.',
      };
    case 'mustSkip':
      return { title: 'Пропуск очереди', detail: 'Заводь 16: без движения, задания и масла. После пропуска — 3 Энергии.' };
    case 'alchemist':
      return { title: 'Финал у Алхимика', detail: 'Третье масло, личный итог и основа-активатор.' };
    case 'finished':
      return { title: 'Личный путь завершён' };
    default:
      return { title: '—' };
  }
}
