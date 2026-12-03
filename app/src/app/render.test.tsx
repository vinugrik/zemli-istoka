import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { buildIndex, loadContentBundle } from '../content';
import { createSession } from '../engine/create';
import { applyCommand } from '../engine/reduce';
import { App } from './App';
import { TurnScreen } from './screens/Turn';
import { SetupScreen } from './screens/Setup';
import { CatalogScreen } from './screens/Catalog';
import { SettingsScreen } from './screens/Settings';
import { PlayersScreen } from './screens/Players';
import { HistoryScreen } from './screens/History';
import { FinishedScreen, JourneySummary } from './screens/Journey';
import { IntroScreen } from './screens/Intro';

const AT = '2026-12-01T10:00:00.000Z';

const index = buildIndex(await loadContentBundle());

function session() {
  return createSession({
    id: 's1',
    playerNames: ['Аня', 'Боря', 'Вера', 'Гоша', 'Даша'],
    at: AT,
    contentVersion: 'test',
    artifacts: [],
  });
}

describe('интерфейс рендерится без падений', () => {
  it('оболочка приложения', () => {
    const html = renderToString(<App />);
    expect(html).toContain('Земли истока');
  });

  it('экран подготовки показывает пять путников и D6', () => {
    const html = renderToString(<SetupScreen session={session()} />);
    expect(html).toContain('Подготовка');
    expect(html).toContain('Аня');
    expect(html).toContain('Даша');
    expect((html.match(/dice dice--6/g) ?? []).length).toBeGreaterThan(10);
  });

  it('главный экран хода описывает ситуацию путника', () => {
    const state = applyCommand(session(), { type: 'START_TURN', playerId: 'p1', at: AT }, index).state;
    const html = renderToString(<TurnScreen session={state} index={index} />);
    expect(html).toContain('Аня');
    expect(html).toContain('Стартовая земля');
  });

  it('экран практики показывает текст карточки и награду', () => {
    let state = applyCommand(session(), { type: 'START_TURN', playerId: 'p1', at: AT }, index).state;
    state = applyCommand(state, { type: 'SET_START_LOCATION', value: 1, at: AT }, index).state;
    state = applyCommand(state, { type: 'SET_SPHERE', value: 1, at: AT }, index).state;
    state = applyCommand(state, { type: 'DRAW_TASK', value: 1, at: AT }, index).state;
    const html = renderToString(<TurnScreen session={state} index={index} />);
    expect(html).toContain('Практика');
    expect(html).toContain('Награда');
  });

  it('каталог открывается на списке мест', () => {
    const html = renderToString(<CatalogScreen index={index} />);
    expect(html).toContain('Все места');
    expect(html).toContain('Дороги');
    expect(html).toContain('Древний лес');
  });

  it('вводный экран показывает слово ведущего, порядок игры и ПО-53', () => {
    const html = renderToString(<IntroScreen index={index} onNext={() => undefined} />);
    expect(html).toContain('Путник без звания');
    expect(html).toContain('Путевой свиток');
    expect(html).toContain('Добро пожаловать');
    expect(html).toContain('Дальше: имена путников');
    expect(html).toContain('Древний лес');
    expect(html).toContain('Связи');
  });

  it('каталог открывает конкретную локацию и подборку масел по ссылке', () => {
    const location = renderToString(
      <CatalogScreen index={index} initial={{ section: 'locations', locationCode: 'forest' }} />,
    );
    expect(location).toContain('Древний лес');
    expect(location).toContain('основное место');
    expect(location).not.toContain('Все места');

    const oils = renderToString(
      <CatalogScreen index={index} initial={{ section: 'oils', locationCode: 'forest', sphere: 1 }} />,
    );
    expect(oils).toContain('Сфера 1');
    expect(oils).toContain('семь масел');

    const spherePage = renderToString(<CatalogScreen index={index} initial={{ section: 'spheres', sphere: 1 }} />);
    expect(spherePage).toContain('Сфера 1');
    expect(spherePage).toContain('В землях');
    expect(spherePage).toContain('Древний лес');
  });

  it('путники, история и настройки рендерятся', () => {
    const state = session();
    expect(renderToString(<PlayersScreen session={state} index={index} />)).toContain('Путники');
    expect(renderToString(<HistoryScreen session={state} history={[]} />)).toContain('Отмена');
    const settings = renderToString(<SettingsScreen session={state} index={index} />);
    expect(settings).toContain('Общий запас артефактов');
    expect(settings).toContain('Хранилище устройства');
  });

  it('итог пути и экран завершённой партии показывают результат', () => {
    const state = session();
    expect(renderToString(<JourneySummary player={state.players[0]!} index={index} />)).toContain('Личный итог');

    const finished = {
      ...state,
      status: 'finished' as const,
      players: state.players.map((player) => ({ ...player, finished: true })),
    };
    const html = renderToString(<FinishedScreen session={finished} index={index} />);
    expect(html).toContain('Партия завершена');
    expect(html).toContain('Аня');
    expect(html).toContain('Личный итог');
  });
});
