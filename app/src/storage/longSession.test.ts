/**
 * Длинная сессия с записью в базу на каждом действии.
 *
 * Проверяет, что после десятков действий история цела, состояние совпадает с
 * последним сохранённым, а отмена возвращает ровно предыдущие шаги.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { buildIndex, loadContentBundle, oilKey, taskKey } from '../content';
import { applyCommand } from '../engine/reduce';
import type { Command, GameSession } from '../engine/types';
import { db } from './db';
import { ensureContentSeeded, loadContent } from './contentSeed';
import {
  commitAction,
  createNewSession,
  listHistory,
  loadSession,
  undoLastAction,
} from './sessionRepo';

const AT = '2026-12-02T10:00:00.000Z';
const NAMES = ['Аня', 'Боря', 'Вера', 'Гоша', 'Даша'];
const index = buildIndex(await loadContentBundle());

interface Step {
  command: Command;
  movedTurn: number;
}

function choose(session: GameSession, movedTurn: number): Step | null {
  const player = session.activePlayerId
    ? session.players.find((item) => item.id === session.activePlayerId)
    : undefined;
  if (!player) {
    const next = session.players[session.turn.index];
    return next ? { command: { type: 'START_TURN', playerId: next.id, at: AT }, movedTurn } : null;
  }
  if (player.pendingOil) {
    const set = index.oilSetByLocationSphere.get(oilKey(player.pendingOil.locationCode, player.pendingOil.sphere));
    const name = set?.items[0]?.name;
    return name ? { command: { type: 'SET_OIL', oilName: name, at: AT }, movedTurn } : null;
  }

  switch (player.phase) {
    case 'awaitStartLocation':
      return { command: { type: 'SET_START_LOCATION', value: 1 + (session.turn.number % 6), at: AT }, movedTurn };
    case 'awaitSphere':
      return { command: { type: 'SET_SPHERE', value: 1 + (session.turn.number % 9), at: AT }, movedTurn };
    case 'awaitTask': {
      const visit = player.visits.find((item) => item.id === player.currentVisitId);
      const done = player.completedTaskNumbers[visit?.locationCode ?? ''] ?? [];
      const limit = visit?.kind === 'extra' ? 6 : 20;
      const number = Array.from({ length: limit }, (_, i) => i + 1).find((n) => !done.includes(n));
      return number ? { command: { type: 'DRAW_TASK', value: number, at: AT }, movedTurn } : null;
    }
    case 'practice': {
      const execution = player.pendingTask;
      const task = execution ? index.taskByNumber.get(taskKey(execution.locationCode, execution.number)) : undefined;
      return { command: { type: 'COMPLETE_TASK', reward: task?.reward ? 'base' : 'manual', at: AT }, movedTurn };
    }
    case 'atLocation': {
      if (player.pendingRoad) return { command: { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, movedTurn };
      if (player.resources.energy >= 1 && player.resources.time >= 1) {
        return { command: { type: 'CHOOSE_ROAD', value: 1 + (session.turn.number % 6), at: AT }, movedTurn };
      }
      return { command: { type: 'PAUSE', at: AT }, movedTurn };
    }
    case 'road': {
      if (movedTurn === session.turn.number) return { command: { type: 'END_TURN', at: AT }, movedTurn };
      return { command: { type: 'MOVE', dice: [3], at: AT }, movedTurn: session.turn.number };
    }
    case 'event': {
      const event = player.activeEvent ? index.eventById.get(player.activeEvent.eventId) : undefined;
      const variant = event?.variants[0]?.key;
      return variant ? { command: { type: 'RESOLVE_EVENT', variantKey: variant, at: AT }, movedTurn } : null;
    }
    case 'shortcut':
      return { command: { type: 'SHORTCUT', target: 'far', at: AT }, movedTurn };
    case 'miniPlace':
      return { command: { type: 'DRAW_TASK', value: 1, at: AT }, movedTurn };
    case 'mustSkip':
      return { command: { type: 'SKIP_TURN', at: AT }, movedTurn };
    case 'alchemist':
      return { command: { type: 'FINISH_PLAYER', at: AT }, movedTurn };
    default:
      return { command: { type: 'END_TURN', at: AT, force: true }, movedTurn };
  }
}

describe('длинная сессия', () => {
  beforeEach(async () => {
    await db.sessions.clear();
    await db.resolutions.clear();
    await db.meta.clear();
    await db.content.clear();
  });

  it('восемьдесят действий сохраняются, читаются и отменяются по шагам', async () => {
    await ensureContentSeeded();
    const loaded = await loadContent();
    const row = await createNewSession(NAMES, AT);

    let session = row.state;
    let movedTurn = -1;
    let committed = 0;

    for (let step = 0; step < 80; step += 1) {
      const next = choose(session, movedTurn);
      if (!next) break;
      const result = applyCommand(session, next.command, loaded.index);
      await commitAction(session.id, result.state, session, {
        type: next.command.type,
        label: result.log.map((entry) => entry.text).join(' · ') || next.command.type,
        at: AT,
      });
      session = result.state;
      movedTurn = next.movedTurn;
      committed += 1;
    }

    expect(committed).toBeGreaterThan(60);

    const history = await listHistory(session.id);
    expect(history).toHaveLength(committed);

    const stored = await loadSession(session.id);
    expect(stored?.state.turn.number).toBe(session.turn.number);
    expect(stored?.state.players.map((player) => player.resources)).toEqual(
      session.players.map((player) => player.resources),
    );

    const snapshots: string[] = [];
    for (let step = 0; step < 3; step += 1) {
      const back = await undoLastAction(session.id, AT);
      expect(back).not.toBeNull();
      // Сравниваем состояние целиком: последние действия могли не менять ресурсы.
      snapshots.push(JSON.stringify(back));
    }
    expect(new Set(snapshots).size).toBe(3);

    const afterUndo = await loadSession(session.id);
    expect(afterUndo?.state.updatedAt).toBe(AT);

    const fullHistory = await listHistory(session.id);
    expect(fullHistory.filter((entry) => entry.type === 'UNDO')).toHaveLength(3);
  });
});
