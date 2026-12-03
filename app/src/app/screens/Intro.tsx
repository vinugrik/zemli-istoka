import type { ContentIndex } from '../../content';
import { isDraftStatus } from '../../content/schema';
import { Blocks, BigButton, Card, Screen } from '../ui';

function paragraphs(text: string) {
  return text
    .split(/\n{2,}/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Вводный экран перед партией: что за игра, поле и места, ресурсы, порядок
 * действий (путевой свиток), слово ведущего и ПО-53 «Путник без звания».
 *
 * Все тексты взяты из документации: вступление и ПО-53 — дословно из каталога 16,
 * порядок игры — разделы каталога 12, ресурсы — каталог 12.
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
  const opening = index.scenario.find((item) => item.kind === 'speech');
  const po53 = index.scenario.find((item) => item.id === 'SCENARIO-PO53');

  // Порядок показа: как в таблице стартового D6, затем Базар и дополнительные места.
  // Это порядок изложения, а не игровое правило.
  const mainOrder = ['forest', 'bridge', 'bay', 'fruit', 'village', 'flower', 'bazaar'];
  const extraOrder = ['chapel', 'dolina', 'polyana', 'fork', 'mill', 'trav'];
  const byCode = index.locationByCode;
  const mainLocations = mainOrder.map((code) => byCode.get(code)).filter((item) => item !== undefined);
  const extraLocations = extraOrder.map((code) => byCode.get(code)).filter((item) => item !== undefined);

  return (
    <Screen>
      <div className="hero">
        <div className="hero__title">Земли истока</div>
        <div className="hero__sub">Перед партией · знакомство и вводный круг</div>
      </div>

      {onBack && (
        <BigButton variant="ghost" small onClick={onBack}>
          ← К списку партий
        </BigButton>
      )}

      <Card title="Что это за игра">
        <div className="small">
          Пять путников и ведущий за одним столом. Семь земель, шесть дополнительных мест, двенадцать дорог и
          149 дорожных клеток. У каждого путника свой путь: он выбирает сферу, выполняет практику, идёт по дорогам,
          встречает события и в конце собирает личную смесь из трёх масел. Победы над другими здесь нет — есть личный
          итог.
        </div>
        <div className="tiny muted" style={{ marginTop: 8 }}>
          Ведущий управляет очередью и читает сцены; смысл образов определяет сам путник.
        </div>
      </Card>

      <Card title="Семь земель и шесть мест">
        <div className="stack">
          {mainLocations.map((location) => (
            <details key={location.id}>
              <summary style={{ cursor: 'pointer' }}>
                <strong>{location.name}</strong>
              </summary>
              <div style={{ marginTop: 8 }}>
                <Blocks blocks={location.blocks.slice(0, 3)} />
              </div>
            </details>
          ))}
          <div className="sep" />
          {extraLocations.map((location) => (
            <details key={location.id}>
              <summary style={{ cursor: 'pointer' }}>{location.name}</summary>
              <div style={{ marginTop: 8 }}>
                <Blocks blocks={location.blocks.slice(0, 2)} />
              </div>
            </details>
          ))}
        </div>
      </Card>

      <Card title="Ресурсы">
        <div className="stack">
          {index.resources.map((resource) => (
            <div key={resource.id} className="small">
              <strong>{resource.name}.</strong> <span className="muted">{resource.meaning}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Путевой свиток · порядок игры">
        <div className="tiny muted" style={{ marginBottom: 8 }}>
          Разделы открываются по одному: можно зачитать нужный перед соответствующим шагом.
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

      {opening && (
        <Card title="Слово ведущего">
          <div className="tiny muted" style={{ marginBottom: 8 }}>
            Зачитать вслух перед знакомством. {isDraftStatus(opening.status) ? 'Текст помечен как черновик.' : ''}
          </div>
          <details open>
            <summary style={{ cursor: 'pointer' }}>Показать полный текст вступления</summary>
            <div className="blocks" style={{ marginTop: 10 }}>
              {paragraphs(opening.text).map((paragraph, position) => (
                <p key={position}>{paragraph}</p>
              ))}
            </div>
          </details>
        </Card>
      )}

      {po53 && (
        <Card title="ПО-53. Путник без звания">
          <div className="tiny muted" style={{ marginBottom: 8 }}>
            Первое общее задание — знакомство. Выполняется, когда путники называют имена.
          </div>
          <details open>
            <summary style={{ cursor: 'pointer' }}>Текст для участников — зачитать</summary>
            <div className="blocks" style={{ marginTop: 10 }}>
              {paragraphs(po53.text).map((paragraph, position) => (
                <p key={position}>{paragraph}</p>
              ))}
            </div>
          </details>
          {po53.gmNote && (
            <details style={{ marginTop: 10 }}>
              <summary style={{ cursor: 'pointer' }}>Ведущей</summary>
              <div className="blocks" style={{ marginTop: 10 }}>
                {paragraphs(po53.gmNote).map((paragraph, position) => (
                  <p key={position}>{paragraph}</p>
                ))}
              </div>
            </details>
          )}
          <div className="card card--flat" style={{ marginTop: 10 }}>
            <div className="card__title">Начисление</div>
            <div className="small">{po53.award}</div>
            <div className="tiny muted" style={{ marginTop: 6 }}>
              В пульте это происходит автоматически: после ввода имён каждому начисляется 1 Связь, повторно она не
              добавится.
            </div>
          </div>
        </Card>
      )}

      <BigButton variant="primary" onClick={onNext}>
        Дальше: имена путников
      </BigButton>
      <div className="tiny muted center">
        После имён — подготовка: три стартовых броска D6 на Энергию, Деньги и Время.
      </div>
    </Screen>
  );
}
