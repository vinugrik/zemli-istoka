import { describe, expect, it } from 'vitest';
import { buildIndex, type ContentIndex } from '../content/build';
import type { ContentBundle } from '../content/schema';
import { createSession } from './create';
import { applyCommand } from './reduce';
import { EngineError, type Command, type GameSession } from './types';

const AT = '2026-12-01T10:00:00.000Z';

const ARTIFACTS = [
  {
    id: 'ARTIFACT-01',
    number: 1,
    name: 'Походный плащ',
    effectBlocks: [],
    blocks: [],
    status: 'CONFIRMED',
    oneShot: false,
  },
  {
    id: 'ARTIFACT-03',
    number: 3,
    name: 'Записка проводника',
    effectBlocks: [],
    blocks: [],
    status: 'CONFIRMED',
    oneShot: true,
  },
  {
    id: 'ARTIFACT-12',
    number: 12,
    name: 'Знак бывалого путника',
    effectBlocks: [],
    blocks: [],
    status: 'CONFIRMED',
    oneShot: false,
  },
  {
    id: 'ARTIFACT-14',
    number: 14,
    name: 'Склянка алхимика',
    effectBlocks: [],
    blocks: [],
    status: 'CONFIRMED',
    oneShot: true,
  },
  {
    id: 'ARTIFACT-06',
    number: 6,
    name: 'Переводная стрелка',
    effectBlocks: [],
    blocks: [],
    status: 'CONFIRMED',
    oneShot: true,
  },
  {
    id: 'ARTIFACT-05',
    number: 5,
    name: 'Печать гильдии',
    effectBlocks: [],
    blocks: [],
    status: 'CONFIRMED',
    oneShot: true,
  },
  {
    id: 'ARTIFACT-04',
    number: 4,
    name: 'Свиток хранителя',
    effectBlocks: [],
    blocks: [],
    status: 'CONFIRMED',
    oneShot: true,
  },
  {
    id: 'ARTIFACT-07',
    number: 7,
    name: 'Грамота странствующего торговца',
    effectBlocks: [],
    blocks: [],
    status: 'CONFIRMED',
    oneShot: false,
  },
  {
    id: 'ARTIFACT-10',
    number: 10,
    name: 'Кость предсказателя',
    effectBlocks: [],
    blocks: [],
    status: 'CONFIRMED',
    oneShot: true,
  },
  {
    id: 'ARTIFACT-11',
    number: 11,
    name: 'Кошель с тайным карманом',
    effectBlocks: [],
    blocks: [],
    status: 'CONFIRMED',
    oneShot: true,
  },
];

function fixture(): ContentIndex {
  const bundle: ContentBundle = {
    meta: { version: 'test', generatedAt: AT, counts: {} },
    locations: [
      { id: 'LOC-forest', code: 'forest', name: 'Древний лес', kind: 'main', blocks: [], status: 'CONFIRMED' },
      { id: 'LOC-bridge', code: 'bridge', name: 'Мост перемен', kind: 'main', blocks: [], status: 'CONFIRMED' },
      { id: 'LOC-bazaar', code: 'bazaar', name: 'Пряный базар', kind: 'main', blocks: [], status: 'CONFIRMED' },
      { id: 'LOC-flower', code: 'flower', name: 'Цветочные террасы', kind: 'main', blocks: [], status: 'CONFIRMED' },
    ],
    spheres: [{ number: 1, name: 'Я и отношения с собой', short: 'Я' }],
    roads: [
      {
        id: 'ROAD-1',
        code: 'Д1',
        fromCode: 'forest',
        toCode: 'bridge',
        cellCount: 3,
        cells: [
          { id: 'CELL-D1-1', roadId: 'ROAD-1', number: 1, kind: 'ordinary' },
          { id: 'CELL-D1-2', roadId: 'ROAD-1', number: 2, kind: 'event', eventId: 'EVENT-D1-2' },
          { id: 'CELL-D1-3', roadId: 'ROAD-1', number: 3, kind: 'ordinary' },
        ],
      },
      {
        id: 'ROAD-2',
        code: 'Д2',
        fromCode: 'forest',
        toCode: 'flower',
        cellCount: 5,
        cells: [
          { id: 'CELL-D2-1', roadId: 'ROAD-2', number: 1, kind: 'ordinary' },
          { id: 'CELL-D2-2', roadId: 'ROAD-2', number: 2, kind: 'ordinary' },
          { id: 'CELL-D2-3', roadId: 'ROAD-2', number: 3, kind: 'event', eventId: 'EVENT-D2-3' },
          { id: 'CELL-D2-4', roadId: 'ROAD-2', number: 4, kind: 'event', eventId: 'EVENT-D2-4' },
          { id: 'CELL-D2-5', roadId: 'ROAD-2', number: 5, kind: 'ordinary' },
        ],
      },
    ],
    events: [
      {
        id: 'EVENT-D1-2',
        address: 'Д1/2',
        title: 'Волки у опушки',
        kind: 'N',
        cellNumber: 2,
        intro: 'Вступление',
        conditions: 'При 3 Знаниях или больше…',
        choices: ['1. Отвлечь', '2. Бросить D6'],
        variants: [
          { key: 'win', label: 'D6: 4–6', ending: 'Успех' },
          { key: 'lose', label: 'D6: 1–3', ending: 'Потеря' },
        ],
        blocks: [],
        status: 'CONFIRMED',
      },
      {
        id: 'EVENT-D2-3',
        address: 'Д2/3',
        title: 'Кошелёк под корнями',
        kind: 'G',
        cellNumber: 3,
        intro: 'Между корнями виден кошелёк.',
        conditions: 'Получи 2 Деньги. Плата, бросок и задание не требуются.',
        choices: [],
        variants: [{ key: 'v1', label: 'Получение подарка', ending: 'Ты пересыпаешь находку в кошелёк.' }],
        blocks: [],
        status: 'CONFIRMED',
        autoReward: { money: 2 },
        autoRewardText: 'Получи 2 Деньги.',
      },
      {
        id: 'EVENT-D2-4',
        address: 'Д2/4',
        title: 'Спор у моста',
        kind: 'N',
        cellNumber: 4,
        intro: 'На мосту спорят двое.',
        conditions: 'При 3 Знаниях или больше рассуди их и получи 1 Знание. Либо отдай 1 Деньги и брось D6.',
        choices: ['1. Рассудить при 3 Знаниях', '2. Отдать 1 Деньги и бросить D6'],
        variants: [
          { key: 'v1', label: 'Рассудить', ending: 'Ты находишь слова.' },
          { key: 'v2', label: 'Отдать Деньги', ending: 'Ты платишь за проход.' },
        ],
        blocks: [],
        status: 'CONFIRMED',
        options: [
          {
            key: 'judge',
            label: '1. Рассудить при 3 Знаниях',
            sourceText: 'При 3 Знаниях или больше рассуди их и получи 1 Знание.',
            requires: { knowledge: 3 },
            success: { reward: { knowledge: 1 } },
          },
          {
            key: 'pay',
            label: '2. Отдать 1 Деньги и бросить D6',
            sourceText: 'Либо отдай 1 Деньги и брось D6: 4–6 — получи 1 Знание; 1–3 — потеряй 2 Энергии.',
            cost: { money: 1 },
            check: { success: [4, 5, 6], failure: [1, 2, 3] },
            success: { reward: { knowledge: 1 } },
            failure: { loss: { energy: 2 } },
          },
          {
            key: 'all',
            label: '3. Оставить все Деньги',
            sourceText: 'Либо оставь все свои Деньги, если есть хотя бы 1 Деньги.',
            requires: { money: 1 },
            costAllMoney: true,
          },
          {
            key: 'cloak',
            label: '4. Получить плащ',
            sourceText: 'Получи Походный плащ.',
            grantsArtifact: 'ARTIFACT-01',
          },
        ],
      },
    ],
    shortcuts: [],
    tasks: [
      {
        id: 'TASK-forest-01',
        locationCode: 'forest',
        number: 1,
        title: 'Кольца старого дерева',
        format: 'solo',
        formatText: 'Самостоятельно · Письмо',
        playerBlocks: [],
        rewardText: '1 Энергия',
        reward: { energy: 1 },
        star: false,
        gmBlocks: [],
        gmDraft: false,
        status: 'CONFIRMED',
      },
      {
        id: 'TASK-forest-02',
        locationCode: 'forest',
        number: 2,
        title: 'Несправедливая надпись',
        format: 'group',
        playerBlocks: [],
        rewardText: '1 Знание + 1 Связь',
        reward: { knowledge: 1, connections: 1 },
        star: true,
        gmBlocks: [],
        gmDraft: false,
        status: 'CONFIRMED',
      },
    ],
    oilSets: [
      {
        id: 'OIL-forest-s1',
        locationCode: 'forest',
        sphere: 1,
        question: 'Вопрос',
        items: Array.from({ length: 7 }, (_, i) => ({ name: `Масло ${i + 1}`, note: '' })),
        status: 'CONFIRMED',
      },
    ],
    artifacts: ARTIFACTS,
    values: [],
    meditations: [],
    resources: [],
  };
  return buildIndex(bundle);
}

