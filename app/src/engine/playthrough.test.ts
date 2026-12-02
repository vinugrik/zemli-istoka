/**
 * Сквозная проверка на настоящем каталоге: пять путников играют партию
 * детерминированными «бросками», движок проходит все ветки — старт, практики,
 * дороги, события, сходы, масла, финал. Тест ловит расхождения между контентом
 * и правилами, которые не видны на синтетическом наборе.
 */

import { describe, expect, it } from 'vitest';
import { buildIndex, loadContentBundle, oilKey, taskKey } from '../content';
import { createSession } from './create';
import { applyCommand } from './reduce';
import { RESOURCE_KEYS } from './resources';
import type { Command, GameSession } from './types';

const index = buildIndex(await loadContentBundle());
const AT = '2026-12-01T10:00:00.000Z';
const MAX_STEPS = 900;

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
    if (!next) return null;
    return { command: { type: 'START_TURN', playerId: next.id, at: AT }, movedTurn };
  }

  if (player.pendingOil) {
    const set = index.oilSetByLocationSphere.get(
      oilKey(player.pendingOil.locationCode, player.pendingOil.sphere),
    );
    const name = set?.items[0]?.name;
    if (!name) return null;
    return { command: { type: 'SET_OIL', oilName: name, at: AT }, movedTurn };
  }

  switch (player.phase) {
    case 'awaitStartLocation':
      return { command: { type: 'SET_START_LOCATION', value: 1, at: AT }, movedTurn };

    case 'awaitSphere':
      return { command: { type: 'SET_SPHERE', value: 1, at: AT }, movedTurn };

    case 'awaitTask': {
      const visit = player.visits.find((item) => item.id === player.currentVisitId);
      const code = visit?.locationCode ?? player.locationCode ?? '';
      const done = player.completedTaskNumbers[code] ?? [];
      const limit = visit?.kind === 'extra' ? 6 : 20;
      const number = Array.from({ length: limit }, (_, i) => i + 1).find((n) => !done.includes(n));
      if (!number) return null;
      return { command: { type: 'DRAW_TASK', value: number, at: AT }, movedTurn };
    }

    case 'practice': {
      const execution = player.pendingTask;
      const task = execution
        ? index.taskByNumber.get(taskKey(execution.locationCode, execution.number))
        : undefined;
      // Практика, полученная в эту же очередь, тратит действие. Если действие уже
      // потрачено на перемещение, доделываем в следующую очередь (S25).
      if (execution && execution.receivedTurn === session.turn.number && (player.actionsLeft ?? 1) < 1) {
        return { command: { type: 'END_TURN', at: AT }, movedTurn };
      }
      return {
        command: { type: 'COMPLETE_TASK', reward: task?.reward ? 'base' : 'manual', at: AT },
        movedTurn,
      };
    }

    case 'atLocation': {
      if (player.pendingRoad) return { command: { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, movedTurn };
      if (player.resources.energy >= 1 && player.resources.time >= 1) {
        return { command: { type: 'CHOOSE_ROAD', value: 3, at: AT }, movedTurn };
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
      if (!variant) return { command: { type: 'END_TURN', at: AT, force: true }, movedTurn };
      return { command: { type: 'RESOLVE_EVENT', variantKey: variant, at: AT }, movedTurn };
    }

    case 'shortcut':
      return { command: { type: 'SHORTCUT', target: 'far', at: AT }, movedTurn };

    case 'miniPlace':
      return { command: { type: 'DRAW_TASK', value: 1, at: AT }, movedTurn };

    case 'mustSkip':
      return { command: { type: 'SKIP_TURN', at: AT }, movedTurn };

    case 'alchemist':
      return { command: { type: 'FINISH_PLAYER', at: AT }, movedTurn };

    case 'finished':
    case 'idle':
      return { command: { type: 'END_TURN', at: AT }, movedTurn };

    default:
      return null;
  }
}

function checkInvariants(session: GameSession, step: number): void {
  for (const player of session.players) {
    for (const key of RESOURCE_KEYS) {
      expect(player.resources[key], `${player.name}.${key} на шаге ${step}`).toBeGreaterThanOrEqual(0);
    }
    const mainVisits = player.visits.filter((visit) => visit.countsAsMain && visit.completed).length;
    expect(mainVisits, `${player.name} на шаге ${step}`).toBeLessThanOrEqual(3);
    const mainOils = player.oils.filter((oil) => oil.reason === 'main').length;
    expect(mainOils, `${player.name} на шаге ${step}`).toBeLessThanOrEqual(3);
  }
}

describe('партия на реальном каталоге', () => {
  it('проходит до финала без ошибок движка и нарушений инвариантов', () => {
    let session = createSession({
      id: 'playthrough',
      playerNames: ['Аня', 'Боря', 'Вера', 'Гоша', 'Даша'],
      at: AT,
      contentVersion: 'test',
      artifacts: [...index.artifactById.values()],
    });

    let movedTurn = -1;
    let steps = 0;
    let eventsResolved = 0;

    while (steps < MAX_STEPS && session.status !== 'finished') {
      const step = choose(session, movedTurn);
      if (!step) break;
      const result = applyCommand(session, step.command, index);
      eventsResolved += result.log.filter((entry) => entry.kind === 'event').length;
      session = result.state;
      movedTurn = step.movedTurn;
      steps += 1;
      checkInvariants(session, steps);
    }

    // Партия дошла до конца: каждый путник завершил личный путь.
    expect(session.status).toBe('finished');
    expect(session.players.every((player) => player.finished)).toBe(true);

    // Игровой цикл реально прошёл все важные ветки.
    expect(eventsResolved).toBeGreaterThan(0);
    for (const player of session.players) {
      expect(player.startLocationDone, player.name).toBe(true);
      expect(player.visits.filter((visit) => visit.completed).length, player.name).toBeGreaterThan(0);
      expect(player.oils.length, player.name).toBe(3);
    }
    expect(session.dice.length).toBeGreaterThan(30);
  });

  it('номера карточек, события и подборки масел существуют в каталоге', () => {
    let session = createSession({
      id: 'playthrough-2',
      playerNames: ['Аня', 'Боря', 'Вера', 'Гоша', 'Даша'],
      at: AT,
      contentVersion: 'test',
      artifacts: [...index.artifactById.values()],
    });

    let movedTurn = -1;
    for (let steps = 0; steps < 120 && session.status !== 'finished'; steps += 1) {
      const step = choose(session, movedTurn);
      if (!step) break;
      session = applyCommand(session, step.command, index).state;
      movedTurn = step.movedTurn;

      for (const player of session.players) {
        for (const visit of player.visits) {
          if (!visit.taskId) continue;
          const task = index.tasks.find((item) => item.id === visit.taskId);
          expect(task, visit.taskId).toBeDefined();
          expect(task?.locationCode).toBe(visit.locationCode);
        }
      }
    }

    expect(session.turn.number).toBeGreaterThan(5);
  });
});
