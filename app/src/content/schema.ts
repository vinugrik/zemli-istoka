/**
 * Типы игрового контента.
 *
 * Данные этого слоя генерируются из каталога документации скриптом
 * `tools/build-content.mjs`. Текст переносится дословно: слой не пересказывает,
 * не сокращает и не «улучшает» правила. Идентификаторы совпадают с каталогом
 * (TASK-forest-01, EVENT-D1-3, CELL-D1-1, OIL-bay-s4, ARTIFACT-09).
 */

export type ResourceKey = 'energy' | 'money' | 'time' | 'knowledge' | 'connections';

export type ResourceSet = Record<ResourceKey, number>;

export type ResourceDelta = Partial<ResourceSet>;

/** Статус положения из документации. Хранится как строка: бывают сочетания «CONFIRMED / UPDATED». */
export type ContentStatus = string;

export type Block =
  | { kind: 'p'; text: string }
  | { kind: 'h'; level: 2 | 3 | 4; text: string }
  | { kind: 'ul'; items: string[] }
  | { kind: 'ol'; items: string[] }
  | { kind: 'quote'; text: string };

export interface LocationDef {
  /** LOC-forest */
  id: string;
  /** forest */
  code: string;
  name: string;
  kind: 'main' | 'extra' | 'functional';
  /** Направление работы, для основных земель. */
  focus?: string;
  /** Основной вопрос локации. */
  question?: string;
  blocks: Block[];
  status: ContentStatus;
  source?: string;
}

export interface SphereDef {
  /** 1…9 */
  number: number;
  name: string;
  short: string;
  /** Описание сферы из каталога 01. */
  blocks?: Block[];
}

export type CellKind = 'ordinary' | 'event' | 'exit' | 'shortcut';

export interface CellDef {
  /** CELL-D1-3 */
  id: string;
  roadId: string;
  /** Печатный номер на дороге. */
  number: number;
  kind: CellKind;
  /** EVENT-D1-3 для kind = event. */
  eventId?: string;
  /** Код локации схода для kind = exit. */
  exitLocationCode?: string;
  /** SHORT-D1-6 для kind = shortcut. */
  shortcutId?: string;
  /** Описание и действие клетки из каталога 02. */
  note?: string;
}

export interface RoadDef {
  /** ROAD-1 */
  id: string;
  /** Д1 */
  code: string;
  fromCode: string;
  toCode: string;
  cellCount: number;
  cells: CellDef[];
}

export interface ShortcutTarget {
  /** Номер клетки той же дороги, куда переносит тропа. */
  cell: number;
  /** К какому концу дороги ведёт перенос, для подписи. */
  towardCode: string;
}

export interface ShortcutDef {
  /** SHORT-D1-6 */
  id: string;
  roadCode: string;
  fromNumber: number;
  title: string;
  targets: ShortcutTarget[];
  blocks: Block[];
  status: ContentStatus;
}

export interface EventVariant {
  /** Условный ключ варианта, стабильный внутри события. */
  key: string;
  /** Подпись варианта, как в каталоге («D6: 4–6»). */
  label: string;
  /** Текст развязки дословно. */
  ending: string;
  /** Условие варианта, если оно выделено в каталоге. */
  condition?: string;
}

/** Последствия варианта: пакет награды и/или потеря. */
export interface EventEffect {
  reward?: ResourceDelta;
  loss?: ResourceDelta;
}

/**
 * Разобранный вариант события. Появляется только там, где нормативный текст
 * задаёт числа однозначно; иначе событие остаётся с ручным вводом последствий.
 */
export interface EventOptionDef {
  /** Стабильный ключ варианта внутри события. */
  key: string;
  /** Подпись кнопки: дословная формулировка варианта. */
  label: string;
  /** Фрагмент нормативного текста, из которого разобраны числа. */
  sourceText: string;
  /** Текст развязки, если он выделен в каталоге отдельно. */
  ending?: string;
  /** Порог: не меньше указанного, не списывается. */
  requires?: ResourceDelta;
  /** Полная добровольная цена, списывается при выборе. */
  cost?: ResourceDelta;
  /** «Оставь все свои Деньги»: списывается весь остаток. */
  costAllMoney?: boolean;
  /** Выдаёт артефакт при успехе или единственном исходе. */
  grantsArtifact?: string;
  /** Проверка D6: значения успеха и провала. */
  check?: { success: number[]; failure: number[] };
  /** Последствия при успехе или при единственном исходе. */
  success?: EventEffect;
  /** Последствия при провале проверки. */
  failure?: EventEffect;
  /** Требуется артефакт (пометка, не блокировка). */
  requiresArtifact?: string;
}

export interface EventDef {
  /** EVENT-D1-3 */
  id: string;
  /** Д1/3 */
  address: string;
  title: string;
  /** G — подарок, H — участие, N — препятствие/риск. */
  kind: 'G' | 'H' | 'N';
  /** Номер клетки, к которой привязано событие. */
  cellNumber: number;
  intro: string;
  /** Полный нормативный текст условий и последствий. */
  conditions: string;
  /** Варианты, прочитанные до решения. */
  choices: string[];
  variants: EventVariant[];
  metaphor?: string;
  blocks: Block[];
  status: ContentStatus;
  source?: string;
  /**
   * Награда, которая начисляется без выбора и без броска: только для событий,
   * где нормативный текст прямо задаёт фиксированный пакет.
   */
  autoReward?: ResourceDelta;
  /** Строка, из которой разобрана автонаграда, — для сверки ведущим. */
  autoRewardText?: string;
  /** Разобранные варианты с числами. Отсутствует, если эффект задан только словами. */
  options?: EventOptionDef[];
}