function setup(): { state: GameSession; index: ContentIndex } {
  const index = fixture();
  const state = createSession({
    id: 's1',
    playerNames: ['Аня', 'Боря', 'Вера', 'Гоша', 'Даша'],
    at: AT,
    contentVersion: 'test',
    artifacts: ARTIFACTS,
  });
  return { state, index };
}

/** Ставит активного путника на Базар в состояние «после практики, перед выходом». */
function atBazaar(state: GameSession, index: ContentIndex): GameSession {
  const next = run(
    state,
    {
      type: 'ADJUST_RESOURCES',
      playerId: 'p1',
      deltas: { money: 6, energy: 3, time: 3 },
      reason: 'подготовка',
      at: AT,
    },
    index,
  );
  const player = next.players[0]!;
  player.locationCode = 'bazaar';
  player.phase = 'atLocation';
  next.activePlayerId = 'p1';
  return next;
}

function run(state: GameSession, command: Command, index: ContentIndex): GameSession {
  return applyCommand(state, command, index).state;
}

function at(state: GameSession, playerId: string): GameSession {
  return { ...state, activePlayerId: playerId };
}

/** Доводит партию до практики: старт, земля, сфера, карточка. */
function toPractice(state: GameSession, index: ContentIndex, taskNumber = 1): GameSession {
  let next = run(state, { type: 'START_TURN', playerId: 'p1', at: AT }, index);
  next = run(next, { type: 'SET_START_LOCATION', value: 1, at: AT }, index);
  next = run(next, { type: 'SET_SPHERE', value: 1, at: AT }, index);
  next = run(next, { type: 'DRAW_TASK', value: taskNumber, at: AT }, index);
  return next;
}

/** Завершает практику и передаёт очередь: дорога начинается со следующей очереди. */
function completeAndContinue(state: GameSession, index: ContentIndex, reward: 'base' | 'manual' = 'base'): GameSession {
  const completed = run(state, { type: 'COMPLETE_TASK', reward, at: AT }, index);
  const ended = run(completed, { type: 'END_TURN', at: AT }, index);
  return run(ended, { type: 'START_TURN', playerId: 'p1', at: AT }, index);
}

function withResources(
  state: GameSession,
  index: ContentIndex,
  playerId: string,
  deltas: Record<string, number>,
): GameSession {
  return run(state, { type: 'ADJUST_RESOURCES', playerId, deltas, reason: 'подготовка теста', at: AT }, index);
}

describe('создание партии', () => {
  it('пять путников, нулевые ресурсы, пустая история', () => {
    const { state } = setup();
    expect(state.players).toHaveLength(5);
    expect(state.players[0]?.name).toBe('Аня');
    expect(state.players[0]?.resources.energy).toBe(0);
    expect(state.players[0]?.resources.connections).toBe(0);
    expect(state.players[0]?.introConnectionAwarded).toBe(false);
    expect(state.status).toBe('setup');
    expect(state.dice).toHaveLength(0);
  });

  it('знакомство при создании партии даёт каждому одну Связь', () => {
    const index = fixture();
    const state = createSession({
      id: 'intro',
      playerNames: ['Аня', 'Боря', 'Вера', 'Гоша', 'Даша'],
      at: AT,
      contentVersion: 'test',
      artifacts: ARTIFACTS,
      introAwarded: true,
    });

    for (const player of state.players) {
      expect(player.introConnectionAwarded, player.name).toBe(true);
      expect(player.resources.connections, player.name).toBe(1);
    }
    // Повторно начислять нельзя.
    expect(() =>
      applyCommand(state, { type: 'AWARD_INTRO', playerId: 'p1', at: AT }, index),
    ).toThrowError(/уже начислена/);
  });
});

describe('стартовая очередь', () => {
  it('идёт от стартового D6 к сфере и карточке', () => {
    const { state, index } = setup();
    let next = run(state, { type: 'START_TURN', playerId: 'p1', at: AT }, index);
    expect(next.players[0]?.phase).toBe('awaitStartLocation');

    next = run(next, { type: 'SET_START_LOCATION', value: 1, at: AT }, index);
    expect(next.players[0]?.locationCode).toBe('forest');
    expect(next.players[0]?.phase).toBe('awaitSphere');

    next = run(next, { type: 'SET_SPHERE', value: 1, at: AT }, index);
    expect(next.players[0]?.phase).toBe('awaitTask');
    expect(next.players[0]?.visits[0]?.sphere).toBe(1);

    next = run(next, { type: 'DRAW_TASK', value: 1, at: AT }, index);
    expect(next.players[0]?.phase).toBe('practice');
    expect(next.players[0]?.pendingTask?.number).toBe(1);
    expect(next.dice.map((roll) => roll.kind)).toEqual(['D6', 'D9', 'D20']);
  });

  it('стартовый D6 не может указать Базар', () => {
    const { state, index } = setup();
    let next = run(state, { type: 'START_TURN', playerId: 'p1', at: AT }, index);
    next = run(next, { type: 'SET_START_LOCATION', value: 6, at: AT }, index);
    expect(next.players[0]?.locationCode).toBe('flower');
    expect(next.players[0]?.locationCode).not.toBe('bazaar');
  });

  it('неверное значение кубика отклоняется', () => {
    const { state, index } = setup();
    let next = run(state, { type: 'START_TURN', playerId: 'p1', at: AT }, index);
    expect(() => applyCommand(next, { type: 'SET_START_LOCATION', value: 7, at: AT }, index)).toThrowError(EngineError);
    next = run(next, { type: 'SET_START_LOCATION', value: 1, at: AT }, index);
    expect(() => applyCommand(next, { type: 'SET_SPHERE', value: 10, at: AT }, index)).toThrowError(EngineError);
  });
});

