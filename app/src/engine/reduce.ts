/**
 * Применение команд ведущего.
 *
 * Движок чистый и предсказуемый: время и результаты кубиков приходят в команде,
 * случайных чисел внутри нет. Один и тот же вход даёт одно и то же состояние.
 */

import { oilKey, taskKey, type ContentIndex } from '../content/build';
import type { CellDef, ResourceDelta, RoadDef } from '../content/schema';
import { advance, cellByNumber, farCellNumber, nearCellNumber } from './movement';
import { RESOURCE_KEYS, applyDelta, canAfford, formatDelta, isEmptyDelta, lackingFor } from './resources';
import {
  BAZAAR_ARTIFACT_PRICE,
  BAZAAR_SERVICES,
  BOTTLE_LANDS,
  BOTTLE_REROLL_VALUE,
  CHARTER_EXCHANGES,
  LANTERN_RADIUS,
  MAX_MAIN_VISITS,
  PAUSE_GAIN,
  PURSE_PROTECTION,
  SEAL_DISCOUNT,
  SIDE_JOB,
  START_LOCATIONS,
  TRANSPORT,
  resolveRoadChoice,
} from './tables';
import {
  EngineError,
  type ActiveEventState,
  type Command,
  type CommandResult,
  type GameSession,
  type LogEntry,
  type PlayerState,
  type TraversalState,
  type VisitState,
} from './types';

interface Ctx {
  index: ContentIndex;
  log: LogEntry[];
  at: string;
  session: GameSession;
}

/** Артефакты с однозначно описанным эффектом, которые движок применяет сам. */
const CLOAK_ID = 'ARTIFACT-01';
const COMPASS_ID = 'ARTIFACT-02';
const LANTERN_ID = 'ARTIFACT-09';
const BOTTLE_ID = 'ARTIFACT-14';
const SIGN_ID = 'ARTIFACT-12';
const ARROW_ID = 'ARTIFACT-06';
const BONE_ID = 'ARTIFACT-10';
const CHARTER_ID = 'ARTIFACT-07';
const SEAL_ID = 'ARTIFACT-05';
const PURSE_ID = 'ARTIFACT-11';
const SCROLL_ID = 'ARTIFACT-04';
const MEDALLION_ID = 'ARTIFACT-13';

/** Действия, которые тратят очередь: перемещение, новая практика, пауза, подработка. */
function requireAction(player: PlayerState, label: string): number {
  const left = player.actionsLeft ?? 1;
  if (left < 1) {
    throw new EngineError(
      'WRONG_PHASE',
      `В эту очередь действие уже выполнено. Медальон второго дыхания даёт два действия вместо одного (${label})`,
    );
  }
  return left;
}

/** Разовый предмет после применения возвращается в общий закрытый запас. */
function consumeArtifact(draft: GameSession, player: PlayerState, artifactId: string): void {
  const index = player.artifacts.findIndex((item) => item.artifactId === artifactId);
  if (index < 0) return;
  player.artifacts.splice(index, 1);
  draft.artifactSupply[artifactId] = (draft.artifactSupply[artifactId] ?? 0) + 1;
}

function activePlayer(state: GameSession): PlayerState {
  const player = state.activePlayerId ? state.players.find((p) => p.id === state.activePlayerId) : undefined;
  if (!player) throw new EngineError('WRONG_PHASE', 'Очередь не начата');
  return player;
}

function requirePhase(player: PlayerState, ...phases: PlayerState['phase'][]): void {
  if (!phases.includes(player.phase)) {
    throw new EngineError('WRONG_PHASE', `Сейчас это действие недоступно (состояние: ${player.phase})`);
  }
}

function requireRoad(ctx: Ctx, roadCode: string): RoadDef {
  const road = ctx.index.roadByCode.get(roadCode);
  if (!road) throw new EngineError('NOT_FOUND', `Дорога ${roadCode} не найдена в контенте`);
  return road;
}

function logDice(ctx: Ctx, player: PlayerState, kind: 'D6' | 'D8' | 'D9' | 'D20', value: number, reason: string): void {
  // Фактический результат физического кубика сохраняется в журнале партии,
  // чтобы историю можно было восстановить без переигровки.
  ctx.session.dice.push({ kind, value, reason, at: ctx.at, playerId: player.id });
  ctx.log.push({ kind: 'dice', text: `${player.name}: ${kind} = ${value} — ${reason}`, playerId: player.id });
}

function applyToPlayer(ctx: Ctx, player: PlayerState, delta: ResourceDelta, note: string): void {
  if (isEmptyDelta(delta)) return;
  const { next, applied } = applyDelta(player.resources, delta);
  player.resources = next;
  if (isEmptyDelta(applied)) return;
  ctx.log.push({
    kind: 'resource',
    text: `${player.name}: ${formatDelta(applied)} (${note})`,
    playerId: player.id,
    deltas: applied,
  });
}

function mainVisits(player: PlayerState): VisitState[] {
  return player.visits.filter((visit) => visit.countsAsMain && visit.completed);
}

function nextVisitId(player: PlayerState): string {
  return `v-${player.id}-${player.visits.length + 1}`;
}

/** Выбор масла, положенный после первого перемещения от завершённой земли. */
function startPendingOil(player: PlayerState, departedCode: string): void {
  if (player.pendingOil || player.oilDue) return;
  const visit = [...player.visits]
    .reverse()
    .find(
      (v) =>
        v.completed &&
        v.countsAsMain &&
        v.locationCode === departedCode &&
        v.sphere !== undefined &&
        !player.oils.some((oil) => oil.visitId === v.id),
    );
  if (!visit || visit.sphere === undefined) return;
  // Само масло выбирается в начале следующей своей очереди: при выходе из
  // локации путник ещё не видел подборку и не может решить осознанно.
  player.oilDue = {
    locationCode: departedCode,
    sphere: visit.sphere,
    visitId: visit.id,
  };
}

/** Разрешение конечной клетки: обычная, встреча, сход, тропа. */
function resolveLanding(ctx: Ctx, player: PlayerState, road: RoadDef, cell: CellDef): void {
  switch (cell.kind) {
    case 'ordinary':
      player.phase = 'road';
      ctx.log.push({ kind: 'note', text: `${player.name}: обычная клетка ${road.code}/${cell.number}` });
      return;

    case 'event': {
      const event = cell.eventId ? ctx.index.eventById.get(cell.eventId) : undefined;
      const active: ActiveEventState = {
        eventId: cell.eventId ?? '',
        roadId: road.id,
        cellNumber: cell.number,
        reason: 'landing',
        resolved: false,
      };
      player.activeEvent = active;
      player.phase = 'event';
      ctx.log.push({
        kind: 'event',
        text: `${player.name}: встреча «${event?.title ?? cell.eventId}» на ${road.code}/${cell.number}`,
        playerId: player.id,
      });
      return;
    }

    case 'exit': {
      const locationCode = cell.exitLocationCode;
      if (!locationCode) {
        player.phase = 'road';
        ctx.log.push({ kind: 'note', text: `${player.name}: сход без указанного места — уточните вручную` });
        return;
      }
      const visit: VisitState = {
        id: nextVisitId(player),
        locationCode,
        kind: 'extra',
        completed: false,
        countsAsMain: false,
        createdAt: ctx.at,
      };
      player.visits.push(visit);
      player.currentVisitId = visit.id;
      player.phase = 'miniPlace';
      const exitName = ctx.index.locationByCode.get(locationCode)?.name ?? locationCode;
      ctx.log.push({
        kind: 'visit',
        text: `${player.name}: сход ${road.code}/${cell.number} — ${exitName}`,
        playerId: player.id,
      });
      return;
    }

    case 'shortcut':
      player.phase = 'shortcut';
      ctx.log.push({ kind: 'note', text: `${player.name}: тропа на ${road.code}/${cell.number}`, playerId: player.id });
      return;
  }
}

function findPlayer(state: GameSession, playerId: string): PlayerState {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) throw new EngineError('NOT_FOUND', 'Игрок не найден');
  return player;
}

/** Разница ресурсов до и после шага — для карточки итога встречи. */
function diffResources(before: PlayerState['resources'], after: PlayerState['resources']): ResourceDelta {
  const delta: ResourceDelta = {};
  for (const key of RESOURCE_KEYS) {
    const change = after[key] - before[key];
    if (change !== 0) delta[key] = change;
  }
  return delta;
}

