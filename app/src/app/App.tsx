import { useEffect } from 'react';
import { store, useApp, type Tab } from './store';
import { StartScreen } from './screens/Start';
import { SetupScreen } from './screens/Setup';
import { TurnScreen } from './screens/Turn';
import { PlayersScreen } from './screens/Players';
import { CatalogScreen } from './screens/Catalog';
import { HistoryScreen } from './screens/History';
import { SettingsScreen } from './screens/Settings';
import { FinishedScreen } from './screens/Journey';
import { Banner } from './ui';

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: 'turn', label: 'Ход', icon: '◉' },
  { key: 'players', label: 'Путники', icon: '☰' },
  { key: 'catalog', label: 'Каталог', icon: '◇' },
  { key: 'history', label: 'История', icon: '↺' },
  { key: 'settings', label: 'Ещё', icon: '⋯' },
];

const SAVE_TEXT = {
  idle: '',
  saving: 'сохраняем',
  saved: 'сохранено',
  error: 'не сохранено',
} as const;

export function App() {
  const app = useApp();

  useEffect(() => {
    void store.boot();
  }, []);

  if (!app.ready) {
    return (
      <div className="app">
        <main className="app__main">
          <div className="hero">
            <div className="hero__title">Земли истока</div>
            <div className="hero__sub">загрузка материалов…</div>
          </div>
        </main>
      </div>
    );
  }

  if (!app.session) return <StartScreen />;

  const session = app.session;

  return (
    <div className="app">
      <header className="topbar">
        <button type="button" className="topbar__title" onClick={() => store.closeGame()}>
          ‹ Земли истока
        </button>
        <div className="topbar__meta">
          {app.saveState !== 'idle' && (
            <>
              <span className={`dot dot--${app.saveState}`} />
              <span>{SAVE_TEXT[app.saveState]}</span>
            </>
          )}
        </div>
      </header>

      <main className="app__main">
        {app.message && (
          <div style={{ marginBottom: 12 }}>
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
          </div>
        )}

        {app.tab === 'turn' &&
          (session.status === 'setup' ? (
            <SetupScreen session={session} />
          ) : session.status === 'finished' ? (
            <FinishedScreen session={session} index={app.index} />
          ) : (
            <TurnScreen session={session} index={app.index} />
          ))}
        {app.tab === 'players' && <PlayersScreen session={session} index={app.index} />}
        {app.tab === 'catalog' && (
          <CatalogScreen key={app.catalogNonce} index={app.index} initial={app.catalogTarget} />
        )}
        {app.tab === 'history' && <HistoryScreen session={session} history={app.history} />}
        {app.tab === 'settings' && <SettingsScreen session={session} index={app.index} />}
      </main>

      <nav className="nav">
        {TABS.map((tab) => (
          <button
            type="button"
            key={tab.key}
            className={tab.key === app.tab ? 'nav__item nav__item--active' : 'nav__item'}
            onClick={() => store.setTab(tab.key)}
          >
            <span className="nav__icon">{tab.icon}</span>
            <span>{tab.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