describe('карточка и награда', () => {
  it('начисляет ровно пакет и засчитывает посещение один раз', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);

    const player = next.players[0]!;
    expect(player.resources.energy).toBe(1);
    expect(player.visits.filter((visit) => visit.completed)).toHaveLength(1);
    expect(player.phase).toBe('atLocation');
    expect(player.completedTaskNumbers.forest).toEqual([1]);
  });

  it('повторный номер этой карточки требует переброса D20', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);

    // Возвращаемся к выдаче карточки в той же земле.
    next = { ...next, players: next.players.map((p) => (p.id === 'p1' ? { ...p, phase: 'awaitSphere' } : p)) };
    next = run(next, { type: 'SET_SPHERE', value: 1, at: AT }, index);
    expect(() => applyCommand(next, { type: 'DRAW_TASK', value: 1, at: AT }, index)).toThrowError(/уже выполнена/);
    const ok = run(next, { type: 'DRAW_TASK', value: 2, at: AT }, index);
    expect(ok.players[0]?.pendingTask?.number).toBe(2);
  });

  it('третье основное посещение ведёт к финалу', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    const player = next.players[0]!;
    player.visits = [
      ...player.visits,
      { id: 'v-old-1', locationCode: 'bridge', kind: 'main', sphere: 1, completed: true, countsAsMain: true, createdAt: AT },
      { id: 'v-old-2', locationCode: 'flower', kind: 'main', sphere: 1, completed: true, countsAsMain: true, createdAt: AT },
    ];
    // Завершение третьего посещения сразу переводит к финалу: очередь не передаём,
    // потому что до выбора третьего масла передача блокируется.
    const finished = run(next, { type: 'COMPLETE_TASK', reward: 'base', at: AT }, index);
    expect(finished.players[0]?.phase).toBe('alchemist');
    expect(finished.players[0]?.pendingOil?.sphere).toBe(1);

    const ended = run(finished, { type: 'SET_OIL', oilName: 'Масло 1', at: AT }, index);
    const nextTurn = run(ended, { type: 'END_TURN', at: AT }, index);
    const again = run(nextTurn, { type: 'START_TURN', playerId: 'p1', at: AT }, index);
    expect(again.players[0]?.phase).toBe('alchemist');
  });
});

describe('дорога и оплата', () => {
  it('без ресурсов полная цена недоступна', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    expect(() => applyCommand(next, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index)).toThrowError(
      /Не хватает/,
    );
  });

  it('оплата списывается один раз, движение требует нужное число кубиков', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    next = withResources(next, index, 'p1', { energy: 3, money: 5, time: 3 });
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    next = run(next, { type: 'PAY_TRAVEL', transport: 'cart', at: AT }, index);

    const player = next.players[0]!;
    expect(player.resources.energy).toBe(3); // 4 − 1
    expect(player.resources.money).toBe(1); // 5 − 4
    expect(player.traversal?.transport).toBe('cart');

    expect(() => applyCommand(next, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index)).toThrowError(
      /уже оплачен/i,
    );
    expect(() => applyCommand(next, { type: 'MOVE', dice: [3], at: AT }, index)).toThrowError(/кубиков: 2/);
  });

  it('промежуточная клетка не активирует событие, конечная — открывает', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    next = withResources(next, index, 'p1', { energy: 3, time: 3 });
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    next = run(next, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index);

    // Проходим мимо клетки 2 (событие) и останавливаемся на 3.
    const passed = run(next, { type: 'MOVE', dice: [3], at: AT }, index);
    expect(passed.players[0]?.activeEvent).toBeUndefined();
    expect(passed.players[0]?.phase).toBe('road');
    expect(passed.players[0]?.traversal?.offset).toBe(3);

    // Следующая очередь: шаг на 4 — вход в землю, а не клетка N+1.
    expect(passed.players[0]?.oilDue).toBeDefined();
    const nextTurn = run(passed, { type: 'START_TURN', playerId: 'p1', at: AT }, index);
    expect(nextTurn.players[0]?.phase).toBe('oil');
    const oiled = run(nextTurn, { type: 'SET_OIL', oilName: 'Масло 3', at: AT }, index);
    const entered = run(oiled, { type: 'MOVE', dice: [1], at: AT }, index);
    expect(entered.players[0]?.locationCode).toBe('bridge');
    expect(entered.players[0]?.traversal).toBeUndefined();
    // Второе перемещение перехода — карточка новой земли в эту же очередь.
    expect(entered.players[0]?.phase).toBe('awaitSphere');
  });

  it('точное попадание на событие открывает сцену и последствия ложатся в ресурсы', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    next = withResources(next, index, 'p1', { energy: 3, time: 3, knowledge: 2 });
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    next = run(next, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index);
    next = run(next, { type: 'MOVE', dice: [2], at: AT }, index);

    expect(next.players[0]?.phase).toBe('event');
    expect(next.players[0]?.activeEvent?.eventId).toBe('EVENT-D1-2');

    next = run(next, { type: 'RESOLVE_EVENT', variantKey: 'win', diceValue: 5, deltas: { knowledge: 1 }, at: AT }, index);
    expect(next.players[0]?.phase).toBe('road');
    expect(next.players[0]?.resources.knowledge).toBe(3);
    expect(next.players[0]?.playedEventIds).toContain('EVENT-D1-2');
  });

  it('осёл прибавляет 2 шага', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    next = withResources(next, index, 'p1', { energy: 3, money: 3, time: 3 });
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    next = run(next, { type: 'PAY_TRAVEL', transport: 'donkey', at: AT }, index);
    // 2 + 2 = 4 = N + 1: вход первым перемещением.
    next = run(next, { type: 'MOVE', dice: [2], at: AT }, index);
    expect(next.players[0]?.locationCode).toBe('bridge');
    expect(next.players[0]?.oilDue).toBeDefined();
    expect(next.players[0]?.deferredTask).toBeDefined();
    expect(next.players[0]?.phase).toBe('atLocation');
  });
});

describe('масло', () => {
  it('выбор масла обязателен и берётся из подборки', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    next = withResources(next, index, 'p1', { energy: 3, time: 3 });
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    next = run(next, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index);
    next = run(next, { type: 'MOVE', dice: [1], at: AT }, index);

    const player = next.players[0]!;
    // Масло не выбирается сразу после выхода: оно отложено до начала очереди.
    expect(player.oilDue?.locationCode).toBe('forest');
    expect(player.oilDue?.sphere).toBe(1);
    expect(player.pendingOil).toBeUndefined();

    const ended = run(next, { type: 'END_TURN', at: AT }, index);
    const started = run(ended, { type: 'START_TURN', playerId: 'p1', at: AT }, index);
    expect(started.players[0]?.phase).toBe('oil');
    expect(started.players[0]?.pendingOil?.locationCode).toBe('forest');

    expect(() => applyCommand(started, { type: 'SET_OIL', oilName: 'Нет такого', at: AT }, index)).toThrowError(/подборке/);

    const withOil = run(started, { type: 'SET_OIL', oilName: 'Масло 3', at: AT }, index);
    expect(withOil.players[0]?.oils).toHaveLength(1);
    expect(withOil.players[0]?.oils[0]?.oilName).toBe('Масло 3');
    expect(withOil.players[0]?.pendingOil).toBeUndefined();
  });
});

describe('очередь и ресурсы', () => {
  it('пауза даёт 2 Энергии и 1 Время, подработка меняет ресурсы', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);

    const paused = run(next, { type: 'PAUSE', at: AT }, index);
    expect(paused.players[0]?.resources.energy).toBe(3);
    expect(paused.players[0]?.resources.time).toBe(1);
    expect(paused.players[0]?.phase).toBe('idle');

    const withCost = withResources(next, index, 'p1', { energy: 1, time: 1 });
    const worked = run(withCost, { type: 'SIDE_JOB', at: AT }, index);
    expect(worked.players[0]?.resources.energy).toBe(1);
    expect(worked.players[0]?.resources.time).toBe(0);
    expect(worked.players[0]?.resources.money).toBe(2);
  });

  it('остаток не уходит в минус', () => {
    const { state, index } = setup();
    const next = run(
      state,
      { type: 'ADJUST_RESOURCES', playerId: 'p2', deltas: { energy: -5, money: 2 }, reason: 'тест', at: AT },
      index,
    );
    expect(next.players[1]?.resources.energy).toBe(0);
    expect(next.players[1]?.resources.money).toBe(2);
  });

  it('передача очереди идёт по порядку и пропускает завершивших', () => {
    const { state, index } = setup();
    let next = run(state, { type: 'START_TURN', playerId: 'p1', at: AT }, index);
    next = run(next, { type: 'SET_START_LOCATION', value: 1, at: AT }, index);
    next = run(next, { type: 'SET_SPHERE', value: 1, at: AT }, index);
    next = run(next, { type: 'DRAW_TASK', value: 1, at: AT }, index);
    next = completeAndContinue(next, index);
    next = run(next, { type: 'END_TURN', at: AT }, index);
    expect(next.activePlayerId).toBeUndefined();
    expect(next.turn.index).toBe(1);

    next = run(next, { type: 'START_TURN', playerId: 'p2', at: AT }, index);
    expect(next.turn.index).toBe(1);
    // completeAndContinue уже передал очередь и открыл вторую, поэтому здесь третья.
    expect(next.turn.number).toBe(3);
  });

  it('личный запрос сохраняется и очищается', () => {
    const { state, index } = setup();
    const saved = run(
      state,
      { type: 'SET_NOTES', playerId: 'p3', note: '  Хочу понять, чего боюсь  ', at: AT },
      index,
    );
    expect(saved.players[2]?.notes).toBe('Хочу понять, чего боюсь');

    const cleared = run(saved, { type: 'SET_NOTES', playerId: 'p3', note: '   ', at: AT }, index);
    expect(cleared.players[2]?.notes).toBeUndefined();
  });

  it('Партия не разрешает действие без активной очереди', () => {
    const { state, index } = setup();
    expect(() => applyCommand(state, { type: 'PAUSE', at: AT }, index)).toThrowError(/Очередь не начата/);
  });
});

