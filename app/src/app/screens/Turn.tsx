import { useEffect, useMemo, useState } from 'react';
import { taskKey, type ContentIndex } from '../../content';
import { isDraftStatus } from '../../content/schema';
import type { EventOptionDef, ResourceDelta, ResourceKey } from '../../content/schema';
import { RESOURCE_KEYS, RESOURCE_LABELS, formatDelta } from '../../engine/resources';
import {
  activePlayer as getActivePlayer,
  describeSituation,
  mainVisitCount,
  oilSetFor,
  roadOptions,
  roadPosition,
  taskFor,
} from '../../engine/selectors';
import { MAX_MAIN_VISITS, TRANSPORT } from '../../engine/tables';
import type { GameSession, PlayerState, Transport } from '../../engine/types';
import { store } from '../store';
import { Banner, BigButton, Blocks, Card, DiceGrid, DicePair, ResourceChips, Screen } from '../ui';
import { ArtifactPicker, ArrowSheet, BottleSheet, BazaarPanel, CharterSheet, HintSheet, LanternSheet, ScrollSheet } from './TurnPanels';
import { JourneySummary } from './Journey';

const now = () => new Date().toISOString();

function DeltaEditor({ value, onChange }: { value: ResourceDelta; onChange: (next: ResourceDelta) => void }) {
  return (
    <div className="stack">
      {RESOURCE_KEYS.map((key: ResourceKey) => (
        <div key={key} className="inline">
          <span className="grow small">{RESOURCE_LABELS[key]}</span>
          <button
            type="button"
            className="dice__key"
            style={{ width: 44 }}
            onClick={() => onChange({ ...value, [key]: (value[key] ?? 0) - 1 })}
          >
            −
          </button>
          <span className="mono" style={{ width: 32, textAlign: 'center' }}>
            {value[key] ?? 0}
          </span>
          <button
            type="button"
            className="dice__key"
            style={{ width: 44 }}
            onClick={() => onChange({ ...value, [key]: (value[key] ?? 0) + 1 })}
          >
            +
          </button>
        </div>
      ))}
    </div>
  );
}

function optionEffectText(option: EventOptionDef): string {
  const fmt = (delta?: ResourceDelta) =>
    delta
      ? RESOURCE_KEYS.filter((key) => delta[key])
          .map((key) => `${RESOURCE_LABELS[key]} ${(delta[key] ?? 0) > 0 ? '+' : ''}${delta[key]}`)
          .join(', ')
      : '';
  const parts: string[] = [];
  if (option.requires) parts.push(`нужно не меньше: ${fmt(option.requires)}`);
  if (option.cost) parts.push(`цена: ${fmt(option.cost)}`);
  if (option.costAllMoney) parts.push('цена: все Деньги');
  if (option.requiresArtifact) parts.push('нужен артефакт');
  if (option.grantsArtifact) parts.push('выдаёт артефакт');
  if (option.check) {
    parts.push(`D6 ${option.check.success.join('/')} — успех, ${option.check.failure.join('/')} — провал`);
    const success = [option.success?.reward ? `награда ${fmt(option.success.reward)}` : '', option.success?.loss ? `потеря ${fmt(option.success.loss)}` : '']
      .filter(Boolean)
      .join(', ');
    const failure = [option.failure?.reward ? `награда ${fmt(option.failure.reward)}` : '', option.failure?.loss ? `потеря ${fmt(option.failure.loss)}` : '']
      .filter(Boolean)
      .join(', ');
    if (success) parts.push(`успех: ${success}`);
    if (failure) parts.push(`провал: ${failure}`);
  } else if (option.success) {
    const parts2 = [
      option.success.reward ? `награда ${fmt(option.success.reward)}` : '',
      option.success.loss ? `потеря ${fmt(option.success.loss)}` : '',
    ]
      .filter(Boolean)
      .join(', ');
    if (parts2) parts.push(`исход: ${parts2}`);
  }
  return parts.join(' · ');
}

