import { useState } from 'react';
import { RESOURCE_LABELS } from '../../engine/resources';
import { describeSituation, mainVisitCount } from '../../engine/selectors';
import { MAX_MAIN_VISITS } from '../../engine/tables';
import type { ResourceKey } from '../../content/schema';
import type { GameSession, PlayerState } from '../../engine/types';
import { store } from '../store';
import { BigButton, Card, ResourceChips, Screen } from '../ui';
import { JourneySummary } from './Journey';
import { artifactSummary } from './TurnPanels';
import type { ContentIndex } from '../../content';

const now = () => new Date().toISOString();

function PlayerSheet({ player, index, onClose }: { player: PlayerState; index: ContentIndex; onClose: () => void }) {
  const situation = describeSituation(player, index);
  const location = player.locationCode ? index.locationByCode.get(player.locationCode) : undefined;
  const [note, setNote] = useState(player.notes ?? '');

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(event) => event.stopPropagation()}>
        <div className="card__head">
          <div>
            <div className="card__name">{player.name}</div>
            <div className="tiny muted">
              {location?.name ?? 'вне локации'} · посещений {mainVisitCount(player)} из {MAX_MAIN_VISITS}
            </div>
          </div>
          <button type="button" className="tiny muted" onClick={onClose}>
            закрыть
          </button>
        </div>

        <div className="small">
          <strong>{situation.title}</strong>
          {situation.detail && <div className="tiny muted">{situation.detail}</div>}
        </div>

        <ResourceChips resources={player.resources} />

        <Card title="Ручная корректировка" flat>
          <div className="tiny muted" style={{ marginBottom: 8 }}>
            Правка меняет запись ведущего. Физический запас камней должен совпадать с записью — приложение не
            заменяет реальные камни.
          </div>
          <div className="stack">
            {(['energy', 'money', 'time', 'knowledge', 'connections'] as ResourceKey[]).map((key) => (
              <div className="inline" key={key}>
                <span className="grow small">{RESOURCE_LABELS[key]}</span>
                <BigButton
                  small
                  onClick={() =>
                    store.run({
                      type: 'ADJUST_RESOURCES',
                      playerId: player.id,
                      deltas: { [key]: -1 },
                      reason: 'ручная корректировка',
                      at: now(),
                    })
                  }
                >
                  −1
                </BigButton>
                <BigButton
                  small
                  onClick={() =>
                    store.run({
                      type: 'ADJUST_RESOURCES',
                      playerId: player.id,
                      deltas: { [key]: 1 },
                      reason: 'ручная корректировка',
                      at: now(),
                    })
                  }
                >
                  +1
                </BigButton>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Посещения и масла" flat>
          <div className="small">
            Масла: {player.oils.length === 0 ? 'нет' : player.oils.map((oil) => oil.oilName).join(', ')}
          </div>
          <div className="small" style={{ marginTop: 8 }}>
            Артефакты
          </div>
          {player.artifacts.length === 0 && <div className="tiny muted">нет</div>}
          <div className="stack">
            {player.artifacts.map((holding) => {
              const definition = index.artifactById.get(holding.artifactId);
              return (
                <div className="inline" key={holding.id}>
                  <div className="grow">
                    <div className="small">
                      {definition?.name ?? holding.artifactId}
                      {holding.oneShot ? ' · разовый' : ''}
                    </div>
                    {definition && <div className="tiny muted">{artifactSummary(definition)}</div>}
                  </div>
                  <BigButton
                    small
                    onClick={() =>
                      store.run({ type: 'USE_ARTIFACT', holdingId: holding.id, note: 'применение у стола', at: now() })
                    }
                  >
                    применить
                  </BigButton>
                </div>
              );
            })}
          </div>
          <div className="small" style={{ marginTop: 6 }}>
            Выполненные посещения:
          </div>
          {player.visits.filter((visit) => visit.completed && visit.countsAsMain).length === 0 ? (
            <div className="tiny muted">нет</div>
          ) : (
            <div className="stack" style={{ gap: 4 }}>
              {player.visits
                .filter((visit) => visit.completed && visit.countsAsMain)
                .map((visit) => {
                  const place = index.locationByCode.get(visit.locationCode)?.name ?? visit.locationCode;
                  const sphere = visit.sphere ? index.spheres.find((item) => item.number === visit.sphere) : undefined;
                  const task = visit.taskId ? index.tasks.find((item) => item.id === visit.taskId) : undefined;
                  return (
                    <div className="tiny" key={visit.id}>
                      {place}
                      {sphere ? ` · сфера ${sphere.number} «${sphere.name}»` : ''}
                      {task ? ` · №${task.number} «${task.title}»` : ''}
                    </div>
                  );
                })}
            </div>
          )}
          {Object.keys(player.completedTaskNumbers).length > 0 && (
            <details style={{ marginTop: 6 }}>
              <summary className="tiny muted" style={{ cursor: 'pointer' }}>
                Все выполненные номера
              </summary>
              <div className="tiny muted" style={{ marginTop: 4 }}>
                {Object.entries(player.completedTaskNumbers)
                  .map(([code, numbers]) => `${index.locationByCode.get(code)?.name ?? code}: ${numbers.join(', ')}`)
                  .join(' · ')}
              </div>
            </details>
          )}
          {player.visits.some((visit) => visit.completed && !visit.countsAsMain) && (
            <div className="tiny muted" style={{ marginTop: 6 }}>
              Дополнительные места: {player.visits.filter((v) => v.completed && !v.countsAsMain).length}
            </div>
          )}
        </Card>

        {player.notes && <div className="tiny muted">Запрос: {player.notes}</div>}

        <Card title="Личный запрос" flat>
          <div className="stack">
            <textarea
              rows={3}
              value={note}
              placeholder="Можно не заполнять: запрос уточняется по ходу игры"
              onChange={(event) => setNote(event.target.value)}
            />
            <BigButton
              small
              disabled={note.trim() === (player.notes ?? '')}
              onClick={() =>
                void store.run({
                  type: 'SET_NOTES',
                  playerId: player.id,
                  note: note.trim(),
                  at: now(),
                })
              }
            >
              Сохранить запрос
            </BigButton>
          </div>
        </Card>

        <details>
          <summary className="small" style={{ cursor: 'pointer' }}>
            Итог пути
          </summary>
          <div style={{ marginTop: 10 }}>
            <JourneySummary player={player} index={index} />
          </div>
        </details>
      </div>
    </div>
  );
}

export function PlayersScreen({ session, index }: { session: GameSession; index: ContentIndex }) {
  const [selected, setSelected] = useState<string | null>(null);
  const player = selected ? session.players.find((p) => p.id === selected) : undefined;

  return (
    <Screen>
      <Card title="Путники">
        <div className="list">
          {session.players.map((item, order) => {
            const situation = describeSituation(item, index);
            const move = (direction: -1 | 1) => {
              const ids = session.players.map((entry) => entry.id);
              const to = order + direction;
              if (to < 0 || to >= ids.length) return;
              const next = [...ids];
              const moved = next[order]!;
              next[order] = next[to]!;
              next[to] = moved;
              void store.run({ type: 'SET_ORDER', playerIds: next, at: now() });
            };

            return (
              <div className="row" key={item.id}>
                <button
                  type="button"
                  className="row__main"
                  style={{ textAlign: 'left', background: 'none', border: 'none', padding: 0 }}
                  onClick={() => setSelected(item.id)}
                >
                  <div className="row__title">
                    {item.name}
                    {item.locationCode && !item.finished
                      ? ` · ${index.locationByCode.get(item.locationCode)?.name ?? item.locationCode}`
                      : ''}
                    {item.finished ? ' · завершил' : ''}
                  </div>
                  <div className="row__sub">
                    ⚡{item.resources.energy} 💰{item.resources.money} ⏳{item.resources.time} 📖
                    {item.resources.knowledge} 🤝{item.resources.connections} · {situation.title}
                  </div>
                </button>
                <span className="tiny muted">
                  {mainVisitCount(item)}/{MAX_MAIN_VISITS}
                </span>
                <div className="stack" style={{ gap: 4 }}>
                  <button
                    type="button"
                    className="dice__key"
                    style={{ width: 38, minHeight: 30, fontSize: 14 }}
                    disabled={order === 0}
                    onClick={() => move(-1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="dice__key"
                    style={{ width: 38, minHeight: 30, fontSize: 14 }}
                    disabled={order === session.players.length - 1}
                    onClick={() => move(1)}
                  >
                    ↓
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="tiny muted" style={{ marginTop: 8 }}>
          Стрелки меняют порядок очереди. Текущий путник остаётся текущим.
        </div>
      </Card>

      <Card title="Правила, которые действуют всегда" flat>
        <div className="small stack">
          <div>• Проверки выхода из локации нет: после практики — дорога.</div>
          <div>• Пять ресурсов, ни одного отрицательного остатка.</div>
          <div>• Повтор основного места разрешён; выполненный номер карточки перебрасывается.</div>
          <div>• Три завершённых основных посещения — личный финал.</div>
        </div>
      </Card>

      {player && <PlayerSheet player={player} index={index} onClose={() => setSelected(null)} />}
    </Screen>
  );
}
