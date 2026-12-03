/**
 * Состояние партии и команды ведущего.
 *
 * Движок чистый: он не знает про React, IndexedDB, время и генератор случайных
 * чисел. Кубики бросают за столом — ведущий вводит фактический результат.
 */

import type { ResourceDelta, ResourceSet } from '../content/schema';
import type { CharterExchange } from './tables';

export type PlayerPhase =
  | 'idle' // очередь ещё не начата
  | 'awaitStartLocation' // первая очередь: D6 стартовой земли
  | 'awaitSphere' // нужен D9 сферы (или Ключ)
  | 'awaitTask' // нужен D20 карточки / D6 дополнительной карточки
  | 'practice' // карточка выдана, выполнение идёт
  | 'oil' // отложенный выбор масла в начале своей очереди
  | 'atLocation' // в локации, может выйти на дорогу
  | 'road' // на дороге
  | 'event' // разыгрывается встреча
  | 'shortcut' // попал на тропу, нужен выбор направления переноса
  | 'miniPlace' // обязательный сход: D6 карточки и возврат
  | 'mustSkip' // Заводь 16: очередь пропускается
  | 'alchemist' // финал: Алхимик и основа-активатор
  | 'finished';

export type Transport = 'walk' | 'donkey' | 'cart';

/** Услуги Базара после практики перед выходом (GDD, «Ресурсы и доступные обмены»). */
export type BazaarServiceKey = 'guild' | 'cartographer' | 'steward';

export interface DiceRoll {
  kind: 'D6' | 'D8' | 'D9' | 'D20';
  value: number;
  reason: string;
  at: string;
  /** Кто бросил: игрок или ведущий за него — для журнала. */
  playerId?: string;
}

export interface TraversalState {
  id: string;
  roadId: string;
  roadCode: string;
  fromCode: string;
  toCode: string;
  /** true — движение от fromCode к toCode, печатные номера растут. */
  increasing: boolean;
  /** Число клеток на дороге в момент перехода. */
  cellCount: number;
  transport: Transport;
  paid: boolean;
  /** Пройдено шагов от границы отправления: 0 — ещё не на дороге, N+1 — вход. */
  offset: number;
  firstMoveDone: boolean;
  hintUsed: boolean;
  compassUsed: boolean;
  cloakUsed: boolean;
  /** Фактические броски движения этого перехода. */
  movementDice: number[];
  /** Переход получен переносом Стрелки: Фонарь больше не показывает новые встречи. */
  arrowTransferred?: boolean;
}

export interface PendingRoad {
  roadId: string;
  roadCode: string;
  fromCode: string;
  toCode: string;
  increasing: boolean;
  cellCount: number;
  /** Бросок D6, которым выбрана дорога. */
  choiceValue: number;
}

export interface VisitState {
  id: string;
  locationCode: string;
  kind: 'main' | 'extra';
  sphere?: number;
  taskId?: string;
  completed: boolean;
  countsAsMain: boolean;
  createdAt: string;
  /** Общая подсказка за посещение: одна карта, лимит не зависит от колоды. */
  hintUsed?: boolean;
}

/** Итог только что разрешённой встречи: показывается ведущему до следующего шага. */
export interface EventResultState {
  eventId: string;
  title: string;
  optionLabel: string;
  /** Текст исхода для чтения вслух, если он есть в каталоге. */
  ending?: string;
  dice?: number;
  outcome?: string;
  changes: ResourceDelta;
  at: string;
}

export interface TaskExecutionState {
  id: string;
  taskId: string;
  visitId: string;
  locationCode: string;
  number: number;
  state: 'received' | 'inProgress' | 'done';
  receivedTurn: number;
  helpers: string[];
  rewardKind?: 'base' | 'alternative' | 'artifact' | 'manual';
}

export interface OilSelectionState {
  id: string;
  locationCode: string;
  sphere: number;
  oilName: string;
  reason: 'main' | 'bottle';
  visitId?: string;
  at: string;
}

