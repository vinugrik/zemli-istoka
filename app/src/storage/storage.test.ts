import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import {
  buildBackup,
  commitAction,
  createNewSession,
  deleteSession,
  importBackup,
  listHistory,
  loadSession,
  parseBackup,
  undoLastAction,
} from './sessionRepo';
import { applyCommand } from '../engine/reduce';
import { buildIndex, CONTENT_VERSION, loadContentBundle } from '../content';
import { ensureContentSeeded } from './contentSeed';
import type { GameSession } from '../engine/types';

const contentIndex = buildIndex(await loadContentBundle());

const AT = '2026-12-01T10:00:00.000Z';

async function fresh(): Promise<void> {
  await db.sessions.clear();
  await db.resolutions.clear();
  await db.meta.clear();
  await db.content.clear();
}

async function startTurn(session: GameSession): Promise<GameSession> {
  return applyCommand(session, { type: 'START_TURN', playerId: 'p1', at: AT }, contentIndex).state;
}

describe('сохранение партии', () => {
  beforeEach(async () => {
    await fresh();
  });

  it('пересевает контент, если части не хватает', async () => {
    await ensureContentSeeded();
    expect(await ensureContentSeeded()).toBe(false);

    await db.content.delete('intro');
    expect(await ensureContentSeeded()).toBe(true);

    const row = await db.content.get('intro');
    expect(row?.version).toBe(CONTENT_VERSION);
    expect((row?.items as unknown[]).length).toBe(1);
  });

  it('создаёт партию и сохраняет её в базе', async () => {    const row = await createNewSession(['Аня', 'Боря', 'Вера', 'Гоша', 'Даша'], AT);
    const loaded = await loadSession(row.id);
    expect(loaded?.state.players).toHaveLength(5);
    expect(loaded?.contentVersion).toBe(row.contentVersion);
    // Знакомство проведено до ввода имён: каждому по одной Связи.
    expect(loaded?.state.players.every((player) => player.resources.connections === 1)).toBe(true);
    expect(loaded?.state.players.every((player) => player.introConnectionAwarded)).toBe(true);
  });

  it('действие пишется вместе с записью истории', async () => {
    const row = await createNewSession(['Аня', 'Боря', 'Вера', 'Гоша', 'Даша'], AT);
    const next = await startTurn(row.state);

    await commitAction(row.id, next, row.state, { type: 'START_TURN', label: 'Очередь: Аня', at: AT });

    const loaded = await loadSession(row.id);
    expect(loaded?.state.activePlayerId).toBe('p1');

    const history = await listHistory(row.id);
    expect(history).toHaveLength(1);
    expect(history[0]?.label).toBe('Очередь: Аня');
  });

  it('отмена возвращает снимок до действия', async () => {
    const row = await createNewSession(['Аня', 'Боря', 'Вера', 'Гоша', 'Даша'], AT);
    const next = await startTurn(row.state);
    await commitAction(row.id, next, row.state, { type: 'START_TURN', label: 'Очередь: Аня', at: AT });

    const restored = await undoLastAction(row.id, '2026-12-01T11:00:00.000Z');
    expect(restored).not.toBeNull();
    expect(restored?.activePlayerId).toBeUndefined();
    expect(restored?.updatedAt).toBe('2026-12-01T11:00:00.000Z');

    const history = await listHistory(row.id);
    expect(history.some((entry) => entry.type === 'UNDO')).toBe(true);
    const loaded = await loadSession(row.id);
    expect(loaded?.state.activePlayerId).toBeUndefined();
  });

  it('отмена без действий возвращает null', async () => {
    const row = await createNewSession(['Аня', 'Боря', 'Вера', 'Гоша', 'Даша'], AT);
    expect(await undoLastAction(row.id, AT)).toBeNull();
  });

  it('несколько отмен подряд идут вглубь, а не возвращают отменённое', async () => {
    const row = await createNewSession(['Аня', 'Боря', 'Вера', 'Гоша', 'Даша'], AT);

    const first = await startTurn(row.state);
    await commitAction(row.id, first, row.state, { type: 'START_TURN', label: 'старт очереди', at: AT });

    const second = applyCommand(first, { type: 'SET_START_LOCATION', value: 1, at: AT }, contentIndex).state;
    await commitAction(row.id, second, first, { type: 'SET_START_LOCATION', label: 'стартовая земля', at: AT });

    const third = applyCommand(second, { type: 'SET_SPHERE', value: 3, at: AT }, contentIndex).state;
    await commitAction(row.id, third, second, { type: 'SET_SPHERE', label: 'сфера', at: AT });

    const backOne = await undoLastAction(row.id, '2026-12-01T12:00:00.000Z');
    expect(backOne?.players[0]?.phase).toBe('awaitSphere');

    const backTwo = await undoLastAction(row.id, '2026-12-01T12:05:00.000Z');
    expect(backTwo?.players[0]?.phase).toBe('awaitStartLocation');

    const backThree = await undoLastAction(row.id, '2026-12-01T12:10:00.000Z');
    expect(backThree?.activePlayerId).toBeUndefined();

    expect(await undoLastAction(row.id, '2026-12-01T12:15:00.000Z')).toBeNull();
  });
});

