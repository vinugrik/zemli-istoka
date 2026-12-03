/**
 * Приведение сохранённой партии к текущей структуре.
 *
 * Партия, созданная более старой сборкой или восстановленная из старой копии,
 * может не содержать полей, появившихся позже. Такой объект нельзя открывать
 * «как есть»: движок рассчитывает на определённые поля. Функция не меняет
 * игровые значения, а только восстанавливает структуру и отбрасывает мусор.
 */

import type { ResourceDelta, ResourceSet } from '../content/schema';
import { RESOURCE_KEYS, zeroResources } from './resources';
import type {
  GameSession,
  PlayerState,
  PlayerPhase,
  TraversalState,
  TurnState,
  VisitState,
} from './types';

/** Текущая версия структуры хранения. */
export const CURRENT_SCHEMA_VERSION = 2;

const PHASES: PlayerPhase[] = [
  'idle',
  'awaitStartLocation',
  'awaitSphere',
  'awaitTask',
  'practice',
  'oil',
  'atLocation',
  'road',
  'event',
  'shortcut',
  'miniPlace',
  'mustSkip',
  'alchemist',
  'finished',
];

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function normalizeResources(value: unknown): ResourceSet {
  const raw = (value ?? {}) as Partial<Record<string, unknown>>;
  const result = zeroResources();
  for (const key of RESOURCE_KEYS) {
    result[key] = Math.max(0, Math.trunc(asNumber(raw[key], 0)));
  }
  return result;
}

function normalizeVisit(value: unknown): VisitState | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as Partial<VisitState>;
  const id = asString(raw.id);
  const locationCode = asString(raw.locationCode);
  if (!id || !locationCode) return undefined;
  return {
    id,
    locationCode,
    kind: raw.kind === 'extra' ? 'extra' : 'main',
    sphere: typeof raw.sphere === 'number' ? raw.sphere : undefined,
    taskId: typeof raw.taskId === 'string' ? raw.taskId : undefined,
    completed: raw.completed === true,
    countsAsMain: raw.countsAsMain !== false,
    createdAt: asString(raw.createdAt),
    hintUsed: raw.hintUsed === true,
  };
}

function normalizeTraversal(value: unknown): TraversalState | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as Partial<TraversalState>;
  const roadCode = asString(raw.roadCode);
  if (!roadCode) return undefined;
  const cellCount = Math.max(1, Math.trunc(asNumber(raw.cellCount, 1)));
  const offset = Math.min(cellCount + 1, Math.max(0, Math.trunc(asNumber(raw.offset, 0))));
  return {
    id: asString(raw.id, `tr-${roadCode}`),
    roadId: asString(raw.roadId, roadCode),
    roadCode,
    fromCode: asString(raw.fromCode),
    toCode: asString(raw.toCode),
    increasing: raw.increasing !== false,
    cellCount,
    transport: raw.transport === 'donkey' || raw.transport === 'cart' ? raw.transport : 'walk',
    paid: raw.paid !== false,
    offset,
    firstMoveDone: raw.firstMoveDone === true,
    hintUsed: raw.hintUsed === true,
    compassUsed: raw.compassUsed === true,
    cloakUsed: raw.cloakUsed === true,
    movementDice: asArray<unknown>(raw.movementDice).filter((die): die is number => typeof die === 'number'),
    arrowTransferred: raw.arrowTransferred === true,
  };
}

