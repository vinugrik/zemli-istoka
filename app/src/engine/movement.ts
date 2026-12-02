/**
 * Движение по дороге.
 *
 * Печатные номера фиксированы и не зависят от направления: при движении в
 * обратную сторону последняя дорожная клетка — 1. Внутри хранится смещение от
 * границы отправления, а наружу всегда выдаётся печатный номер (Data Model S04).
 */

import type { CellDef, RoadDef } from '../content/schema';
import type { TraversalState } from './types';

/** Печатный номер клетки для смещения: 1…N. */
export function physicalNumber(traversal: TraversalState, offset = traversal.offset): number {
  return traversal.increasing ? offset : traversal.cellCount - offset + 1;
}

export function cellAtOffset(road: RoadDef, traversal: TraversalState, offset: number): CellDef | undefined {
  if (offset <= 0 || offset > traversal.cellCount) return undefined;
  const number = physicalNumber(traversal, offset);
  return road.cells.find((cell) => cell.number === number);
}

export function cellByNumber(road: RoadDef, number: number): CellDef | undefined {
  return road.cells.find((cell) => cell.number === number);
}

export interface StepResult {
  /** Новое смещение от границы отправления. */
  offset: number;
  /** Достигнут ли вход в локацию. */
  arrived: boolean;
  /** Сколько шагов сгорело после входа. */
  extraSteps: number;
  /** Клетка остановки, если вход не достигнут. */
  cell?: CellDef;
  cellNumber?: number;
}

/**
 * Шаги движения. Вход в землю требует ещё одного шага после последней клетки:
 * N клеток + шаг входа, лишние шаги сгорают (GDD, «Дороги»).
 */
export function advance(road: RoadDef, traversal: TraversalState, steps: number): StepResult {
  const offset = traversal.offset + steps;
  const entryOffset = traversal.cellCount + 1;
  if (offset >= entryOffset) {
    return { offset, arrived: true, extraSteps: offset - entryOffset };
  }
  const cell = cellAtOffset(road, traversal, offset);
  return {
    offset,
    arrived: false,
    extraSteps: 0,
    cell,
    cellNumber: cell ? cell.number : physicalNumber(traversal, offset),
  };
}

/** Конечная дорожная клетка по направлению движения — цель короткого пути. */
export function farCellNumber(traversal: TraversalState): number {
  return traversal.increasing ? traversal.cellCount : 1;
}

/** Первая клетка со стороны отправления — вторая цель короткого пути. */
export function nearCellNumber(traversal: TraversalState): number {
  return traversal.increasing ? 1 : traversal.cellCount;
}