describe('подготовка партии', () => {
  it('стартовая Связь даётся один раз', () => {
    const { state, index } = setup();
    const next = run(state, { type: 'AWARD_INTRO', playerId: 'p1', at: AT }, index);
    expect(next.players[0]?.resources.connections).toBe(1);
    expect(next.players[0]?.introConnectionAwarded).toBe(true);
    expect(() => applyCommand(next, { type: 'AWARD_INTRO', playerId: 'p1', at: AT }, index)).toThrowError(
      /уже начислена/,
    );
  });

  it('стартовые запасы вносятся тремя D6, Знания остаются нулевыми', () => {
    const { state, index } = setup();
    const next = run(
      state,
      { type: 'SET_START_ROLLS', playerId: 'p2', energy: 4, money: 2, time: 6, at: AT },
      index,
    );
    const player = next.players[1]!;
    expect(player.resources).toMatchObject({ energy: 4, money: 2, time: 6, knowledge: 0 });
    expect(player.startRolls).toEqual({ energy: 4, money: 2, time: 6 });
    expect(next.dice).toHaveLength(3);
    expect(() =>
      applyCommand(next, { type: 'SET_START_ROLLS', playerId: 'p2', energy: 1, money: 1, time: 1, at: AT }, index),
    ).toThrowError(/уже внесены/);
  });

  it('стартовый бросок вне диапазона отклоняется', () => {
    const { state, index } = setup();
    expect(() =>
      applyCommand(
        state,
        { type: 'SET_START_ROLLS', playerId: 'p1', energy: 7, money: 2, time: 2, at: AT },
        index,
      ),
    ).toThrowError(/1…6/);
  });
});

describe('Базар, подсказки и артефакты', () => {
  it('услуги Базара списывают полную цену и дают свой обмен', () => {
    const { state, index } = setup();
    const start = atBazaar(state, index);

    const guild = run(start, { type: 'BAZAAR_SERVICE', service: 'guild', at: AT }, index);
    expect(guild.players[0]?.resources.money).toBe(8);
    expect(guild.players[0]?.resources.energy).toBe(2);
    expect(guild.players[0]?.resources.time).toBe(2);

    const cartographer = run(
      withResources(start, index, 'p1', { money: 2 }),
      { type: 'BAZAAR_SERVICE', service: 'cartographer', at: AT },
      index,
    );
    expect(cartographer.players[0]?.resources.knowledge).toBe(1);
    expect(cartographer.players[0]?.resources.money).toBe(7);

    const poor = withResources(start, index, 'p1', { money: -10, energy: -10, time: -10 });
    expect(() => applyCommand(poor, { type: 'BAZAAR_SERVICE', service: 'guild', at: AT }, index)).toThrowError(
      /Не хватает/,
    );
  });

  it('услуги Базара недоступны вне Базара', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    expect(next.players[0]?.locationCode).toBe('forest');
    expect(() => applyCommand(next, { type: 'BAZAAR_SERVICE', service: 'guild', at: AT }, index)).toThrowError(
      /только на Базаре/,
    );
    expect(() => applyCommand(next, { type: 'BUY_ARTIFACT', artifactId: 'ARTIFACT-01', at: AT }, index)).toThrowError(
      /только на Базаре/,
    );
  });

  it('покупка закрытого артефакта стоит пять Денег и уменьшает общий запас', () => {
    const { state, index } = setup();
    const start = atBazaar(state, index);
    const bought = run(start, { type: 'BUY_ARTIFACT', artifactId: 'ARTIFACT-01', at: AT }, index);

    expect(bought.players[0]?.resources.money).toBe(1);
    expect(bought.players[0]?.artifacts[0]?.artifactId).toBe('ARTIFACT-01');
    expect(bought.artifactSupply['ARTIFACT-01']).toBe(0);
    expect(() =>
      applyCommand(bought, { type: 'BUY_ARTIFACT', artifactId: 'ARTIFACT-01', at: AT }, index),
    ).toThrowError(/не осталось/);
  });

  it('разовый артефакт возвращается в общий запас после применения', () => {
    const { state, index } = setup();
    const start = atBazaar(state, index);
    const bought = run(start, { type: 'BUY_ARTIFACT', artifactId: 'ARTIFACT-03', at: AT }, index);
    const holding = bought.players[0]?.artifacts[0];
    expect(holding?.oneShot).toBe(true);

    const used = run(bought, { type: 'USE_ARTIFACT', holdingId: holding!.id, at: AT }, index);
    expect(used.players[0]?.artifacts).toHaveLength(0);
    expect(used.artifactSupply['ARTIFACT-03']).toBe(1);
  });

  it('подсказка: одна за посещение и одна за проход дороги', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);

    next = run(next, { type: 'USE_HINT', deck: 'values', at: AT }, index);
    expect(next.players[0]?.visits[0]?.hintUsed).toBe(true);
    expect(() => applyCommand(next, { type: 'USE_HINT', deck: 'metaphor', at: AT }, index)).toThrowError(
      /уже использована/,
    );

    next = completeAndContinue(next, index);
    next = withResources(next, index, 'p1', { energy: 2, time: 2 });
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    next = run(next, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index);
    next = run(next, { type: 'MOVE', dice: [1], at: AT }, index);

    next = run(next, { type: 'USE_HINT', deck: 'metaphor', at: AT }, index);
    expect(next.players[0]?.traversal?.hintUsed).toBe(true);
    expect(() => applyCommand(next, { type: 'USE_HINT', deck: 'values', at: AT }, index)).toThrowError(
      /уже использована/,
    );
  });
});

/** Выдаёт артефакт путнику без похода на Базар — только для проверок движка. */
function withArtifact(state: GameSession, artifactId: string): GameSession {
  const next = structuredClone(state) as GameSession;
  const player = next.players[0]!;
  player.artifacts.push({ id: `a-test-${artifactId}`, artifactId, oneShot: false, active: true });
  return next;
}

/** Доводит путника до встречи на клетке 2 дороги Д1. */
function atEvent(state: GameSession, index: ContentIndex): GameSession {
  let next = toPractice(state, index, 1);
  next = completeAndContinue(next, index);
  next = withResources(next, index, 'p1', { energy: 5, time: 5, knowledge: 2 });
  next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
  next = run(next, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index);
  next = run(next, { type: 'MOVE', dice: [2], at: AT }, index);
  return next;
}

