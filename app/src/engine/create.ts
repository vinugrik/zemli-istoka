/** Создание новой партии: пять путников и ведущий. */

import type { ArtifactDef } from '../content/schema';
import { zeroResources } from './resources';
import { CURRENT_SCHEMA_VERSION } from './migrate';
import type { GameSession, PlayerState } from './types';

export const DEFAULT_SCHEMA_VERSION = CURRENT_SCHEMA_VERSION;
export const RULES_REVISION = 'S25 / 2026-12-01';

export interface CreateSessionOptions {
  id: string;
  playerNames: string[];
  at: string;
  contentVersion: string;
  artifacts: ArtifactDef[];
  rulesRevision?: string;
  /** Знакомство уже проведено: каждому +1 Связь и отметка, что повторно не начислять. */
  introAwarded?: boolean;
}

export function createPlayer(id: string, name: string, introAwarded = false): PlayerState {
  const resources = zeroResources();
  if (introAwarded) resources.connections = 1;
  return {
    id,
    name,
    resources,
    introConnectionAwarded: introAwarded,
    startRolls: {},
    phase: 'idle',
    startLocationDone: false,
    visits: [],
    completedTaskNumbers: {},
    playedEventIds: [],
    artifacts: [],
    oils: [],
    finished: false,
  };
}

export function createSession(options: CreateSessionOptions): GameSession {
  const { id, playerNames, at, contentVersion, artifacts } = options;
  const players = playerNames.map((name, index) =>
    createPlayer(`p${index + 1}`, name || `Игрок ${index + 1}`, options.introAwarded ?? false),
  );

  const artifactSupply: Record<string, number> = {};
  for (const artifact of artifacts) artifactSupply[artifact.id] = 1;

  return {
    id,
    schemaVersion: DEFAULT_SCHEMA_VERSION,
    contentVersion,
    rulesRevision: options.rulesRevision ?? RULES_REVISION,
    createdAt: at,
    updatedAt: at,
    status: 'setup',
    players,
    turn: { index: 0, round: 1, number: 0 },
    artifactSupply,
    dice: [],
    settings: { showDraft: false },
  };
}
