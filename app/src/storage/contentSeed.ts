/** Перенос каталога в локальную базу и загрузка контента из неё. */

import {
  buildIndex,
  CONTENT_VERSION,
  loadContentBundle,
  type ContentBundle,
  type ContentIndex,
} from '../content';
import { db, readMeta } from './db';

const PARTS = [
  'locations',
  'spheres',
  'roads',
  'events',
  'shortcuts',
  'tasks',
  'oilsets',
  'artifacts',
  'values',
  'meditations',
  'resources',
  'rules',
  'scenario',
  'intro',
  'sphereSpots',
] as const;

type PartKey = (typeof PARTS)[number];

function partsOf(bundle: ContentBundle): Record<PartKey, unknown[]> {
  return {
    locations: bundle.locations,
    spheres: bundle.spheres,
    roads: bundle.roads,
    events: bundle.events,
    shortcuts: bundle.shortcuts,
    tasks: bundle.tasks,
    oilsets: bundle.oilSets,
    artifacts: bundle.artifacts,
    values: bundle.values,
    meditations: bundle.meditations,
    resources: bundle.resources,
    rules: bundle.rules ?? [],
    scenario: bundle.scenario ?? [],
    intro: bundle.intro ? [bundle.intro] : [],
    sphereSpots: bundle.sphereSpots ?? [],
  };
}

/**
 * Первый запуск или новая версия каталога: контент копируется в IndexedDB
 * одной транзакцией, чтобы приложение читало материалы из локальной базы.
 */
export async function ensureContentSeeded(): Promise<boolean> {
  const seeded = await readMeta<string>('contentVersion', '');
  const rows = await db.content.toArray();
  const complete =
    rows.length > 0 &&
    PARTS.every((key) => rows.some((row) => row.key === key && row.version === CONTENT_VERSION));
  if (seeded === CONTENT_VERSION && complete) return false;

  const bundle = await loadContentBundle();
  const parts = partsOf(bundle);
  await db.transaction('rw', db.content, db.meta, async () => {
    for (const key of PARTS) {
      await db.content.put({ key, version: CONTENT_VERSION, items: parts[key] });
    }
    await db.meta.put({ key: 'contentVersion', value: CONTENT_VERSION });
  });
  return true;
}

export async function loadContent(): Promise<{ bundle: ContentBundle; index: ContentIndex }> {
  const rows = await db.content.toArray();
  const pick = <T>(key: PartKey): T[] => {
    const row = rows.find((item) => item.key === key);
    return (row?.items ?? []) as T[];
  };

  const bundle: ContentBundle = {
    meta: { version: CONTENT_VERSION, generatedAt: '', counts: {} },
    locations: pick('locations'),
    spheres: pick('spheres'),
    roads: pick('roads'),
    events: pick('events'),
    shortcuts: pick('shortcuts'),
    tasks: pick('tasks'),
    oilSets: pick('oilsets'),
    artifacts: pick('artifacts'),
    values: pick('values'),
    meditations: pick('meditations'),
    resources: pick('resources'),
    rules: pick('rules'),
    scenario: pick('scenario'),
    sphereSpots: pick('sphereSpots'),
  };
  // Вступление хранится одним объектом, а не списком.
  bundle.intro = pick<NonNullable<ContentBundle['intro']>>('intro')[0];

  return { bundle, index: buildIndex(bundle) };
}
