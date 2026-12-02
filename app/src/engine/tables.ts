/**
 * Игровые константы из действующих правил (GDD, разделы «Подготовка и первый
 * ход», «Дороги», «Ресурсы и доступные обмены»). Здесь только то, что
 * подтверждено документацией. Неопределённые места не заполняются догадками.
 */

import type { ResourceDelta, ResourceSet } from '../content/schema';
import type { BazaarServiceKey, Transport } from './types';

/** Стартовый D6: Базар исключён из стартового броска (GDD, «Подготовка»). */
export const START_LOCATIONS: Record<number, string> = {
  1: 'forest',
  2: 'bridge',
  3: 'bay',
  4: 'fruit',
  5: 'village',
  6: 'flower',
};

export interface RoadChoiceRule {
  /** Значение D6, попадающее в диапазон. */
  from: number;
  to: number;
  roadCode: string;
  toCode: string;
}

/**
 * Таблица выходов D6 по текущей земле (GDD, «Дороги»). Нумерация 1–6 по часовой
 * стрелке относится к стартовым локациям; обратное движение разрешено.
 */
export const ROAD_CHOICES: Record<string, RoadChoiceRule[]> = {
  forest: [
    { from: 1, to: 2, roadCode: 'Д1', toCode: 'bridge' },
    { from: 3, to: 4, roadCode: 'Д3', toCode: 'bazaar' },
    { from: 5, to: 6, roadCode: 'Д2', toCode: 'flower' },
  ],
  flower: [
    { from: 1, to: 2, roadCode: 'Д2', toCode: 'forest' },
    { from: 3, to: 4, roadCode: 'Д4', toCode: 'bazaar' },
    { from: 5, to: 6, roadCode: 'Д5', toCode: 'village' },
  ],
  village: [
    { from: 1, to: 2, roadCode: 'Д5', toCode: 'flower' },
    { from: 3, to: 4, roadCode: 'Д15', toCode: 'bazaar' },
    { from: 5, to: 6, roadCode: 'Д6', toCode: 'fruit' },
  ],
  fruit: [
    { from: 1, to: 2, roadCode: 'Д8', toCode: 'bay' },
    { from: 3, to: 4, roadCode: 'Д16', toCode: 'bazaar' },
    { from: 5, to: 6, roadCode: 'Д6', toCode: 'village' },
  ],
  bay: [
    { from: 1, to: 2, roadCode: 'Д14', toCode: 'bridge' },
    { from: 3, to: 4, roadCode: 'Д7', toCode: 'bazaar' },
    { from: 5, to: 6, roadCode: 'Д8', toCode: 'fruit' },
  ],
  bridge: [
    { from: 1, to: 2, roadCode: 'Д1', toCode: 'forest' },
    { from: 3, to: 4, roadCode: 'Д13', toCode: 'bazaar' },
    { from: 5, to: 6, roadCode: 'Д14', toCode: 'bay' },
  ],
  // Из Базара каждое значение D6 даёт ровно одну дорогу.
  bazaar: [
    { from: 1, to: 1, roadCode: 'Д3', toCode: 'forest' },
    { from: 2, to: 2, roadCode: 'Д13', toCode: 'bridge' },
    { from: 3, to: 3, roadCode: 'Д7', toCode: 'bay' },
    { from: 4, to: 4, roadCode: 'Д16', toCode: 'fruit' },
    { from: 5, to: 5, roadCode: 'Д15', toCode: 'village' },
    { from: 6, to: 6, roadCode: 'Д4', toCode: 'flower' },
  ],
};

export interface TransportRule {
  /** Обычная цена перехода; Плащ убирает только Энергию. */
  cost: Partial<ResourceSet>;
  diceCount: 1 | 2;
  /** Прибавка к сумме кубиков (осёл: D6 + 2). */
  bonus: number;
  label: string;
}

export const TRANSPORT: Record<Transport, TransportRule> = {
  walk: { cost: { energy: 1, time: 1 }, diceCount: 1, bonus: 0, label: 'Пешком' },
  donkey: { cost: { energy: 1, money: 2 }, diceCount: 1, bonus: 2, label: 'Осёл' },
  cart: { cost: { energy: 1, money: 4 }, diceCount: 2, bonus: 0, label: 'Повозка' },
};

/** Восстановительная пауза вместо собственной очереди движения. */
export const PAUSE_GAIN: ResourceDelta = { energy: 2, time: 1 };

/** Подработка вне Базара: целая своя очередь вместо практики/движения. */
export const SIDE_JOB: { cost: ResourceDelta; gain: ResourceDelta } = {
  cost: { energy: 1, time: 1 },
  gain: { money: 2 },
};

/** Три завершённых основных посещения — обычное личное завершение. */
export const MAX_MAIN_VISITS = 3;

/** Девять сфер D9. */
export const SPHERE_COUNT = 9;

/** Награда за фактический пропуск очереди по карте Заводь 16. */
export const BAY_16_SKIP_AWARD: ResourceDelta = { energy: 3 };

export interface BazaarServiceRule {
  label: string;
  cost: ResourceDelta;
  gain: ResourceDelta;
}

/**
 * Услуги Базара: выполняются после практики перед выходом. Общего предела
 * количества услуг в утверждённых источниках нет — приложение не вводит свой
 * лимит, а пишет каждое применение в историю (Q14 остаётся открытым).
 */
export const BAZAAR_SERVICES: Record<BazaarServiceKey, BazaarServiceRule> = {
  guild: { label: 'Поручение гильдии', cost: { energy: 1, time: 1 }, gain: { money: 2 } },
  cartographer: { label: 'Совет картографа', cost: { money: 1 }, gain: { knowledge: 1 } },
  steward: { label: 'Помощь распорядителя', cost: { money: 2 }, gain: { time: 1 } },
};

/** Закрытый артефакт на Базаре: покупка вслепую. */
export const BAZAAR_ARTIFACT_PRICE = 5;

/** Радиус Фонаря следопыта: только неразыгранные встречи вокруг позиции. */
export const LANTERN_RADIUS = 5;

/** Склянка алхимика: D8 определяет землю для дополнительного масла (каталог 12). */
export const BOTTLE_LANDS: Record<number, string> = {
  1: 'forest',
  2: 'bridge',
  3: 'bay',
  4: 'fruit',
  5: 'village',
  6: 'flower',
  7: 'bazaar',
};

/** При результате 8 Склянка требует переброса D8. */
export const BOTTLE_REROLL_VALUE = 8;

/** Грамота странствующего торговца: один обмен в свою очередь, вне Базара. */
export type CharterExchange = 'money-time' | 'money-knowledge' | 'energy-money';

export const CHARTER_EXCHANGES: Record<
  CharterExchange,
  { give: ResourceDelta; receive: ResourceDelta; label: string }
> = {
  'money-time': { give: { money: 2 }, receive: { time: 1 }, label: '2 Деньги → 1 Время' },
  'money-knowledge': { give: { money: 1 }, receive: { knowledge: 1 }, label: '1 Деньги → 1 Знание' },
  'energy-money': { give: { energy: 1 }, receive: { money: 1 }, label: '1 Энергия → 1 Деньги' },
};

/** Печать гильдии: скидка на одну платную услугу или предмет. */
export const SEAL_DISCOUNT = 2;

/** Кошель с тайным карманом: сколько Денег можно сохранить при вынужденной потере. */
export const PURSE_PROTECTION = 4;

export function resolveRoadChoice(locationCode: string, value: number) {
  const rules = ROAD_CHOICES[locationCode];
  if (!rules) return undefined;
  return rules.find((r) => value >= r.from && value <= r.to);
}
