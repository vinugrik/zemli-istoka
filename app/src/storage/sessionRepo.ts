/**
 * Сохранение партии.
 *
 * Одно игровое действие = одна транзакция: снимок состояния и запись истории
 * пишутся вместе. Отмена восстанавливает снимок «до» из последней записи.
 */

import { CONTENT_VERSION, loadContentBundle } from '../content';
import type { GameSession } from '../engine/types';
import { createSession, DEFAULT_SCHEMA_VERSION, RULES_REVISION } from '../engine/create';
import { migrateSession } from '../engine/migrate';
import { db, readMeta, writeMeta, type ResolutionRow, type SessionRow } from './db';

export const ACTIVE_SESSION_KEY = 'activeSessionId';
export const BACKUP_FORMAT = 'zemi-istoka-backup';
export const BACKUP_VERSION = 1;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  schemaVersion: number;
  contentVersion: string;
  exportedAt: string;
  session: GameSession;
  history: ResolutionRow[];
  settings: Record<string, unknown>;
}

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function listSessions(): Promise<SessionRow[]> {
  const rows = await db.sessions.toArray();
  return rows.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

export async function loadSession(id: string): Promise<SessionRow | undefined> {
  const row = await db.sessions.get(id);
  if (!row) return undefined;
  // Партия могла быть создана более старой сборкой: приводим структуру к текущей.
  return { ...row, state: migrateSession(row.state) };
}

export async function createNewSession(playerNames: string[], now = new Date().toISOString()): Promise<SessionRow> {
  const { artifacts } = await loadContentBundle();
  const state = createSession({
    id: newId('s'),
    playerNames,
    at: now,
    contentVersion: CONTENT_VERSION,
    artifacts,
    rulesRevision: RULES_REVISION,
    // Знакомство и «Путник без звания» проводятся до ввода имён:
    // к моменту создания партии каждому уже положена стартовая Связь.
    introAwarded: true,
  });
  const row: SessionRow = {
    id: state.id,
    title: `Партия ${new Date(now).toLocaleDateString('ru-RU')}`,
    createdAt: now,
    updatedAt: now,
    schemaVersion: DEFAULT_SCHEMA_VERSION,
    contentVersion: CONTENT_VERSION,
    state,
  };
  await db.transaction('rw', db.sessions, db.meta, async () => {
    await db.sessions.put(row);
    await db.meta.put({ key: ACTIVE_SESSION_KEY, value: row.id });
  });
  return row;
}

export async function touchSession(row: SessionRow): Promise<void> {
  await db.sessions.put({ ...row, updatedAt: new Date().toISOString() });
}

export async function deleteSession(id: string): Promise<void> {
  await db.transaction('rw', db.sessions, db.resolutions, db.meta, async () => {
    await db.sessions.delete(id);
    const rows = await db.resolutions.where('sessionId').equals(id).toArray();
    await db.resolutions.bulkDelete(rows.map((r) => r.id!).filter((n) => n !== undefined));
    const active = await readMeta<string>(ACTIVE_SESSION_KEY, '');
    if (active === id) await db.meta.put({ key: ACTIVE_SESSION_KEY, value: '' });
  });
}

/**
 * Атомарная запись действия. Вызывается только после успешного расчёта
 * движком: интерфейс обновляет состояние уже после этой записи.
 */
export async function commitAction(
  sessionId: string,
  next: GameSession,
  before: GameSession,
  meta: { type: string; label: string; at: string },
): Promise<void> {
  const row = await db.sessions.get(sessionId);
  if (!row) throw new Error('Партия не найдена');

  await db.transaction('rw', db.sessions, db.resolutions, async () => {
    await db.sessions.put({
      ...row,
      id: next.id,
      updatedAt: next.updatedAt,
      state: next,
      contentVersion: next.contentVersion,
      schemaVersion: next.schemaVersion,
    });
    const seq = await db.resolutions.where('sessionId').equals(sessionId).count();
    await db.resolutions.add({
      sessionId,
      seq: seq + 1,
      at: meta.at,
      type: meta.type,
      label: meta.label,
      before,
      after: next,
    });
  });
}

export async function listHistory(sessionId: string): Promise<ResolutionRow[]> {
  const rows = await db.resolutions.where('sessionId').equals(sessionId).toArray();
  return rows.sort((a, b) => (b.seq ?? 0) - (a.seq ?? 0));
}

/**
 * Отмена последнего действия: восстанавливается снимок «до».
 * Запись об отмене остаётся в истории, чтобы журнал не терял факт правки.
 */
export async function undoLastAction(sessionId: string, at: string): Promise<GameSession | null> {
  const rows = await db.resolutions.where('sessionId').equals(sessionId).toArray();
  // Записи об отмене не участвуют в выборе: иначе вторая отмена вернула бы
  // отменённое действие обратно.
  const candidates = rows
    .filter((row) => !row.undone && row.type !== 'UNDO')
    .sort((a, b) => (b.seq ?? 0) - (a.seq ?? 0));
  const last = candidates[0];
  if (!last) return null;

  const row = await db.sessions.get(sessionId);
  if (!row) throw new Error('Партия не найдена');
  const restored: GameSession = { ...last.before, updatedAt: at };

  await db.transaction('rw', db.sessions, db.resolutions, async () => {
    await db.resolutions.update(last.id!, { undone: true });
    await db.sessions.put({ ...row, state: restored, updatedAt: at });
    const seq = rows.length + 1;
    await db.resolutions.add({
      sessionId,
      seq,
      at,
      type: 'UNDO',
      label: `Отменено: ${last.label}`,
      before: row.state,
      after: restored,
    });
  });
  return restored;
}

export function buildBackup(session: GameSession, history: ResolutionRow[], settings: Record<string, unknown> = {}): BackupFile {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    schemaVersion: session.schemaVersion,
    contentVersion: session.contentVersion,
    exportedAt: new Date().toISOString(),
    session,
    history,
    settings,
  };
}

