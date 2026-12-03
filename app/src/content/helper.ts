/**
 * Награда помощнику по карточке.
 *
 * В каталоге она описана фразой («Награда помощнику: 1 Связь за участие…»).
 * Разбираем только те формулировки, где числа однозначны; остальные карточки
 * получают `limit: 0` и помощников не начисляют автоматически.
 */

import type { ResourceDelta } from './schema';

export interface HelperRule {
  /** Награда каждому помощнику; пусто — автоматически не начисляется. */
  reward?: ResourceDelta;
  /** Сколько помощников допускает карточка; 0 — награда не предусмотрена. */
  limit: number;
}

const RESOURCE_WORDS: { pattern: RegExp; key: keyof ResourceDelta }[] = [
  { pattern: /связ/i, key: 'connections' },
  { pattern: /знани/i, key: 'knowledge' },
  { pattern: /энерг/i, key: 'energy' },
  { pattern: /деньг|монет/i, key: 'money' },
  { pattern: /врем/i, key: 'time' },
];

export function parseHelperRule(helperText: string | undefined): HelperRule {
  if (!helperText) return { limit: 0 };
  const text = helperText.trim();
  if (/не указана|не назначать/i.test(text)) return { limit: 0 };

  const reward: ResourceDelta = {};
  let found = false;
  const pattern = /(\d+)\s*([а-яё]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const amount = Number(match[1]);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const word = match[2] ?? '';
    const resource = RESOURCE_WORDS.find((entry) => entry.pattern.test(word));
    if (!resource) continue;
    reward[resource.key] = (reward[resource.key] ?? 0) + amount;
    found = true;
  }

  if (!found) return { limit: 0 };

  // «Один помощник», «Один напарник» → 1; «двух», «двум», «два» → 2.
  const limit = /двух|двум|два\s+(помощник|напарник)|не более двух|из двух/i.test(text) ? 2 : 1;
  return { reward, limit };
}
