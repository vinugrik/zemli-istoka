import { Component, type ErrorInfo, type ReactNode } from 'react';
import { BigButton } from './ui';

interface State {
  error?: Error;
}

/**
 * Последний рубеж: если интерфейс упал, партия уже записана в базу.
 * Пользователь видит понятный текст и кнопку перезапуска, а не белый экран.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = {};

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Ошибка интерфейса пульта', error, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children;

    return (
      <div className="app">
        <main className="app__main">
          <div className="card">
            <div className="card__name">Что-то пошло не так</div>
            <p className="small">
              Записанные в базу действия не потеряны. Перезапустите приложение: партия откроется с последнего
              сохранённого состояния. Если ошибка повторится — сделайте резервную копию и передайте текст ниже.
            </p>
            <pre className="tiny muted" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
              {this.state.error.message}
            </pre>
            <BigButton variant="primary" onClick={() => window.location.reload()}>
              Перезапустить
            </BigButton>
          </div>
        </main>
      </div>
    );
  }
}
