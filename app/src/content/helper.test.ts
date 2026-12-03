import { describe, expect, it } from 'vitest';
import { parseHelperRule } from './helper';

describe('награда помощнику по тексту карточки', () => {
  it('одна Связь одному помощнику', () => {
    expect(parseHelperRule('Награда помощнику: 1 Связь за выполненное участие. Один помощник.')).toEqual({
      reward: { connections: 1 },
      limit: 1,
    });
  });

  it('Связь и Знание напарнику', () => {
    expect(
      parseHelperRule(
        'Награда напарнику: 1 Связь + 1 Знание за согласованное и выполненное участие. Один напарник.',
      ),
    ).toEqual({ reward: { connections: 1, knowledge: 1 }, limit: 1 });
  });

  it('два помощника по одной Связи каждому', () => {
    expect(parseHelperRule('Помощникам за участие: по 1 Связи каждому из двух помощников.')).toEqual({
      reward: { connections: 1 },
      limit: 2,
    });
  });

  it('карточка без награды помощнику не начисляет автоматически', () => {
    expect(parseHelperRule('отдельная награда не указана; не назначать автоматически')).toEqual({ limit: 0 });
    expect(parseHelperRule(undefined)).toEqual({ limit: 0 });
  });

  it('невыразительная формулировка не превращается в награду', () => {
    expect(parseHelperRule('Помощник помогает по ситуации, детали уточняются за столом.')).toEqual({ limit: 0 });
  });
});