function normalizePlayer(value: unknown, index: number): PlayerState {
  const raw = (value ?? {}) as Partial<PlayerState>;
  const phase = PHASES.includes(raw.phase as PlayerPhase) ? (raw.phase as PlayerPhase) : 'idle';
  const startRolls = (raw.startRolls ?? {}) as Record<string, unknown>;

  return {
    id: asString(raw.id, `p${index + 1}`),
    name: asString(raw.name, `Игрок ${index + 1}`),
    resources: normalizeResources(raw.resources),
    introConnectionAwarded: raw.introConnectionAwarded === true,
    startRolls: {
      energy: typeof startRolls.energy === 'number' ? startRolls.energy : undefined,
      money: typeof startRolls.money === 'number' ? startRolls.money : undefined,
      time: typeof startRolls.time === 'number' ? startRolls.time : undefined,
    },
    phase,
    startLocationDone: raw.startLocationDone === true,
    locationCode: typeof raw.locationCode === 'string' ? raw.locationCode : undefined,
    traversal: normalizeTraversal(raw.traversal),
    pendingRoad:
      raw.pendingRoad && typeof raw.pendingRoad === 'object'
        ? {
            roadId: asString(raw.pendingRoad.roadId),
            roadCode: asString(raw.pendingRoad.roadCode),
            fromCode: asString(raw.pendingRoad.fromCode),
            toCode: asString(raw.pendingRoad.toCode),
            increasing: raw.pendingRoad.increasing !== false,
            cellCount: Math.max(1, Math.trunc(asNumber(raw.pendingRoad.cellCount, 1))),
            choiceValue: asNumber(raw.pendingRoad.choiceValue, 0),
          }
        : undefined,
    pendingTask:
      raw.pendingTask && typeof raw.pendingTask === 'object'
        ? {
            id: asString(raw.pendingTask.id),
            taskId: asString(raw.pendingTask.taskId),
            visitId: asString(raw.pendingTask.visitId),
            locationCode: asString(raw.pendingTask.locationCode),
            number: Math.trunc(asNumber(raw.pendingTask.number, 1)),
            state: raw.pendingTask.state === 'done' ? 'done' : raw.pendingTask.state === 'inProgress' ? 'inProgress' : 'received',
            receivedTurn: Math.trunc(asNumber(raw.pendingTask.receivedTurn, 0)),
            helpers: asArray<unknown>(raw.pendingTask.helpers).filter((id): id is string => typeof id === 'string'),
            rewardKind: raw.pendingTask.rewardKind,
          }
        : undefined,
    currentVisitId: typeof raw.currentVisitId === 'string' ? raw.currentVisitId : undefined,
    deferredTask:
      raw.deferredTask && typeof raw.deferredTask === 'object'
        ? { locationCode: asString(raw.deferredTask.locationCode) }
        : undefined,
    visits: asArray<unknown>(raw.visits)
      .map(normalizeVisit)
      .filter((visit): visit is VisitState => visit !== undefined),
    completedTaskNumbers: Object.fromEntries(
      Object.entries((raw.completedTaskNumbers ?? {}) as Record<string, unknown>).map(([code, numbers]) => [
        code,
        asArray<unknown>(numbers).filter((value): value is number => typeof value === 'number'),
      ]),
    ),
    playedEventIds: asArray<unknown>(raw.playedEventIds).filter((id): id is string => typeof id === 'string'),
    artifacts: asArray<unknown>(raw.artifacts)
      .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
      .map((item, artifactIndex) => ({
        id: asString(item.id, `a-${index}-${artifactIndex}`),
        artifactId: asString(item.artifactId),
        oneShot: item.oneShot === true,
        active: item.active !== false,
        note: typeof item.note === 'string' ? item.note : undefined,
      }))
      .filter((item) => item.artifactId.length > 0),
    oils: asArray<unknown>(raw.oils)
      .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
      .map((item, oilIndex) => ({
        id: asString(item.id, `o-${index}-${oilIndex}`),
        locationCode: asString(item.locationCode),
        sphere: Math.trunc(asNumber(item.sphere, 1)),
        oilName: asString(item.oilName),
        reason: item.reason === 'bottle' ? ('bottle' as const) : ('main' as const),
        visitId: typeof item.visitId === 'string' ? item.visitId : undefined,
        at: asString(item.at),
      }))
      .filter((item) => item.oilName.length > 0),
    pendingOil:
      raw.pendingOil && typeof raw.pendingOil === 'object'
        ? {
            locationCode: asString(raw.pendingOil.locationCode),
            sphere: Math.trunc(asNumber(raw.pendingOil.sphere, 1)),
            reason: raw.pendingOil.reason === 'bottle' ? 'bottle' : 'main',
            visitId: typeof raw.pendingOil.visitId === 'string' ? raw.pendingOil.visitId : undefined,
          }
        : undefined,
    scheduledSkip:
      raw.scheduledSkip && typeof raw.scheduledSkip === 'object'
        ? { reason: 'bay16', award: normalizeResources(raw.scheduledSkip.award) }
        : undefined,
    oilDue:
      raw.oilDue && typeof raw.oilDue === 'object'
        ? {
            locationCode: asString(raw.oilDue.locationCode),
            sphere: Math.trunc(asNumber(raw.oilDue.sphere, 1)),
            visitId: asString(raw.oilDue.visitId),
          }
        : undefined,
    phaseAfterOil: PHASES.includes(raw.phaseAfterOil as PlayerPhase)
      ? (raw.phaseAfterOil as PlayerPhase)
      : undefined,
    eventLog: asArray<unknown>(raw.eventLog)
      .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
      .map((item) => ({
        eventId: asString(item.eventId),
        title: asString(item.title),
        choice: asString(item.choice),
        at: asString(item.at),
      }))
      .filter((entry) => entry.eventId.length > 0),
    activeEvent:
      raw.activeEvent && typeof raw.activeEvent === 'object'
        ? {
            eventId: asString(raw.activeEvent.eventId),
            roadId: asString(raw.activeEvent.roadId),
            cellNumber: Math.trunc(asNumber(raw.activeEvent.cellNumber, 0)),
            reason: raw.activeEvent.reason === 'artifact' || raw.activeEvent.reason === 'lantern' ? raw.activeEvent.reason : 'landing',
            variantKey: typeof raw.activeEvent.variantKey === 'string' ? raw.activeEvent.variantKey : undefined,
            diceValue: typeof raw.activeEvent.diceValue === 'number' ? raw.activeEvent.diceValue : undefined,
            resolved: raw.activeEvent.resolved === true,
            appliedDelta: raw.activeEvent.appliedDelta as ResourceDelta | undefined,
          }
        : undefined,
    finished: raw.finished === true,
    finishedEarly: raw.finishedEarly === true,
    charterUsedTurn: typeof raw.charterUsedTurn === 'number' ? raw.charterUsedTurn : undefined,
    actionsLeft: raw.actionsLeft === 2 ? 2 : raw.actionsLeft === 0 ? 0 : 1,
    newCardsThisTurn: Math.max(0, Math.trunc(asNumber(raw.newCardsThisTurn, 0))),
    notes: typeof raw.notes === 'string' ? raw.notes : undefined,
  };
}