export interface PendingOilState {
  locationCode: string;
  sphere: number;
  reason: 'main' | 'bottle';
  visitId?: string;
}

export interface ActiveEventState {
  eventId: string;
  roadId: string;
  cellNumber: number;
  reason: 'landing' | 'artifact' | 'lantern';
  variantKey?: string;
  /** Выбранный разобранный вариант, если событие размечено. */
  optionKey?: string;
  diceValue?: number;
  resolved: boolean;
  appliedDelta?: ResourceDelta;
}

export interface ArtifactHolding {
  id: string;
  artifactId: string;
  oneShot: boolean;
  active: boolean;
  note?: string;
}

export interface PlayerState {
  id: string;
  name: string;
  resources: ResourceSet;
  introConnectionAwarded: boolean;
  startRolls: { energy?: number; money?: number; time?: number };
  phase: PlayerPhase;
  startLocationDone: boolean;
  locationCode?: string;
  traversal?: TraversalState;
  pendingRoad?: PendingRoad;
  pendingTask?: TaskExecutionState;
  /** Масло за покинутую землю выбирается в начале следующей своей очереди (Q…). */
  oilDue?: { locationCode: string; sphere: number; visitId: string };
  /** Куда вернуться после выбора отложенного масла. */
  phaseAfterOil?: PlayerPhase;
  /** Итог последней встречи, пока ведущий его не закрыл. */
  lastEventResult?: EventResultState;
  /** Встречи и выбранные решения — для личного итога путника. */
  eventLog?: { eventId: string; title: string; choice: string; at: string }[];
  /** Только что полученный артефакт: показывается до следующего действия. */
  lastArtifact?: { artifactId: string; source: string; at: string };
  /** Посещение, к которому сейчас привязана выдача сферы и карточки. */
  currentVisitId?: string;
  /** Отложенная выдача D9/D20 после быстрого прибытия (S25). */
  deferredTask?: { locationCode: string };
  visits: VisitState[];
  /** Локация → уже выполненные номера карточек: защита от повторной выдачи. */
  completedTaskNumbers: Record<string, number[]>;
  /** Разыгранные встречи: только фильтр Фонаря, не запрет повтора. */
  playedEventIds: string[];
  artifacts: ArtifactHolding[];
  oils: OilSelectionState[];
  pendingOil?: PendingOilState;
  scheduledSkip?: { reason: 'bay16'; award: ResourceSet };
  /** Номер очереди, в которую Грамота уже дала свой обмен. */
  charterUsedTurn?: number;
  /** Сколько действий осталось в текущей очереди: 1 обычно, 2 с Медальоном. */
  actionsLeft?: number;
  /** Сколько новых карточек уже начато в этой очереди (Q06: не больше одной). */
  newCardsThisTurn?: number;
  activeEvent?: ActiveEventState;
  finished: boolean;
  /** Путник вышел из партии раньше срока: масла остаются, три посещения не зачитываются. */
  finishedEarly?: boolean;
  notes?: string;
}

export interface TurnState {
  /** Индекс активного игрока в players. */
  index: number;
  /** Номер круга, с 1. */
  round: number;
  /** Сквозной номер очереди, с 1. */
  number: number;
  startedAt?: string;
}

export interface GameSession {
  id: string;
  schemaVersion: number;
  contentVersion: string;
  rulesRevision: string;
  createdAt: string;
  updatedAt: string;
  status: 'setup' | 'playing' | 'finished';
  players: PlayerState[];
  turn: TurnState;
  activePlayerId?: string;
  /** Общий закрытый запас артефактов: id вида → остаток экземпляров. */
  artifactSupply: Record<string, number>;
  /** Журнал фактических бросков — для восстановления истории партии. */
  dice: DiceRoll[];
  settings: { showDraft: boolean };
}