describe('артефакты с однозначным эффектом', () => {
  it('Плащ убирает плату Энергией за переход, Время остаётся', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    next = withResources(next, index, 'p1', { time: 3, energy: -1 });
    next = withArtifact(next, 'ARTIFACT-01');
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);

    const paid = run(next, { type: 'PAY_TRAVEL', transport: 'walk', cloak: true, at: AT }, index);
    expect(paid.players[0]?.resources.energy).toBe(0);
    expect(paid.players[0]?.resources.time).toBe(2);
    expect(paid.players[0]?.traversal?.paid).toBe(true);
  });

  it('без Плаща плата Энергией обязательна', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    next = withResources(next, index, 'p1', { time: 3, energy: -1 });
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    expect(() => applyCommand(next, { type: 'PAY_TRAVEL', transport: 'walk', cloak: true, at: AT }, index)).toThrowError(
      /плаща/i,
    );
    expect(() => applyCommand(next, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index)).toThrowError(
      /Не хватает/,
    );
  });

  it('Плащ предотвращает до 2 Энергии в событии один раз на дороге', () => {
    const { state, index } = setup();
    let next = atEvent(state, index);
    next = withArtifact(next, 'ARTIFACT-01');
    const before = next.players[0]?.resources.energy ?? 0;
    expect(before).toBe(5);

    const resolved = run(
      next,
      { type: 'RESOLVE_EVENT', variantKey: 'lose', diceValue: 2, deltas: { energy: -3 }, cloakProtection: true, at: AT },
      index,
    );
    expect(resolved.players[0]?.resources.energy).toBe(3);
    expect(resolved.players[0]?.traversal?.cloakUsed).toBe(true);

    // Второе событие на той же дороге: защита уже израсходована.
    const again = structuredClone(resolved) as GameSession;
    const player = again.players[0]!;
    player.phase = 'event';
    player.activeEvent = {
      eventId: 'EVENT-D1-2',
      roadId: 'ROAD-1',
      cellNumber: 2,
      reason: 'landing',
      resolved: false,
    };
    expect(() =>
      applyCommand(
        again,
        { type: 'RESOLVE_EVENT', variantKey: 'lose', deltas: { energy: -1 }, cloakProtection: true, at: AT },
        index,
      ),
    ).toThrowError(/уже использована/);
  });

  it('Компас добавляет 2 шага и срабатывает один раз на дороге', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    next = withResources(next, index, 'p1', { energy: 3, time: 3 });
    next = withArtifact(next, 'ARTIFACT-02');
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    next = run(next, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index);

    const moved = run(next, { type: 'MOVE', dice: [1], compassAdjustment: 2, at: AT }, index);
    expect(moved.players[0]?.traversal?.offset).toBe(3);
    expect(moved.players[0]?.traversal?.compassUsed).toBe(true);

    const nextTurn = run(moved, { type: 'START_TURN', playerId: 'p1', at: AT }, index);
    const oiled = run(nextTurn, { type: 'SET_OIL', oilName: 'Масло 3', at: AT }, index);
    expect(() =>
      applyCommand(oiled, { type: 'MOVE', dice: [1], compassAdjustment: 2, at: AT }, index),
    ).toThrowError(/уже применён/);
  });

  it('Компас без владения и уменьшение ниже одной клетки отклоняются', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    next = withResources(next, index, 'p1', { energy: 3, time: 3 });
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    next = run(next, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index);

    expect(() => applyCommand(next, { type: 'MOVE', dice: [1], compassAdjustment: 2, at: AT }, index)).toThrowError(
      /компаса/i,
    );

    const withCompass = withArtifact(next, 'ARTIFACT-02');
    expect(() =>
      applyCommand(withCompass, { type: 'MOVE', dice: [1], compassAdjustment: -2, at: AT }, index),
    ).toThrowError(/ниже одной клетки/);
  });
});

describe('Фонарь следопыта', () => {
  function onRoad(state: GameSession, index: ContentIndex): GameSession {
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    next = withResources(next, index, 'p1', { energy: 2, time: 2 });
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    next = run(next, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index);
    next = run(next, { type: 'MOVE', dice: [3], at: AT }, index);
    return next;
  }

  it('открывает встречу рядом без перемещения фишки', () => {
    const { state, index } = setup();
    const road = onRoad(state, index);
    const offsetBefore = road.players[0]?.traversal?.offset;

    expect(() =>
      applyCommand(road, { type: 'LANTERN_OPEN', eventId: 'EVENT-D1-2', at: AT }, index),
    ).toThrowError(/Фонаря/);

    const withLantern = withArtifact(road, 'ARTIFACT-09');
    const opened = run(withLantern, { type: 'LANTERN_OPEN', eventId: 'EVENT-D1-2', at: AT }, index);

    expect(opened.players[0]?.phase).toBe('event');
    expect(opened.players[0]?.activeEvent?.reason).toBe('lantern');
    expect(opened.players[0]?.traversal?.offset).toBe(offsetBefore);
  });

  it('не открывает уже разыгранную встречу', () => {
    const { state, index } = setup();
    const withLantern = withArtifact(onRoad(state, index), 'ARTIFACT-09');
    const opened = run(withLantern, { type: 'LANTERN_OPEN', eventId: 'EVENT-D1-2', at: AT }, index);
    const resolved = run(opened, { type: 'RESOLVE_EVENT', variantKey: 'win', at: AT }, index);

    expect(resolved.players[0]?.phase).toBe('road');
    expect(() =>
      applyCommand(resolved, { type: 'LANTERN_OPEN', eventId: 'EVENT-D1-2', at: AT }, index),
    ).toThrowError(/уже разыграна/);
  });

  it('вне дороги и на границе отправления не работает', () => {
    const { state, index } = setup();
    const practice = toPractice(state, index, 1);
    const withLantern = withArtifact(practice, 'ARTIFACT-09');
    expect(() =>
      applyCommand(withLantern, { type: 'LANTERN_OPEN', eventId: 'EVENT-D1-2', at: AT }, index),
    ).toThrowError(/недоступно/);
  });
});

describe('Склянка и Знак', () => {
  it('Склянка даёт дополнительное масло и возвращается в запас', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = withArtifact(next, 'ARTIFACT-14');
    const visitsBefore = next.players[0]?.visits.length ?? 0;

    const used = run(next, { type: 'BOTTLE_USE', landValue: 1, sphereValue: 1, at: AT }, index);
    const player = used.players[0]!;

    expect(player.pendingOil).toEqual({ locationCode: 'forest', sphere: 1, reason: 'bottle' });
    expect(player.artifacts).toHaveLength(0);
    expect(used.artifactSupply['ARTIFACT-14']).toBe(2); // 1 в запасе + вернувшаяся
    expect(player.visits).toHaveLength(visitsBefore);

    const withOil = run(used, { type: 'SET_OIL', oilName: 'Масло 1', at: AT }, index);
    expect(withOil.players[0]?.oils[0]?.reason).toBe('bottle');
    expect(withOil.players[0]?.oils).toHaveLength(1);
  });

  it('Склянка требует переброса при 8 и наличия предмета', () => {
    const { state, index } = setup();
    const next = toPractice(state, index, 1);

    expect(() =>
      applyCommand(next, { type: 'BOTTLE_USE', landValue: 1, sphereValue: 1, at: AT }, index),
    ).toThrowError(/Склянки/);

    const withBottle = withArtifact(next, 'ARTIFACT-14');
    expect(() =>
      applyCommand(withBottle, { type: 'BOTTLE_USE', landValue: 8, sphereValue: 1, at: AT }, index),
    ).toThrowError(/заново/);
    expect(() =>
      applyCommand(withBottle, { type: 'BOTTLE_USE', landValue: 1, sphereValue: 10, at: AT }, index),
    ).toThrowError(/D9/);
  });

  it('Знак заменяет бросок D6 гарантированным исходом', () => {
    const { state, index } = setup();
    const event = atEvent(state, index);

    expect(() =>
      applyCommand(event, { type: 'RESOLVE_EVENT', variantKey: 'win', guaranteed: true, at: AT }, index),
    ).toThrowError(/Знака/);

    const withSign = withArtifact(event, 'ARTIFACT-12');
    const resolved = run(withSign, { type: 'RESOLVE_EVENT', variantKey: 'win', guaranteed: true, at: AT }, index);
    expect(resolved.players[0]?.phase).toBe('road');
    expect(resolved.players[0]?.activeEvent?.resolved).toBe(true);
    expect(resolved.players[0]?.activeEvent?.diceValue).toBeUndefined();
  });
});

