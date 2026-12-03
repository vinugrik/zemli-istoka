import { useState, type ReactNode } from 'react';
import type { ContentIndex } from '../../content';
import type { Block } from '../../content';
import type { GameSession, PlayerState } from '../../engine/types';
import { BAZAAR_ARTIFACT_PRICE, BAZAAR_SERVICES, BOTTLE_LANDS, CHARTER_EXCHANGES } from '../../engine/tables';
import type { CharterExchange } from '../../engine/tables';
import { lanternEvents } from '../../engine/selectors';
import { RESOURCE_KEYS, RESOURCE_LABELS } from '../../engine/resources';
import type { BazaarServiceKey } from '../../engine/types';
import { store } from '../store';
import { BigButton, Card, DiceGrid } from '../ui';

const now = () => new Date().toISOString();

export function Sheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(event) => event.stopPropagation()}>
        <div className="inline">
          <span className="grow" />
          <button type="button" className="tiny muted" onClick={onClose}>
            закрыть
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function costText(cost: Partial<Record<string, number>>): string {
  return RESOURCE_KEYS.filter((key) => cost[key])
    .map((key) => `${RESOURCE_LABELS[key]} ${cost[key]}`)
    .join(' + ');
}

function gainText(gain: Partial<Record<string, number>>): string {
  return RESOURCE_KEYS.filter((key) => gain[key])
    .map((key) => `${RESOURCE_LABELS[key]} +${gain[key]}`)
    .join(', ');
}

export function BazaarPanel({ player, onBuy }: { player: PlayerState; onBuy: () => void }) {
  const [seal, setSeal] = useState(false);
  const hasSeal = player.artifacts.some((item) => item.artifactId === 'ARTIFACT-05');

  return (
    <Card title="Базар · услуги перед выходом">
      <div className="stack">
        {hasSeal && (
          <BigButton small variant={seal ? 'primary' : 'ghost'} onClick={() => setSeal(!seal)}>
            {seal ? 'Печать гильдии: −2 Деньги к цене ✓' : 'Применить Печать гильдии: −2 Деньги'}
          </BigButton>
        )}
        {(Object.keys(BAZAAR_SERVICES) as BazaarServiceKey[]).map((key) => {
          const rule = BAZAAR_SERVICES[key];
          return (
            <button
              type="button"
              key={key}
              className="row"
              onClick={() =>
                void store.run({
                  type: 'BAZAAR_SERVICE',
                  service: key,
                  sealDiscount: seal && hasSeal,
                  at: now(),
                })
              }
            >
              <div className="row__main">
                <div className="row__title">{rule.label}</div>
                <div className="row__sub">
                  {costText(rule.cost)} → {gainText(rule.gain)}
                </div>
              </div>
            </button>
          );
        })}
        <BigButton small variant="ghost" onClick={onBuy}>
          Закрытый артефакт · {BAZAAR_ARTIFACT_PRICE} Денег
        </BigButton>
        <div className="tiny muted">
          Общего предела количества услуг в утверждённых правилах нет — приложение свой лимит не вводит и пишет
          каждое применение в историю. На баланс: у путника {player.resources.money} Денег.
        </div>
      </div>
    </Card>
  );
}

/** Короткая суть артефакта для выбора: первая фраза эффекта или описания. */
function blockText(block: Block): string {
  return block.kind === 'ul' || block.kind === 'ol' ? block.items.join('; ') : block.text;
}

export function artifactSummary(artifact: { effectBlocks: Block[]; blocks: Block[] }): string {
  const text = [...artifact.effectBlocks, ...artifact.blocks].map(blockText).filter(Boolean).join(' ');
  return text.length > 170 ? `${text.slice(0, 167).trimEnd()}…` : text;
}

