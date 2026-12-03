import { describe, expect, it } from 'vitest';
import { createSession } from './create';
import { CURRENT_SCHEMA_VERSION, migrateSession } from './migrate';

const AT = '2026-12-02T10:00:00.000Z';

function session() {
  return createSession({
    id: 's1',
    playerNames: ['Аня', 'Боря', 'Вера', 'Гоша', 'Даша'],
    at: AT,
    contentVersion: 'test',
    artifacts: [],
  });
}

describe('миграция структуры партии', () => {
  it('поднимает версию и сохраняет игровые значения', () => {
    const state = session();
    state.players[0]!.resources.energy = 4;
    state.players[0]!.resources.money = 3;
    state.turn.number = 7;

    const migrated = migrateSession({ ...state, schemaVersion: 1 });
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.players).toHaveLength(5);
    expect(migrated.players[0]?.name).toBe('Аня');
    expect(migrated.players[0]?.resources.energy).toBe(4);
    expect(migrated.players[0]?.resources.money).toBe(3);
    expect(migrated.turn.number).toBe(7);
  });

  it('дополняет поля, которых не было в старой сборке', () => {
    const state = session();
    const legacy = structuredClone(state) as unknown as Record<string, unknown>;
    const players = (legacy.players as Record<string, unknown>[]).map((player) => {
      delete player.actionsLeft;
      delete player.newCardsThisTurn;
      delete player.finishedEarly;
      delete player.charterUsedTurn;
      return player;
    });
    legacy.players = players;
    delete legacy.dice;
    delete legacy.settings;
    legacy.contentVersion = undefined;

    const migrated = migrateSession(legacy);
    expect(migrated.dice).toEqual([]);
    expect(migrated.settings).toEqual({ showDraft: false });
    expect(migrated.contentVersion).toBe('');
    for (const player of migrated.players) {
      expect(player.actionsLeft).toBe(1);
      expect(player.newCardsThisTurn).toBe(0);
      expect(player.finishedEarly).toBe(false);
      expect(player.visits).toEqual([]);
      expect(player.artifacts).toEqual([]);
      expect(player.oils).toEqual([]);
    }
  });

  it('чинит отрицательные и нечисловые ресурсы', () => {
    const state = session();
    const raw = structuredClone(state) as unknown as Record<string, unknown>;
    const players = raw.players as Record<string, unknown>[];
    players[0]!.resources = { energy: -5, money: 'много', time: 2.7, knowledge: null };
    players[0]!.phase = 'несуществующая';

    const migrated = migrateSession(raw);
    expect(migrated.players[0]?.resources).toMatchObject({
      energy: 0,
      money: 0,
      time: 2,
      knowledge: 0,
      connections: 0,
    });
    expect(migrated.players[0]?.phase).toBe('idle');
  });

  it('сохраняет журнал встреч и отложенное масло при импорте', () => {
    const migrated = migrateSession({
      players: [
        {
          name: 'Аня',
          phase: 'oil',
          oilDue: { locationCode: 'forest', sphere: 3, visitId: 'v-1' },
          phaseAfterOil: 'road',
          eventLog: [{ eventId: 'EVENT-D1-3', title: 'Волки у опушки', choice: 'Отвлечь', at: '2026-12-01T10:00:00.000Z' }],
        },
      ],
    });
    const player = migrated.players[0]!;
    expect(player.phase).toBe('oil');
    expect(player.oilDue).toEqual({ locationCode: 'forest', sphere: 3, visitId: 'v-1' });
    expect(player.phaseAfterOil).toBe('road');
    expect(player.eventLog?.[0]?.title).toBe('Волки у опушки');
  });

  it('создаёт минимальную структуру из огрызка данных', () => {
    const migrated = migrateSession({ players: [{ name: 'Один' }] });
    expect(migrated.players).toHaveLength(1);
    expect(migrated.players[0]?.id).toBe('p1');
    expect(migrated.players[0]?.resources.energy).toBe(0);
    expect(migrated.status).toBe('playing');
  });

  it('отклоняет повреждённые данные', () => {
    expect(() => migrateSession(null)).toThrowError(/повреждены/);
    expect(() => migrateSession({})).toThrowError(/нет путников/);
    expect(() => migrateSession({ players: [] })).toThrowError(/нет путников/);
  });
});