describe('Переводная стрелка', () => {
  it('из земли выбирает дорогу без броска D6, переход оплачивается обычным порядком', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    next = withResources(next, index, 'p1', { energy: 2, time: 2 });
    next = withArtifact(next, 'ARTIFACT-06');

    const chosen = run(next, { type: 'ARROW_USE', targetRoadCode: 'Д2', increasing: true, at: AT }, index);
    expect(chosen.players[0]?.pendingRoad?.roadCode).toBe('Д2');
    expect(chosen.players[0]?.artifacts).toHaveLength(0);
    expect(chosen.artifactSupply['ARTIFACT-06']).toBe(2);

    const paid = run(chosen, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index);
    expect(paid.players[0]?.traversal?.roadCode).toBe('Д2');
    expect(paid.players[0]?.traversal?.increasing).toBe(true);
    expect(paid.players[0]?.traversal?.paid).toBe(true);
  });

  it('из земли нельзя начать дорогу с чужого конца', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    next = withArtifact(next, 'ARTIFACT-06');

    expect(() =>
      applyCommand(next, { type: 'ARROW_USE', targetRoadCode: 'Д1', increasing: false, at: AT }, index),
    ).toThrowError(/только от той земли/);
  });

  it('посреди дороги переносит на тот же номер и требует явного решения по Q10', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    next = withResources(next, index, 'p1', { energy: 3, time: 3 });
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    next = run(next, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index);
    next = run(next, { type: 'MOVE', dice: [1], at: AT }, index);
    expect(next.players[0]?.traversal?.offset).toBe(1);

    next = withArtifact(next, 'ARTIFACT-06');
    expect(() =>
      applyCommand(next, { type: 'ARROW_USE', targetRoadCode: 'Д2', increasing: true, at: AT }, index),
    ).toThrowError(/Q10/);

    const moved = run(
      next,
      { type: 'ARROW_USE', targetRoadCode: 'Д2', increasing: true, acknowledgeQ10: true, at: AT },
      index,
    );
    expect(moved.players[0]?.traversal?.roadCode).toBe('Д2');
    expect(moved.players[0]?.traversal?.offset).toBe(1);
    expect(moved.players[0]?.phase).toBe('road');
  });
});

describe('Кость, Грамота, Печать и Кошель', () => {
  function onRoad(state: GameSession, index: ContentIndex, transport: 'walk' | 'donkey' = 'walk'): GameSession {
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    next = withResources(next, index, 'p1', { energy: 3, money: 3, time: 3 });
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    next = run(next, { type: 'PAY_TRAVEL', transport, at: AT }, index);
    return next;
  }

  it('Кость заменяет бросок движения названным числом и возвращается в запас', () => {
    const { state, index } = setup();
    const road = withArtifact(onRoad(state, index), 'ARTIFACT-10');

    const moved = run(road, { type: 'MOVE', dice: [1], bone: true, at: AT }, index);
    expect(moved.players[0]?.traversal?.offset).toBe(1);
    expect(moved.players[0]?.artifacts.some((item) => item.artifactId === 'ARTIFACT-10')).toBe(false);
    expect(moved.artifactSupply['ARTIFACT-10']).toBe(2);
  });

  it('Кость не сочетается с перевозкой и Компасом', () => {
    const { state, index } = setup();
    const donkey = withArtifact(onRoad(state, index, 'donkey'), 'ARTIFACT-10');
    expect(() => applyCommand(donkey, { type: 'MOVE', dice: [2], bone: true, at: AT }, index)).toThrowError(
      /ускорением перевозки/,
    );

    const walk = withArtifact(onRoad(state, index), 'ARTIFACT-10');
    expect(() =>
      applyCommand(walk, { type: 'MOVE', dice: [1], bone: true, compassAdjustment: 2, at: AT }, index),
    ).toThrowError(/Компас/i);
  });

  it('Грамота даёт один обмен в очередь и полную цену', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    next = withResources(next, index, 'p1', { money: 2, time: 1 });
    next = withArtifact(next, 'ARTIFACT-07');

    const exchanged = run(next, { type: 'CHARTER_EXCHANGE', exchange: 'money-time', at: AT }, index);
    expect(exchanged.players[0]?.resources.money).toBe(0);
    expect(exchanged.players[0]?.resources.time).toBe(2);

    expect(() =>
      applyCommand(exchanged, { type: 'CHARTER_EXCHANGE', exchange: 'money-time', at: AT }, index),
    ).toThrowError(/уже дала обмен/);

    const nextTurn = run(exchanged, { type: 'END_TURN', at: AT }, index);
    const back = run(nextTurn, { type: 'START_TURN', playerId: 'p1', at: AT }, index);
    const again = run(
      withResources(back, index, 'p1', { money: 2 }),
      { type: 'CHARTER_EXCHANGE', exchange: 'money-time', at: AT },
      index,
    );
    expect(again.players[0]?.resources.time).toBe(3);
  });

  it('Печать снижает цену в Деньгах до нуля', () => {
    const { state, index } = setup();
    const bazaar = withArtifact(atBazaar(state, index), 'ARTIFACT-05');

    const served = run(
      bazaar,
      { type: 'BAZAAR_SERVICE', service: 'cartographer', sealDiscount: true, at: AT },
      index,
    );
    expect(served.players[0]?.resources.money).toBe(6);
    expect(served.players[0]?.resources.knowledge).toBe(1);
    expect(served.players[0]?.artifacts.some((item) => item.artifactId === 'ARTIFACT-05')).toBe(false);

    const bought = run(
      withArtifact(atBazaar(state, index), 'ARTIFACT-05'),
      { type: 'BUY_ARTIFACT', artifactId: 'ARTIFACT-01', sealDiscount: true, at: AT },
      index,
    );
    expect(bought.players[0]?.resources.money).toBe(3);
  });

  it('Кошель сохраняет до 4 Денег вынужденной потери', () => {
    const { state, index } = setup();
    let next = atEvent(state, index);
    next = withResources(next, index, 'p1', { money: 10 });
    next = withArtifact(next, 'ARTIFACT-11');

    const resolved = run(
      next,
      { type: 'RESOLVE_EVENT', variantKey: 'lose', deltas: { money: -6 }, purseProtection: true, at: AT },
      index,
    );
    expect(resolved.players[0]?.resources.money).toBe(8);
    expect(resolved.players[0]?.artifacts.some((item) => item.artifactId === 'ARTIFACT-11')).toBe(false);
  });
});

describe('Свиток хранителя и подарки', () => {
  it('Свиток оставляет две карты из общего запаса и сдаётся', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = withArtifact(next, 'ARTIFACT-04');
    const supplyBefore = next.artifactSupply['ARTIFACT-01'] ?? 0;

    const used = run(next, { type: 'SCROLL_USE', artifactIds: ['ARTIFACT-01', 'ARTIFACT-03'], at: AT }, index);
    const player = used.players[0]!;
    const ids = player.artifacts.map((item) => item.artifactId);

    expect(ids).toContain('ARTIFACT-01');
    expect(ids).toContain('ARTIFACT-03');
    expect(ids).not.toContain('ARTIFACT-04');
    expect(used.artifactSupply['ARTIFACT-01']).toBe(supplyBefore - 1);
    expect(used.artifactSupply['ARTIFACT-04']).toBe(2);
  });

  it('Свиток требует две разные карты и не берёт сам себя', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = withArtifact(next, 'ARTIFACT-04');

    expect(() => applyCommand(next, { type: 'SCROLL_USE', artifactIds: ['ARTIFACT-01'] as never, at: AT }, index)).toThrowError(
      /ровно две/,
    );
    expect(() =>
      applyCommand(next, { type: 'SCROLL_USE', artifactIds: ['ARTIFACT-01', 'ARTIFACT-01'], at: AT }, index),
    ).toThrowError(/две разные/);
    expect(() =>
      applyCommand(next, { type: 'SCROLL_USE', artifactIds: ['ARTIFACT-04', 'ARTIFACT-01'], at: AT }, index),
    ).toThrowError(/не входят/);
  });

  it('подарок с фиксированной наградой начисляется без ввода последствий', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    next = withResources(next, index, 'p1', { energy: 3, time: 3 });
    next = run(next, { type: 'CHOOSE_ROAD', value: 5, at: AT }, index);
    next = run(next, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index);
    next = run(next, { type: 'MOVE', dice: [3], at: AT }, index);
    expect(next.players[0]?.activeEvent?.eventId).toBe('EVENT-D2-3');
    expect(next.players[0]?.resources.money).toBe(0);

    const resolved = run(next, { type: 'RESOLVE_EVENT', variantKey: 'v1', at: AT }, index);
    expect(resolved.players[0]?.resources.money).toBe(2);
    expect(resolved.players[0]?.activeEvent?.appliedDelta).toEqual({ money: 2 });
  });
});