export function ArtifactPicker({
  session,
  index,
  mode,
  onClose,
}: {
  session: GameSession;
  index: ContentIndex;
  mode: 'star' | 'buy';
  onClose: () => void;
}) {
  const [seal, setSeal] = useState(false);
  const [verbal, setVerbal] = useState(false);
  const available = [...index.artifactById.values()].filter(
    (artifact) => verbal || (session.artifactSupply[artifact.id] ?? 0) > 0,
  );
  const buyer = session.players.find((player) => player.id === session.activePlayerId);
  const hasSeal = buyer?.artifacts.some((item) => item.artifactId === 'ARTIFACT-05') ?? false;

  return (
    <Sheet onClose={onClose}>
      <div className="card__name">{mode === 'star' ? 'Артефакт вместо пакета' : 'Закрытый артефакт'}</div>
      <div className="tiny muted">
        {mode === 'star'
          ? 'Личный пакет не начисляется. Награда помощникам и основное масло сохраняются.'
          : `Цена — ${BAZAAR_ARTIFACT_PRICE} Денег, полная оплата обязательна.`}
      </div>
      {mode === 'buy' && hasSeal && (
        <BigButton small variant={seal ? 'primary' : 'ghost'} onClick={() => setSeal(!seal)}>
          {seal ? 'Печать гильдии: −2 Деньги ✓' : 'Применить Печать гильдии: −2 Деньги'}
        </BigButton>
      )}
      <BigButton small variant={verbal ? 'primary' : 'ghost'} onClick={() => setVerbal(!verbal)}>
        {verbal ? 'Физической карточки нет — записываем словами ✓' : 'Физической карточки нет'}
      </BigButton>
      <div className="list">
        {available.map((artifact) => (
          <button
            type="button"
            key={artifact.id}
            className="row"
            onClick={() => {
              void store.run(
                mode === 'star'
                  ? {
                      type: 'COMPLETE_TASK',
                      reward: 'artifact',
                      artifactId: artifact.id,
                      verbal,
                      at: now(),
                    }
                  : {
                      type: 'BUY_ARTIFACT',
                      artifactId: artifact.id,
                      sealDiscount: seal && hasSeal,
                      verbal,
                      at: now(),
                    },
              );
              onClose();
            }}
          >
            <div className="row__main">
              <div className="row__title">{artifact.name}</div>
              <div className="row__sub">
                {artifact.oneShot ? 'разовый' : 'постоянный'}
                {artifactSummary(artifact) ? ` · ${artifactSummary(artifact)}` : ''}
              </div>
            </div>
            <span className="tag">в запасе: {session.artifactSupply[artifact.id]}</span>
          </button>
        ))}
        {available.length === 0 && <div className="muted small">Общий запас пуст — выдача недоступна.</div>}
      </div>
    </Sheet>
  );
}