function endTurnInternal(state: GameSession, ctx: Ctx): void {
  const current = state.players[state.turn.index];
  if (current && current.phase !== 'finished') current.phase = 'idle';

  const count = state.players.length;
  let next = state.turn.index;
  let round = state.turn.round;
  for (let step = 1; step <= count; step += 1) {
    const candidate = (state.turn.index + step) % count;
    if (!state.players[candidate]?.finished) {
      if (candidate <= state.turn.index) round += 1;
      next = candidate;
      break;
    }
    if (step === count) {
      state.status = 'finished';
      state.activePlayerId = undefined;
      ctx.log.push({ kind: 'turn', text: 'Все путники завершили личный путь' });
      return;
    }
  }

  state.turn.index = next;
  state.turn.round = round;
  state.activePlayerId = undefined;
  const player = state.players[next];
  ctx.log.push({ kind: 'turn', text: `Очередь переходит: ${player?.name ?? '—'} (круг ${round})` });
}

export function applyCommand(state: GameSession, command: Command, index: ContentIndex): CommandResult {
  const draft = structuredClone(state) as GameSession;
  const ctx: Ctx = { index, log: [], at: command.at, session: draft };

  switch (command.type) {
    case 'AWARD_INTRO': {
      const player = findPlayer(draft, command.playerId);
      if (player.introConnectionAwarded) {
        throw new EngineError('NOTHING_TO_DO', 'Стартовая Связь за знакомство уже начислена — повторно не даётся');
      }
      player.introConnectionAwarded = true;
      applyToPlayer(ctx, player, { connections: 1 }, 'знакомство «Путник без звания»');
      ctx.log.push({ kind: 'note', text: `${player.name}: знакомство пройдено`, playerId: player.id });
      break;
    }

    case 'SET_START_ROLLS': {
      const player = findPlayer(draft, command.playerId);
      if (player.startRolls.energy !== undefined) {
        throw new EngineError('NOTHING_TO_DO', 'Стартовые запасы уже внесены');
      }
      for (const [label, value] of [
        ['Энергия', command.energy],
        ['Деньги', command.money],
        ['Время', command.time],
      ] as const) {
        if (!Number.isInteger(value) || value < 1 || value > 6) {
          throw new EngineError('BAD_VALUE', `Стартовый D6 (${label}) даёт 1…6`);
        }
      }
      logDice(ctx, player, 'D6', command.energy, 'стартовая Энергия');
      logDice(ctx, player, 'D6', command.money, 'стартовые Деньги');
      logDice(ctx, player, 'D6', command.time, 'стартовое Время');

      player.startRolls = { energy: command.energy, money: command.money, time: command.time };
      // Знания начинаются с нуля: стартового броска для них нет.
      player.resources = {
        ...player.resources,
        energy: command.energy,
        money: command.money,
        time: command.time,
        knowledge: 0,
      };
      ctx.log.push({
        kind: 'note',
        text: `${player.name}: стартовые запасы — Энергия ${command.energy}, Деньги ${command.money}, Время ${command.time}`,
        playerId: player.id,
      });
      break;
    }

    case 'START_TURN': {
      if (draft.status === 'finished') throw new EngineError('WRONG_PHASE', 'Партия завершена');
      const player = findPlayer(draft, command.playerId);
      if (player.finished) throw new EngineError('WRONG_PHASE', 'Этот путник уже завершил личный путь');

      for (const p of draft.players) if (p.phase !== 'finished') p.phase = 'idle';

      const index = draft.players.findIndex((p) => p.id === player.id);
      draft.turn.index = index;
      draft.turn.number += 1;
      draft.turn.startedAt = command.at;
      draft.activePlayerId = player.id;
      draft.status = 'playing';
      player.actionsLeft = 1;
      player.newCardsThisTurn = 0;

      if (player.scheduledSkip) {
        player.phase = 'mustSkip';
      } else if (player.deferredTask) {
        delete player.deferredTask;
        player.phase = 'awaitSphere';
      } else if (player.pendingTask && player.pendingTask.state !== 'done') {
        // Незавершённая карточка (в том числе карточка схода) важнее дороги:
        // иначе следующий ход уводил путника дальше с открытым заданием.
        player.phase = 'practice';
      } else if (
        player.currentVisitId &&
        player.visits.some((v) => v.id === player.currentVisitId && !v.completed)
      ) {
        const open = player.visits.find((v) => v.id === player.currentVisitId);
        player.phase = open?.kind === 'extra' ? 'miniPlace' : 'atLocation';
      } else if (player.traversal) {
        player.phase = 'road';
      } else if (mainVisits(player).length >= MAX_MAIN_VISITS && !player.finished) {
        // Третье посещение уже было: финал у Алхимика не теряется при передаче очереди.
        player.phase = 'alchemist';
      } else if (!player.startLocationDone) {
        player.phase = 'awaitStartLocation';
      } else if (player.locationCode) {
        player.phase = 'atLocation';
      } else {
        player.phase = 'idle';
      }

      // Масло за покинутую землю — первым делом в новую очередь, до бросков.
      if (player.oilDue && player.phase !== 'mustSkip') {
        player.phaseAfterOil = player.phase;
        player.pendingOil = { ...player.oilDue, reason: 'main' };
        delete player.oilDue;
        player.phase = 'oil';
      }

      ctx.log.push({ kind: 'turn', text: `Очередь: ${player.name} (круг ${draft.turn.round})` });
      break;
    }

    case 'END_TURN': {
      const player = activePlayer(draft);
      if (player.pendingOil) throw new EngineError('WRONG_PHASE', 'Сначала выберите масло');
      if (player.activeEvent && !player.activeEvent.resolved) {
        throw new EngineError('UNRESOLVED_EVENT', 'Событие не закрыто — сначала разрешите его');
      }
      if (player.pendingTask && player.pendingTask.state !== 'done') {
        const pendingVisit = player.currentVisitId
          ? player.visits.find((v) => v.id === player.currentVisitId)
          : undefined;
        // Основную практику можно доделать в следующую очередь (S25), а сход
        // обязан завершиться на той же клетке: иначе путь продолжается поверх
        // открытого дополнительного задания.
        if (pendingVisit?.kind === 'extra') {
          throw new EngineError('WRONG_PHASE', 'Сначала завершите сход: выберите и выполните карточку дополнительного места');
        }
      }
      const openVisit = player.currentVisitId
        ? player.visits.find((v) => v.id === player.currentVisitId && !v.completed)
        : undefined;
      if (openVisit?.kind === 'extra') {
        throw new EngineError(
          'WRONG_PHASE',
          'Сначала завершите сход: выберите и выполните карточку дополнительного места',
        );
      }
      const blocking: PlayerState['phase'][] = ['awaitSphere', 'awaitTask', 'event', 'shortcut'];
      if (blocking.includes(player.phase) && !command.force) {
        throw new EngineError('WRONG_PHASE', 'Текущий шаг не завершён');
      }
      endTurnInternal(draft, ctx);
      break;
    }

    case 'SET_START_LOCATION': {
      const player = activePlayer(draft);
      requirePhase(player, 'awaitStartLocation');
      if (command.value < 1 || command.value > 6) throw new EngineError('BAD_VALUE', 'D6 даёт 1…6');
      const code = START_LOCATIONS[command.value];
      if (!code) throw new EngineError('BAD_VALUE', 'Неизвестное значение стартового D6');
      logDice(ctx, player, 'D6', command.value, 'стартовая земля');
      player.locationCode = code;
      player.startLocationDone = true;
      player.phase = 'awaitSphere';
      const location = ctx.index.locationByCode.get(code);
      ctx.log.push({ kind: 'note', text: `${player.name}: старт — ${location?.name ?? code}`, playerId: player.id });
      break;
    }

    case 'SET_SPHERE': {
      const player = activePlayer(draft);
      requirePhase(player, 'awaitSphere');
      if (command.value < 1 || command.value > 9) throw new EngineError('BAD_VALUE', 'D9 даёт 1…9');
      if (!player.locationCode) throw new EngineError('WRONG_PHASE', 'Путник не находится в локации');

      if (command.viaKey) {
        const keyIndex = player.artifacts.findIndex((a) => a.artifactId === 'ARTIFACT-08');
        if (keyIndex < 0) throw new EngineError('NOT_FOUND', 'Ключа девяти дверей у путника нет');
        player.artifacts.splice(keyIndex, 1);
        draft.artifactSupply['ARTIFACT-08'] = (draft.artifactSupply['ARTIFACT-08'] ?? 0) + 1;
        ctx.log.push({ kind: 'note', text: `${player.name}: использован Ключ девяти дверей вместо D9`, playerId: player.id });
      } else {
        logDice(ctx, player, 'D9', command.value, 'сфера');
      }

      const visitIndex = player.visits.findIndex((v) => v.id === player.currentVisitId);
      if (visitIndex >= 0) {
        const open = player.visits[visitIndex]!;
        if (open.kind === 'extra' && !open.completed) {
          throw new EngineError('WRONG_PHASE', 'Сначала завершите сход: выберите карточку дополнительного места');
        }
      }
      if (visitIndex < 0 || player.visits[visitIndex]!.completed) {
        const visit: VisitState = {
          id: nextVisitId(player),
          locationCode: player.locationCode,
          kind: 'main',
          sphere: command.value,
          completed: false,
          countsAsMain: true,
          createdAt: command.at,
        };
        player.visits.push(visit);
        player.currentVisitId = visit.id;
        player.newCardsThisTurn = (player.newCardsThisTurn ?? 0) + 1;
      } else {
        const visit = player.visits[visitIndex];
        if (visit) visit.sphere = command.value;
      }
      player.phase = 'awaitTask';
      const sphere = ctx.index.spheres.find((s) => s.number === command.value);
      ctx.log.push({
        kind: 'note',
        text: `${player.name}: сфера ${command.value} — ${sphere?.name ?? ''}`,
        playerId: player.id,
      });
      break;
    }

    case 'DRAW_TASK': {
      const player = activePlayer(draft);
      requirePhase(player, 'awaitTask', 'miniPlace');
      const visit = player.visits.find((v) => v.id === player.currentVisitId);
      if (!visit) throw new EngineError('WRONG_PHASE', 'Посещение не начато');
      const isExtra = visit.kind === 'extra';
      const max = isExtra ? 6 : 20;
      if (command.value < 1 || command.value > max) throw new EngineError('BAD_VALUE', `D${max} даёт 1…${max}`);
      logDice(ctx, player, isExtra ? 'D6' : 'D20', command.value, isExtra ? 'дополнительная карточка' : 'карточка практики');

      const done = player.completedTaskNumbers[visit.locationCode] ?? [];
      if (!isExtra && done.includes(command.value)) {
        throw new EngineError(
          'REROLL_REQUIRED',
          `Карточка ${command.value} уже выполнена этим путником в этой земле — бросьте D20 заново`,
        );
      }

      const task = ctx.index.taskByNumber.get(taskKey(visit.locationCode, command.value));
      if (!task) throw new EngineError('NOT_FOUND', `Карточка ${command.value} не найдена в контенте`);

      visit.taskId = task.id;
      player.pendingTask = {
        id: `t-${player.id}-${draft.turn.number}-${command.value}`,
        taskId: task.id,
        visitId: visit.id,
        locationCode: visit.locationCode,
        number: command.value,
        state: 'received',
        receivedTurn: draft.turn.number,
        helpers: [],
      };
      player.phase = 'practice';
      ctx.log.push({ kind: 'note', text: `${player.name}: карточка ${command.value}. ${task.title}`, playerId: player.id });
      break;
    }

    case 'COMPLETE_TASK': {
      const player = activePlayer(draft);
      requirePhase(player, 'practice');
      const execution = player.pendingTask;
      if (!execution) throw new EngineError('WRONG_PHASE', 'Карточка не выдана');
      const task = ctx.index.taskByNumber.get(taskKey(execution.locationCode, execution.number));
      if (!task) throw new EngineError('NOT_FOUND', 'Карточка не найдена в контенте');

      // Практика, полученная в эту же очередь, тратит действие; доделанная
      // с прошлой очереди — нет (S25). Сход действия не требует вовсе.
      const fresh = execution.receivedTurn === draft.turn.number;
      const visitForAction = player.visits.find((visit) => visit.id === execution.visitId);
      if (fresh && visitForAction?.kind !== 'extra') {
        requireAction(player, 'практика');
      }

      execution.state = 'done';
      execution.rewardKind = command.reward;

      // Помощники: выбираются до выполнения, награду получают сразу после него.
      if (command.helpers && command.helpers.length > 0) {
        const limit = task.helperLimit ?? 0;
        if (limit === 0) {
          throw new EngineError('BAD_VALUE', 'В этой карточке нет награды помощнику');
        }
        const unique = [...new Set(command.helpers)].filter((id) => id !== player.id);
        if (unique.length > limit) {
          throw new EngineError('BAD_VALUE', `Карточка допускает не больше ${limit} помощников`);
        }
        for (const helperId of unique) {
          const helper = findPlayer(draft, helperId);
          execution.helpers.push(helperId);
          if (helper.finished) {
            ctx.log.push({
              kind: 'note',
              text: `${helper.name}: помощник — личный путь уже завершён, награда помощника не начисляется`,
              playerId: helper.id,
            });
            continue;
          }
          const reward = task.helperReward ?? {};
          if (!isEmptyDelta(reward)) {
            applyToPlayer(ctx, helper, reward, `награда помощнику «${task.title}»`);
          }
          ctx.log.push({
            kind: 'reward',
            text: `${helper.name}: награда помощнику за «${task.title}» — ${formatDelta(reward)}`,
            playerId: helper.id,
          });
        }
      }

      if (command.reward === 'base') {
        if (task.reward) applyToPlayer(ctx, player, task.reward, `награда «${task.title}»`);
        else
          ctx.log.push({
            kind: 'note',
            text: `${player.name}: награда по карточке «${task.title}» вносится вручную — текст в карточке`,
            playerId: player.id,
          });
      } else if (command.reward === 'artifact') {
        const artifactId = command.artifactId;
        if (!artifactId) throw new EngineError('BAD_VALUE', 'Не указан артефакт');
        const supply = draft.artifactSupply[artifactId] ?? 0;
        if (supply <= 0 && !command.verbal) {
          throw new EngineError(
            'NOT_FOUND',
            'В общем запасе не осталось такого артефакта. Если физической карточки нет — разрешите словесную выдачу',
          );
        }
        if (supply > 0) draft.artifactSupply[artifactId] = supply - 1;
        player.artifacts.push({ id: `a-${player.id}-${player.artifacts.length + 1}`, artifactId, oneShot: false, active: true });
        player.lastArtifact = { artifactId, source: 'карточка', at: command.at };
        ctx.log.push({
          kind: 'reward',
          text: `${player.name}: артефакт ${ctx.index.artifactById.get(artifactId)?.name ?? artifactId}${
            supply <= 0 ? ' (словесная выдача, карточки в запасе нет)' : ''
          }`,
          playerId: player.id,
        });
      } else if (command.reward === 'alternative') {
        ctx.log.push({
          kind: 'note',
          text: `${player.name}: выбрана альтернатива карточки — примените её вручную по тексту`,
          playerId: player.id,
        });
      } else {
        ctx.log.push({ kind: 'note', text: `${player.name}: награда внесена вручную`, playerId: player.id });
      }

      const visit = player.visits.find((v) => v.id === execution.visitId);
      if (visit) visit.completed = true;

      // Сход — вынужденная остановка по пути: действие уже потрачено на
      // перемещение, отдельного действия на карточку схода нет.
      if (fresh && visit?.kind !== 'extra') player.actionsLeft = (player.actionsLeft ?? 1) - 1;

      if (visit?.kind === 'main') {
        const numbers = player.completedTaskNumbers[execution.locationCode] ?? [];
        if (!numbers.includes(execution.number)) numbers.push(execution.number);
        player.completedTaskNumbers[execution.locationCode] = numbers;

        const count = mainVisits(player).length;
        delete player.pendingTask;
        delete player.currentVisitId;

        if (count >= MAX_MAIN_VISITS) {
          if (visit.sphere !== undefined) {
            player.pendingOil = {
              locationCode: visit.locationCode,
              sphere: visit.sphere,
              reason: 'main',
              visitId: visit.id,
            };
          }
          player.phase = 'alchemist';
          ctx.log.push({
            kind: 'visit',
            text: `${player.name}: третье основное посещение завершено — финал у Алхимика`,
            playerId: player.id,
          });
        } else {
          player.phase = (player.actionsLeft ?? 1) <= 0 ? 'idle' : 'atLocation';
          ctx.log.push({
            kind: 'visit',
            text: `${player.name}: посещение зачтено (${count} из ${MAX_MAIN_VISITS})`,
            playerId: player.id,
          });
        }
      } else {
        delete player.pendingTask;
        delete player.currentVisitId;
        player.phase = 'road';
        const extraName = ctx.index.locationByCode.get(visit?.locationCode ?? '')?.name ?? visit?.locationCode ?? '';
        ctx.log.push({
          kind: 'visit',
          text: `${player.name}: ${extraName} — дополнительное место завершено, возврат на клетку`,
          playerId: player.id,
        });
      }
      break;
    }

    case 'SET_OIL': {
      const player = activePlayer(draft);
      const pending = player.pendingOil;
      if (!pending) throw new EngineError('WRONG_PHASE', 'Сейчас выбор масла не требуется');
      const set = ctx.index.oilSetByLocationSphere.get(oilKey(pending.locationCode, pending.sphere));
      if (!set) throw new EngineError('NOT_FOUND', 'Подборка масел не найдена');
      if (!set.items.some((item) => item.name === command.oilName)) {
        throw new EngineError('BAD_VALUE', 'Такого масла нет в этой подборке');
      }
      player.oils.push({
        id: `o-${player.id}-${player.oils.length + 1}`,
        locationCode: pending.locationCode,
        sphere: pending.sphere,
        oilName: command.oilName,
        reason: pending.reason,
        visitId: pending.visitId,
        at: command.at,
      });
      delete player.pendingOil;
      // Фазу меняем только для отложенного масла: масло третьего посещения
      // выдаётся уже на финале у Алхимика, и его нельзя сбить на «в локации».
      if (player.phaseAfterOil) {
        player.phase = player.phaseAfterOil;
        delete player.phaseAfterOil;
      }
      ctx.log.push({ kind: 'oil', text: `${player.name}: масло «${command.oilName}»`, playerId: player.id });
      break;
    }

    case 'CHOOSE_ROAD': {
      const player = activePlayer(draft);
      requirePhase(player, 'atLocation');
      if ((player.actionsLeft ?? 1) < 1) {
        throw new EngineError('WRONG_PHASE', 'Действие в эту очередь уже выполнено — передайте очередь');
      }
      if (player.pendingOil) throw new EngineError('WRONG_PHASE', 'Сначала выберите масло');
      if (!player.locationCode) throw new EngineError('WRONG_PHASE', 'Путник не находится в локации');
      if (command.value < 1 || command.value > 6) throw new EngineError('BAD_VALUE', 'D6 даёт 1…6');

      const rule = resolveRoadChoice(player.locationCode, command.value);
      if (!rule) throw new EngineError('NO_ROAD', 'Для этой земли нет таблицы дорог');
      const road = ctx.index.roadByCode.get(rule.roadCode);
      if (!road) throw new EngineError('NOT_FOUND', `Дорога ${rule.roadCode} не найдена в контенте`);

      const increasing = road.fromCode === player.locationCode;
      logDice(ctx, player, 'D6', command.value, 'выбор дороги');
      player.pendingRoad = {
        roadId: road.id,
        roadCode: road.code,
        fromCode: player.locationCode,
        toCode: rule.toCode,
        increasing,
        cellCount: road.cellCount,
        choiceValue: command.value,
      };
      const from = ctx.index.locationByCode.get(player.locationCode);
      const to = ctx.index.locationByCode.get(rule.toCode);
      ctx.log.push({
        kind: 'note',
        text: `${player.name}: дорога ${road.code} — ${from?.name ?? player.locationCode} → ${to?.name ?? rule.toCode}`,
        playerId: player.id,
      });
      break;
    }

    case 'PAY_TRAVEL': {
      const player = activePlayer(draft);
      requirePhase(player, 'atLocation', 'road');
      const pending = player.pendingRoad;
      if (player.traversal) throw new EngineError('WRONG_PHASE', 'Переход уже оплачен');
      if (!pending) throw new EngineError('WRONG_PHASE', 'Дорога не выбрана');
      const rule = TRANSPORT[command.transport];
      const hasCloak = player.artifacts.some((item) => item.artifactId === CLOAK_ID);
      if (command.cloak && !hasCloak) throw new EngineError('NOT_FOUND', 'Походного плаща у путника нет');

      // Плащ убирает только обычную Энергию за переход, Время и Деньги остаются.
      const cost: ResourceDelta = { ...rule.cost };
      if (command.cloak) delete cost.energy;

      if (!canAfford(player.resources, cost)) {
        const lack = lackingFor(player.resources, cost);
        throw new EngineError('NO_RESOURCES', `Не хватает для полной оплаты: ${formatDelta(lack)}`);
      }
      applyToPlayer(ctx, player, flip(cost), `оплата перехода — ${rule.label.toLowerCase()}`);
      if (command.cloak) {
        ctx.log.push({ kind: 'note', text: `${player.name}: Плащ убрал плату Энергией`, playerId: player.id });
      }

      const traversal: TraversalState = {
        id: `tr-${player.id}-${draft.turn.number}`,
        roadId: pending.roadId,
        roadCode: pending.roadCode,
        fromCode: pending.fromCode,
        toCode: pending.toCode,
        increasing: pending.increasing,
        cellCount: pending.cellCount,
        transport: command.transport,
        paid: true,
        offset: 0,
        firstMoveDone: false,
        hintUsed: false,
        compassUsed: false,
        cloakUsed: false,
        movementDice: [],
      };
      player.traversal = traversal;
      delete player.pendingRoad;
      player.phase = 'road';
      ctx.log.push({
        kind: 'note',
        text: `${player.name}: ${rule.label.toLowerCase()}, дорога ${pending.roadCode} к ${pending.toCode}`,
        playerId: player.id,
      });
      break;
    }

    case 'MOVE': {
      const player = activePlayer(draft);
      requirePhase(player, 'road');
      const traversal = player.traversal;
      if (!traversal) throw new EngineError('WRONG_PHASE', 'Дорога не начата');
      if (!traversal.paid) throw new EngineError('WRONG_PHASE', 'Сначала оплатите переход');
      const rule = TRANSPORT[traversal.transport];
      if (command.dice.length !== rule.diceCount) {
        throw new EngineError('BAD_VALUE', `Для «${rule.label}» нужно кубиков: ${rule.diceCount}`);
      }
      for (const die of command.dice) {
        if (!Number.isInteger(die) || die < 1 || die > 6) throw new EngineError('BAD_VALUE', 'Кубик D6 даёт 1…6');
      }
      const road = requireRoad(ctx, traversal.roadCode);
      const adjustment = command.compassAdjustment ?? 0;
      const bone = command.bone === true;
      if (bone) {
        // Кость заменяет один обычный бросок D6 названным числом и не
        // сочетается ни с ускорением перевозки, ни с Компасом.
        if (!player.artifacts.some((item) => item.artifactId === BONE_ID)) {
          throw new EngineError('NOT_FOUND', 'Кости предсказателя у путника нет');
        }
        if (traversal.transport !== 'walk') {
          throw new EngineError('WRONG_PHASE', 'Кость не сочетается с ускорением перевозки');
        }
        if (adjustment !== 0) {
          throw new EngineError('WRONG_PHASE', 'Кость не сочетается с эффектом Компаса');
        }
        if (command.dice.length !== 1) {
          throw new EngineError('BAD_VALUE', 'Кость: назовите одно число от 1 до 6');
        }
      }
      if (adjustment !== 0) {
        if (!player.artifacts.some((item) => item.artifactId === COMPASS_ID)) {
          throw new EngineError('NOT_FOUND', 'Дорожного компаса у путника нет');
        }
        if (traversal.compassUsed) {
          throw new EngineError('NOTHING_TO_DO', 'Компас уже применён на этой дороге');
        }
      }
      const base = command.dice.reduce((sum, die) => sum + die, 0);
      const rolled = bone ? base : base + rule.bonus;
      const steps = rolled + adjustment;
      if (steps < 1) {
        throw new EngineError('BAD_VALUE', 'Компас не может уменьшить движение ниже одной клетки');
      }
      const actionsLeft = requireAction(player, 'перемещение');
      player.actionsLeft = actionsLeft - 1;
      if (bone) {
        ctx.log.push({
          kind: 'note',
          text: `${player.name}: Кость предсказателя — названо ${base}, ровно ${base} шагов`,
          playerId: player.id,
        });
        consumeArtifact(draft, player, BONE_ID);
      }
      if (adjustment !== 0) {
        traversal.compassUsed = true;
        ctx.log.push({
          kind: 'note',
          text: `${player.name}: Компас ${adjustment > 0 ? '+' : '−'}2 шага`,
          playerId: player.id,
        });
      }
      const firstMove = !traversal.firstMoveDone;
      traversal.firstMoveDone = true;
      traversal.movementDice.push(...command.dice);

      const rollsText = command.dice.join(' + ');
      const bonusText = rule.bonus ? ` + ${rule.bonus}` : '';
      ctx.log.push({
        kind: 'move',
        text: `${player.name}: ${rollsText}${bonusText} = ${steps} шагов по ${road.code}`,
        playerId: player.id,
      });

      if (firstMove) startPendingOil(player, traversal.fromCode);

      const result = advance(road, traversal, steps);

      if (result.arrived) {
        const arrivedLocation = traversal.toCode;
        const arrivedName = ctx.index.locationByCode.get(arrivedLocation)?.name ?? arrivedLocation;
        player.locationCode = arrivedLocation;
        delete player.traversal;
        if (firstMove) {
          player.deferredTask = { locationCode: arrivedLocation };
          player.phase = 'atLocation';
          ctx.log.push({
            kind: 'note',
            text: `${player.name}: вход в локацию ${arrivedName} первым перемещением — сфера и карточка в следующую свою очередь`,
            playerId: player.id,
          });
        } else if ((player.newCardsThisTurn ?? 0) >= 1) {
          // Q06: за одну очередь — не больше одной новой карточки.
          player.deferredTask = { locationCode: arrivedLocation };
          player.phase = 'atLocation';
          ctx.log.push({
            kind: 'note',
            text: `${player.name}: второе прибытие за очередь — ${arrivedName}, новая сфера и карточка в следующую свою очередь`,
            playerId: player.id,
          });
        } else {
          player.phase = 'awaitSphere';
          ctx.log.push({
            kind: 'note',
            text: `${player.name}: вход в локацию ${arrivedName} (сгорело шагов: ${result.extraSteps})`,
            playerId: player.id,
          });
        }
        break;
      }

      traversal.offset = result.offset;
      if (!result.cell) {
        player.phase = 'road';
        ctx.log.push({ kind: 'note', text: `${player.name}: остановка ${road.code}/${result.cellNumber}`, playerId: player.id });
        break;
      }
      ctx.log.push({
        kind: 'move',
        text: `${player.name}: остановка ${road.code}/${result.cell.number}`,
        playerId: player.id,
      });
      resolveLanding(ctx, player, road, result.cell);
      break;
    }

    case 'SHORTCUT': {
      const player = activePlayer(draft);
      requirePhase(player, 'shortcut');
      const traversal = player.traversal;
      if (!traversal) throw new EngineError('WRONG_PHASE', 'Дорога не начата');
      const road = requireRoad(ctx, traversal.roadCode);
      const targetNumber = command.target === 'far' ? farCellNumber(traversal) : nearCellNumber(traversal);
      const cell = cellByNumber(road, targetNumber);
      traversal.offset = traversal.increasing ? targetNumber : traversal.cellCount - targetNumber + 1;
      ctx.log.push({
        kind: 'move',
        text: `${player.name}: тропа ведёт на ${road.code}/${targetNumber}`,
        playerId: player.id,
      });
      if (!cell) {
        player.phase = 'road';
        break;
      }
      resolveLanding(ctx, player, road, cell);
      break;
    }

    case 'RESOLVE_EVENT': {
      const player = activePlayer(draft);
      requirePhase(player, 'event');
      const active = player.activeEvent;
      if (!active) throw new EngineError('WRONG_PHASE', 'Активного события нет');
      const event = ctx.index.eventById.get(active.eventId);
      if (!event) throw new EngineError('NOT_FOUND', 'Событие не найдено в контенте');
      const variant = event.variants.find((v) => v.key === command.variantKey);
      if (!variant) throw new EngineError('BAD_VALUE', 'Такого варианта нет в событии');

      const resourcesBefore = { ...player.resources };

      active.variantKey = command.variantKey;
      if (command.guaranteed) {
        if (!player.artifacts.some((item) => item.artifactId === SIGN_ID)) {
          throw new EngineError('NOT_FOUND', 'Знака бывалого путника у путника нет');
        }
        ctx.log.push({
          kind: 'note',
          text: `${player.name}: Знак бывалого путника — гарантированный исход вместо D6`,
          playerId: player.id,
        });
      } else if (command.diceValue !== undefined) {
        if (!Number.isInteger(command.diceValue) || command.diceValue < 1 || command.diceValue > 6) {
          throw new EngineError('BAD_VALUE', 'D6 даёт 1…6');
        }
        active.diceValue = command.diceValue;
        logDice(ctx, player, 'D6', command.diceValue, `проверка события «${event.title}»`);
      }
      let deltas = command.deltas;
      if (command.cloakProtection) {
        if (!player.artifacts.some((item) => item.artifactId === CLOAK_ID)) {
          throw new EngineError('NOT_FOUND', 'Походного плаща у путника нет');
        }
        const traversal = player.traversal;
        if (!traversal) throw new EngineError('WRONG_PHASE', 'Защита Плаща действует только на дороге');
        if (traversal.cloakUsed) {
          throw new EngineError('NOTHING_TO_DO', 'На этой дороге защита Плаща уже использована');
        }
        traversal.cloakUsed = true;
        if (deltas?.energy && deltas.energy < 0) {
          deltas = { ...deltas, energy: Math.max(deltas.energy, -2) };
        }
        ctx.log.push({
          kind: 'note',
          text: `${player.name}: Плащ предотвратил потерю до 2 Энергии`,
          playerId: player.id,
        });
      }
      if (command.purseProtection) {
        if (!player.artifacts.some((item) => item.artifactId === PURSE_ID)) {
          throw new EngineError('NOT_FOUND', 'Кошеля с тайным карманом у путника нет');
        }
        if (deltas?.money && deltas.money < 0) {
          // Кошель сохраняет до 4 Денег вынужденной потери, остаток отдаётся.
          deltas = { ...deltas, money: deltas.money + Math.min(PURSE_PROTECTION, -deltas.money) };
        }
        consumeArtifact(draft, player, PURSE_ID);
        ctx.log.push({
          kind: 'note',
          text: `${player.name}: Кошель сохранил до ${PURSE_PROTECTION} Денег при вынужденной потере`,
          playerId: player.id,
        });
      }
      if (deltas) {
        active.appliedDelta = deltas;
        applyToPlayer(ctx, player, deltas, `последствия «${event.title}»`);
      } else if (event.autoReward) {
        // Подарок с фиксированной наградой: начисляется ровно пакет из текста.
        active.appliedDelta = event.autoReward;
        applyToPlayer(ctx, player, event.autoReward, `награда «${event.title}»`);
        ctx.log.push({
          kind: 'reward',
          text: `${player.name}: подарок «${event.title}» — ${formatDelta(event.autoReward)}`,
          playerId: player.id,
        });
      }
      active.resolved = true;
      if (!player.playedEventIds.includes(event.id)) player.playedEventIds.push(event.id);
      player.phase = 'road';
      player.lastEventResult = {
        eventId: event.id,
        title: event.title,
        optionLabel: variant.label,
        ending: variant.ending,
        dice: active.diceValue,
        changes: diffResources(resourcesBefore, player.resources),
        at: command.at,
      };
      player.eventLog = [
        ...(player.eventLog ?? []),
        { eventId: event.id, title: event.title, choice: variant.label, at: command.at },
      ];
      ctx.log.push({
        kind: 'event',
        text: `${player.name}: «${event.title}» — ${variant.label}`,
        playerId: player.id,
      });
      break;
    }

    case 'RESOLVE_OPTION': {
      const player = activePlayer(draft);
      requirePhase(player, 'event');
      const active = player.activeEvent;
      if (!active) throw new EngineError('WRONG_PHASE', 'Активного события нет');
      const event = ctx.index.eventById.get(active.eventId);
      if (!event) throw new EngineError('NOT_FOUND', 'Событие не найдено в контенте');
      const options = event.options ?? [];
      if (options.length === 0) throw new EngineError('NOT_FOUND', 'У события нет разобранных вариантов');
      const option = options.find((item) => item.key === command.optionKey);
      if (!option) throw new EngineError('BAD_VALUE', 'Такого варианта нет в событии');

      const resourcesBefore = { ...player.resources };

      // Порог не списывается: если его нет, ведущий всё равно может сыграть вариант
      // за столом — приложение предупредит, но не запретит.
      if (option.requires && !canAfford(player.resources, option.requires)) {
        ctx.log.push({
          kind: 'note',
          text: `${player.name}: условие варианта не выполнено (${formatDelta(option.requires)}) — по решению ведущего`,
          playerId: player.id,
        });
      }

      if (option.cost) {
        if (!canAfford(player.resources, option.cost)) {
          throw new EngineError('NO_RESOURCES', `Для варианта нужно: ${formatDelta(option.cost)}`);
        }
        applyToPlayer(ctx, player, flip(option.cost), `цена варианта «${event.title}»`);
      }
      if (option.costAllMoney) {
        // «Оставь все свои Деньги»: отдаётся весь фактический остаток.
        const all = player.resources.money;
        if (all > 0) applyToPlayer(ctx, player, { money: -all }, 'все Деньги по условию варианта');
      }

      let effect = option.success;
      let outcome = 'исход';
      if (option.check) {
        if (command.diceValue === undefined) {
          throw new EngineError('BAD_VALUE', 'Для этого варианта нужен бросок D6');
        }
        const dice = command.diceValue;
        if (!Number.isInteger(dice) || dice < 1 || dice > 6) throw new EngineError('BAD_VALUE', 'D6 даёт 1…6');
        const success = option.check.success.includes(dice);
        outcome = success ? 'успех' : 'провал';
        effect = success ? option.success : option.failure;
        active.diceValue = dice;
        logDice(ctx, player, 'D6', dice, `проверка варианта «${event.title}»`);
      }

      if (effect?.reward) applyToPlayer(ctx, player, effect.reward, `награда «${event.title}»`);
      if (effect?.loss) applyToPlayer(ctx, player, flip(effect.loss), `потеря «${event.title}»`);

      if (option.grantsArtifact) {
        const artifact = ctx.index.artifactById.get(option.grantsArtifact);
        if (!artifact) throw new EngineError('NOT_FOUND', 'Артефакт варианта не найден в контенте');
        const supply = draft.artifactSupply[artifact.id] ?? 0;
        if (supply > 0) draft.artifactSupply[artifact.id] = supply - 1;
        player.artifacts.push({
          id: `a-${player.id}-${player.artifacts.length + 1}-${artifact.number}`,
          artifactId: artifact.id,
          oneShot: artifact.oneShot,
          active: true,
        });
        player.lastArtifact = { artifactId: artifact.id, source: 'вариант события', at: command.at };
        ctx.log.push({
          kind: 'reward',
          text: `${player.name}: артефакт «${artifact.name}»${supply > 0 ? '' : ' (словесная выдача, карточки в запасе нет)'}`,
          playerId: player.id,
        });
      }

      active.optionKey = option.key;
      active.variantKey = option.key;
      active.resolved = true;
      if (!player.playedEventIds.includes(event.id)) player.playedEventIds.push(event.id);
      player.phase = 'road';
      player.lastEventResult = {
        eventId: event.id,
        title: event.title,
        optionLabel: option.label,
        ending: option.ending ?? event.variants[options.indexOf(option)]?.ending,
        dice: active.diceValue,
        outcome,
        changes: diffResources(resourcesBefore, player.resources),
        at: command.at,
      };
      player.eventLog = [
        ...(player.eventLog ?? []),
        { eventId: event.id, title: event.title, choice: option.label, at: command.at },
      ];
      ctx.log.push({
        kind: 'event',
        text: `${player.name}: «${event.title}» — ${option.label} (${outcome})`,
        playerId: player.id,
      });
      break;
    }

    case 'ACK_EVENT_RESULT': {
      const player = activePlayer(draft);
      delete player.lastEventResult;
      break;
    }

    case 'ACK_ARTIFACT': {
      const player = activePlayer(draft);
      delete player.lastArtifact;
      break;
    }

    case 'PAUSE': {
      const player = activePlayer(draft);
      requirePhase(player, 'atLocation', 'road');
      if (player.activeEvent && !player.activeEvent.resolved) {
        throw new EngineError('UNRESOLVED_EVENT', 'Событие не закрыто');
      }
      const left = requireAction(player, 'пауза');
      const previousPhase = player.phase;
      applyToPlayer(ctx, player, PAUSE_GAIN, 'восстановительная пауза');
      player.actionsLeft = left - 1;
      player.phase = player.actionsLeft > 0 ? previousPhase : 'idle';
      ctx.log.push({ kind: 'note', text: `${player.name}: восстановительная пауза`, playerId: player.id });
      break;
    }

    case 'SIDE_JOB': {
      const player = activePlayer(draft);
      requirePhase(player, 'atLocation', 'road');
      if (player.locationCode === 'bazaar') {
        throw new EngineError('WRONG_PHASE', 'Подработка вне Базара — на Базаре действуют свои услуги');
      }
      if (!canAfford(player.resources, SIDE_JOB.cost)) {
        throw new EngineError('NO_RESOURCES', `Для подработки нужно: ${formatDelta(SIDE_JOB.cost)}`);
      }
      const left = requireAction(player, 'подработка');
      const previousPhase = player.phase;
      applyToPlayer(ctx, player, flip(SIDE_JOB.cost), 'подработка');
      applyToPlayer(ctx, player, SIDE_JOB.gain, 'подработка');
      player.actionsLeft = left - 1;
      player.phase = player.actionsLeft > 0 ? previousPhase : 'idle';
      ctx.log.push({ kind: 'note', text: `${player.name}: подработка`, playerId: player.id });
      break;
    }

    case 'BAZAAR_SERVICE': {
      const player = activePlayer(draft);
      requirePhase(player, 'atLocation');
      if (player.locationCode !== 'bazaar') {
        throw new EngineError('WRONG_PHASE', 'Услуги Базара доступны только на Базаре');
      }
      if (player.deferredTask) {
        throw new EngineError(
          'WRONG_PHASE',
          'Сначала получите сферу и карточку Базара — обмены доступны после практики',
        );
      }
      const rule = BAZAAR_SERVICES[command.service];
      if (!rule) throw new EngineError('NOT_FOUND', 'Неизвестная услуга Базара');

      const cost: ResourceDelta = { ...rule.cost };
      if (command.sealDiscount) {
        if (!player.artifacts.some((item) => item.artifactId === SEAL_ID)) {
          throw new EngineError('NOT_FOUND', 'Печати гильдии у путника нет');
        }
        if (!cost.money) {
          throw new EngineError('BAD_VALUE', 'Скидка Печати применяется только к цене в Деньгах');
        }
        cost.money = Math.max(0, cost.money - SEAL_DISCOUNT);
      }

      if (!canAfford(player.resources, cost)) {
        throw new EngineError('NO_RESOURCES', `Не хватает для полной оплаты: ${formatDelta(lackingFor(player.resources, cost))}`);
      }
      applyToPlayer(ctx, player, flip(cost), rule.label.toLowerCase());
      applyToPlayer(ctx, player, rule.gain, rule.label.toLowerCase());
      if (command.sealDiscount) consumeArtifact(draft, player, SEAL_ID);
      ctx.log.push({ kind: 'note', text: `${player.name}: ${rule.label}`, playerId: player.id });
      // Общего предела количества услуг в источниках нет: лимит не вводим (Q14).
      break;
    }

    case 'CHARTER_EXCHANGE': {
      const player = activePlayer(draft);
      if (!player.artifacts.some((item) => item.artifactId === CHARTER_ID)) {
        throw new EngineError('NOT_FOUND', 'Грамоты странствующего торговца у путника нет');
      }
      if (!['atLocation', 'road'].includes(player.phase)) {
        throw new EngineError('WRONG_PHASE', 'Обмен Грамоты — в свою очередь, перед основным действием');
      }
      if (player.charterUsedTurn === draft.turn.number) {
        throw new EngineError('NOTHING_TO_DO', 'Грамота уже дала обмен в эту очередь');
      }
      const rule = CHARTER_EXCHANGES[command.exchange];
      if (!rule) throw new EngineError('NOT_FOUND', 'Такого обмена в Грамоте нет');
      if (!canAfford(player.resources, rule.give)) {
        throw new EngineError('NO_RESOURCES', `Для обмена нужно: ${formatDelta(rule.give)}`);
      }

      applyToPlayer(ctx, player, flip(rule.give), 'обмен Грамоты');
      applyToPlayer(ctx, player, rule.receive, 'обмен Грамоты');
      player.charterUsedTurn = draft.turn.number;
      ctx.log.push({ kind: 'note', text: `${player.name}: Грамота — ${rule.label}`, playerId: player.id });
      break;
    }

    case 'BUY_ARTIFACT': {
      const player = activePlayer(draft);
      requirePhase(player, 'atLocation');
      if (player.locationCode !== 'bazaar') {
        throw new EngineError('WRONG_PHASE', 'Закрытый артефакт продаётся только на Базаре');
      }
      const artifact = ctx.index.artifactById.get(command.artifactId);
      if (!artifact) throw new EngineError('NOT_FOUND', 'Артефакт не найден в контенте');
      const supply = draft.artifactSupply[artifact.id] ?? 0;
      if (supply <= 0 && !command.verbal) {
        throw new EngineError(
          'NOT_FOUND',
          'В общем запасе не осталось такого артефакта. Если физической карточки нет — разрешите словесную выдачу',
        );
      }
      const price: ResourceDelta = { money: BAZAAR_ARTIFACT_PRICE };
      if (command.sealDiscount) {
        if (!player.artifacts.some((item) => item.artifactId === SEAL_ID)) {
          throw new EngineError('NOT_FOUND', 'Печати гильдии у путника нет');
        }
        price.money = Math.max(0, BAZAAR_ARTIFACT_PRICE - SEAL_DISCOUNT);
      }
      if (!canAfford(player.resources, price)) {
        throw new EngineError('NO_RESOURCES', `Цена артефакта — ${price.money} Деньги, полная оплата обязательна`);
      }
      applyToPlayer(ctx, player, flip(price), 'покупка закрытого артефакта');
      if (command.sealDiscount) consumeArtifact(draft, player, SEAL_ID);
      if (supply > 0) draft.artifactSupply[artifact.id] = supply - 1;
      player.artifacts.push({
        id: `a-${player.id}-${player.artifacts.length + 1}-${artifact.number}`,
        artifactId: artifact.id,
        oneShot: artifact.oneShot,
        active: true,
      });
      player.lastArtifact = { artifactId: artifact.id, source: 'покупка на Базаре', at: command.at };
      ctx.log.push({
        kind: 'reward',
        text: `${player.name}: артефакт «${artifact.name}»${supply <= 0 ? ' (словесная выдача)' : ''}`,
        playerId: player.id,
      });
      break;
    }

    case 'LANTERN_OPEN': {
      const player = activePlayer(draft);
      requirePhase(player, 'road');
      const traversal = player.traversal;
      if (!traversal) throw new EngineError('WRONG_PHASE', 'Фонарь действует на дороге');
      if (!player.artifacts.some((item) => item.artifactId === LANTERN_ID)) {
        throw new EngineError('NOT_FOUND', 'Фонаря следопыта у путника нет');
      }
      if (player.activeEvent && !player.activeEvent.resolved) {
        throw new EngineError('UNRESOLVED_EVENT', 'Сначала закройте текущую встречу');
      }
      if (traversal.offset === 0) {
        throw new EngineError('WRONG_PHASE', 'Фишка ещё не вышла за границу отправления');
      }
      if (traversal.arrowTransferred) {
        throw new EngineError(
          'NOTHING_TO_DO',
          'После переноса Стрелкой Фонарь показывает только встречи от исходной позиции — новых не добавляется',
        );
      }

      const road = requireRoad(ctx, traversal.roadCode);
      const currentNumber = traversal.increasing
        ? traversal.offset
        : traversal.cellCount - traversal.offset + 1;
      const cell = road.cells.find((item) => item.eventId === command.eventId);
      if (!cell) throw new EngineError('NOT_FOUND', 'Такой встречи нет на этой дороге');
      if (cell.kind !== 'event') throw new EngineError('BAD_VALUE', 'Фонарь открывает только дорожные встречи');
      if (Math.abs(cell.number - currentNumber) > LANTERN_RADIUS) {
        throw new EngineError('BAD_VALUE', `Фонарь действует на расстоянии до ${LANTERN_RADIUS} клеток`);
      }
      if (player.playedEventIds.includes(command.eventId)) {
        throw new EngineError(
          'NOTHING_TO_DO',
          'Эта встреча уже разыграна этим путником — Фонарь показывает только неразыгранные',
        );
      }

      player.activeEvent = {
        eventId: command.eventId,
        roadId: road.id,
        cellNumber: cell.number,
        reason: 'lantern',
        resolved: false,
      };
      player.phase = 'event';
      const event = ctx.index.eventById.get(command.eventId);
      ctx.log.push({
        kind: 'event',
        text: `${player.name}: Фонарь открыл встречу «${event?.title ?? command.eventId}» (${road.code}/${cell.number})`,
        playerId: player.id,
      });
      break;
    }

    case 'BOTTLE_USE': {
      const player = activePlayer(draft);
      if (player.finished) throw new EngineError('WRONG_PHASE', 'Личный путь уже завершён');
      if (player.activeEvent && !player.activeEvent.resolved) {
        throw new EngineError('UNRESOLVED_EVENT', 'Сначала закройте текущую встречу');
      }
      if (player.pendingOil) {
        throw new EngineError('WRONG_PHASE', 'Сначала выберите масло по предыдущему применению');
      }
      const bottleIndex = player.artifacts.findIndex((item) => item.artifactId === BOTTLE_ID);
      if (bottleIndex < 0) throw new EngineError('NOT_FOUND', 'Склянки алхимика у путника нет');
      if (!Number.isInteger(command.landValue) || command.landValue < 1 || command.landValue > 8) {
        throw new EngineError('BAD_VALUE', 'D8 даёт 1…8');
      }
      if (command.landValue === BOTTLE_REROLL_VALUE) {
        throw new EngineError('REROLL_REQUIRED', 'Выпало 8 — бросьте D8 заново');
      }
      if (!Number.isInteger(command.sphereValue) || command.sphereValue < 1 || command.sphereValue > 9) {
        throw new EngineError('BAD_VALUE', 'D9 даёт 1…9');
      }
      const locationCode = BOTTLE_LANDS[command.landValue];
      if (!locationCode) throw new EngineError('BAD_VALUE', 'Такого значения D8 нет в таблице Склянки');

      logDice(ctx, player, 'D8', command.landValue, 'Склянка: земля');
      logDice(ctx, player, 'D9', command.sphereValue, 'Склянка: сфера');

      // Склянка даёт дополнительный выбор масла и не считается посещением.
      player.pendingOil = { locationCode, sphere: command.sphereValue, reason: 'bottle' };
      player.artifacts.splice(bottleIndex, 1);
      draft.artifactSupply[BOTTLE_ID] = (draft.artifactSupply[BOTTLE_ID] ?? 0) + 1;

      const location = ctx.index.locationByCode.get(locationCode);
      ctx.log.push({
        kind: 'oil',
        text: `${player.name}: Склянка — дополнительное масло, ${location?.name ?? locationCode}, сфера ${command.sphereValue}`,
        playerId: player.id,
      });
      break;
    }

    case 'ARROW_USE': {
      const player = activePlayer(draft);
      const holdingIndex = player.artifacts.findIndex((item) => item.artifactId === ARROW_ID);
      if (holdingIndex < 0) throw new EngineError('NOT_FOUND', 'Переводной стрелки у путника нет');

      const road = ctx.index.roadByCode.get(command.targetRoadCode);
      if (!road) throw new EngineError('NOT_FOUND', 'Такой дороги нет на карте');

      const increasing = command.increasing;
      const fromCode = increasing ? road.fromCode : road.toCode;
      const toCode = increasing ? road.toCode : road.fromCode;

      if (player.traversal) {
        // Случай «получена на дороге»: тот же печатный номер на другой дороге.
        if (!command.acknowledgeQ10) {
          throw new EngineError(
            'AMBIGUOUS',
            'Перенос посреди дороги: цена, транспорт и защита на новой дороге не определены (Q10). Подтвердите решение ведущего.',
            'Q10',
          );
        }
        const traversal = player.traversal;
        if (traversal.offset === 0) {
          throw new EngineError('WRONG_PHASE', 'Фишка ещё не вышла за границу отправления');
        }
        const printed = traversal.increasing
          ? traversal.offset
          : traversal.cellCount - traversal.offset + 1;
        if (printed > road.cellCount) {
          throw new EngineError('NO_ROAD', `На дороге ${road.code} нет клетки с номером ${printed}`);
        }
        const offset = increasing ? printed : road.cellCount - printed + 1;
        player.traversal = {
          ...traversal,
          id: `${traversal.id}-arrow`,
          roadId: road.id,
          roadCode: road.code,
          fromCode,
          toCode,
          increasing,
          cellCount: road.cellCount,
          offset,
          firstMoveDone: true,
          movementDice: [],
          // Новая дорога: Компас и защита Плаща на ней ещё не использованы (Q10).
          compassUsed: false,
          cloakUsed: false,
          arrowTransferred: true,
        };
        ctx.log.push({
          kind: 'move',
          text: `${player.name}: Стрелка — перенос на ${road.code}/${printed}; оплата и транспорт по решению ведущего (Q10)`,
          playerId: player.id,
        });
        const cell = road.cells.find((item) => item.number === printed);
        if (cell) resolveLanding(ctx, player, road, cell);
        else player.phase = 'road';
      } else {
        // Случай «на выходе из земли»: новый переход оплачивается обычно.
        requirePhase(player, 'atLocation');
        if (player.pendingOil) throw new EngineError('WRONG_PHASE', 'Сначала выберите масло');
        if (!player.locationCode) throw new EngineError('WRONG_PHASE', 'Путник не находится в локации');
        if (fromCode !== player.locationCode) {
          throw new EngineError(
            'NO_ROAD',
            'Дорогу можно начать только от той земли, где стоит путник. Другой конец — уточните у владельца правил.',
          );
        }
        if (player.pendingRoad) throw new EngineError('WRONG_PHASE', 'Дорога уже выбрана');

        player.pendingRoad = {
          roadId: road.id,
          roadCode: road.code,
          fromCode,
          toCode,
          increasing,
          cellCount: road.cellCount,
          choiceValue: 0,
        };
        player.phase = 'atLocation';
        const to = ctx.index.locationByCode.get(toCode);
        ctx.log.push({
          kind: 'note',
          text: `${player.name}: Стрелка — дорога ${road.code} к ${to?.name ?? toCode}, оплата обычная`,
          playerId: player.id,
        });
      }

      // Стрелка разовая: после применения возвращается в общий запас.
      player.artifacts.splice(holdingIndex, 1);
      draft.artifactSupply[ARROW_ID] = (draft.artifactSupply[ARROW_ID] ?? 0) + 1;
      break;
    }

    case 'SCROLL_USE': {
      const player = activePlayer(draft);
      if (player.finished) throw new EngineError('WRONG_PHASE', 'Личный путь уже завершён');
      if (player.activeEvent && !player.activeEvent.resolved) {
        throw new EngineError('UNRESOLVED_EVENT', 'Сначала закройте текущую встречу');
      }
      if (!player.artifacts.some((item) => item.artifactId === SCROLL_ID)) {
        throw new EngineError('NOT_FOUND', 'Свитка хранителя у путника нет');
      }
      if (command.artifactIds.length !== 2) {
        throw new EngineError('BAD_VALUE', 'Свиток: оставить нужно ровно две карты');
      }
      if (command.artifactIds[0] === command.artifactIds[1]) {
        throw new EngineError('BAD_VALUE', 'Свиток: выберите две разные карты');
      }

      const picks = command.artifactIds.map((id) => {
        if (id === SCROLL_ID) {
          throw new EngineError('BAD_VALUE', 'Свитки хранителя в эту выборку не входят');
        }
        const artifact = ctx.index.artifactById.get(id);
        if (!artifact) throw new EngineError('NOT_FOUND', 'Артефакт не найден в контенте');
        const supply = draft.artifactSupply[id] ?? 0;
        if (supply <= 0) throw new EngineError('NOT_FOUND', `В общем запасе нет «${artifact.name}»`);
        return artifact;
      });

      // Свиток сдаётся, две выбранные карты уходят из запаса к путнику.
      consumeArtifact(draft, player, SCROLL_ID);
      for (const artifact of picks) {
        draft.artifactSupply[artifact.id] = (draft.artifactSupply[artifact.id] ?? 0) - 1;
        player.artifacts.push({
          id: `a-${player.id}-${player.artifacts.length + 1}-${artifact.number}`,
          artifactId: artifact.id,
          oneShot: artifact.oneShot,
          active: true,
        });
        ctx.log.push({
          kind: 'reward',
          text: `${player.name}: Свиток хранителя — оставлен «${artifact.name}»`,
          playerId: player.id,
        });
      }
      break;
    }

    case 'USE_HINT': {
      const player = activePlayer(draft);
      const visit = player.visits.find((v) => v.id === player.currentVisitId);
      const traversal = player.traversal;
      const deckLabel = command.deck === 'values' ? 'ценности' : 'метафорическая колода';
      const inVisit = visit && ['awaitTask', 'practice', 'miniPlace'].includes(player.phase);
      const inRoad = traversal && ['road', 'event', 'shortcut'].includes(player.phase);

      if (inVisit && visit) {
        if (visit.hintUsed) throw new EngineError('NOTHING_TO_DO', 'Подсказка за это посещение уже использована');
        visit.hintUsed = true;
      } else if (inRoad && traversal) {
        if (traversal.hintUsed) throw new EngineError('NOTHING_TO_DO', 'Подсказка за этот проход уже использована');
        traversal.hintUsed = true;
      } else {
        throw new EngineError('WRONG_PHASE', 'Подсказка доступна на посещении или на дороге');
      }

      ctx.log.push({
        kind: 'note',
        text: `${player.name}: подсказка (${deckLabel}) — карту тянет ведущий, лимит общий`,
        playerId: player.id,
      });
      break;
    }

    case 'USE_ARTIFACT': {
      const player = activePlayer(draft);
      const holdingIndex = player.artifacts.findIndex((item) => item.id === command.holdingId);
      if (holdingIndex < 0) throw new EngineError('NOT_FOUND', 'У путника нет такого артефакта');
      const holding = player.artifacts[holdingIndex];
      if (!holding) throw new EngineError('NOT_FOUND', 'У путника нет такого артефакта');
      const artifact = ctx.index.artifactById.get(holding.artifactId);

      if (holding.oneShot) {
        player.artifacts.splice(holdingIndex, 1);
        draft.artifactSupply[holding.artifactId] = (draft.artifactSupply[holding.artifactId] ?? 0) + 1;
        ctx.log.push({
          kind: 'note',
          text: `${player.name}: разовый артефакт «${artifact?.name ?? holding.artifactId}» использован и возвращён в запас`,
          playerId: player.id,
        });
      } else {
        ctx.log.push({
          kind: 'note',
          text: `${player.name}: применён артефакт «${artifact?.name ?? holding.artifactId}»`,
          playerId: player.id,
        });
      }
      if (command.note) {
        ctx.log.push({ kind: 'note', text: `${player.name}: ${command.note}`, playerId: player.id });
      }
      break;
    }

    case 'SKIP_TURN': {
      const player = activePlayer(draft);
      requirePhase(player, 'mustSkip');
      const skip = player.scheduledSkip;
      if (skip) {
        const award: ResourceDelta = { energy: skip.award.energy };
        applyToPlayer(ctx, player, award, 'награда после пропуска очереди');
        delete player.scheduledSkip;
      }
      player.phase = 'idle';
      ctx.log.push({ kind: 'note', text: `${player.name}: очередь пропущена по карте Заводь 16`, playerId: player.id });
      break;
    }

    case 'MEDALLION_USE': {
      const player = activePlayer(draft);
      if (player.finished) throw new EngineError('WRONG_PHASE', 'Личный путь уже завершён');
      if (!player.artifacts.some((item) => item.artifactId === MEDALLION_ID)) {
        throw new EngineError('NOT_FOUND', 'Медальона второго дыхания у путника нет');
      }
      if ((player.actionsLeft ?? 1) !== 1) {
        throw new EngineError('NOTHING_TO_DO', 'Медальон применяют в начале очереди, до первого действия');
      }
      player.actionsLeft = 2;
      consumeArtifact(draft, player, MEDALLION_ID);
      ctx.log.push({
        kind: 'note',
        text: `${player.name}: Медальон второго дыхания — два действия в эту очередь`,
        playerId: player.id,
      });
      break;
    }

    case 'FINISH_EARLY': {
      const player = activePlayer(draft);
      if (player.finished) throw new EngineError('NOTHING_TO_DO', 'Путник уже завершил личный путь');
      player.finished = true;
      player.finishedEarly = true;
      player.phase = 'finished';
      delete player.pendingTask;
      delete player.currentVisitId;
      const oils = player.oils.filter((oil) => oil.reason === 'main').length;
      ctx.log.push({
        kind: 'note',
        text: `${player.name}: досрочный выход из партии — остаётся с ${oils} основными маслами, три посещения не зачитываются`,
        playerId: player.id,
      });
      if (draft.players.every((item) => item.finished)) draft.status = 'finished';
      break;
    }

    case 'FINISH_PLAYER': {
      const player = activePlayer(draft);
      requirePhase(player, 'alchemist');
      if (player.pendingOil) throw new EngineError('WRONG_PHASE', 'Сначала выберите третье масло');
      player.finished = true;
      player.phase = 'finished';
      ctx.log.push({ kind: 'note', text: `${player.name}: личный путь завершён`, playerId: player.id });
      if (draft.players.every((p) => p.finished)) draft.status = 'finished';
      break;
    }

    case 'SET_NOTES': {
      const player = findPlayer(draft, command.playerId);
      const note = command.note.trim().slice(0, 1000);
      player.notes = note.length > 0 ? note : undefined;
      ctx.log.push({ kind: 'note', text: `${player.name}: личный запрос обновлён`, playerId: player.id });
      break;
    }

    case 'SET_ORDER': {
      const current = draft.players.map((player) => player.id);
      const unique = new Set(command.playerIds);
      if (unique.size !== current.length || command.playerIds.length !== current.length) {
        throw new EngineError('BAD_VALUE', 'Порядок должен содержать всех путников ровно по одному разу');
      }
      for (const id of current) {
        if (!unique.has(id)) throw new EngineError('BAD_VALUE', 'В порядке не хватает путника');
      }

      const ordered = command.playerIds.map((id) => draft.players.find((player) => player.id === id)!);
      const previous = draft.activePlayerId ?? draft.players[draft.turn.index]?.id;
      draft.players = ordered;

      // Тот же путник остаётся активным или следующим — меняется только позиция.
      if (previous) {
        const index = ordered.findIndex((player) => player.id === previous);
        if (index >= 0) draft.turn.index = index;
      }
      ctx.log.push({ kind: 'turn', text: 'Порядок очереди изменён ведущим' });
      break;
    }

    case 'ADJUST_RESOURCES': {
      const player = findPlayer(draft, command.playerId);
      applyToPlayer(ctx, player, command.deltas, command.reason || 'ручная корректировка');
      break;
    }

    default: {
      const exhaustive: never = command;
      throw new EngineError('NOT_FOUND', `Неизвестная команда: ${JSON.stringify(exhaustive)}`);
    }
  }

  draft.updatedAt = command.at;
  return { state: draft, log: ctx.log };
}

/** Стоимость всегда списывается, поэтому знак меняется на противоположный. */
function flip(delta: ResourceDelta): ResourceDelta {
  const result: ResourceDelta = {};
  if (delta.energy) result.energy = -delta.energy;
  if (delta.money) result.money = -delta.money;
  if (delta.time) result.time = -delta.time;
  if (delta.knowledge) result.knowledge = -delta.knowledge;
  if (delta.connections) result.connections = -delta.connections;
  return result;
}
