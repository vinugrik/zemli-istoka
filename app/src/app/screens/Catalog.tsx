import { useState } from 'react';
import type { ContentIndex } from '../../content';
import type { Block } from '../../content/schema';
import { isDraftStatus } from '../../content/schema';
import { BigButton, Blocks, Card, Row, Screen, Seg } from '../ui';

type Section =
  | 'rules'
  | 'locations'
  | 'spheres'
  | 'roads'
  | 'events'
  | 'tasks'
  | 'oils'
  | 'artifacts'
  | 'values'
  | 'meditations';

const SECTIONS: { key: Section; label: string }[] = [
  { key: 'rules', label: 'Порядок' },
  { key: 'locations', label: 'Места' },
  { key: 'spheres', label: 'Сферы' },
  { key: 'roads', label: 'Дороги' },
  { key: 'events', label: 'Встречи' },
  { key: 'tasks', label: 'Карточки' },
  { key: 'oils', label: 'Масла' },
  { key: 'artifacts', label: 'Артефакты' },
  { key: 'values', label: 'Ценности' },
  { key: 'meditations', label: 'Медитации' },
];

function Detail({ title, subtitle, blocks, onBack, extra }: {
  title: string;
  subtitle?: string;
  blocks: Block[];
  onBack: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <Screen>
      <BigButton small variant="ghost" onClick={onBack}>
        ← Назад
      </BigButton>
      <Card title={subtitle}>
        <div className="card__name" style={{ marginBottom: 10 }}>
          {title}
        </div>
        <Blocks blocks={blocks} />
        {extra}
      </Card>
    </Screen>
  );
}

