import { useState } from 'react';
import type { ResolutionRow } from '../../storage/db';
import type { GameSession } from '../../engine/types';
import { store } from '../store';
import { Banner, BigButton, Card, Screen } from '../ui';

export function HistoryScreen({ session, history }: { session: GameSession; history: ResolutionRow[] }) {
  const [confirmUndo, setConfirmUndo] = useState(false);
  const latest = history.find((row) => !row.undone);

  return (
    <Screen>
      <Card title="Отмена">
        {latest ? (
          <>
            <div className="small" style={{ marginBottom: 8 }}>
              Последнее действие: <strong>{latest.label}</strong>
            </div>
            {!confirmUndo && (
              <BigButton variant="danger" onClick={() => setConfirmUndo(true)}>
                Отменить последнее действие
              </BigButton>
            )}
            {confirmUndo && (
              <div className="stack">
                <Banner kind="warn">
                  Состояние всех затронутых параметров вернётся к снимку до этого действия. Продолжить?
                </Banner>
                <div className="btn-row btn-row--2">
                  <BigButton
                    variant="danger"
                    onClick={() => {
                      setConfirmUndo(false);
                      void store.undo();
                    }}
                  >
                    Да, отменить
                  </BigButton>
                  <BigButton variant="ghost" onClick={() => setConfirmUndo(false)}>
                    Нет
                  </BigButton>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="muted small">Отменять нечего.</div>
        )}
      </Card>

      <Card title={`История партии · ${history.length}`}>
        {history.length === 0 && <div className="muted small">Записей пока нет.</div>}
        <div className="stack">
          {history.map((row) => (
            <div key={row.id} className="card card--flat" style={row.undone ? { opacity: 0.45 } : undefined}>
              <div className="inline">
                <span className="tag">#{row.seq}</span>
                <span className="tiny muted">{new Date(row.at).toLocaleTimeString('ru-RU')}</span>
                {row.undone && <span className="tag">отменено</span>}
              </div>
              <div className="small" style={{ marginTop: 6 }}>
                {row.label}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Броски кубиков" flat>
        <div className="stack">
          {session.dice.length === 0 && <div className="muted small">Бросков пока не было.</div>}
          {session.dice
            .slice()
            .reverse()
            .slice(0, 40)
            .map((roll, index) => (
              <div className="inline small" key={index}>
                <span className="mono">
                  {roll.kind} = {roll.value}
                </span>
                <span className="muted">{roll.reason}</span>
              </div>
            ))}
        </div>
      </Card>
    </Screen>
  );
}