describe('порядок очереди', () => {
  it('ведущий может изменить порядок, активный путник остаётся активным', () => {
    const { state, index } = setup();
    const started = run(state, { type: 'START_TURN', playerId: 'p2', at: AT }, index);
    expect(started.activePlayerId).toBe('p2');

    const reordered = run(
      started,
      { type: 'SET_ORDER', playerIds: ['p3', 'p1', 'p2', 'p5', 'p4'], at: AT },
      index,
    );
    expect(reordered.players.map((player) => player.id)).toEqual(['p3', 'p1', 'p2', 'p5', 'p4']);
    expect(reordered.activePlayerId).toBe('p2');
    expect(reordered.turn.index).toBe(2);
  });

  it('порядок без активного путника сохраняет следующего', () => {
    const { state, index } = setup();
    const reordered = run(
      state,
      { type: 'SET_ORDER', playerIds: ['p5', 'p4', 'p3', 'p2', 'p1'], at: AT },
      index,
    );
    expect(reordered.players[reordered.turn.index]?.id).toBe('p1');
  });

  it('неполный или повторяющийся список отклоняется', () => {
    const { state, index } = setup();
    expect(() =>
      applyCommand(state, { type: 'SET_ORDER', playerIds: ['p1', 'p2'], at: AT }, index),
    ).toThrowError(/всех путников/);
    expect(() =>
      applyCommand(state, { type: 'SET_ORDER', playerIds: ['p1', 'p1', 'p2', 'p3', 'p4'], at: AT }, index),
    ).toThrowError(/всех путников/);
  });
});

describe('решения владельца: выход, пауза, Стрелка, выдача', () => {
  it('досрочный выход сохраняет накопленное и не засчитывает посещения', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);

    const finished = run(next, { type: 'FINISH_EARLY', at: AT }, index);
    const player = finished.players[0]!;
    expect(player.finished).toBe(true);
    expect(player.finishedEarly).toBe(true);
    expect(player.phase).toBe('finished');
    expect(player.visits.filter((visit) => visit.countsAsMain && visit.completed)).toHaveLength(1);
    expect(player.resources.energy).toBe(1);
  });

  it('пауза сохраняет выбранную дорогу до оплаты', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    next = withResources(next, index, 'p1', { energy: 3, time: 3 });
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    expect(next.players[0]?.pendingRoad?.roadCode).toBe('Д1');

    const paused = run(next, { type: 'PAUSE', at: AT }, index);
    expect(paused.players[0]?.pendingRoad?.roadCode).toBe('Д1');

    const ended = run(paused, { type: 'END_TURN', at: AT }, index);
    const again = run(ended, { type: 'START_TURN', playerId: 'p1', at: AT }, index);
    expect(again.players[0]?.pendingRoad?.roadCode).toBe('Д1');

    const paid = run(again, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index);
    expect(paid.players[0]?.traversal?.roadCode).toBe('Д1');
  });

  it('после Стрелки Компас и защита Плаща считаются неиспользованными на новой дороге', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    next = withResources(next, index, 'p1', { energy: 3, time: 3 });
    next = withArtifact(next, 'ARTIFACT-02');
    next = withArtifact(next, 'ARTIFACT-01');
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    next = run(next, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index);
    next = run(next, { type: 'MOVE', dice: [1], compassAdjustment: 2, at: AT }, index);
    expect(next.players[0]?.traversal?.compassUsed).toBe(true);

    next = withArtifact(next, 'ARTIFACT-06');
    const moved = run(
      next,
      { type: 'ARROW_USE', targetRoadCode: 'Д2', increasing: true, acknowledgeQ10: true, at: AT },
      index,
    );
    expect(moved.players[0]?.traversal?.roadCode).toBe('Д2');
    expect(moved.players[0]?.traversal?.compassUsed).toBe(false);
    expect(moved.players[0]?.traversal?.cloakUsed).toBe(false);
    expect(moved.players[0]?.traversal?.arrowTransferred).toBe(true);
  });

  it('после переноса Стрелкой Фонарь не открывает новые встречи', () => {
    const { state, index } = setup();
    let next = toPractice(state, index, 1);
    next = completeAndContinue(next, index);
    next = withResources(next, index, 'p1', { energy: 3, time: 3 });
    next = withArtifact(next, 'ARTIFACT-06');
    next = withArtifact(next, 'ARTIFACT-09');
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    next = run(next, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index);
    next = run(next, { type: 'MOVE', dice: [1], at: AT }, index);
    next = run(
      next,
      { type: 'ARROW_USE', targetRoadCode: 'Д2', increasing: true, acknowledgeQ10: true, at: AT },
      index,
    );

    expect(() =>
      applyCommand(next, { type: 'LANTERN_OPEN', eventId: 'EVENT-D2-3', at: AT }, index),
    ).toThrowError(/Стрелкой/);
  });

  it('при пустом запасе артефакт выдаётся словами и не уходит в минус', () => {
    const { state, index } = setup();
    const bazaar = atBazaar(state, index);
    bazaar.artifactSupply['ARTIFACT-01'] = 0;

    expect(() =>
      applyCommand(bazaar, { type: 'BUY_ARTIFACT', artifactId: 'ARTIFACT-01', at: AT }, index),
    ).toThrowError(/словесную выдачу/);

    const verbal = run(
      bazaar,
      { type: 'BUY_ARTIFACT', artifactId: 'ARTIFACT-01', verbal: true, at: AT },
      index,
    );
    expect(verbal.players[0]?.artifacts.some((item) => item.artifactId === 'ARTIFACT-01')).toBe(true);
    expect(verbal.artifactSupply['ARTIFACT-01']).toBe(0);
  });
});