export type Command =
  | { type: 'AWARD_INTRO'; playerId: string; at: string }
  | { type: 'SET_START_ROLLS'; playerId: string; energy: number; money: number; time: number; at: string }
  | { type: 'START_TURN'; playerId: string; at: string }
  | { type: 'END_TURN'; at: string; force?: boolean }
  | { type: 'SET_START_LOCATION'; value: number; at: string }
  | { type: 'SET_SPHERE'; value: number; viaKey?: boolean; at: string }
  | { type: 'DRAW_TASK'; value: number; at: string }
  | { type: 'COMPLETE_TASK'; reward: 'base' | 'alternative' | 'artifact' | 'manual'; artifactId?: string; verbal?: boolean; helpers?: string[]; at: string }
  | { type: 'SET_OIL'; oilName: string; at: string }
  | { type: 'CHOOSE_ROAD'; value: number; at: string }
  | { type: 'PAY_TRAVEL'; transport: Transport; cloak?: boolean; at: string }
  | { type: 'MOVE'; dice: number[]; compassAdjustment?: -2 | 2; bone?: boolean; at: string }
  | { type: 'SHORTCUT'; target: 'far' | 'near'; at: string }
  | { type: 'RESOLVE_EVENT'; variantKey: string; diceValue?: number; deltas?: ResourceDelta; cloakProtection?: boolean; purseProtection?: boolean; guaranteed?: boolean; note?: string; at: string }
  | { type: 'RESOLVE_OPTION'; optionKey: string; diceValue?: number; at: string }
  | { type: 'PAUSE'; at: string }
  | { type: 'SIDE_JOB'; at: string }
  | { type: 'BAZAAR_SERVICE'; service: BazaarServiceKey; sealDiscount?: boolean; at: string }
  | { type: 'BUY_ARTIFACT'; artifactId: string; sealDiscount?: boolean; verbal?: boolean; at: string }
  | { type: 'USE_HINT'; deck: 'values' | 'metaphor'; at: string }
  | { type: 'LANTERN_OPEN'; eventId: string; at: string }
  | { type: 'BOTTLE_USE'; landValue: number; sphereValue: number; at: string }
  | { type: 'ARROW_USE'; targetRoadCode: string; increasing: boolean; acknowledgeQ10?: boolean; at: string }
  | { type: 'CHARTER_EXCHANGE'; exchange: CharterExchange; at: string }
  | { type: 'SCROLL_USE'; artifactIds: [string, string]; at: string }
  | { type: 'USE_ARTIFACT'; holdingId: string; note?: string; at: string }
  | { type: 'SKIP_TURN'; at: string }
  | { type: 'FINISH_PLAYER'; at: string }
  | { type: 'FINISH_EARLY'; at: string }
  | { type: 'MEDALLION_USE'; at: string }
  | { type: 'ADJUST_RESOURCES'; playerId: string; deltas: ResourceDelta; reason: string; at: string }
  | { type: 'SET_NOTES'; playerId: string; note: string; at: string }
  | { type: 'ACK_EVENT_RESULT'; at: string }
  | { type: 'ACK_ARTIFACT'; at: string }
  | { type: 'SET_ORDER'; playerIds: string[]; at: string };

export interface LogEntry {
  kind: 'dice' | 'move' | 'event' | 'reward' | 'visit' | 'oil' | 'resource' | 'turn' | 'note';
  text: string;
  playerId?: string;
  deltas?: ResourceDelta;
}

export interface CommandResult {
  state: GameSession;
  log: LogEntry[];
}

/** Ошибка движка: код нужен интерфейсу, чтобы показать понятное объяснение. */
export class EngineError extends Error {
  constructor(
    readonly code:
      | 'WRONG_PHASE'
      | 'BAD_VALUE'
      | 'REROLL_REQUIRED'
      | 'NO_RESOURCES'
      | 'NO_ROAD'
      | 'NOTHING_TO_DO'
      | 'UNRESOLVED_EVENT'
      | 'AMBIGUOUS'
      | 'NOT_FOUND',
    message: string,
    readonly questionCode?: string,
  ) {
    super(message);
    this.name = 'EngineError';
  }
}