export function parseBackup(text: string): BackupFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Файл не является корректным JSON');
  }
  const backup = data as Partial<BackupFile>;
  if (backup.format !== BACKUP_FORMAT) throw new Error('Это не резервная копия пульта');
  if (!backup.session || !Array.isArray(backup.session.players)) throw new Error('В копии нет данных партии');
  if (backup.version !== BACKUP_VERSION) throw new Error(`Неизвестная версия копии: ${String(backup.version)}`);
  return backup as BackupFile;
}

/** Импорт создаёт отдельную партию: текущая запись не перезаписывается. */
export async function importBackup(backup: BackupFile): Promise<SessionRow> {
  const now = new Date().toISOString();
  const id = newId('s');
  const state: GameSession = migrateSession({ ...backup.session, id, updatedAt: now });
  const row: SessionRow = {
    id,
    title: `Восстановлено ${new Date(now).toLocaleDateString('ru-RU')}`,
    createdAt: state.createdAt ?? now,
    updatedAt: now,
    schemaVersion: state.schemaVersion ?? DEFAULT_SCHEMA_VERSION,
    contentVersion: state.contentVersion ?? CONTENT_VERSION,
    state,
  };

  await db.transaction('rw', db.sessions, db.resolutions, db.meta, async () => {
    await db.sessions.put(row);
    for (const record of backup.history ?? []) {
      await db.resolutions.add({
        sessionId: id,
        seq: record.seq,
        at: record.at,
        type: record.type,
        label: record.label,
        before: record.before,
        after: record.after,
        undone: record.undone,
      });
    }
    await db.meta.put({ key: ACTIVE_SESSION_KEY, value: id });
  });
  return row;
}

export async function setActiveSession(id: string): Promise<void> {
  await writeMeta(ACTIVE_SESSION_KEY, id);
}