describe('резервная копия', () => {
  beforeEach(async () => {
    await fresh();
  });

  it('экспорт и импорт сохраняют состояние и историю', async () => {
    const row = await createNewSession(['Аня', 'Боря', 'Вера', 'Гоша', 'Даша'], AT);
    const next = await startTurn(row.state);
    await commitAction(row.id, next, row.state, { type: 'START_TURN', label: 'Очередь: Аня', at: AT });

    const history = await listHistory(row.id);
    const backup = buildBackup(next, history);
    const text = JSON.stringify(backup);
    const parsed = parseBackup(text);
    expect(parsed.format).toBe('zemi-istoka-backup');

    const imported = await importBackup(parsed);
    expect(imported.id).not.toBe(row.id);
    expect(imported.state.players).toHaveLength(5);
    expect(imported.state.activePlayerId).toBe('p1');

    const importedHistory = await listHistory(imported.id);
    expect(importedHistory).toHaveLength(1);
  });

  it('импорт старой копии поднимает версию структуры', async () => {
    const row = await createNewSession(['Аня', 'Боря', 'Вера', 'Гоша', 'Даша'], AT);
    const legacy = structuredClone(row.state) as unknown as Record<string, unknown>;
    legacy.schemaVersion = 1;
    for (const player of legacy.players as Record<string, unknown>[]) {
      delete player.actionsLeft;
      delete player.newCardsThisTurn;
      delete player.finishedEarly;
    }
    delete legacy.dice;

    const backup = buildBackup(legacy as never, []);
    const imported = await importBackup(parseBackup(JSON.stringify(backup)));
    const loaded = await loadSession(imported.id);

    expect(loaded?.state.schemaVersion).toBe(2);
    expect(loaded?.state.dice).toEqual([]);
    expect(loaded?.state.players).toHaveLength(5);
    expect(loaded?.state.players[0]?.actionsLeft).toBe(1);
  });

  it('битый файл отклоняется', () => {
    expect(() => parseBackup('не json')).toThrowError(/JSON/);
    expect(() => parseBackup(JSON.stringify({ format: 'другое' }))).toThrowError(/резервная копия/);
  });

  it('удаление партии убирает историю', async () => {
    const row = await createNewSession(['Аня', 'Боря', 'Вера', 'Гоша', 'Даша'], AT);
    const next = await startTurn(row.state);
    await commitAction(row.id, next, row.state, { type: 'START_TURN', label: 'Очередь: Аня', at: AT });
    await deleteSession(row.id);
    expect(await loadSession(row.id)).toBeUndefined();
    expect(await listHistory(row.id)).toHaveLength(0);
  });

  it('импорт без файла v1 отклоняется', () => {
    const bad = JSON.stringify({ format: 'zemi-istoka-backup', version: 99, session: { players: [] } });
    expect(() => parseBackup(bad)).toThrowError(/версия/);
  });
});
