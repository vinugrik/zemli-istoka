/**
 * Сборка контента из сгенерированных JSON-файлов.
 *
 * Данные лежат отдельными чанками и подгружаются динамически: при обычном
 * запуске, когда каталог уже скопирован в IndexedDB, двухмегабайтный JSON
 * карточек вообще не читается и не разбирается. Это заметно ускоряет холодный
 * старт на iPhone.
 */

import type { ContentBundle, ContentMeta } from './schema';
import { buildIndex } from './build';

import metaJson from './data/meta.json';
import fingerprintJson from './data/fingerprint.json';

const meta = metaJson as unknown as ContentMeta;

export const CONTENT_VERSION: string = `${meta.version ?? '0'}.${fingerprintJson.hash ?? '0'}`;

async function loadParts(): Promise<{
  locations: ContentBundle['locations'];
  spheres: ContentBundle['spheres'];
  roads: ContentBundle['roads'];
  events: ContentBundle['events'];
  shortcuts: ContentBundle['shortcuts'];
  tasks: ContentBundle['tasks'];
  oilSets: ContentBundle['oilSets'];
  artifacts: ContentBundle['artifacts'];
  values: ContentBundle['values'];
  meditations: ContentBundle['meditations'];
  resources: ContentBundle['resources'];
  scenario: ContentBundle['scenario'];
  intro: ContentBundle['intro'];
  sphereSpots: ContentBundle['sphereSpots'];
}> {
  const [
    locations,
    spheres,
    roads,
    events,
    shortcuts,
    tasks,
    oilSets,
    artifacts,
    values,
    meditations,
    resources,
    scenario,
    intro,
    sphereSpots,
  ] = await Promise.all([
    import('./data/locations.json'),
    import('./data/spheres.json'),
    import('./data/roads.json'),
    import('./data/events.json'),
    import('./data/shortcuts.json'),
    import('./data/tasks.json'),
    import('./data/oilsets.json'),
    import('./data/artifacts.json'),
    import('./data/values.json'),
    import('./data/meditations.json'),
    import('./data/resources.json'),
    import('./data/scenario.json'),
    import('./data/intro.json'),
    import('./data/sphere-spots.json'),
  ]);

  return {
    locations: locations.default as unknown as ContentBundle['locations'],
    spheres: spheres.default as unknown as ContentBundle['spheres'],
    roads: roads.default as unknown as ContentBundle['roads'],
    events: events.default as unknown as ContentBundle['events'],
    shortcuts: shortcuts.default as unknown as ContentBundle['shortcuts'],
    tasks: tasks.default as unknown as ContentBundle['tasks'],
    oilSets: oilSets.default as unknown as ContentBundle['oilSets'],
    artifacts: artifacts.default as unknown as ContentBundle['artifacts'],
    values: values.default as unknown as ContentBundle['values'],
    meditations: meditations.default as unknown as ContentBundle['meditations'],
    resources: resources.default as unknown as ContentBundle['resources'],
    scenario: scenario.default as unknown as ContentBundle['scenario'],
    intro: intro.default as unknown as ContentBundle['intro'],
    sphereSpots: sphereSpots.default as unknown as ContentBundle['sphereSpots'],
  };
}

/** Полный каталог. Вызывать только когда он действительно нужен. */
export async function loadContentBundle(): Promise<ContentBundle> {
  const parts = await loadParts();
  return { meta, ...parts, rules: await loadRules() };
}
async function loadRules(): Promise<ContentBundle['rules']> {
  try {
    const module = await import('./data/rules.json');
    return module.default as unknown as ContentBundle['rules'];
  } catch {
    return [];
  }
}

export function emptyBundle(): ContentBundle {
  return {
    meta: { version: '0', generatedAt: '', counts: {} },
    locations: [],
    spheres: [],
    roads: [],
    events: [],
    shortcuts: [],
    tasks: [],
    oilSets: [],
    artifacts: [],
    values: [],
    meditations: [],
    resources: [],
    rules: [],
    scenario: [],
    sphereSpots: [],
  };
}

export function indexOf(bundle: ContentBundle) {
  return buildIndex(bundle);
}

export * from './build';
export * from './schema';
