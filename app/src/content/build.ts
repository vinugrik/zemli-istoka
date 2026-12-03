/**
 * Индексы контента без загрузки данных.
 *
 * Отдельный модуль: движок и тесты могут работать с любым набором материалов
 * (в том числе синтетическим), не подтягивая сгенерированные JSON-файлы.
 */

import { parseHelperRule } from './helper';
import type {
  ArtifactDef,
  ContentBundle,
  EventDef,
  LocationDef,
  MeditationDef,
  OilSetDef,
  ResourceDef,
  RoadDef,
  RuleSection,
  ScenarioSection,
  ShortcutDef,
  SphereDef,
  SphereSpot,
  TaskDef,
  ValueDef,
  IntroScript,
} from './schema';

export interface ContentIndex {
  roadByCode: Map<string, RoadDef>;
  eventById: Map<string, EventDef>;
  shortcutById: Map<string, ShortcutDef>;
  locationByCode: Map<string, LocationDef>;
  artifactById: Map<string, ArtifactDef>;
  spheres: SphereDef[];
  values: ValueDef[];
  oilSets: OilSetDef[];
  tasks: TaskDef[];
  /** Ресурсы с пояснениями — для вводного экрана. */
  resources: ResourceDef[];
  /** Ключ «код локации#номер» → карточка. */
  taskByNumber: Map<string, TaskDef>;
  /** Ключ «код локации#сфера» → подборка масел. */
  oilSetByLocationSphere: Map<string, OilSetDef>;
  tasksByLocation: Map<string, TaskDef[]>;
  /** Записи медитаций: ссылка, привязка к карточке и текст. */
  meditations: MeditationDef[];
  /** Нормативные разделы правил из каталога. */
  rules: RuleSection[];
  /** Сценарий ведущего: вступление и ПО-53. */
  scenario: ScenarioSection[];
  /** Вступление в редакции владельца. */
  intro?: IntroScript;
  /** Сферы в землях. */
  sphereSpots: SphereSpot[];
}

export function taskKey(locationCode: string, number: number): string {
  return `${locationCode}#${number}`;
}

export function oilKey(locationCode: string, sphere: number): string {
  return `${locationCode}#${sphere}`;
}

export function buildIndex(bundle: ContentBundle): ContentIndex {
  const index: ContentIndex = {
    roadByCode: new Map(),
    eventById: new Map(),
    shortcutById: new Map(),
    locationByCode: new Map(),
    artifactById: new Map(),
    spheres: bundle.spheres,
    values: bundle.values,
    oilSets: bundle.oilSets,
    tasks: bundle.tasks.map((task) => {
      const rule = parseHelperRule(task.helperText);
      return rule.limit > 0 ? { ...task, helperReward: rule.reward, helperLimit: rule.limit } : task;
    }),
    resources: bundle.resources,
    taskByNumber: new Map(),
    oilSetByLocationSphere: new Map(),
    tasksByLocation: new Map(),
    meditations: bundle.meditations,
    rules: bundle.rules ?? [],
    scenario: bundle.scenario ?? [],
    intro: bundle.intro,
    sphereSpots: bundle.sphereSpots ?? [],
  };

  for (const road of bundle.roads) index.roadByCode.set(road.code, road);
  for (const event of bundle.events) index.eventById.set(event.id, event);
  for (const shortcut of bundle.shortcuts) index.shortcutById.set(shortcut.id, shortcut);
  for (const location of bundle.locations) index.locationByCode.set(location.code, location);
  for (const artifact of bundle.artifacts) index.artifactById.set(artifact.id, artifact);
  for (const task of index.tasks) {
    index.taskByNumber.set(taskKey(task.locationCode, task.number), task);
    const list = index.tasksByLocation.get(task.locationCode) ?? [];
    list.push(task);
    index.tasksByLocation.set(task.locationCode, list);
  }
  for (const set of bundle.oilSets) index.oilSetByLocationSphere.set(oilKey(set.locationCode, set.sphere), set);
  return index;
}

/** Контрольные числа каталога: используются тестом полноты переноса. */
export const EXPECTED_COUNTS = {
  locationsMain: 7,
  locationsExtra: 6,
  spheres: 9,
  roads: 12,
  cells: 149,
  events: 46,
  shortcuts: 2,
  tasks: 176,
  tasksMain: 140,
  tasksExtra: 36,
  oilSets: 63,
  artifacts: 14,
  values: 60,
} as const;