function EventPanel({ session, player, index }: { session: GameSession; player: PlayerState; index: ContentIndex }) {
  const active = player.activeEvent;
  const event = active ? index.eventById.get(active.eventId) : undefined;
  const [variantKey, setVariantKey] = useState<string>('');
  const [dice, setDice] = useState<number | undefined>(undefined);
  const [deltas, setDeltas] = useState<ResourceDelta>({});
  const [cloakProtection, setCloakProtection] = useState(false);
  const hasCloak = player.artifacts.some((item) => item.artifactId === 'ARTIFACT-01');
  const cloakAvailable = hasCloak && !player.traversal?.cloakUsed;
  const noteArtifact = player.artifacts.find((item) => item.artifactId === 'ARTIFACT-03');
  const signArtifact = player.artifacts.find((item) => item.artifactId === 'ARTIFACT-12');
  const purseArtifact = player.artifacts.find((item) => item.artifactId === 'ARTIFACT-11');
  const sealArtifact = player.artifacts.find((item) => item.artifactId === 'ARTIFACT-05');
  const [guaranteed, setGuaranteed] = useState(false);
  const [purse, setPurse] = useState(false);
  const structured = event?.options ?? [];
  const [manual, setManual] = useState(false);
  const [checkOption, setCheckOption] = useState<string | null>(null);

  if (!active || !event) {
    return <Banner kind="warn">Событие не найдено в контенте — разрешите вручную и передайте очередь.</Banner>;
  }

  if (structured.length > 0 && !manual) {
    const picked = structured.find((option) => option.key === checkOption);
    return (
      <Card title={`Встреча · ${event.address}`}>
        <div className="card__head">
          <div>
            <div className="card__name">{event.title}</div>
            <div className="tiny muted">
              Тип: {event.kind === 'G' ? 'подарок' : event.kind === 'H' ? 'участие' : 'препятствие / риск'}
            </div>
          </div>
        </div>

        <div className="stack">
          <div>
            <div className="card__title">Вступление</div>
            <Blocks blocks={[{ kind: 'quote', text: event.intro }]} />
          </div>
          <div>
            <div className="card__title">Условия и последствия</div>
            <Blocks blocks={[{ kind: 'p', text: event.conditions }]} />
          </div>

          {!picked && (
            <div>
              <div className="card__title">Что делают</div>
              <div className="stack">
                {structured.map((option) => (
                  <button
                    type="button"
                    key={option.key}
                    className="row"
                    onClick={() => {
                      if (option.check) {
                        setCheckOption(option.key);
                        return;
                      }
                      void store.run({ type: 'RESOLVE_OPTION', optionKey: option.key, at: now() });
                    }}
                  >
                    <div className="row__main">
                      <div className="row__title">{option.label}</div>
                      <div className="row__sub" style={{ whiteSpace: 'normal' }}>
                        {optionEffectText(option)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {picked && (
            <div className="stack">
              <div className="small">
                <strong>{picked.label}</strong>
              </div>
              <div className="tiny muted">{optionEffectText(picked)}</div>
              <div className="card__title">Бросок D6</div>
              <DiceGrid
                sides={6}
                onPick={(value) =>
                  void store.run({
                    type: 'RESOLVE_OPTION',
                    optionKey: picked.key,
                    diceValue: value,
                    at: now(),
                  })
                }
              />
              <BigButton small variant="ghost" onClick={() => setCheckOption(null)}>
                Выбрать другой вариант
              </BigButton>
            </div>
          )}

          <BigButton small variant="ghost" onClick={() => setManual(true)}>
            Внести последствия вручную
          </BigButton>
          <div className="tiny muted">
            Числа взяты из нормативного текста и проверяются движком. Если стол решил иначе — внесите вручную.
          </div>
        </div>
      </Card>
    );
  }

  const chosen = event.variants.find((v) => v.key === variantKey);

  return (
    <Card title={`Встреча · ${event.address}`}>
      <div className="card__head">
        <div>
          <div className="card__name">{event.title}</div>
          <div className="tiny muted">
            Тип: {event.kind === 'G' ? 'подарок' : event.kind === 'H' ? 'участие' : 'препятствие / риск'}
          </div>
        </div>
      </div>

      <div className="stack">
        <div>
          <div className="card__title">Вступление</div>
          <Blocks blocks={[{ kind: 'quote', text: event.intro }]} />
        </div>

        <div>
          <div className="card__title">Условия и последствия</div>
          <Blocks blocks={[{ kind: 'p', text: event.conditions }]} />
        </div>

        {event.choices.length > 0 && (
          <div>
            <div className="card__title">Выбор — читать до решения</div>
            <Blocks blocks={[{ kind: 'ol', items: event.choices }]} />
          </div>
        )}

        <div>
          <div className="card__title">Какой исход случился</div>
          <div className="stack">
            {event.variants.map((variant) => (
              <button
                type="button"
                key={variant.key}
                className={variant.key === variantKey ? 'row row--chosen' : 'row'}
                style={variant.key === variantKey ? { borderColor: 'var(--accent)' } : undefined}
                onClick={() => setVariantKey(variant.key)}
              >
                <span>{variant.label}</span>
              </button>
            ))}
          </div>
        </div>

        {chosen && (
          <div>
            <div className="card__title">Развязка</div>
            <Blocks blocks={[{ kind: 'quote', text: chosen.ending }]} />
          </div>
        )}

        <div>
          <div className="card__title">Проверка D6 (если нужна)</div>
          {signArtifact && (
            <BigButton small variant={guaranteed ? 'primary' : 'ghost'} onClick={() => setGuaranteed(!guaranteed)}>
              {guaranteed ? 'Знак: гарантированный исход ✓' : 'Применить Знак: гарантированный исход'}
            </BigButton>
          )}
          {!guaranteed && (
            <>
              <DiceGrid sides={6} onPick={(value) => setDice(value)} exclude={[]} />
              <div className="tiny muted center" style={{ marginTop: 6 }}>
                Введено: {dice ?? '—'}
              </div>
            </>
          )}
        </div>

        <div>
          <div className="card__title">Последствия в камнях</div>
          {event.autoReward ? (
            <div className="card card--flat">
              <div className="small">{event.autoRewardText ?? 'Награда задана текстом карточки.'}</div>
              <div className="tiny muted" style={{ marginTop: 6 }}>
                Начисляется автоматически при применении исхода. Дополнительные изменения внесите вручную в карточке
                путника.
              </div>
            </div>
          ) : (
            <>
              <div className="tiny muted" style={{ marginBottom: 6 }}>
                Внесите ровно то, что даёт выбранная развязка. Приложение не додумывает эффект за текст.
              </div>
              <DeltaEditor value={deltas} onChange={setDeltas} />
            </>
          )}
        </div>

        {cloakAvailable && (
          <BigButton
            small
            variant={cloakProtection ? 'primary' : 'ghost'}
            onClick={() => setCloakProtection(!cloakProtection)}
          >
            {cloakProtection ? 'Плащ: потеря Энергии до 2 ✓' : 'Применить Плащ: предотвратить до 2 Энергии'}
          </BigButton>
        )}

        {purseArtifact && (
          <BigButton small variant={purse ? 'primary' : 'ghost'} onClick={() => setPurse(!purse)}>
            {purse ? 'Кошель: сохранить до 4 Денег ✓' : 'Применить Кошель: сохранить до 4 Денег'}
          </BigButton>
        )}

        {sealArtifact && (
          <BigButton
            small
            variant="ghost"
            onClick={() => {
              void store.run({
                type: 'USE_ARTIFACT',
                holdingId: sealArtifact.id,
                note: 'Печать гильдии: +2 Связи к одной проверке, жетоны не прибавляются',
                at: now(),
              });
            }}
          >
            Применить Печать: +2 Связи к проверке
          </BigButton>
        )}

        {noteArtifact && (
          <BigButton
            small
            variant="ghost"
            onClick={() => {
              void store.run({
                type: 'USE_ARTIFACT',
                holdingId: noteArtifact.id,
                note: 'Записка проводника: принят второй результат',
                at: now(),
              });
              setDice(undefined);
              setVariantKey('');
              setDeltas({});
            }}
          >
            Применить Записку проводника и ввести второй бросок
          </BigButton>
        )}

        <BigButton
          variant="primary"
          disabled={!chosen}
          onClick={() =>
            store.run({
              type: 'RESOLVE_EVENT',
              variantKey,
              diceValue: dice,
              deltas: event.autoReward ? undefined : deltas,
              cloakProtection: cloakProtection && cloakAvailable,
              purseProtection: purse && !!purseArtifact,
              guaranteed: guaranteed && !!signArtifact,
              at: now(),
            })
          }
        >
          Применить исход и вернуться на дорогу
        </BigButton>
        <div className="tiny muted">
          Контекст: {session.turn.round}-й круг, {player.name}. Закрытие события без выбора исхода недоступно.
        </div>
      </div>
    </Card>
  );
}

function PracticePanel({
  player,
  index,
  session,
  onStar,
}: {
  player: PlayerState;
  index: ContentIndex;
  session: GameSession;
  onStar: () => void;
}) {
  const task = taskFor(player, index);
  const [helpers, setHelpers] = useState<string[]>([]);
  if (!task) return <Banner kind="warn">Карточка не найдена в контенте.</Banner>;

  const isGroup = task.format === 'group';
  const helperLimit = task.helperLimit ?? 0;
  const candidates = session.players.filter((item) => item.id !== player.id);
  const toggleHelper = (id: string) => {
    setHelpers((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= helperLimit) return current;
      return [...current, id];
    });
  };
  const meditation = index.meditations.find(
    (item) => item.locationCode === task.locationCode && item.taskNumber === task.number,
  );
  return (
    <Card title="Практика">
      <div className="card__head">
        <div>
          <div className="card__name">
            {task.number}. {task.title}
          </div>
          <div className="tiny muted">
            {task.formatText ?? ''} {task.star ? ' · ★' : ''}
          </div>
        </div>
      </div>

      <div className="stack">
        <Blocks blocks={task.playerBlocks} />

        {helperLimit > 0 && (
          <div className="card card--flat">
            <div className="card__title">Помощники</div>
            <div className="tiny muted">{task.helperText}</div>
            <div className="stack" style={{ marginTop: 8 }}>
              {candidates.map((candidate) => (
                <label key={candidate.id} className="inline">
                  <input
                    type="checkbox"
                    checked={helpers.includes(candidate.id)}
                    disabled={!helpers.includes(candidate.id) && helpers.length >= helperLimit}
                    onChange={() => toggleHelper(candidate.id)}
                  />
                  <span className="small">
                    {candidate.name}
                    {candidate.finished ? ' · завершил путь' : ''}
                  </span>
                </label>
              ))}
            </div>
            <div className="tiny muted" style={{ marginTop: 6 }}>
              Отмечено {helpers.length} из {helperLimit}. Завершивший путь может помогать, но награду помощника не
              получает.
            </div>
          </div>
        )}

        {task.rewardText && (
          <div className="card card--flat">
            <div className="card__title">Награда</div>
            <div>{task.rewardText}</div>
            {task.star && <div className="tiny muted" style={{ marginTop: 6 }}>{task.starText ?? ''}</div>}
          </div>
        )}

        {meditation && (
          <details className="card card--flat">
            <summary style={{ cursor: 'pointer' }}>Медитация · QR для телефона</summary>
            <div style={{ marginTop: 10 }}>
              <div className="small">{meditation.title}</div>
              {meditation.url && (
                <div className="tiny muted" style={{ wordBreak: 'break-all' }}>
                  {meditation.url}
                </div>
              )}
              <img
                src={`qr/qr-${meditation.id}.png`}
                alt={`QR медитации «${meditation.title}»`}
                style={{ width: '100%', maxWidth: 260, marginTop: 10, borderRadius: 8 }}
              />
              <div className="tiny muted">
                Наведите камеру телефона. Звук — на телефоне участника; пульт остаётся офлайн.
              </div>
              {meditation.blocks && meditation.blocks.length > 0 && (
                <div style={{ marginTop: 10 }}>
                  <Blocks blocks={meditation.blocks} />
                </div>
              )}
            </div>
          </details>
        )}

        {task.gmBlocks.length > 0 && (
          <details className="card card--flat">
            <summary style={{ cursor: 'pointer' }}>
              Ведущему{isDraftStatus(task.status) || task.gmDraft ? ' · черновик, не утверждено' : ''}
            </summary>
            <div style={{ marginTop: 10 }}>
              <Blocks blocks={task.gmBlocks} />
            </div>
          </details>
        )}

        <div className="btn-row">
          {task.reward && (
            <BigButton variant="primary" onClick={() => store.run({ type: 'COMPLETE_TASK', reward: 'base', helpers, at: now() })}>
              Выполнено · начислить {task.rewardText ?? 'награду'}
            </BigButton>
          )}
          {!task.reward && (
            <BigButton variant="primary" onClick={() => store.run({ type: 'COMPLETE_TASK', reward: 'manual', helpers, at: now() })}>
              Выполнено · награду внесу вручную
            </BigButton>
          )}
          <BigButton variant="ghost" onClick={() => store.run({ type: 'COMPLETE_TASK', reward: 'manual', helpers, at: now() })}>
            Выполнено без начисления (проверить вручную)
          </BigButton>
          {task.star && (
            <BigButton variant="ghost" onClick={onStar}>
              ★ Взять закрытый артефакт вместо пакета
            </BigButton>
          )}
        </div>
        <div className="tiny muted">
          {isGroup
            ? 'Совместная карта выполняется при получении; награда — сразу после выполнения.'
            : 'Самостоятельная карта может закончиться в начале своей очереди; награда и зачёт только после выполнения.'}
        </div>
        <div className="tiny muted">
          Награда помощнику — только если прямо указана в карточке. Путнику, завершившему личный путь, награда
          помощника не начисляется (решение владельца правил).
        </div>
      </div>
    </Card>
  );
}

function OilPanel({ player, index }: { player: PlayerState; index: ContentIndex }) {
  const pending = player.pendingOil;
  const set = oilSetFor(player, index);
  if (!pending) return null;
  const location = index.locationByCode.get(pending.locationCode);
  const sphere = index.spheres.find((s) => s.number === pending.sphere);

  return (
    <Card title="Выбор масла">
      <div className="small">
        {location?.name ?? pending.locationCode} · сфера {pending.sphere}: {sphere?.name ?? ''}
      </div>
      {pending.reason === 'bottle' && (
        <div className="tiny muted">Дополнительный выбор Склянки: посещение не начисляется.</div>
      )}
      {!set && <Banner kind="warn">Подборка масел не найдена в контенте.</Banner>}
      {set && (
        <div className="stack" style={{ marginTop: 10 }}>
          {set.items.map((item) => (
            <button
              type="button"
              key={item.name}
              className="row"
              onClick={() => store.run({ type: 'SET_OIL', oilName: item.name, at: now() })}
            >
              <div className="row__main">
                <div className="row__title">{item.name}</div>
                <div className="row__sub" style={{ whiteSpace: 'normal' }}>
                  {item.note}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
      <div className="tiny muted" style={{ marginTop: 8 }}>
        Выбор реальный: масло выбирает путник, при желании с закрытыми глазами.
      </div>
    </Card>
  );
}

export function TurnScreen({ session, index }: { session: GameSession; index: ContentIndex }) {
  const player = getActivePlayer(session);
  const [transport, setTransport] = useState<Transport>('walk');
  const [cartDice, setCartDice] = useState<number[]>([]);
  const [showForce, setShowForce] = useState(false);
  const [confirmEarly, setConfirmEarly] = useState(false);
  const [earlyPlayerId, setEarlyPlayerId] = useState<string | null>(null);
  const earlyPlayer = earlyPlayerId ? session.players.find((item) => item.id === earlyPlayerId) : undefined;
  const [sheet, setSheet] = useState<null | 'star' | 'buy' | 'hint' | 'lantern' | 'bottle' | 'arrow' | 'charter' | 'scroll'>(null);
  const [useCloak, setUseCloak] = useState(false);
  const [compass, setCompass] = useState<0 | 2 | -2>(0);
  const [bone, setBone] = useState(false);

  const hasCloak = player?.artifacts.some((item) => item.artifactId === 'ARTIFACT-01') ?? false;
  const hasCompass = player?.artifacts.some((item) => item.artifactId === 'ARTIFACT-02') ?? false;
  const hasLantern = player?.artifacts.some((item) => item.artifactId === 'ARTIFACT-09') ?? false;
  const hasBottle = player?.artifacts.some((item) => item.artifactId === 'ARTIFACT-14') ?? false;
  const hasArrow = player?.artifacts.some((item) => item.artifactId === 'ARTIFACT-06') ?? false;
  const hasBone = player?.artifacts.some((item) => item.artifactId === 'ARTIFACT-10') ?? false;
  const hasCharter = player?.artifacts.some((item) => item.artifactId === 'ARTIFACT-07') ?? false;
  const charterAvailable = hasCharter && player?.charterUsedTurn !== session.turn.number;
  const hasScroll = player?.artifacts.some((item) => item.artifactId === 'ARTIFACT-04') ?? false;
  const hasMedallion = player?.artifacts.some((item) => item.artifactId === 'ARTIFACT-13') ?? false;
  const actionsLeft = player?.actionsLeft ?? 1;
  const compassAvailable = hasCompass && !!player?.traversal && !player.traversal.compassUsed;
  const options = player?.locationCode ? roadOptions(player.locationCode, index) : [];
  const position = player ? roadPosition(player, index) : null;

  // Время партии не ограничено: правила лимита не задают, приложение только показывает, сколько идёт игра.
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const elapsedMinutes = Math.max(0, Math.floor((clock - new Date(session.createdAt).getTime()) / 60_000));
  const elapsedText = `${Math.floor(elapsedMinutes / 60)} ч ${elapsedMinutes % 60} мин`;

  const hintVisit = player?.visits.find((visit) => visit.id === player.currentVisitId);
  const miniPlaceName = hintVisit ? index.locationByCode.get(hintVisit.locationCode)?.name : undefined;

  // Что показывать в шапке: земля, сфера и карточка текущего посещения.
  const openVisit = player
    ? player.visits.find((visit) => visit.id === player.currentVisitId) ??
      [...player.visits].reverse().find((visit) => visit.locationCode === player.locationCode)
    : undefined;
  const sphereChip = openVisit?.sphere
    ? index.spheres.find((item) => item.number === openVisit.sphere)
    : undefined;
  const cardChip = player?.pendingTask
    ? index.taskByNumber.get(taskKey(player.pendingTask.locationCode, player.pendingTask.number))
    : openVisit?.taskId
      ? index.tasks.find((item) => item.id === openVisit.taskId)
      : undefined;

  const activeTraversal = player?.traversal;  const activeRoad = activeTraversal ? index.roadByCode.get(activeTraversal.roadCode) : undefined;
  const roadInfo = activeRoad
    ? {
        code: activeRoad.code,
        fromName: index.locationByCode.get(activeRoad.fromCode)?.name ?? activeRoad.fromCode,
        toName: index.locationByCode.get(activeRoad.toCode)?.name ?? activeRoad.toCode,
      }
    : undefined;
  const hintInVisit = !!player && !!hintVisit && ['awaitTask', 'practice', 'miniPlace'].includes(player.phase);
  const hintInRoad = !!player?.traversal && !!player && ['road', 'event', 'shortcut'].includes(player.phase);
  const hintAvailable = hintInVisit ? !hintVisit?.hintUsed : hintInRoad ? !player?.traversal?.hintUsed : false;
  const hintContext = hintInVisit
    ? 'Одна подсказка за это посещение. Очередь не пропускается, ресурсы не тратятся.'
    : 'Одна подсказка за этот проход дороги. Карты по прямой инструкции задания в лимит не входят.';

  const nextPlayer = session.players[session.turn.index];
  const situation = player ? describeSituation(player, index) : { title: 'Очередь не начата', detail: undefined };
  const extraVisit = player?.visits.find((v) => v.id === player.currentVisitId);

  const taskNumberLimit = useMemo(() => (extraVisit?.kind === 'extra' ? 6 : 20), [extraVisit?.kind]);

  return (
    <Screen>
      <Card>
        <div className="card__head">
          <div>
            <div className="card__name">{player ? player.name : nextPlayer?.name ?? '—'}</div>
            <div className="tiny muted">
              Очередь {session.turn.number} · круг {session.turn.round} · посещений{' '}
              {player ? `${mainVisitCount(player)} из ${MAX_MAIN_VISITS}` : '—'}
            </div>
          </div>
          <div className="tiny muted" style={{ textAlign: 'right' }}>
            {session.status === 'setup' ? 'подготовка' : 'идёт партия'}
            <br />
            {elapsedText}
          </div>
        </div>

        {player && <ResourceChips resources={player.resources} />}

        {player && (player.locationCode || player.pendingTask) && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            {player.locationCode && (
              <button
                type="button"
                className="tag"
                onClick={() => {
                  const location = index.locationByCode.get(player.locationCode!);
                  store.openCatalog({
                    section: 'locations',
                    locationCode: player.locationCode,
                    itemId: location?.id,
                  });
                }}
              >
                {index.locationByCode.get(player.locationCode)?.name ?? player.locationCode}
              </button>
            )}
            {sphereChip && (
              <button
                type="button"
                className="tag"
                onClick={() =>
                  store.openCatalog({
                    section: 'oils',
                    locationCode: player.locationCode,
                    sphere: sphereChip.number,
                  })
                }
              >
                сфера {sphereChip.number} «{sphereChip.name}»
              </button>
            )}
            {cardChip && (
              <button
                type="button"
                className="tag"
                onClick={() =>
                  store.openCatalog({
                    section: 'tasks',
                    locationCode: cardChip.locationCode,
                    itemId: cardChip.id,
                  })
                }
              >
                карточка {cardChip.number} «{cardChip.title}»
              </button>
            )}
          </div>
        )}

        <div className="sep" />

        <div>
          <div className="small" style={{ fontWeight: 600 }}>
            {situation.title}
          </div>
          {situation.detail && <div className="tiny muted">{situation.detail}</div>}
          {player && (
            <div className="tiny muted" style={{ marginTop: 4 }}>
              Действий в эту очередь: {actionsLeft}
              {hasMedallion && actionsLeft === 1 ? ' · доступен Медальон' : ''}
            </div>
          )}
        </div>
      </Card>

      {player?.pendingOil && <OilPanel player={player} index={index} />}

      {!player && (
        <BigButton
          variant="primary"
          onClick={() => nextPlayer && store.run({ type: 'START_TURN', playerId: nextPlayer.id, at: now() })}
          disabled={!nextPlayer}
        >
          Начать очередь: {nextPlayer?.name ?? '—'}
        </BigButton>
      )}

      {player?.lastEventResult && (
        <Card title="Итог встречи">
          <div className="small">
            <strong>{player.lastEventResult.title}</strong>
          </div>
          <div className="tiny muted">
            {player.lastEventResult.optionLabel}
            {player.lastEventResult.dice ? ` · D6 = ${player.lastEventResult.dice}` : ''}
            {player.lastEventResult.outcome ? ` — ${player.lastEventResult.outcome}` : ''}
          </div>
          {player.lastEventResult.ending && (
            <div className="blocks" style={{ marginTop: 10 }}>
              <p>{player.lastEventResult.ending}</p>
            </div>
          )}
          <div className="small" style={{ marginTop: 10 }}>
            Изменилось:{' '}
            {formatDelta(player.lastEventResult.changes) || 'ресурсы не изменились'}
          </div>
          <div style={{ marginTop: 10 }}>
            <BigButton variant="primary" onClick={() => void store.run({ type: 'ACK_EVENT_RESULT', at: now() })}>
              Дальше
            </BigButton>
          </div>
        </Card>
      )}

      {player?.lastArtifact &&
        (() => {
          const artifact = index.artifactById.get(player.lastArtifact!.artifactId);
          if (!artifact) return null;
          return (
            <Card title="Новый артефакт">
              <div className="card__name">{artifact.name}</div>
              <div className="tiny muted">{player.lastArtifact!.source}</div>
              {artifact.blocks.length > 0 && (
                <div className="blocks" style={{ marginTop: 10 }}>
                  <Blocks blocks={artifact.blocks} />
                </div>
              )}
              {artifact.effectBlocks.length > 0 && (
                <div style={{ marginTop: 10 }}>
                  <div className="card__title">Эффект</div>
                  <Blocks blocks={artifact.effectBlocks} />
                </div>
              )}
              <div style={{ marginTop: 10 }}>
                <BigButton variant="primary" onClick={() => void store.run({ type: 'ACK_ARTIFACT', at: now() })}>
                  Понятно
                </BigButton>
              </div>
            </Card>
          );
        })()}

      {earlyPlayer && (
        <Card title={`Досрочный выход · ${earlyPlayer.name}`}>
          <div className="small">
            Путник покинул партию. Ниже — что он успел пройти и какие масла получил; три посещения не зачитываются.
          </div>
          <div className="small" style={{ marginTop: 8 }}>
            Масла:{' '}
            {earlyPlayer.oils.length === 0
              ? 'нет'
              : earlyPlayer.oils.map((oil) => `${oil.oilName} (${oil.locationCode})`).join(', ')}
          </div>
          <div style={{ marginTop: 10 }}>
            <JourneySummary player={earlyPlayer} index={index} />
          </div>
          <div style={{ marginTop: 10 }}>
            <BigButton variant="primary" onClick={() => setEarlyPlayerId(null)}>
              Продолжить партию
            </BigButton>
          </div>
        </Card>
      )}

      {player?.phase === 'awaitStartLocation' && (
        <Card title="Стартовая земля · D6">
          <DiceGrid sides={6} onPick={(value) => store.run({ type: 'SET_START_LOCATION', value, at: now() })} />
          <div className="tiny muted" style={{ marginTop: 8 }}>
            {['forest', 'bridge', 'bay', 'fruit', 'village', 'flower']
              .map((code, position) => `${position + 1} — ${index.locationByCode.get(code)?.name ?? code}`)
              .join(' · ')}
            . Базар в стартовом броске не участвует.
          </div>
        </Card>
      )}

      {player?.phase === 'awaitSphere' && (
        <Card title="Сфера · D9">
          <DiceGrid sides={9} onPick={(value) => store.run({ type: 'SET_SPHERE', value, at: now() })} />
          <div className="stack" style={{ marginTop: 10 }}>
            {index.spheres.map((sphere) => (
              <div key={sphere.number} className="tiny muted">
                {sphere.number} — {sphere.name}
              </div>
            ))}
          </div>
        </Card>
      )}

      {player?.phase === 'awaitTask' && (
        <Card title={taskNumberLimit === 6 ? 'Карточка места · D6' : 'Карточка · D20'}>
          <DiceGrid
            sides={taskNumberLimit === 6 ? 6 : 20}
            onPick={(value) => store.run({ type: 'DRAW_TASK', value, at: now() })}
            exclude={player.completedTaskNumbers[extraVisit?.locationCode ?? ''] ?? []}
          />
          <div className="tiny muted" style={{ marginTop: 8 }}>
            Уже выполненные номера этой земли недоступны — по правилам D20 перебрасывается.
          </div>
        </Card>
      )}

      {player?.phase === 'practice' && (
        <PracticePanel player={player} index={index} session={session} onStar={() => setSheet('star')} />
      )}

      {player?.phase === 'atLocation' && !player.pendingRoad && (
        <Card title="Дорога · выбор направления">
          {player.deferredTask ? (
            <Banner kind="info">
              Быстрое прибытие: сфера и карточка новой земли — в следующую свою очередь. Сейчас очередь можно
              передать.
            </Banner>
          ) : actionsLeft < 1 ? (
            <Banner kind="warn">Действие в эту очередь выполнено. Передайте очередь — дорога со следующей.</Banner>
          ) : (
            <>
              <div className="stack" style={{ marginBottom: 10 }}>
                {options.map((option) => (
                  <div className="inline tiny" key={option.value}>
                    <span className="tag mono">D6 {option.value}</span>
                    <span className="grow">
                      {option.roadCode} → {option.toName}
                    </span>
                  </div>
                ))}
              </div>
              <DiceGrid sides={6} onPick={(value) => store.run({ type: 'CHOOSE_ROAD', value, at: now() })} />
              <div className="tiny muted" style={{ marginTop: 8 }}>
                Таблица — для этой земли. Обратное движение по дорогам разрешено.
              </div>
            </>
          )}
        </Card>
      )}

      {player && player.locationCode === 'bazaar' && player.phase === 'atLocation' && !player.pendingRoad && !player.deferredTask && (
        <BazaarPanel player={player} onBuy={() => setSheet('buy')} />
      )}

      {player && (player.pendingRoad || (player.phase === 'road' && !player.traversal)) && player.pendingRoad && (
        <Card title={`Способ и оплата · ${player.pendingRoad.roadCode}`}>
          <div className="stack">
            {(['walk', 'donkey', 'cart'] as Transport[]).map((key) => {
              const rule = TRANSPORT[key];
              const costText = RESOURCE_KEYS.filter((r) => rule.cost[r])
                .map((r) => `${RESOURCE_LABELS[r]} ${-1 * (rule.cost[r] ?? 0)}`)
                .join(', ');
              return (
                <button
                  type="button"
                  key={key}
                  className={key === transport ? 'row' : 'row'}
                  style={key === transport ? { borderColor: 'var(--accent)' } : undefined}
                  onClick={() => setTransport(key)}
                >
                  <div className="row__main">
                    <div className="row__title">{rule.label}</div>
                    <div className="row__sub">
                      {costText} · {rule.diceCount === 2 ? 'сумма двух D6' : `D6${rule.bonus ? ` + ${rule.bonus}` : ''}`}
                    </div>
                  </div>
                </button>
              );
            })}
            {hasCloak && (
              <BigButton small variant={useCloak ? 'primary' : 'ghost'} onClick={() => setUseCloak(!useCloak)}>
                {useCloak ? 'Плащ: плата Энергией не взимается ✓' : 'Применить Плащ: без платы Энергией'}
              </BigButton>
            )}
            <BigButton
              variant="primary"
              onClick={() => store.run({ type: 'PAY_TRAVEL', transport, cloak: useCloak && hasCloak, at: now() })}
            >
              Оплатить и выйти на дорогу
            </BigButton>
          </div>
        </Card>
      )}

      {player?.phase === 'road' && player.traversal && (
        <Card title={`Движение · ${player.traversal.roadCode}`}>
          {actionsLeft < 1 && (
            <Banner kind="warn">Действие в эту очередь уже выполнено — передайте очередь.</Banner>
          )}
          <div className="small muted" style={{ marginBottom: 8 }}>
            {TRANSPORT[player.traversal.transport].label}
            {position && (
              <>
                {' · '}
                {position.fromName} → {position.toName}
                {' · '}
                клетка {position.cellNumber ?? 'у границы'} из {position.cellCount}
                {' · '}до входа {position.stepsToEntry}
              </>
            )}
          </div>
          {hasBone && player.traversal.transport === 'walk' && (
            <BigButton small variant={bone ? 'primary' : 'ghost'} onClick={() => setBone(!bone)}>
              {bone ? 'Кость: назовите число шагов ✓' : 'Применить Кость предсказателя'}
            </BigButton>
          )}
          {compassAvailable && !bone && (
            <div className="btn-row btn-row--3" style={{ marginBottom: 10 }}>
              {([0, 2, -2] as const).map((value) => (
                <BigButton
                  key={value}
                  small
                  variant={compass === value ? 'primary' : 'ghost'}
                  onClick={() => setCompass(value)}
                >
                  {value === 0 ? 'без' : value > 0 ? '+2' : '−2'}
                </BigButton>
              ))}
            </div>
          )}
          {TRANSPORT[player.traversal.transport].diceCount === 1 ? (
            <DiceGrid
              sides={6}
              onPick={(value) =>
                store.run({
                  type: 'MOVE',
                  dice: [value],
                  compassAdjustment: compass === 0 ? undefined : compass,
                  bone: bone && hasBone,
                  at: now(),
                })
              }
            />
          ) : (
            <DicePair
              dice={cartDice}
              onChange={setCartDice}
              onComplete={(values) => {
                setCartDice([]);
                void store.run({
                  type: 'MOVE',
                  dice: values,
                  compassAdjustment: compass === 0 ? undefined : compass,
                  at: now(),
                });
              }}
            />
          )}
        </Card>
      )}

      {player?.phase === 'shortcut' && (
        <Card title={roadInfo ? `Тропа · ${roadInfo.code}` : 'Тропа'}>
          <div className="small">
            {roadInfo
              ? `Дорога ${roadInfo.code}: ${roadInfo.fromName} — ${roadInfo.toName} · клетка ${roadInfo.code}/${
                  position?.cellNumber ?? '—'
                }.`
              : 'Короткий путь по дороге.'}
          </div>
          <Banner kind="info">
            Ведущему: «Вы попали на развилку и понимаете, что нашли короткий путь. Что выберете: «
            {roadInfo?.toName ?? 'дальний конец'}» или «{roadInfo?.fromName ?? 'ближний конец'}»?»
          </Banner>
          <div className="stack">
            <BigButton
              variant="primary"
              onClick={() => store.run({ type: 'SHORTCUT', target: 'far', at: now() })}
            >
              К дальнему концу · {roadInfo?.toName ?? 'место назначения'}
            </BigButton>
            <BigButton variant="ghost" onClick={() => store.run({ type: 'SHORTCUT', target: 'near', at: now() })}>
              К ближнему концу · {roadInfo?.fromName ?? 'начало дороги'}
            </BigButton>
            <div className="tiny muted">Перенос бесплатный, без проверки; шаг входа потом отдельный.</div>
          </div>
        </Card>
      )}

      {player?.phase === 'event' && <EventPanel session={session} player={player} index={index} />}

      {player?.phase === 'miniPlace' && (
        <Card title={`Сход: ${miniPlaceName ?? 'обязательное место'} · D6`}>
          <DiceGrid sides={6} onPick={(value) => store.run({ type: 'DRAW_TASK', value, at: now() })} />
          <div className="tiny muted" style={{ marginTop: 8 }}>
            Сфера необязательна, основное посещение и обычное масло не начисляются. После выполнения — возврат на
            клетку.
          </div>
        </Card>
      )}

      {player?.phase === 'mustSkip' && (
        <Card title="Пропуск очереди">
          <Banner kind="warn">Заводь 16: без движения, нового задания и масла. После пропуска — 3 Энергии.</Banner>
          <BigButton variant="primary" onClick={() => store.run({ type: 'SKIP_TURN', at: now() })}>
            Пропустить очередь
          </BigButton>
        </Card>
      )}

      {player?.phase === 'alchemist' && (
        <Card title="Финал">
          <div className="small">Третье основное посещение завершено. Личный итог, основа-активатор.</div>
          <JourneySummary player={player} index={index} />
          <BigButton variant="primary" onClick={() => store.run({ type: 'FINISH_PLAYER', at: now() })}>
            Завершить личный путь
          </BigButton>
        </Card>
      )}

      {player && player.phase !== 'idle' && player.phase !== 'mustSkip' && (
        <Card title="Другие действия в эту очередь">
          <div className="stack">
            <div className="btn-row btn-row--2">
              <BigButton
                small
                onClick={() => store.run({ type: 'PAUSE', at: now() })}
                disabled={!['atLocation', 'road'].includes(player.phase)}
              >
                Пауза +2⚡ +1⏳
              </BigButton>
              <BigButton
                small
                onClick={() => store.run({ type: 'SIDE_JOB', at: now() })}
                disabled={!['atLocation', 'road'].includes(player.phase)}
              >
                Подработка −1⚡−1⏳ +2💰
              </BigButton>
            </div>
            <BigButton small disabled={!hintAvailable} onClick={() => setSheet('hint')}>
              {hintAvailable ? 'Подсказка · карта из колоды' : 'Подсказка в этом шаге уже использована'}
            </BigButton>
            {hasLantern && player.phase === 'road' && (
              <BigButton small variant="ghost" onClick={() => setSheet('lantern')}>
                Фонарь следопыта · встречи рядом
              </BigButton>
            )}
            {hasBottle && !player.pendingOil && player.phase !== 'event' && (
              <BigButton small variant="ghost" onClick={() => setSheet('bottle')}>
                Склянка алхимика · дополнительное масло
              </BigButton>
            )}
            {hasArrow && (player.phase === 'road' || player.phase === 'atLocation') && (
              <BigButton small variant="ghost" onClick={() => setSheet('arrow')}>
                Стрелка · {player.phase === 'road' ? 'другая дорога' : 'дорога без D6'}
              </BigButton>
            )}
            {hasCharter && (
              <BigButton small variant="ghost" disabled={!charterAvailable} onClick={() => setSheet('charter')}>
                {charterAvailable ? 'Грамота · обмен вне Базара' : 'Грамота уже дала обмен в эту очередь'}
              </BigButton>
            )}
            {hasScroll && (
              <BigButton small variant="ghost" onClick={() => setSheet('scroll')}>
                Свиток хранителя · оставить две карты
              </BigButton>
            )}
            {hasMedallion && actionsLeft === 1 && (
              <BigButton small variant="primary" onClick={() => void store.run({ type: 'MEDALLION_USE', at: now() })}>
                Медальон второго дыхания · ещё одно действие
              </BigButton>
            )}
            {!confirmEarly && (
              <BigButton small variant="danger" onClick={() => setConfirmEarly(true)}>
                Завершить путь досрочно
              </BigButton>
            )}
            {confirmEarly && (
              <div className="stack">
                <Banner kind="warn">
                  Путник выходит из партии. Он остаётся с тем, что успел получить: масла и ресурсы сохраняются, три
                  посещения не зачитываются. Партия продолжается без него.
                </Banner>
                <div className="btn-row btn-row--2">
                  <BigButton
                    small
                    variant="danger"
                    onClick={() => {
                      const finishedId = player?.id ?? null;
                      setConfirmEarly(false);
                      void store.run({ type: 'FINISH_EARLY', at: now() }).then((ok) => {
                        if (ok && finishedId) setEarlyPlayerId(finishedId);
                      });
                    }}
                  >
                    Да, выходит
                  </BigButton>
                  <BigButton small variant="ghost" onClick={() => setConfirmEarly(false)}>
                    Отмена
                  </BigButton>
                </div>
              </div>
            )}
          </div>
        </Card>
      )}

      {player && (
        <div className="stack">
          <BigButton
            onClick={() => {
              void store.run({ type: 'END_TURN', at: now() }).then((ok) => setShowForce(!ok));
            }}
          >
            Передать очередь
          </BigButton>
          {showForce && (
            <BigButton small variant="ghost" onClick={() => void store.run({ type: 'END_TURN', at: now(), force: true })}>
              Передать, даже если шаг не завершён
            </BigButton>
          )}
        </div>
      )}

      {sheet === 'star' && (
        <ArtifactPicker session={session} index={index} mode="star" onClose={() => setSheet(null)} />
      )}
      {sheet === 'buy' && (
        <ArtifactPicker session={session} index={index} mode="buy" onClose={() => setSheet(null)} />
      )}
      {sheet === 'hint' && <HintSheet context={hintContext} onClose={() => setSheet(null)} />}
      {sheet === 'lantern' && player && (
        <LanternSheet player={player} index={index} onClose={() => setSheet(null)} />
      )}
      {sheet === 'bottle' && <BottleSheet onClose={() => setSheet(null)} />}
      {sheet === 'arrow' && player && (
        <ArrowSheet player={player} index={index} onClose={() => setSheet(null)} />
      )}
      {sheet === 'charter' && <CharterSheet onClose={() => setSheet(null)} />}
      {sheet === 'scroll' && <ScrollSheet session={session} index={index} onClose={() => setSheet(null)} />}
    </Screen>
  );
}
