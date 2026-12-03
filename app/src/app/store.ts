/**
 * Единое состояние интерфейса.
 *
 * Порядок записи: расчёт движком → транзакция в IndexedDB → обновление экрана.
 * Обратного порядка нет, поэтому «на экране есть, в базе нет» невозможно.
 */

import { useSyncExternalStore } from 'react';
import { buildIndex, emptyBundle, type ContentIndex } from '../content';
import { applyCommand } from '../engine/reduce';
import { EngineError, type Command, type GameSession } from '../engine/types';
import type { ResolutionRow, SessionRow } from '../storage/db';
import { ensureContentSeeded, loadContent } from '../storage/contentSeed';
import {
  ACTIVE_SESSION_KEY,
  buildBackup,
  commitAction,
  createNewSession,
  deleteSession,
  importBackup,
  listHistory,
  listSessions,
  loadSession,
  parseBackup,
  setActiveSession,
  undoLastAction,
} from '../storage/sessionRepo';
import { readMeta, readSetting, writeSetting } from '../storage/db';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';
export type Tab = 'turn' | 'players' | 'catalog' | 'history' | 'settings';
export type FontScale = 'normal' | 'large' | 'xlarge';

export interface Message {
  kind: 'error' | 'info';
  text: string;
}

interface AppState {
  ready: boolean;
  bootError?: string;
  sessions: SessionRow[];
  session: GameSession | null;
  history: ResolutionRow[];
  saveState: SaveState;
  message?: Message;
  index: ContentIndex;
  tab: Tab;
  /** Куда открыть каталог по нажатию на локацию, сферу или карточку в шапке. */
  catalogTarget?: CatalogTarget;
  catalogNonce: number;
  contentCounts: Record<string, number>;
  fontScale: FontScale;
  lastBackupAt?: string;
}

export type CatalogSection =
  | 'locations'
  | 'spheres'
  | 'roads'
  | 'events'
  | 'tasks'
  | 'oils'
  | 'artifacts'
  | 'values'
  | 'rules'
  | 'meditations';

export interface CatalogTarget {
  section: CatalogSection;
  locationCode?: string;
  sphere?: number;
  itemId?: string;
}

const initialState: AppState = {
  ready: false,
  sessions: [],
  session: null,
  history: [],
  saveState: 'idle',
  index: buildIndex(emptyBundle()),
  tab: 'turn',
  catalogNonce: 0,
  contentCounts: {},
  fontScale: 'normal',
};

let savedTimer: ReturnType<typeof setTimeout> | undefined;

function applyFontScale(scale: FontScale): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.fontScale = scale;
}