function normalizeTurn(value: unknown): TurnState {
  const raw = (value ?? {}) as Partial<TurnState>;
  return {
    index: Math.max(0, Math.trunc(asNumber(raw.index, 0))),
    round: Math.max(1, Math.trunc(asNumber(raw.round, 1))),
    number: Math.max(0, Math.trunc(asNumber(raw.number, 0))),
    startedAt: typeof raw.startedAt === 'string' ? raw.startedAt : undefined,
  };
}

/** Проверяет и приводит сохранённую партию к текущей структуре. */
export function migrateSession(input: unknown): GameSession {
  if (!input || typeof input !== 'object') throw new Error('Данные партии повреждены');

  const raw = input as Partial<GameSession>;
  if (!Array.isArray(raw.players) || raw.players.length === 0) {
    throw new Error('В данных партии нет путников');
  }

  const players = raw.players.slice(0, 8).map((player, index) => normalizePlayer(player, index));
  const turn = normalizeTurn(raw.turn);
  turn.index = Math.min(players.length - 1, Math.max(0, turn.index));

  const status = raw.status === 'setup' || raw.status === 'finished' ? raw.status : 'playing';
  const supplyRaw = (raw.artifactSupply ?? {}) as Record<string, unknown>;
  const artifactSupply: Record<string, number> = {};
  for (const [key, value] of Object.entries(supplyRaw)) {
    artifactSupply[key] = Math.max(0, Math.trunc(asNumber(value, 0)));
  }

  return {
    id: asString(raw.id, 'session'),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    contentVersion: asString(raw.contentVersion),
    rulesRevision: asString(raw.rulesRevision, 'S25'),
    createdAt: asString(raw.createdAt),
    updatedAt: asString(raw.updatedAt),
    status,
    players,
    turn,
    activePlayerId: players.some((player) => player.id === raw.activePlayerId) ? raw.activePlayerId : undefined,
    artifactSupply,
    dice: asArray<unknown>(raw.dice)
      .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
      .map((item) => ({
        kind: (item.kind === 'D8' || item.kind === 'D9' || item.kind === 'D20' ? item.kind : 'D6') as 'D6' | 'D8' | 'D9' | 'D20',
        value: Math.trunc(asNumber(item.value, 0)),
        reason: asString(item.reason),
        at: asString(item.at),
        playerId: typeof item.playerId === 'string' ? item.playerId : undefined,
      })),
    settings: { showDraft: !!(raw.settings as { showDraft?: boolean } | undefined)?.showDraft },
  };
}
