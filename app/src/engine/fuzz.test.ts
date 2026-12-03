/**
 * РЎС‚СЂРµСЃСЃ-РїСЂРѕРІРµСЂРєР° РґРІРёР¶РєР° РЅР° РґР»РёРЅРЅРѕР№ СЃР»СѓС‡Р°Р№РЅРѕР№ РїРѕСЃР»РµРґРѕРІР°С‚РµР»СЊРЅРѕСЃС‚Рё РєРѕРјР°РЅРґ.
 *
 * Р“РµРЅРµСЂР°С‚РѕСЂ РґРµС‚РµСЂРјРёРЅРёСЂРѕРІР°РЅРЅС‹Р№ (С„РёРєСЃРёСЂРѕРІР°РЅРЅРѕРµ Р·РµСЂРЅРѕ), РїРѕСЌС‚РѕРјСѓ РїР°РґРµРЅРёРµ
 * РІРѕСЃРїСЂРѕРёР·РІРѕРґРёРјРѕ. Р Р°Р·СЂРµС€РµРЅС‹ С‚РѕР»СЊРєРѕ РїСЂРµРґСЃРєР°Р·СѓРµРјС‹Рµ РѕС‚РєР°Р·С‹ `EngineError`;
 * Р»СЋР±РѕРµ РґСЂСѓРіРѕРµ РёСЃРєР»СЋС‡РµРЅРёРµ вЂ” РґРµС„РµРєС‚. РџРѕСЃР»Рµ РєР°Р¶РґРѕРіРѕ С€Р°РіР° РїСЂРѕРІРµСЂСЏСЋС‚СЃСЏ РёРЅРІР°СЂРёР°РЅС‚С‹.
 */

import { describe, expect, it } from 'vitest';
import { buildIndex, loadContentBundle, oilKey } from '../content';
import { createSession } from './create';
import { applyCommand } from './reduce';
import { RESOURCE_KEYS } from './resources';
import { EngineError, type Command, type GameSession } from './types';

const index = buildIndex(await loadContentBundle());
const AT = '2026-12-02T10:00:00.000Z';

function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, items: T[]): T {
  return items[Math.floor(rng() * items.length)]!;
}

function die(rng: () => number, sides = 6): number {
  return 1 + Math.floor(rng() * sides);
}

function has(player: { artifacts: { artifactId: string }[] }, id: string): boolean {
  return player.artifacts.some((item) => item.artifactId === id);
}

function randomCommand(session: GameSession, rng: () => number): Command {
  const player = session.activePlayerId
    ? session.players.find((item) => item.id === session.activePlayerId)
    : undefined;

  if (!player) {
    const candidates = session.players.filter((item) => !item.finished);
    return { type: 'START_TURN', playerId: pick(rng, candidates.length > 0 ? candidates : session.players).id, at: AT };
  }

  if (player.pendingOil) {
    const set = index.oilSetByLocationSphere.get(
      oilKey(player.pendingOil.locationCode, player.pendingOil.sphere),
    );
    if (set) return { type: 'SET_OIL', oilName: pick(rng, set.items).name, at: AT };
  }

  switch (player.phase) {
    case 'awaitStartLocation':
      return { type: 'SET_START_LOCATION', value: die(rng), at: AT };

    case 'awaitSphere':
      return { type: 'SET_SPHERE', value: die(rng, 9), at: AT };

    case 'awaitTask': {
      const visit = player.visits.find((item) => item.id === player.currentVisitId);
      return {
        type: 'DRAW_TASK',
        value: die(rng, visit?.kind === 'extra' ? 6 : 20),
        at: AT,
      };
    }

    case 'practice':
      if (
        (player.actionsLeft ?? 1) < 1 &&
        player.pendingTask?.receivedTurn === session.turn.number &&
        player.visits.find((visit) => visit.id === player.currentVisitId)?.kind !== 'extra'
      ) {
        return { type: 'END_TURN', at: AT };
      }
      return { type: 'COMPLETE_TASK', reward: pick(rng, ['base', 'manual'] as const), at: AT };

    case 'atLocation': {
      const options: Command[] = [];
      if (player.pendingRoad) {
        options.push({ type: 'PAY_TRAVEL', transport: pick(rng, ['walk', 'donkey', 'cart'] as const), at: AT });
      } else {
        options.push({ type: 'CHOOSE_ROAD', value: die(rng), at: AT });
        options.push({ type: 'PAUSE', at: AT });
        if (player.locationCode !== 'bazaar') options.push({ type: 'SIDE_JOB', at: AT });
        if (player.locationCode === 'bazaar') {
          options.push({
            type: 'BAZAAR_SERVICE',
            service: pick(rng, ['guild', 'cartographer', 'steward'] as const),
            at: AT,
          });
          options.push({ type: 'BUY_ARTIFACT', artifactId: pick(rng, [...index.artifactById.keys()]), at: AT });
        }
        if (has(player, 'ARTIFACT-07') && player.charterUsedTurn !== session.turn.number) {
          options.push({
            type: 'CHARTER_EXCHANGE',
            exchange: pick(rng, ['money-time', 'money-knowledge', 'energy-money'] as const),
            at: AT,
          });
        }
        if (has(player, 'ARTIFACT-06')) {
          options.push({ type: 'ARROW_USE', targetRoadCode: 'Р”1', increasing: rng() > 0.5, acknowledgeQ10: true, at: AT });
        }
      }
      options.push({ type: 'END_TURN', at: AT });
      return pick(rng, options);
    }

    case 'road': {
      const traversal = player.traversal;
      if (!traversal) return { type: 'END_TURN', at: AT };
      const options: Command[] = [];
      const count = traversal.transport === 'cart' ? 2 : 1;
      options.push({ type: 'MOVE', dice: Array.from({ length: count }, () => die(rng)), at: AT });
      if (has(player, 'ARTIFACT-02') && !traversal.compassUsed) {
        options.push({ type: 'MOVE', dice: [die(rng)], compassAdjustment: pick(rng, [2, -2] as const), at: AT });
      }
      if (has(player, 'ARTIFACT-10') && traversal.transport === 'walk') {
        options.push({ type: 'MOVE', dice: [die(rng)], bone: true, at: AT });
      }
      if (has(player, 'ARTIFACT-09')) {
        const nearby = index.eventById.size > 0 ? pick(rng, [...index.eventById.keys()]) : undefined;
        if (nearby) options.push({ type: 'LANTERN_OPEN', eventId: nearby, at: AT });
      }
      options.push({ type: 'USE_HINT', deck: 'values', at: AT });
      options.push({ type: 'END_TURN', at: AT });
      return pick(rng, options);
    }

    case 'event': {
      const event = player.activeEvent ? index.eventById.get(player.activeEvent.eventId) : undefined;
      const variant = event?.variants[0]?.key ?? 'v1';
      return {
        type: 'RESOLVE_EVENT',
        variantKey: variant,
        diceValue: die(rng),
        deltas: rng() > 0.5 ? { money: -die(rng, 5) } : undefined,
        at: AT,
      };
    }

    case 'shortcut':
      return { type: 'SHORTCUT', target: pick(rng, ['far', 'near'] as const), at: AT };

    case 'miniPlace':
      return { type: 'DRAW_TASK', value: die(rng), at: AT };

    case 'mustSkip':
      return { type: 'SKIP_TURN', at: AT };

    case 'alchemist':
      return { type: 'FINISH_PLAYER', at: AT };

    default:
      return { type: 'END_TURN', at: AT, force: true };
  }
}

