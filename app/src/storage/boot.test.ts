import { beforeEach, describe, expect, it } from 'vitest';
import { CONTENT_VERSION, EXPECTED_COUNTS, loadContentBundle, buildIndex } from '../content';
import { applyCommand } from '../engine/reduce';
import type { Command, GameSession } from '../engine/types';
import { ensureContentSeeded, loadContent } from './contentSeed';
import { db } from './db';
import { commitAction, createNewSession, listHistory, loadSession, setActiveSession, undoLastAction } from './sessionRepo';
import { store } from '../app/store';

const AT = '2026-12-01T10:00:00.000Z';
const NAMES = ['Аня', 'Боря', 'Вера', 'Гоша', 'Даша'];

describe('полный запуск приложения', () => {
  beforeEach(async () => {
    await db.sessions.clear();
    await db.resolutions.clear();
    await db.meta.clear();
    await db.content.clear();
  });

  it('контент копируется в базу один раз и читается из неё', async () => {
    expect(await ensureContentSeeded()).toBe(true);
    expect(await ensureContentSeeded()).toBe(false);

    const { bundle, index } = await loadContent();
    expect(bundle.tasks).toHaveLength(EXPECTED_COUNTS.tasks);
    expect(bundle.roads).toHaveLength(EXPECTED_COUNTS.roads);
    expect(bundle.events).toHaveLength(EXPECTED_COUNTS.events);
    expect(index.locationByCode.size).toBeGreaterThanOrEqual(13);

    const meta = await db.meta.get('contentVersion');
    expect(meta?.value).toBe(CONTENT_VERSION);
  });

  it('запуск приложения восстанавливает последнюю активную партию', async () => {
    await ensureContentSeeded();
    const row = await createNewSession(NAMES, AT);

    const first = applyCommand(row.state, { type: 'START_TURN', playerId: 'p1', at: AT }, buildIndex(await loadContentBundle()));
    await commitAction(row.id, first.state, row.state, { type: 'START_TURN', label: 'старт очереди', at: AT });
    await setActiveSession(row.id);

    await store.boot();
    const snapshot = store.getSnapshot();

    expect(snapshot.bootError).toBeUndefined();
    expect(snapshot.ready).toBe(true);
    expect(snapshot.session?.id).toBe(row.id);
    expect(snapshot.session?.activePlayerId).toBe('p1');
    expect(snapshot.index.roadByCode.size).toBe(EXPECTED_COUNTS.roads);
    expect(snapshot.history).toHaveLength(1);
  });

  it('игровой шаг проходит путь: расчёт, запись, чтение, отмена', async () => {
    await ensureContentSeeded();
    const { index } = await loadContent();
    const row = await createNewSession(NAMES, AT);

    const commands: Command[] = [
      { type: 'START_TURN', playerId: 'p1', at: AT },
      { type: 'SET_START_LOCATION', value: 1, at: AT },
      { type: 'SET_SPHERE', value: 1, at: AT },
      { type: 'DRAW_TASK', value: 1, at: AT },
      { type: 'COMPLETE_TASK', reward: 'base', at: AT },
    ];

    let session: GameSession = row.state;
    for (const command of commands) {
      const result = applyCommand(session, command, index);
      await commitAction(session.id, result.state, session, {
        type: command.type,
        label: result.log.map((entry) => entry.text).join(' · ') || command.type,
        at: AT,
      });
      session = result.state;
    }

    const stored = await loadSession(session.id);
    // Действие потрачено на практику: дорога начинается со следующей очереди, поэтому состояние «idle».
    expect(stored?.state.players[0]?.phase).toBe('idle');
    expect(stored?.state.players[0]?.visits.filter((visit) => visit.completed)).toHaveLength(1);

    const history = await listHistory(session.id);
    expect(history).toHaveLength(commands.length);

    const restored = await undoLastAction(session.id, '2026-12-01T11:00:00.000Z');
    expect(restored?.players[0]?.pendingTask).toBeDefined();
    expect(restored?.players[0]?.visits[0]?.completed).toBe(false);
  });
});