export function CatalogScreen({
  index,
  initial,
}: {
  index: ContentIndex;
  initial?: { section: Section; locationCode?: string; sphere?: number; itemId?: string };
}) {
  const [section, setSection] = useState<Section>(initial?.section ?? 'locations');
  const [locationCode, setLocationCode] = useState<string | null>(initial?.locationCode ?? null);
  const [sphere, setSphere] = useState<number | null>(initial?.sphere ?? null);
  const [itemId, setItemId] = useState<string | null>(() => {
    if (initial?.itemId) return initial.itemId;
    if (initial?.section === 'locations' && initial.locationCode) {
      return index.locationByCode.get(initial.locationCode)?.id ?? null;
    }
    return null;
  });
  const [query, setQuery] = useState('');

  const reset = () => {
    setLocationCode(null);
    setSphere(null);
    setItemId(null);
    setQuery('');
  };

  const locations = [...index.locationByCode.values()];

  if (itemId) {
    if (section === 'rules') {
      const rule = index.rules.find((item) => item.id === itemId);
      if (rule) {
        return <Detail title={rule.title} subtitle="порядок игры" blocks={rule.blocks} onBack={() => setItemId(null)} />;
      }
    }

    // Детальные экраны
    if (section === 'locations') {
      const location = [...index.locationByCode.values()].find((l) => l.id === itemId);
      if (location) {
        return (
          <Detail
            title={location.name}
            subtitle={
              location.kind === 'main' ? 'основное место' : location.kind === 'extra' ? 'дополнительное место' : 'служебное'
            }
            blocks={location.blocks}
            onBack={() => setItemId(null)}
          />
        );
      }
    }

    if (section === 'roads') {
      const road = [...index.roadByCode.values()].find((r) => r.id === itemId);
      if (road) {
        const from = index.locationByCode.get(road.fromCode);
        const to = index.locationByCode.get(road.toCode);
        return (
          <Screen>
            <BigButton small variant="ghost" onClick={() => setItemId(null)}>
              ← Назад
            </BigButton>
            <Card title={`${road.code} · ${from?.name ?? road.fromCode} ↔ ${to?.name ?? road.toCode}`}>
              <div className="small muted" style={{ marginBottom: 8 }}>
                Клеток: {road.cellCount} + шаг входа. Нумерация печатная и не зависит от направления.
              </div>
              <div className="stack">
                {road.cells.map((cell) => {
                  const event = cell.eventId ? index.eventById.get(cell.eventId) : undefined;
                  const label =
                    cell.kind === 'event'
                      ? `встреча · ${event?.title ?? cell.eventId}`
                      : cell.kind === 'exit'
                        ? 'сход'
                        : cell.kind === 'shortcut'
                          ? 'тропа'
                          : 'обычная';
                  return (
                    <div className="row row--plain" key={cell.id} style={{ borderBottom: '1px solid var(--line)' }}>
                      <span className="mono" style={{ width: 46 }}>
                        {cell.number}
                      </span>
                      <span className="small muted">{label}</span>
                    </div>
                  );
                })}
              </div>
            </Card>
          </Screen>
        );
      }
    }

    if (section === 'events') {
      const event = index.eventById.get(itemId);
      if (event) {
        return (
          <Detail
            title={event.title}
            subtitle={`${event.address} · ${event.kind === 'G' ? 'подарок' : event.kind === 'H' ? 'участие' : 'препятствие'}`}
            blocks={[
              { kind: 'h', level: 3, text: 'Вступление' },
              { kind: 'quote', text: event.intro },
              { kind: 'h', level: 3, text: 'Условия и последствия' },
              { kind: 'p', text: event.conditions },
              ...(event.choices.length ? [{ kind: 'h' as const, level: 3 as const, text: 'Выбор' }] : []),
              ...(event.choices.length ? [{ kind: 'ol' as const, items: event.choices }] : []),
              { kind: 'h', level: 3, text: 'Развязки' },
              ...event.variants.flatMap((variant) => [
                { kind: 'h' as const, level: 4 as const, text: variant.label },
                { kind: 'quote' as const, text: variant.ending },
              ]),
              ...(event.metaphor ? [{ kind: 'p' as const, text: `Метафора для ведущей: ${event.metaphor}` }] : []),
            ]}
            onBack={() => setItemId(null)}
          />
        );
      }
    }

    if (section === 'tasks') {
      const task = index.tasks.find((t) => t.id === itemId);
      if (task) {
        return (
          <Detail
            title={`${task.number}. ${task.title}`}
            subtitle={`${index.locationByCode.get(task.locationCode)?.name ?? task.locationCode} · ${task.formatText ?? ''}`}
            blocks={task.playerBlocks}
            onBack={() => setItemId(null)}
            extra={
              <div className="stack" style={{ marginTop: 14 }}>
                {task.rewardText && (
                  <div className="card card--flat">
                    <div className="card__title">Награда</div>
                    <div>{task.rewardText}</div>
                    {task.alternativeText && (
                      <div className="tiny muted" style={{ marginTop: 6 }}>
                        {task.alternativeText}
                      </div>
                    )}
                  </div>
                )}
                {task.serviceNotes && task.serviceNotes.length > 0 && (
                  <div className="card card--flat">
                    <div className="card__title">Условия карточки</div>
                    <div className="stack">
                      {task.serviceNotes.map((note) => (
                        <div key={note.label} className="small">
                          <span className="muted">{note.label}: </span>
                          {note.text}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {task.gmBlocks.length > 0 && (
                  <details className="card card--flat">
                    <summary>
                      Ведущему
                      {isDraftStatus(task.status) || task.gmDraft ? ' · черновик, не утверждено' : ''}
                    </summary>
                    <div style={{ marginTop: 10 }}>
                      <Blocks blocks={task.gmBlocks} />
                    </div>
                  </details>
                )}
                <div className="tiny muted">Источник: {task.source ?? '—'}</div>
              </div>
            }
          />
        );
      }
    }

    if (section === 'artifacts') {
      const artifact = index.artifactById.get(itemId);
      if (artifact) {
        return (
          <Detail
            title={artifact.name}
            subtitle={artifact.oneShot ? 'разовый' : 'постоянный'}
            blocks={artifact.blocks}
            onBack={() => setItemId(null)}
            extra={
              <div className="tiny muted" style={{ marginTop: 10 }}>
                {artifact.status}
              </div>
            }
          />
        );
      }
    }

    if (section === 'values') {
      const value = index.values.find((v) => v.id === itemId);
      if (value) {
        return <Detail title={value.title} subtitle="ценность" blocks={value.blocks} onBack={() => setItemId(null)} />;
      }
    }

    if (section === 'meditations') {
      const meditation = index.meditations.find((item) => item.id === itemId);
      if (meditation) {
        return (
          <Detail
            title={meditation.title}
            subtitle={index.locationByCode.get(meditation.locationCode ?? '')?.name ?? 'медитация'}
            blocks={meditation.blocks ?? []}
            onBack={() => setItemId(null)}
            extra={
              <div className="stack" style={{ marginTop: 10 }}>
                <img
                  src={`qr/qr-${meditation.id}.png`}
                  alt={`QR-код записи «${meditation.title}»`}
                  style={{
                    width: '100%',
                    maxWidth: 320,
                    background: '#fff',
                    padding: 8,
                    borderRadius: 12,
                  }}
                />
                <div className="tiny muted">
                  Участник наводит свой телефон на код — запись открывается у него. Пульт при этом остаётся без
                  интернета.
                </div>
                {meditation.url && (
                  <a className="btn btn--ghost btn--small" href={meditation.url} target="_blank" rel="noreferrer">
                    Ссылка на запись
                  </a>
                )}
                <div className="tiny muted">
                  Офлайн-воспроизведение не обещается: запись хранится во внешнем сервисе, права на локальную копию
                  не подтверждены.
                </div>
              </div>
            }
          />
        );
      }
    }

    setItemId(null);
  }

  return (
    <Screen>
      <Seg items={SECTIONS} value={section} onChange={(key) => { setSection(key); reset(); }} />

      {section === 'rules' && (
        <Card title="Порядок игры">
          <div className="list">
            {index.rules.map((rule) => (
              <Row key={rule.id} title={rule.title} sub={`${rule.blocks.length} фрагментов`} onClick={() => setItemId(rule.id)} />
            ))}
          </div>
          <div className="tiny muted" style={{ marginTop: 8 }}>
            Нормативная последовательность действий из каталога правил. Спорные сочетания отмечены в документации
            проекта.
          </div>
        </Card>
      )}

      {section === 'spheres' && !sphere && (
        <Card title="Сферы жизни">
          <div className="tiny muted" style={{ marginBottom: 8 }}>
            Девять сфер D9. Внутри каждой — как она звучит в каждой земле.
          </div>
          <div className="list">
            {index.spheres.map((item) => (
              <Row
                key={item.number}
                title={`${item.number}. ${item.name}`}
                sub={item.short}
                onClick={() => setSphere(item.number)}
              />
            ))}
          </div>
        </Card>
      )}

      {section === 'spheres' && sphere && (
        <>
          <BigButton small variant="ghost" onClick={() => setSphere(null)}>
            ← Все сферы
          </BigButton>
          {(() => {
            const definition = index.spheres.find((item) => item.number === sphere);
            const spots = index.sphereSpots.filter((spot) => spot.sphere === sphere);
            return (
              <>
                <Card title={definition ? `Сфера ${sphere} · ${definition.name}` : `Сфера ${sphere}`}>
                  {definition?.blocks && <Blocks blocks={definition.blocks} />}
                </Card>
                <Card title="В землях">
                  <div className="stack">
                    {spots.map((spot) => (
                      <details key={spot.id}>
                        <summary style={{ cursor: 'pointer' }}>
                          {index.locationByCode.get(spot.locationCode)?.name ?? spot.locationCode}
                        </summary>
                        <div style={{ marginTop: 8 }}>
                          <Blocks blocks={spot.blocks} />
                        </div>
                      </details>
                    ))}
                  </div>
                </Card>
              </>
            );
          })()}
        </>
      )}

      {section === 'locations' && (
        <Card title="Все места">
          <div className="list">
            {locations.map((location) => (
              <Row
                key={location.id}
                title={location.name}
                sub={location.kind === 'main' ? 'основное' : location.kind === 'extra' ? 'дополнительное' : 'служебное'}
                onClick={() => setItemId(location.id)}
              />
            ))}
          </div>
        </Card>
      )}

      {section === 'roads' && (
        <Card title="Дороги">
          <div className="list">
            {[...index.roadByCode.values()].map((road) => (
              <Row
                key={road.id}
                title={`${road.code} · ${index.locationByCode.get(road.fromCode)?.name ?? road.fromCode} ↔ ${
                  index.locationByCode.get(road.toCode)?.name ?? road.toCode
                }`}
                sub={`клеток: ${road.cellCount}`}
                onClick={() => setItemId(road.id)}
              />
            ))}
          </div>
        </Card>
      )}

      {section === 'events' && (
        <>
          <input placeholder="Поиск по названию" value={query} onChange={(event) => setQuery(event.target.value)} />
          <Card title={`Встречи · ${index.eventById.size}`}>
            <div className="list">
              {[...index.eventById.values()]
                .filter((event) => event.title.toLowerCase().includes(query.toLowerCase()))
                .map((event) => (
                  <Row
                    key={event.id}
                    title={event.title}
                    sub={`${event.address} · ${event.variants.length} развязок`}
                    onClick={() => setItemId(event.id)}
                  />
                ))}
            </div>
          </Card>
        </>
      )}

      {section === 'tasks' && !locationCode && (
        <Card title="Карточки по местам">
          <div className="list">
            {[...index.tasksByLocation.entries()].map(([code, tasks]) => (
              <Row
                key={code}
                title={index.locationByCode.get(code)?.name ?? code}
                sub={`${tasks.length} карточек`}
                onClick={() => setLocationCode(code)}
              />
            ))}
          </div>
        </Card>
      )}

      {section === 'tasks' && locationCode && (
        <Card title={`Карточки · ${index.locationByCode.get(locationCode)?.name ?? locationCode}`}>
          <BigButton small variant="ghost" onClick={() => setLocationCode(null)}>
            ← Все места
          </BigButton>
          <div className="list">
            {(index.tasksByLocation.get(locationCode) ?? [])
              .slice()
              .sort((a, b) => a.number - b.number)
              .map((task) => (
                <Row
                  key={task.id}
                  title={`${task.number}. ${task.title}`}
                  sub={task.formatText ?? ''}
                  right={task.star ? <span className="tag tag--star">★</span> : undefined}
                  onClick={() => setItemId(task.id)}
                />
              ))}
          </div>
        </Card>
      )}

      {section === 'oils' && !locationCode && (
        <Card title="Подборки масел">
          <div className="list">
            {[...new Set(index.oilSets.map((set) => set.locationCode))].map((code) => (
              <Row
                key={code}
                title={index.locationByCode.get(code)?.name ?? code}
                sub="9 подборок по 7 масел"
                onClick={() => setLocationCode(code)}
              />
            ))}
          </div>
        </Card>
      )}

      {section === 'oils' && locationCode && !sphere && (
        <Card title={`Сферы · ${index.locationByCode.get(locationCode)?.name ?? locationCode}`}>
          <BigButton small variant="ghost" onClick={() => setLocationCode(null)}>
            ← Все места
          </BigButton>
          <div className="list">
            {index.spheres.map((item) => (
              <Row key={item.number} title={`${item.number}. ${item.name}`} onClick={() => setSphere(item.number)} />
            ))}
          </div>
        </Card>
      )}

      {section === 'oils' && locationCode && sphere && (
        <Card title={`Сфера ${sphere} · ${index.spheres.find((item) => item.number === sphere)?.name ?? ''}`}>
          <div className="tiny muted" style={{ marginBottom: 8 }}>
            {index.locationByCode.get(locationCode)?.name ?? locationCode} · семь масел этой сферы
          </div>
          <BigButton small variant="ghost" onClick={() => setSphere(null)}>
            ← Сферы
          </BigButton>
          <div className="stack">
            {(index.oilSets.find((set) => set.locationCode === locationCode && set.sphere === sphere)?.items ?? []).map(
              (item) => (
                <div key={item.name} className="card card--flat">
                  <div className="row__title">{item.name}</div>
                  <div className="small muted">{item.note}</div>
                </div>
              ),
            )}
          </div>
        </Card>
      )}

      {section === 'artifacts' && (
        <Card title="Артефакты">
          <div className="list">
            {[...index.artifactById.values()].map((artifact) => (
              <Row
                key={artifact.id}
                title={artifact.name}
                sub={artifact.oneShot ? 'разовый' : 'постоянный'}
                onClick={() => setItemId(artifact.id)}
              />
            ))}
          </div>
        </Card>
      )}

      {section === 'values' && (
        <>
          <input placeholder="Поиск по названию" value={query} onChange={(event) => setQuery(event.target.value)} />
          <Card title="Ценности">
            <div className="list">
              {index.values
                .filter((value) => value.title.toLowerCase().includes(query.toLowerCase()))
                .map((value) => (
                  <Row key={value.id} title={`${value.number}. ${value.title}`} onClick={() => setItemId(value.id)} />
                ))}
            </div>
          </Card>
        </>
      )}

      {section === 'meditations' && (
        <Card title="Медитации">
          <div className="list">
            {index.meditations.map((meditation) => (
              <Row
                key={meditation.id}
                title={meditation.title}
                sub={`${index.locationByCode.get(meditation.locationCode ?? '')?.name ?? 'без места'} · ${
                  (meditation.blocks?.length ?? 0) > 0 ? 'текст есть' : 'только ссылка'
                }`}
                onClick={() => setItemId(meditation.id)}
              />
            ))}
          </div>
          <div className="tiny muted" style={{ marginTop: 8 }}>
            Шесть записей привязаны к карточкам. На экране записи есть QR-код: участник наводит свой телефон, и
            запись открывается у него. Сам пульт для этого интернет не использует.
          </div>
        </Card>
      )}

      <div className="tiny muted center">
        Материалы перенесены из каталога дословно. Спорные сочетания правил отмечены в документации проекта.
      </div>
    </Screen>
  );
}