export interface ServiceNote {
  label: string;
  text: string;
}

export interface TaskDef {
  /** TASK-forest-01 */
  id: string;
  locationCode: string;
  /** 1–20 для основных, 1–6 для дополнительных. */
  number: number;
  title: string;
  /** «Самостоятельно · Письмо», «Совместно · …». */
  formatText?: string;
  /** solo / group / unknown — выводится из formatText для фильтров. */
  format: 'solo' | 'group' | 'both' | 'unknown';
  /** Текст игрока дословно. */
  playerBlocks: Block[];
  /** Нормативная строка награды. */
  rewardText?: string;
  /** Разобранная награда; отсутствует, если формат не распознан. */
  reward?: ResourceDelta;
  /** Альтернатива вместо базы: полный текст условия и пакета. */
  alternativeText?: string;
  /** Разобранная альтернативная награда, если она выражена числами. */
  alternativeReward?: ResourceDelta;
  /** Служебные строки карточки: активация, цена доступа, завершение, указания. */
  serviceNotes?: ServiceNote[];
  /** Признак карты со ★. */
  star: boolean;
  starText?: string;
  helperText?: string;
  /** Разобранная награда помощнику по тексту карточки. */
  helperReward?: ResourceDelta;
  /** Сколько помощников допускает карточка; 0 или отсутствует — награда не предусмотрена. */
  helperLimit?: number;
  /** Методические указания ведущему; часть из них имеет статус DRAFT. */
  gmBlocks: Block[];
  /** Признак того, что блок ведущему содержит непроверенный редакционный текст. */
  gmDraft: boolean;
  status: ContentStatus;
  source?: string;
}

export interface OilSetDef {
  /** OIL-forest-s1 */
  id: string;
  locationCode: string;
  sphere: number;
  question: string;
  items: { name: string; note: string }[];
  status: ContentStatus;
  source?: string;
}

export interface ArtifactDef {
  /** ARTIFACT-01 */
  id: string;
  number: number;
  name: string;
  /** Текст «Силы артефакта». */
  effectBlocks: Block[];
  whenText?: string;
  keepText?: string;
  blocks: Block[];
  status: ContentStatus;
  source?: string;
  /** Разовый предмет (возвращается в запас) или постоянный. */
  oneShot: boolean;
}

export interface ValueDef {
  /** VALUE-01 */
  id: string;
  number: number;
  title: string;
  blocks: Block[];
  status: ContentStatus;
}

export interface MeditationDef {
  id: string;
  locationCode?: string;
  taskNumber?: number;
  title: string;
  url?: string;
  note?: string;
  /** Текст записи из каталога, если он там приведён. */
  blocks?: Block[];
  status: ContentStatus;
}

export interface ResourceDef {
  key: ResourceKey;
  id: string;
  name: string;
  meaning: string;
}

export interface RuleSection {
  /** RULES-02 и подобные: раздел каталога правил. */
  id: string;
  title: string;
  blocks: Block[];
  status: ContentStatus;
}

/** Вступление, отредактированное владельцем: разделы с абзацами. */
export interface IntroParagraph {
  text: string;
  /** Указание ведущей (в источнике выделено курсивом). */
  gm?: boolean;
}

export interface IntroSection {
  id: string;
  title: string;
  paragraphs: IntroParagraph[];
}

export interface IntroScript {
  title: string;
  note?: string;
  sections: IntroSection[];
}

/** Описание сферы в конкретной земле (SPOT-<земля>-<номер>). */
export interface SphereSpot {
  id: string;
  locationCode: string;
  sphere: number;
  title: string;
  blocks: Block[];
}

/** Сценарий ведущего: вступительное слово и первое общее задание. */
export interface ScenarioSection {  id: string;
  title: string;
  kind: 'speech' | 'task';
  /** Дословный текст для чтения вслух. */
  text: string;
  /** Указание ведущей, если оно есть в каталоге. */
  gmNote?: string;
  /** Начисление за задание, дословно. */
  award?: string;
  status: ContentStatus;
  source?: string;
}

export interface ContentMeta {  version: string;
  generatedAt: string;
  counts: Record<string, number>;
}

export interface ContentBundle {
  meta: ContentMeta;
  locations: LocationDef[];
  spheres: SphereDef[];
  roads: RoadDef[];
  events: EventDef[];
  shortcuts: ShortcutDef[];
  tasks: TaskDef[];
  oilSets: OilSetDef[];
  artifacts: ArtifactDef[];
  values: ValueDef[];
  meditations: MeditationDef[];
  resources: ResourceDef[];
  /** Правила и последовательность из каталога 12 и вступлений каталога. */
  rules?: RuleSection[];
  /** Вступление и первое общее задание. */
  scenario?: ScenarioSection[];
  /** Вступление в редакции владельца: разделы для чтения вслух. */
  intro?: IntroScript;
  /** Описания сфер по землям из каталога 01. */
  sphereSpots?: SphereSpot[];
}

/** Пометка «этот текст не утверждён» — выводится в интерфейсе рядом с текстом. */
export function isDraftStatus(status: ContentStatus | undefined): boolean {
  if (!status) return false;
  return /DRAFT/.test(status);
}

export function isUnknownStatus(status: ContentStatus | undefined): boolean {
  if (!status) return false;
  return /UNKNOWN/.test(status);
}
