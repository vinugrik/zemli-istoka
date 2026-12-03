import { useEffect, useState } from 'react';
import { store, useApp } from '../store';
import { Banner, BigButton, Card, Screen } from '../ui';
import type { GameSession } from '../../engine/types';
import type { ContentIndex } from '../../content';
import { checkForUpdates } from '../../pwa/update';
import { makeBackupFileName, saveJsonFile, saveResultMessage } from '../download';

export function SettingsScreen({ session, index }: { session: GameSession; index: ContentIndex }) {
  const app = useApp();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [storage, setStorage] = useState<{ usage?: number; quota?: number }>({});
  const [updateText, setUpdateText] = useState('');
  const [saveNote, setSaveNote] = useState('');

  useEffect(() => {
    void navigator.storage?.estimate?.().then((estimate) => {
      setStorage({ usage: estimate.usage, quota: estimate.quota });
    });
  }, []);

  const exportBackup = async () => {
    setSaveNote('Готовим файл…');
    try {
      const json = await store.exportBackup();
      if (!json) {
        setSaveNote('Партия не открыта — нечего сохранять.');
        return;
      }
      const result = await saveJsonFile(json, makeBackupFileName());
      setSaveNote(saveResultMessage(result));
    } catch (error) {
      setSaveNote(`Не удалось подготовить файл: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    await store.importBackupText(await file.text());
  };

  const installed =
    typeof window !== 'undefined' && window.matchMedia('(display-mode: standalone)').matches;

  return (
    <Screen>
      <Card title="Партия">
        <div className="stack small">
          <div>Правила: {session.rulesRevision}</div>
          <div>Версия структуры данных: {session.schemaVersion}</div>
          <div>Версия контента: {session.contentVersion}</div>
          <div>Начата: {new Date(session.createdAt).toLocaleString('ru-RU')}</div>
          <div>Игроков: {session.players.length}</div>
        </div>
      </Card>

      <Card title="Готовность к партии">
        <div className="stack small">
          <div>
            Материалы: {app.contentCounts.tasks ?? 0} карточек, {app.contentCounts.roads ?? 0} дорог,{' '}
            {app.contentCounts.events ?? 0} встреч.
          </div>
          <div>
            Резервная копия:{' '}
            {app.lastBackupAt ? new Date(app.lastBackupAt).toLocaleString('ru-RU') : 'ещё не делалась'}.
          </div>
          {!app.lastBackupAt && (
            <Banner kind="warn">
              Перед партией сделайте одну копию: это единственная защита, если iOS очистит данные браузера.
            </Banner>
          )}
          <div>Сеть: во время игры приложение не обращается к интернету.</div>
        </div>
      </Card>

      <Card title="Резервная копия">
        <div className="stack">
          <BigButton variant="primary" onClick={() => void exportBackup()}>
            Экспортировать партию в файл
          </BigButton>
          {saveNote && <div className="small" style={{ color: 'var(--accent)' }}>{saveNote}</div>}
          <label className="btn">
            Импортировать из файла
            <input
              type="file"
              accept="application/json,.json"
              style={{ display: 'none' }}
              onChange={(event) => void importFile(event.target.files?.[0])}
            />
          </label>
          <div className="tiny muted">
            Копия содержит состояние партии, историю действий и версии структуры. Храните файл в «Файлах» — это
            единственная защита от очистки данных браузером.
          </div>
        </div>
      </Card>

      <Card title="Установка на iPhone">
        <div className="stack small">
          <div>1. Откройте адрес пульта в Safari.</div>
          <div>2. Нажмите «Поделиться» → «На экран Домой».</div>
          <div>3. Запускайте с иконки: приложение откроется без интерфейса Safari.</div>
          <div>4. После установки интернет не нужен: все материалы уже внутри.</div>
          <div className="tiny muted" style={{ marginTop: 6 }}>
            PWA на iOS работает на движке WebKit — это не нативное приложение. Поэтому пульт хранит все данные
            локально и не обращается к сети.
          </div>
          <div className="tiny muted">Сейчас запуск: {installed ? 'с экрана Домой' : 'в браузере'}.</div>
        </div>
      </Card>

      <Card title="Размер текста">
        <div className="stack">
          <div className="btn-row btn-row--3">
            {(
              [
                { key: 'normal', label: 'Обычный' },
                { key: 'large', label: 'Крупнее' },
                { key: 'xlarge', label: 'Крупный' },
              ] as const
            ).map((option) => (
              <BigButton
                key={option.key}
                small
                variant={app.fontScale === option.key ? 'primary' : 'ghost'}
                onClick={() => void store.setFontScale(option.key)}
              >
                {option.label}
              </BigButton>
            ))}
          </div>
          <div className="tiny muted">
            Масштаб применяется к карточкам, кнопкам и подписям сразу и сохраняется на устройстве.
          </div>
        </div>
      </Card>

      <Card title="Обновления">
        <div className="stack">
          <BigButton
            onClick={() => {
              void checkForUpdates().then((result) => {
                setUpdateText(
                  result === 'update'
                    ? 'Найдено обновление. Закройте приложение и откройте снова — данные партии сохранятся.'
                    : result === 'current'
                      ? 'Обновлений нет.'
                      : 'Проверка недоступна: приложение открыто в режиме разработки.',
                );
              });
            }}
          >
            Проверить обновления
          </BigButton>
          {updateText && <div className="tiny muted">{updateText}</div>}
          <div className="tiny muted">
            Приложение обновляется в фоне, но не перезагружает экран посреди партии. Проверка выполняется и при
            возврате в приложение.
          </div>
        </div>
      </Card>

      <Card title="Материалы в локальной базе" flat>
        <div className="stack tiny muted">
          <div>Локации: {app.contentCounts.locations ?? '—'}</div>
          <div>Дороги: {app.contentCounts.roads ?? '—'}</div>
          <div>Встречи: {app.contentCounts.events ?? '—'}</div>
          <div>Карточки: {app.contentCounts.tasks ?? '—'}</div>
          <div>Подборки масел: {app.contentCounts.oils ?? '—'}</div>
          <div>Артефакты: {app.contentCounts.artifacts ?? '—'}</div>
          <div>Ценности: {app.contentCounts.values ?? '—'}</div>
        </div>
      </Card>

      <Card title="Общий запас артефактов" flat>
        <div className="stack">
          {[...index.artifactById.values()].map((artifact) => (
            <div className="inline small" key={artifact.id}>
              <span className="grow">{artifact.name}</span>
              <span className="mono muted">{session.artifactSupply[artifact.id] ?? 0}</span>
            </div>
          ))}
        </div>
        <div className="tiny muted" style={{ marginTop: 8 }}>
          Начально по одному экземпляру; разовые предметы возвращаются в запас. Алгоритм закрытой выборки при
          словесной выдаче не определён (Q13).
        </div>
      </Card>

      <Card title="Хранилище устройства" flat>
        <div className="small">
          Занято:{' '}
          {storage.usage === undefined ? '—' : `${(storage.usage / 1024 / 1024).toFixed(1)} МБ`}
          {storage.quota ? ` из ${(storage.quota / 1024 / 1024 / 1024).toFixed(1)} ГБ` : ''}
        </div>
        <div className="tiny muted" style={{ marginTop: 6 }}>
          iOS может очистить данные браузера при нехватке места. Экспорт резервной копии — единственная надёжная
          защита партии.
        </div>
      </Card>

      {app.message && (
        <Banner kind={app.message.kind === 'error' ? 'error' : 'info'}>{app.message.text}</Banner>
      )}

      <Card title="Удаление">
        {!confirmDelete ? (
          <BigButton variant="danger" onClick={() => setConfirmDelete(true)}>
            Удалить эту партию
          </BigButton>
        ) : (
          <div className="stack">
            <Banner kind="warn">Удаление необратимо. Сначала сделайте резервную копию.</Banner>
            <div className="btn-row btn-row--2">
              <BigButton
                variant="danger"
                onClick={() => {
                  setConfirmDelete(false);
                  void store.removeSession(session.id).then(() => store.closeGame());
                }}
              >
                Удалить
              </BigButton>
              <BigButton variant="ghost" onClick={() => setConfirmDelete(false)}>
                Отмена
              </BigButton>
            </div>
          </div>
        )}
      </Card>

      <div className="tiny muted center">Пульт ведущего · версия 0.23.0 · работает офлайн</div>
    </Screen>
  );
}