function checkInvariants(session: GameSession, step: number): void {
  for (const player of session.players) {
    for (const key of RESOURCE_KEYS) {
      const value = player.resources[key];
      expect(Number.isFinite(value), `${player.name}.${key} С€Р°Рі ${step}`).toBe(true);
      expect(value, `${player.name}.${key} С€Р°Рі ${step}`).toBeGreaterThanOrEqual(0);
    }
    expect(player.visits.filter((visit) => visit.countsAsMain && visit.completed).length).toBeLessThanOrEqual(3);
    expect(player.oils.filter((oil) => oil.reason === 'main').length).toBeLessThanOrEqual(3);
  }
  expect(session.players).toHaveLength(5);
}

describe('СЃР»СѓС‡Р°Р№РЅС‹Рµ РїРѕСЃР»РµРґРѕРІР°С‚РµР»СЊРЅРѕСЃС‚Рё РєРѕРјР°РЅРґ', () => {
  it('РґРІРёР¶РѕРє РЅРµ РїР°РґР°РµС‚ РЅРµРїСЂРµРґСЃРєР°Р·СѓРµРјРѕ Рё РЅРµ РїРѕСЂС‚РёС‚ СЃРѕСЃС‚РѕСЏРЅРёРµ', () => {
    for (const seed of [1, 7, 2026, 99991]) {
      const rng = mulberry32(seed);
      let session = createSession({
        id: `fuzz-${seed}`,
        playerNames: ['РђРЅСЏ', 'Р‘РѕСЂСЏ', 'Р’РµСЂР°', 'Р“РѕС€Р°', 'Р”Р°С€Р°'],
        at: AT,
        contentVersion: 'test',
        artifacts: [...index.artifactById.values()],
      });

      let accepted = 0;
      for (let step = 0; step < 220; step += 1) {
        const command = randomCommand(session, rng);
        try {
          const result = applyCommand(session, command, index);
          session = result.state;
          accepted += 1;
          checkInvariants(session, step);
          expect(() => structuredClone(session)).not.toThrow();
        } catch (error) {
          expect(error, `С€Р°Рі ${step}, ${JSON.stringify(command)}`).toBeInstanceOf(EngineError);
        }
      }

      // РџРѕСЃР»РµРґРѕРІР°С‚РµР»СЊРЅРѕСЃС‚СЊ РґРµР№СЃС‚РІРёС‚РµР»СЊРЅРѕ РґРѕС…РѕРґРёС‚ РґРѕ РёРіСЂРѕРІС‹С… РґРµР№СЃС‚РІРёР№.
      // Случайные команды часто упираются в законные запреты (нет ресурсов, сход не
      // завершён, обмен на Базаре до карточки). Порог проверяет, что партия всё же идёт.
      expect(accepted, `seed ${seed}: принято ${accepted}`).toBeGreaterThan(60);
      expect(session.dice.length).toBeGreaterThanOrEqual(10);
    }
  });
});
      