describe('Медальон второго дыхания', () => {
  function onRoadWithMedallion(state: GameSession, index: ContentIndex): GameSession {
    let next = completeAndContinue(toPractice(state, index, 1), index);
    next = withResources(next, index, 'p1', { energy: 4, time: 4 });
    next = withArtifact(next, 'ARTIFACT-13');
    next = run(next, { type: 'MEDALLION_USE', at: AT }, index);
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    next = run(next, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index);
    return next;
  }

  it('даёт два действия в очередь и возвращается в запас', () => {
    const { state, index } = setup();
    const next = onRoadWithMedallion(state, index);
    const player = next.players[0]!;

    expect(player.actionsLeft).toBe(2);
    expect(player.artifacts.some((item) => item.artifactId === 'ARTIFACT-13')).toBe(false);

    const first = run(next, { type: 'MOVE', dice: [1], at: AT }, index);
    expect(first.players[0]?.actionsLeft).toBe(1);
    expect(first.players[0]?.traversal?.offset).toBe(1);

    const second = run(first, { type: 'MOVE', dice: [1], at: AT }, index);
    expect(second.players[0]?.actionsLeft).toBe(0);
    expect(second.players[0]?.traversal?.offset).toBe(2);
    expect(second.players[0]?.phase).toBe('event');
  });

  it('без Медальона второе действие в ту же очередь недоступно', () => {
    const { state, index } = setup();
    let next = completeAndContinue(toPractice(state, index, 1), index);
    next = withResources(next, index, 'p1', { energy: 4, time: 4 });
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    next = run(next, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index);
    next = run(next, { type: 'MOVE', dice: [1], at: AT }, index);

    expect(() => applyCommand(next, { type: 'MOVE', dice: [1], at: AT }, index)).toThrowError(/действие уже выполнено/);
  });

  it('пауза считается одним из двух действий', () => {
    const { state, index } = setup();
    let next = completeAndContinue(toPractice(state, index, 1), index);
    next = withResources(next, index, 'p1', { energy: 4, time: 4 });
    next = withArtifact(next, 'ARTIFACT-13');
    next = run(next, { type: 'MEDALLION_USE', at: AT }, index);

    const paused = run(next, { type: 'PAUSE', at: AT }, index);
    expect(paused.players[0]?.actionsLeft).toBe(1);
    expect(paused.players[0]?.phase).toBe('atLocation');

    const road = run(paused, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    expect(road.players[0]?.pendingRoad?.roadCode).toBe('Д1');
  });

  it('вторая новая карточка за очередь откладывается', () => {
    const { state, index } = setup();
    let next = completeAndContinue(toPractice(state, index, 1), index);
    next = withResources(next, index, 'p1', { energy: 4, time: 4 });
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    next = run(next, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index);
    next = run(next, { type: 'MOVE', dice: [1], at: AT }, index);
    // Первое движение откладывает масло до начала следующей очереди.
    expect(next.players[0]?.oilDue).toBeDefined();

    // Следующая очередь: игрок уже начал карточку в этой очереди.
    let turn = run(next, { type: 'END_TURN', at: AT }, index);
    turn = run(turn, { type: 'START_TURN', playerId: 'p1', at: AT }, index);
    turn = run(turn, { type: 'SET_OIL', oilName: 'Масло 3', at: AT }, index);
    const player = turn.players[0]!;
    player.newCardsThisTurn = 1;

    const arrived = run(turn, { type: 'MOVE', dice: [3], at: AT }, index);
    expect(arrived.players[0]?.locationCode).toBe('bridge');
    expect(arrived.players[0]?.deferredTask).toBeDefined();
    expect(arrived.players[0]?.phase).toBe('atLocation');
  });

  it('Медальон нельзя применить после первого действия', () => {
    const { state, index } = setup();
    let next = completeAndContinue(toPractice(state, index, 1), index);
    next = withResources(next, index, 'p1', { energy: 4, time: 4 });
    next = withArtifact(next, 'ARTIFACT-13');
    next = run(next, { type: 'CHOOSE_ROAD', value: 1, at: AT }, index);
    next = run(next, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index);
    next = run(next, { type: 'MOVE', dice: [1], at: AT }, index);

    expect(() => applyCommand(next, { type: 'MEDALLION_USE', at: AT }, index)).toThrowError(/в начале очереди/);
  });
});

describe('разобранные варианты события', () => {
  function atArgument(state: GameSession, index: ContentIndex, knowledge = 3, money = 3): GameSession {
    let next = completeAndContinue(toPractice(state, index, 1), index);
    next = withResources(next, index, 'p1', { energy: 5, time: 5, money: money - 1, knowledge });
    next = run(next, { type: 'CHOOSE_ROAD', value: 5, at: AT }, index);
    next = run(next, { type: 'PAY_TRAVEL', transport: 'walk', at: AT }, index);
    next = run(next, { type: 'MOVE', dice: [4], at: AT }, index);
    return next;
  }

  it('порог не списывается, награда начисляется', () => {
    const { state, index } = setup();
    const event = atArgument(state, index, 3);
    expect(event.players[0]?.activeEvent?.eventId).toBe('EVENT-D2-4');
    expect(event.players[0]?.resources.knowledge).toBe(3);

    const resolved = run(event, { type: 'RESOLVE_OPTION', optionKey: 'judge', at: AT }, index);
    expect(resolved.players[0]?.resources.knowledge).toBe(4);
    expect(resolved.players[0]?.phase).toBe('road');
    expect(resolved.players[0]?.playedEventIds).toContain('EVENT-D2-4');
  });

  it('проверка D6: успех даёт пакет, провал — потерю, цена списывается всегда', () => {
    const { state, index } = setup();
    const event = atArgument(state, index, 3, 3);
    expect(event.players[0]?.resources.money).toBe(2); // 3 − 1 за дорогу

    const success = run(event, { type: 'RESOLVE_OPTION', optionKey: 'pay', diceValue: 5, at: AT }, index);
    expect(success.players[0]?.resources.money).toBe(1);
    expect(success.players[0]?.resources.knowledge).toBe(4);

    const failure = run(event, { type: 'RESOLVE_OPTION', optionKey: 'pay', diceValue: 2, at: AT }, index);
    expect(failure.players[0]?.resources.money).toBe(1);
    expect(failure.players[0]?.resources.energy).toBe(3);
  });

  it('без броска проверка не разрешается', () => {
    const { state, index } = setup();
    const event = atArgument(state, index);
    expect(() =>
      applyCommand(event, { type: 'RESOLVE_OPTION', optionKey: 'pay', at: AT }, index),
    ).toThrowError(/D6/);
  });

  it('не хватает цены — вариант недоступен', () => {
    const { state, index } = setup();
    let event = atArgument(state, index, 3, 3);
    event = run(
      event,
      { type: 'ADJUST_RESOURCES', playerId: 'p1', deltas: { money: -10 }, reason: 'тест', at: AT },
      index,
    );
    expect(() =>
      applyCommand(event, { type: 'RESOLVE_OPTION', optionKey: 'pay', diceValue: 4, at: AT }, index),
    ).toThrowError(/нужно/);
  });

  it('при невыполненном пороге ведущий может сыграть вариант с предупреждением', () => {
    const { state, index } = setup();
    const event = atArgument(state, index, 0);
    const result = applyCommand(event, { type: 'RESOLVE_OPTION', optionKey: 'judge', at: AT }, index);
    expect(result.log.some((entry) => /условие варианта не выполнено/.test(entry.text))).toBe(true);
    expect(result.state.players[0]?.resources.knowledge).toBe(1);
  });

  it('«все свои Деньги» списывает весь остаток', () => {
    const { state, index } = setup();
    const event = atArgument(state, index, 3, 4);
    expect(event.players[0]?.resources.money).toBe(3);

    const resolved = run(event, { type: 'RESOLVE_OPTION', optionKey: 'all', at: AT }, index);
    expect(resolved.players[0]?.resources.money).toBe(0);
    expect(resolved.players[0]?.phase).toBe('road');
  });

  it('вариант выдаёт артефакт из общего запаса', () => {
    const { state, index } = setup();
    const event = atArgument(state, index);
    expect(event.artifactSupply['ARTIFACT-01']).toBe(1);

    const resolved = run(event, { type: 'RESOLVE_OPTION', optionKey: 'cloak', at: AT }, index);
    expect(resolved.players[0]?.artifacts.some((item) => item.artifactId === 'ARTIFACT-01')).toBe(true);
    expect(resolved.artifactSupply['ARTIFACT-01']).toBe(0);
  });

  it('вариант выдаёт артефакт словами, если карточек не осталось', () => {
    const { state, index } = setup();
    let event = atArgument(state, index);
    event.artifactSupply['ARTIFACT-01'] = 0;

    const resolved = run(event, { type: 'RESOLVE_OPTION', optionKey: 'cloak', at: AT }, index);
    expect(resolved.players[0]?.artifacts.some((item) => item.artifactId === 'ARTIFACT-01')).toBe(true);
    expect(resolved.artifactSupply['ARTIFACT-01']).toBe(0);
  });
});

describe('детерминизм', () => {
  it('одинаковый вход даёт одинаковое состояние', () => {
    const { state, index } = setup();
    const first = toPractice(state, index, 1);
    const second = toPractice(state, index, 1);
    expect(first).toEqual(second);
    expect(at(first, 'p1').players[0]?.phase).toBe('practice');
  });
});
