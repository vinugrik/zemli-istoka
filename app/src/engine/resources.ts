/**
 * Ресурсы: пять реальных запасов, ни одного отрицательного остатка.
 * Вынужденная потеря ограничена фактическим запасом; добровольная цена
 * оплачивается полностью или действие недоступно (GDD, «Ресурсы»).
 */

import type { ResourceDelta, ResourceKey, ResourceSet } from '../content/schema';

export const RESOURCE_KEYS: ResourceKey[] = ['energy', 'money', 'time', 'knowledge', 'connections'];

export const RESOURCE_LABELS: Record<ResourceKey, string> = {
  energy: 'Энергия',
  money: 'Деньги',
  time: 'Время',
  knowledge: 'Знания',
  connections: 'Связи',
};

export function zeroResources(): ResourceSet {
  return { energy: 0, money: 0, time: 0, knowledge: 0, connections: 0 };
}

export function makeResources(partial: Partial<ResourceSet>): ResourceSet {
  return { ...zeroResources(), ...partial };
}

/** Применяет изменение с ограничением снизу нулём. Возвращает фактически применённое. */
export function applyDelta(base: ResourceSet, delta: ResourceDelta): { next: ResourceSet; applied: ResourceDelta } {
  const next: ResourceSet = { ...base };
  const applied: ResourceDelta = {};
  for (const key of RESOURCE_KEYS) {
    const change = delta[key];
    if (!change) continue;
    const before = next[key];
    const after = Math.max(0, before + change);
    next[key] = after;
    applied[key] = after - before;
  }
  return { next, applied };
}

export function canAfford(base: ResourceSet, cost: ResourceDelta): boolean {
  return RESOURCE_KEYS.every((key) => base[key] >= (cost[key] ?? 0));
}

/** Чего не хватает для полной добровольной оплаты. */
export function lackingFor(base: ResourceSet, cost: ResourceDelta): ResourceDelta {
  const lacking: ResourceDelta = {};
  for (const key of RESOURCE_KEYS) {
    const need = cost[key] ?? 0;
    if (base[key] < need) lacking[key] = need - base[key];
  }
  return lacking;
}

export function isEmptyDelta(delta: ResourceDelta): boolean {
  return RESOURCE_KEYS.every((key) => !delta[key]);
}

/** «Энергия +2, Время −1» — для журнала и подсказок. */
export function formatDelta(delta: ResourceDelta): string {
  const parts: string[] = [];
  for (const key of RESOURCE_KEYS) {
    const value = delta[key];
    if (!value) continue;
    parts.push(`${RESOURCE_LABELS[key]} ${value > 0 ? '+' : '−'}${Math.abs(value)}`);
  }
  return parts.join(', ');
}

export function formatResources(set: ResourceSet): string {
  return RESOURCE_KEYS.map((key) => `${RESOURCE_LABELS[key]} ${set[key]}`).join(', ');
}

export function totalResources(set: ResourceSet): number {
  return RESOURCE_KEYS.reduce((sum, key) => sum + set[key], 0);
}
