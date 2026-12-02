/**
 * Локальная база IndexedDB через Dexie.
 *
 * localStorage основной базой не используется: нужны транзакции, объём и
 * версионирование схемы. Миграции выполняются только вперёд.
 */

import Dexie, { type Table } from 'dexie';
import type { GameSession } from '../engine/types';

export interface MetaRow {
  key: string;
  value: unknown;
}

export interface ContentRow {
  key: string;
  version: string;
  items: unknown[];
}

export interface SessionRow {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  schemaVersion: number;
  contentVersion: string;
  state: GameSession;
}

export interface ResolutionRow {
  id?: number;
  sessionId: string;
  seq: number;
  at: string;
  type: string;
  label: string;
  /** Снимок состояния до действия — основа корректной отмены. */
  before: GameSession;
  after: GameSession;
  undone?: boolean;
}

export interface SettingRow {
  key: string;
  value: unknown;
}

export const DB_NAME = 'zemi-istoka-console';
export const SCHEMA_VERSION = 1;

export class ConsoleDB extends Dexie {
  meta!: Table<MetaRow, string>;
  content!: Table<ContentRow, string>;
  sessions!: Table<SessionRow, string>;
  resolutions!: Table<ResolutionRow, number>;
  settings!: Table<SettingRow, string>;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(SCHEMA_VERSION).stores({
      meta: 'key',
      content: 'key, version',
      sessions: 'id, updatedAt',
      resolutions: '++id, sessionId, undone',
      settings: 'key',
    });
  }
}

export const db = new ConsoleDB();

export async function readMeta<T>(key: string, fallback: T): Promise<T> {
  const row = await db.meta.get(key);
  return (row?.value as T | undefined) ?? fallback;
}

export async function writeMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}

export async function readSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key);
  return (row?.value as T | undefined) ?? fallback;
}

export async function writeSetting(key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value });
}