class AppStore {
  private state: AppState = initialState;
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): AppState => this.state;

  private set(patch: Partial<AppState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }

  async boot(): Promise<void> {
    try {
      await ensureContentSeeded();
      const loaded = await loadContent();
      this.set({
        index: loaded.index,
        contentCounts: {
          locations: loaded.bundle.locations.length,
          roads: loaded.bundle.roads.length,
          events: loaded.bundle.events.length,
          tasks: loaded.bundle.tasks.length,
          oils: loaded.bundle.oilSets.length,
          artifacts: loaded.bundle.artifacts.length,
          values: loaded.bundle.values.length,
        },
      });
      await this.refreshSessions();

      // Восстановление после прерывания: открываем последнюю активную партию,
      // чтобы ведущий продолжил с последнего сохранённого состояния.
      const activeId = await readMeta<string>(ACTIVE_SESSION_KEY, '');
      if (activeId) {
        const row = await loadSession(activeId);
        if (row) {
          const history = await listHistory(row.id);
          this.set({ session: row.state, history, tab: 'turn' });
        }
      }

      const fontScale = await readSetting<FontScale>('fontScale', 'normal');
      applyFontScale(fontScale);
      const lastBackupAt = await readSetting<string>('lastBackupAt', '');
      this.set({ fontScale, lastBackupAt: lastBackupAt || undefined, ready: true });
    } catch (error) {
      this.set({ ready: true, bootError: describe(error) });
    }
  }

  async refreshSessions(): Promise<void> {
    const sessions = await listSessions();
    this.set({ sessions });
  }

  setTab(tab: Tab): void {
    this.set({ tab });
  }

  /** Открыть каталог сразу на нужном разделе/земле/сфере/карточке. */
  openCatalog(target: CatalogTarget): void {
    this.set({
      tab: 'catalog',
      catalogTarget: target,
      catalogNonce: this.state.catalogNonce + 1,
    });
  }

  async setFontScale(scale: FontScale): Promise<void> {
    applyFontScale(scale);
    this.set({ fontScale: scale });
    try {
      await writeSetting('fontScale', scale);
    } catch {
      // Настройка не критична: интерфейс уже применён, запись можно повторить.
    }
  }

  clearMessage(): void {
    this.set({ message: undefined });
  }

  private fail(error: unknown): void {
    const text =
      error instanceof EngineError
        ? `${error.message}${error.questionCode ? ` [${error.questionCode}]` : ''}`
        : describe(error);
    this.set({ message: { kind: 'error', text } });
  }

  async createGame(names: string[]): Promise<boolean> {
    try {
      const row = await createNewSession(names);
      await this.refreshSessions();
      await this.openGame(row.id);
      return true;
    } catch (error) {
      this.fail(error);
      return false;
    }
  }

  async openGame(id: string): Promise<void> {
    try {
      const row = await loadSession(id);
      if (!row) throw new Error('Партия не найдена');
      await setActiveSession(id);
      const history = await listHistory(id);
      this.set({ session: row.state, history, tab: 'turn', saveState: 'idle' });
    } catch (error) {
      this.fail(error);
    }
  }

  closeGame(): void {
    this.set({ session: null, history: [], message: undefined });
  }

  async run(command: Command): Promise<boolean> {
    const session = this.state.session;
    if (!session) return false;
    let next: GameSession;
    let label: string;
    try {
      const result = applyCommand(session, command, this.state.index);
      next = result.state;
      label = result.log.map((entry) => entry.text).join(' · ') || command.type;
    } catch (error) {
      this.fail(error);
      return false;
    }

    this.set({ saveState: 'saving', message: undefined });
    try {
      await commitAction(session.id, next, session, { type: command.type, label, at: command.at });
      this.set({ session: next, saveState: 'saved' });
      if (savedTimer) clearTimeout(savedTimer);
      savedTimer = setTimeout(() => this.set({ saveState: 'idle' }), 1600);
      void this.reloadHistory(session.id);
      return true;
    } catch (error) {
      this.set({ saveState: 'error' });
      this.fail(error);
      return false;
    }
  }

  private async reloadHistory(sessionId: string): Promise<void> {
    const history = await listHistory(sessionId);
    this.set({ history });
  }

  async undo(): Promise<void> {
    const session = this.state.session;
    if (!session) return;
    this.set({ saveState: 'saving' });
    try {
      const restored = await undoLastAction(session.id, new Date().toISOString());
      if (!restored) {
        this.set({ saveState: 'idle', message: { kind: 'info', text: 'Отменять нечего' } });
        return;
      }
      this.set({ session: restored, saveState: 'saved' });
      await this.reloadHistory(session.id);
      if (savedTimer) clearTimeout(savedTimer);
      savedTimer = setTimeout(() => this.set({ saveState: 'idle' }), 1600);
    } catch (error) {
      this.set({ saveState: 'error' });
      this.fail(error);
    }
  }

  async removeSession(id: string): Promise<void> {
    try {
      await deleteSession(id);
      await this.refreshSessions();
      if (this.state.session?.id === id) this.set({ session: null, history: [] });
    } catch (error) {
      this.fail(error);
    }
  }

  async exportBackup(): Promise<string | null> {
    const session = this.state.session;
    if (!session) return null;
    const history = await listHistory(session.id);
    const backup = buildBackup(session, history);
    const at = new Date().toISOString();
    try {
      await writeSetting('lastBackupAt', at);
      this.set({ lastBackupAt: at });
    } catch {
      // Дата копии не критична: сам файл уже сформирован.
    }
    return JSON.stringify(backup);
  }

  async importBackupText(text: string): Promise<boolean> {
    try {
      const backup = parseBackup(text);
      const row = await importBackup(backup);
      await this.refreshSessions();
      await this.openGame(row.id);
      this.set({ message: { kind: 'info', text: 'Резервная копия восстановлена отдельной партией' } });
      return true;
    } catch (error) {
      this.fail(error);
      return false;
    }
  }
}

function describe(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export const store = new AppStore();

export function useApp(): AppState {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
