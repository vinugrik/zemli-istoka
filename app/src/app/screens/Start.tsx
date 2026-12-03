import { useState } from 'react';
import { store, useApp } from '../store';
import { Banner, BigButton, Card, Screen } from '../ui';
import { IntroScreen } from './Intro';

type Step = 'list' | 'intro' | 'names';

export function StartScreen() {
  const app = useApp();
  const [step, setStep] = useState<Step>('list');
  const [names, setNames] = useState(['', '', '', '', '']);
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    const ok = await store.createGame(names.map((name, i) => name.trim() || `Игрок ${i + 1}`));
    setBusy(false);
    if (ok) setStep('list');
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    await store.importBackupText(text);
  };

  return (
    <div className="app">
      <main className="app__main">
        {step === 'intro' && <IntroScreen index={app.index} onNext={() => setStep('names')} onBack={() => setStep('list')} />}

        {step === 'names' && (
          <Screen>
            <BigButton variant="ghost" small onClick={() => setStep('intro')}>
              ← Назад к вступлению
            </BigButton>
            <Card title="Новая партия · пять путников">
              <div className="stack">
                <div className="small">
                  Представьтесь так, как будете обращаться друг к другу за столом. Имя завершает знакомство
                  «Путник без звания»: каждому сразу начисляется 1 Связь, повторно она не добавится.
                </div>
                {names.map((name, i) => (
                  <div className="field" key={i}>
                    <label className="field__label" htmlFor={`name-${i}`}>
                      Путник {i + 1}
                    </label>
                    <input
                      id={`name-${i}`}
                      value={name}
                      placeholder={`Игрок ${i + 1}`}
                      onChange={(event) => {
                        const next = [...names];
                        next[i] = event.target.value;
                        setNames(next);
                      }}
                    />
                  </div>
                ))}
                <div className="tiny muted">
                  Имена можно не заполнять. Порядок очереди — сверху вниз; поменять его можно в разделе «Путники».
                </div>
                <BigButton variant="primary" onClick={create} disabled={busy}>
                  Создать партию
                </BigButton>
              </div>
            </Card>
          </Screen>
        )}

        {step === 'list' && (
          <Screen>
            <div className="hero">
              <div className="hero__title">Земли истока</div>
              <div className="hero__sub">Пульт ведущего · работает без интернета</div>
            </div>

            {app.message && (
              <Banner
                kind={app.message.kind === 'error' ? 'error' : 'info'}
                action={
                  <button type="button" className="tiny muted" onClick={() => store.clearMessage()}>
                    ✕
                  </button>
                }
              >
                {app.message.text}
              </Banner>
            )}

            {app.bootError && <Banner kind="error">Ошибка запуска: {app.bootError}</Banner>}

            <Card title="Партии">
              {app.sessions.length === 0 && <div className="muted small">Сохранённых партий пока нет.</div>}
              <div className="list">
                {app.sessions.map((row) => (
                  <button type="button" key={row.id} className="row" onClick={() => store.openGame(row.id)}>
                    <div className="row__main">
                      <div className="row__title">{row.title}</div>
                      <div className="row__sub">
                        {new Date(row.updatedAt).toLocaleString('ru-RU')} · {row.state.players.length} путников
                      </div>
                    </div>
                    <span className="tiny muted">открыть</span>
                  </button>
                ))}
              </div>
            </Card>

            <BigButton variant="primary" onClick={() => setStep('intro')}>
              Новая партия
            </BigButton>

            <Card title="Резервная копия">
              <div className="stack">
                <label className="btn">
                  Восстановить из файла
                  <input
                    type="file"
                    accept="application/json,.json"
                    style={{ display: 'none' }}
                    onChange={(event) => void importFile(event.target.files?.[0])}
                  />
                </label>
                <div className="tiny muted">
                  Импорт создаёт отдельную партию и не перезаписывает текущие записи.
                </div>
              </div>
            </Card>

            <div className="tiny muted center">
              Версия контента {app.contentCounts.tasks ? `${app.contentCounts.tasks} карточек` : '—'} · все материалы
              хранятся на этом устройстве
            </div>
          </Screen>
        )}
      </main>
    </div>
  );
}