export function ScrollSheet({
  session,
  index,
  onClose,
}: {
  session: GameSession;
  index: ContentIndex;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const available = [...index.artifactById.values()].filter(
    (artifact) => artifact.id !== 'ARTIFACT-04' && (session.artifactSupply[artifact.id] ?? 0) > 0,
  );

  const toggle = (id: string) => {
    if (picked.includes(id)) {
      setPicked(picked.filter((item) => item !== id));
      return;
    }
    if (picked.length >= 2) return;
    setPicked([...picked, id]);
  };

  return (
    <Sheet onClose={onClose}>
      <div className="card__name">Свиток хранителя</div>
      <div className="tiny muted">
        Три закрытые карты берутся за столом. Внесите две оставленные: они уходят из общего запаса к путнику, третья
        физически возвращается в запас. Свиток после этого сдаётся.
      </div>
      <div className="list">
        {available.map((artifact) => {
          const active = picked.includes(artifact.id);
          return (
            <button
              type="button"
              key={artifact.id}
              className="row"
              style={active ? { borderColor: 'var(--accent)' } : undefined}
              onClick={() => toggle(artifact.id)}
            >
              <div className="row__main">
                <div className="row__title">
                  {active ? '✓ ' : ''}
                  {artifact.name}
                </div>
                <div className="row__sub">
                  в запасе: {session.artifactSupply[artifact.id]}
                  {artifactSummary(artifact) ? ` · ${artifactSummary(artifact)}` : ''}
                </div>
              </div>
            </button>
          );
        })}
        {available.length < 2 && <div className="muted small">В запасе меньше двух подходящих карт.</div>}
      </div>
      <BigButton
        variant="primary"
        disabled={picked.length !== 2}
        onClick={() => {
          if (picked.length !== 2) return;
          void store.run({
            type: 'SCROLL_USE',
            artifactIds: [picked[0]!, picked[1]!],
            at: now(),
          });
          onClose();
        }}
      >
        Оставить эти две карты
      </BigButton>
    </Sheet>
  );
}

export function CharterSheet({ onClose }: { onClose: () => void }) {
  const options = Object.entries(CHARTER_EXCHANGES) as [CharterExchange, (typeof CHARTER_EXCHANGES)[CharterExchange]][];

  return (
    <Sheet onClose={onClose}>
      <div className="card__name">Грамота странствующего торговца</div>
      <div className="tiny muted">
        Один обмен в свою очередь, перед основным действием, вне Пряного базара. Цена отдаётся полностью, Грамота
        остаётся.
      </div>
      <div className="stack">
        {options.map(([key, rule]) => (
          <BigButton
            key={key}
            onClick={() => {
              void store.run({ type: 'CHARTER_EXCHANGE', exchange: key, at: now() });
              onClose();
            }}
          >
            {rule.label}
          </BigButton>
        ))}
      </div>
    </Sheet>
  );
}

export function ArrowSheet({
  player,
  index,
  onClose,
}: {
  player: PlayerState;
  index: ContentIndex;
  onClose: () => void;
}) {
  const traversal = player.traversal;
  const printed =
    traversal && traversal.offset > 0
      ? traversal.increasing
        ? traversal.offset
        : traversal.cellCount - traversal.offset + 1
      : null;

  const options = traversal
    ? [...index.roadByCode.values()]
        .filter((road) => road.code !== traversal.roadCode && printed !== null && printed <= road.cellCount)
        .flatMap((road) => [
          { road, increasing: true },
          { road, increasing: false },
        ])
    : [...index.roadByCode.values()]
        .filter((road) => road.fromCode === player.locationCode || road.toCode === player.locationCode)
        .map((road) => ({ road, increasing: road.fromCode === player.locationCode }));

  return (
    <Sheet onClose={onClose}>
      <div className="card__name">Переводная стрелка</div>
      <div className="tiny muted">
        {traversal
          ? `Перенос на другую дорогу с тем же номером клетки${printed ? ` (${printed})` : ''}. Цена, транспорт и защита на новой дороге не определены — это открытый вопрос Q10, решение остаётся за ведущим.`
          : 'Стрелка позволяет начать переход из этой земли без броска D6. Новый переход оплачивается обычным порядком.'}
      </div>
      <div className="list">
        {options.map((option) => (
          <button
            type="button"
            key={`${option.road.code}-${option.increasing}`}
            className="row"
            onClick={() => {
              void store.run({
                type: 'ARROW_USE',
                targetRoadCode: option.road.code,
                increasing: option.increasing,
                acknowledgeQ10: true,
                at: now(),
              });
              onClose();
            }}
          >
            <div className="row__main">
              <div className="row__title">
                {option.road.code} →{' '}
                {index.locationByCode.get(option.increasing ? option.road.toCode : option.road.fromCode)?.name ??
                  (option.increasing ? option.road.toCode : option.road.fromCode)}
              </div>
              <div className="row__sub">{option.road.cellCount} клеток</div>
            </div>
          </button>
        ))}
        {options.length === 0 && <div className="muted small">Подходящих дорог нет.</div>}
      </div>
    </Sheet>
  );
}

export function BottleSheet({ onClose }: { onClose: () => void }) {
  const [land, setLand] = useState<number | undefined>(undefined);
  const [sphere, setSphere] = useState<number | undefined>(undefined);
  const [hint, setHint] = useState('');

  const lands = Object.entries(BOTTLE_LANDS)
    .map(([value, code]) => `${value} — ${code}`)
    .join(', ');

  return (
    <Sheet onClose={onClose}>
      <div className="card__name">Склянка алхимика</div>
      <div className="tiny muted">
        Дополнительный выбор масла: D8 определяет землю (8 — переброс), D9 — сферу. Посещение не начисляется.
      </div>

      {land === undefined && (
        <div className="stack">
          <div className="small">D8 · земля</div>
          <DiceGrid
            sides={8}
            onPick={(value) => {
              if (value === 8) {
                setHint('Выпало 8 — бросьте D8 заново.');
                return;
              }
              setHint('');
              setLand(value);
            }}
          />
          {hint && <div className="tiny" style={{ color: 'var(--warn)' }}>{hint}</div>}
          <div className="tiny muted">Таблица: {lands}. 8 — переброс.</div>
        </div>
      )}

      {land !== undefined && sphere === undefined && (
        <div className="stack">
          <div className="small">
            D8 = {land} · теперь D9 на сферу
          </div>
          <DiceGrid sides={9} onPick={(value) => setSphere(value)} />
        </div>
      )}

      {land !== undefined && sphere !== undefined && (
        <div className="stack">
          <div className="small">
            Земля по D8 = {land}, сфера по D9 = {sphere}
          </div>
          <BigButton
            variant="primary"
            onClick={() => {
              void store.run({ type: 'BOTTLE_USE', landValue: land, sphereValue: sphere, at: now() });
              onClose();
            }}
          >
            Взять дополнительное масло
          </BigButton>
          <BigButton small variant="ghost" onClick={() => { setSphere(undefined); }}>
            Изменить сферу
          </BigButton>
        </div>
      )}
    </Sheet>
  );
}

export function LanternSheet({
  player,
  index,
  onClose,
}: {
  player: PlayerState;
  index: ContentIndex;
  onClose: () => void;
}) {
  const options = lanternEvents(player, index);

  return (
    <Sheet onClose={onClose}>
      <div className="card__name">Фонарь следопыта</div>
      <div className="tiny muted">
        Открываются только ещё не разыгранные этим путником встречи в радиусе 5 клеток. Поиск не двигает фишку и не
        открывает сходы — условия встречи применяются обычным порядком.
      </div>
      <div className="list">
        {options.map((option) => (
          <button
            type="button"
            key={option.eventId}
            className="row"
            onClick={() => {
              void store.run({ type: 'LANTERN_OPEN', eventId: option.eventId, at: now() });
              onClose();
            }}
          >
            <div className="row__main">
              <div className="row__title">{option.title}</div>
              <div className="row__sub">
                клетка {option.cellNumber} · {option.distance} от позиции
              </div>
            </div>
          </button>
        ))}
        {options.length === 0 && <div className="muted small">Рядом нет неразыгранных встреч.</div>}
      </div>
    </Sheet>
  );
}

export function HintSheet({ context, onClose }: { context: string; onClose: () => void }) {
  return (
    <Sheet onClose={onClose}>
      <div className="card__name">Подсказка</div>
      <div className="tiny muted">{context}</div>
      <div className="stack">
        <BigButton
          variant="primary"
          onClick={() => {
            void store.run({ type: 'USE_HINT', deck: 'values', at: now() });
            onClose();
          }}
        >
          Карта ценностей
        </BigButton>
        <BigButton
          variant="primary"
          onClick={() => {
            void store.run({ type: 'USE_HINT', deck: 'metaphor', at: now() });
            onClose();
          }}
        >
          Метафорическая карта
        </BigButton>
        <div className="tiny muted">
          Лимит общий для двух колод: одна карта за посещение и отдельно одна за проход дороги. Карту тянет
          ведущий из физической колоды, ресурсы не тратятся, очередь не пропускается.
        </div>
      </div>
    </Sheet>
  );
}
