import { useState } from 'react';
import type { ContentIndex } from '../../content';
import type { GameSession, PlayerState } from '../../engine/types';
import { store } from '../store';
import { makeBackupFileName, saveJsonFile, saveResultMessage } from '../download';
import { BigButton, Card, Screen } from '../ui';

/** Итог пути: посещения со сферами, карточки и выбранные масла. */
export function JourneySummary({ player, index }: { player: PlayerState; index: ContentIndex }) {
  const visits = player.visits.filter((visit) => visit.completed);

  return (
    <div className="stack">
      <div className="card__title">Личный итог</div>

      {visits.length === 0 && <div className="small muted">Завершённых посещений нет.</div>}

      {visits.map((visit) => {
        const location = index.locationByCode.get(visit.locationCode);
        const sphere = index.spheres.find((item) => item.number === visit.sphere);
        const task = visit.taskId ? index.tasks.find((item) => item.id === visit.taskId) : undefined;
        return (
          <div className="card card--flat" key={visit.id}>
            <div className="row__title">
              {location?.name ?? visit.locationCode}
              {visit.countsAsMain ? '' : ' · дополнительное место'}
            </div>
            <div className="small muted">
              {sphere ? `сфера ${sphere.number}: ${sphere.name}` : 'без сферы'}
            </div>
            {task && (
              <div className="small">
                {task.number}. {task.title}
              </div>
            )}
          </div>
        );
      })}

      <div className="card card--flat">
        <div className="card__title">Встречи и решения</div>
        {(player.eventLog ?? []).length === 0 ? (
          <div className="small muted">Встреч не было.</div>
        ) : (
          (player.eventLog ?? []).map((entry, position) => (
            <div className="small" key={`${entry.eventId}-${position}`}>
              <strong>{entry.title}</strong> — {entry.choice}
            </div>
          ))
        )}
      </div>

      <div className="card card--flat">
        <div className="card__title">Масла</div>
        {player.oils.length === 0 && <div className="small muted">нет</div>}
        {player.oils.map((oil) => {
          const location = index.locationByCode.get(oil.locationCode);
          const sphere = index.spheres.find((item) => item.number === oil.sphere);
          return (
            <div className="small" key={oil.id}>
              {oil.oilName} — {location?.name ?? oil.locationCode}, сфера {oil.sphere}
              {sphere ? `: ${sphere.name}` : ''}
              {oil.reason === 'bottle' ? ' (Склянка)' : ''}
            </div>
          );
        })}
      </div>

      <div className="card card--flat">
        <div className="card__title">Предметы</div>
        {player.artifacts.length === 0 ? (
          <div className="small muted">нет</div>
        ) : (
          player.artifacts.map((holding) => (
            <div className="small" key={holding.id}>
              {index.artifactById.get(holding.artifactId)?.name ?? holding.artifactId}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/** Партия завершена: все путники прошли личный путь. */
export function FinishedScreen({ session, index }: { session: GameSession; index: ContentIndex }) {
  const [note, setNote] = useState('');
  const exportBackup = async () => {
    setNote('Готовим файл…');
    try {
      const json = await store.exportBackup();
      if (!json) {
        setNote('Партия не открыта — нечего сохранять.');
        return;
      }
      const result = await saveJsonFile(json, makeBackupFileName());
      setNote(saveResultMessage(result));
    } catch (error) {
      setNote(`Не удалось подготовить файл: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return (
    <Screen>
      <Card title="Партия завершена">
        <div className="small">
          Все пятеро прошли личный путь. Это не победа одного над другим — у каждого свой итог, своя сфера и свои
          масла.
        </div>
        <div className="tiny muted" style={{ marginTop: 6 }}>
          Сделайте резервную копию: она останется после того, как приложение закроют.
        </div>
        <div style={{ marginTop: 10 }}>
          <BigButton variant="primary" onClick={() => void exportBackup()}>
            Экспортировать партию
          </BigButton>
          {note && (
            <div className="small" style={{ color: 'var(--accent)', marginTop: 8 }}>
              {note}
            </div>
          )}
        </div>
      </Card>

      {session.players.map((player) => (
        <Card key={player.id} title={player.name}>
          {player.finishedEarly && (
            <div className="tiny" style={{ color: 'var(--warn)', marginBottom: 8 }}>
              досрочный выход: партия продолжается без него, три посещения не зачитываются
            </div>
          )}
          <JourneySummary player={player} index={index} />
        </Card>
      ))}
    </Screen>
  );
}
