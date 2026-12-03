import type { ContentIndex } from '../../content';
import { Blocks, BigButton, Card, Screen } from '../ui';

/**
 * Вступление перед партией — сценарий ведущего в редакции владельца.
 *
 * Текст берётся из `Каталог/17 Вступление.md` дословно (генератор
 * `tools/build-intro.mjs`): разделы, абзацы и выделенные курсивом действия
 * ведущей. Ниже — справочный «Путевой свиток» с порядком игры.
 */
export function IntroScreen({
  index,
  onNext,
  onBack,
}: {
  index: ContentIndex;
  onNext: () => void;
  onBack?: () => void;
}) {
  const script = index.intro;

  return (
    <Screen>
      <div className="hero">
        <div className="hero__title">{script?.title ?? 'Земли истока'}</div>
        <div className="hero__sub">Перед партией · знакомство и вводный круг</div>
      </div>

      {onBack && (
        <BigButton variant="ghost" small onClick={onBack}>
          ← К списку партий
        </BigButton>
      )}

      {script?.note && (
        <div className="tiny muted" style={{ marginTop: 6 }}>
          {script.note}
        </div>
      )}

      {!script && (
        <Card title="Вступление не найдено">
          <div className="small">Проверьте файл «Каталог/17 Вступление.md» и пересоберите контент.</div>
        </Card>
      )}

      {script?.sections.map((section) => (
        <Card key={section.id} title={section.title}>
          <div className="stack" style={{ gap: 10 }}>
            {section.paragraphs.map((paragraph, position) =>
              paragraph.gm ? (
                <div
                  key={position}
                  className="tiny"
                  style={{
                    color: 'var(--warn)',
                    borderLeft: '3px solid var(--warn)',
                    paddingLeft: 8,
                  }}
                >
                  Ведущей: {paragraph.text}
                </div>
              ) : (
                <Blocks key={position} blocks={[{ kind: 'p', text: paragraph.text }]} />
              ),
            )}
          </div>
        </Card>
      ))}

      <Card title="Путевой свиток · порядок игры">
        <div className="tiny muted" style={{ marginBottom: 8 }}>
          Справочник на случай вопросов по ходу партии. Разделы открываются по одному.
        </div>
        <div className="stack">
          {index.rules.map((rule) => (
            <details key={rule.id}>
              <summary style={{ cursor: 'pointer' }}>{rule.title}</summary>
              <div style={{ marginTop: 8 }}>
                <Blocks blocks={rule.blocks} />
              </div>
            </details>
          ))}
        </div>
      </Card>

      <BigButton variant="primary" onClick={onNext}>
        Дальше: имена путников
      </BigButton>
      <div className="tiny muted center">
        Знакомство «Путник без звания» завершится автоматически: после имён каждому начислится 1 Связь.
      </div>
    </Screen>
  );
}
