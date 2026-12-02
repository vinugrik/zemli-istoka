import { Fragment, type ReactNode } from 'react';
import type { Block, ResourceSet } from '../content/schema';
import { RESOURCE_KEYS, RESOURCE_LABELS } from '../engine/resources';

export function Screen({ children }: { children: ReactNode }) {
  return <div className="screen">{children}</div>;
}

export function Card({
  title,
  children,
  aside,
  flat,
}: {
  title?: string;
  children: ReactNode;
  aside?: ReactNode;
  flat?: boolean;
}) {
  return (
    <section className={flat ? 'card card--flat' : 'card'}>
      {(title || aside) && (
        <div className="card__head">
          {title ? <h2 className="card__title">{title}</h2> : <span />}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

export function BigButton({
  children,
  onClick,
  variant = 'default',
  disabled,
  small,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'default' | 'primary' | 'ghost' | 'danger';
  disabled?: boolean;
  small?: boolean;
}) {
  const classes = ['btn'];
  if (variant === 'primary') classes.push('btn--primary');
  if (variant === 'ghost') classes.push('btn--ghost');
  if (variant === 'danger') classes.push('btn--danger');
  if (small) classes.push('btn--small');
  return (
    <button type="button" className={classes.join(' ')} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

export function ResourceChips({ resources }: { resources: ResourceSet }) {
  return (
    <div className="chips">
      {RESOURCE_KEYS.map((key) => (
        <div className="chip" key={key}>
          <div className="chip__value mono">{resources[key]}</div>
          <div className="chip__label">{RESOURCE_LABELS[key]}</div>
        </div>
      ))}
    </div>
  );
}

/** Кнопки кубика: ведущий вводит фактический результат с физического кубика. */
export function DiceGrid({
  sides,
  onPick,
  exclude,
}: {
  sides: 6 | 8 | 9 | 20;
  onPick: (value: number) => void;
  exclude?: number[];
}) {
  const values = Array.from({ length: sides }, (_, i) => i + 1);
  return (
    <div className={`dice dice--${sides === 8 ? 9 : sides}`}>
      {values.map((value) => (
        <button
          type="button"
          key={value}
          className="dice__key"
          disabled={exclude?.includes(value)}
          onClick={() => onPick(value)}
        >
          {value}
        </button>
      ))}
    </div>
  );
}

/** Ввод двух кубиков повозки: значения накапливаются, затем уходят одной командой. */
export function DicePair({
  onComplete,
  onChange,
  dice,
}: {
  onComplete: (values: number[]) => void;
  onChange: (values: number[]) => void;
  dice: number[];
}) {
  return (
    <div className="stack">
      <div className="muted small center">
        Кубик 1: {dice[0] ?? '—'} · Кубик 2: {dice[1] ?? '—'}
      </div>
      <DiceGrid
        sides={6}
        onPick={(value) => {
          const next = [...dice, value].slice(0, 2);
          onChange(next);
          if (next.length === 2) onComplete(next);
        }}
      />
      {dice.length > 0 && (
        <BigButton variant="ghost" small onClick={() => onChange([])}>
          Сбросить ввод
        </BigButton>
      )}
    </div>
  );
}

function inline(text: string): ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    return <Fragment key={index}>{part}</Fragment>;
  });
}

export function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <div className="blocks">
      {blocks.map((block, index) => {
        switch (block.kind) {
          case 'p':
            return <p key={index}>{inline(block.text)}</p>;
          case 'h':
            return block.level === 2 ? (
              <h2 key={index}>{inline(block.text)}</h2>
            ) : block.level === 3 ? (
              <h3 key={index}>{inline(block.text)}</h3>
            ) : (
              <h4 key={index}>{inline(block.text)}</h4>
            );
          case 'ul':
            return (
              <ul key={index}>
                {block.items.map((item, i) => (
                  <li key={i}>{inline(item)}</li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={index}>
                {block.items.map((item, i) => (
                  <li key={i}>{inline(item)}</li>
                ))}
              </ol>
            );
          case 'quote':
            return (
              <blockquote key={index}>
                {block.text.split('\n').map((line, i) => (
                  <p key={i}>{inline(line)}</p>
                ))}
              </blockquote>
            );
          default:
            return null;
        }
      })}
    </div>
  );
}

export function Banner({
  kind,
  children,
  action,
}: {
  kind: 'error' | 'info' | 'warn';
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={`banner banner--${kind}`}>
      <div>{children}</div>
      {action}
    </div>
  );
}

export function Seg<T extends string>({
  items,
  value,
  onChange,
}: {
  items: { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
}) {
  return (
    <div className="seg">
      {items.map((item) => (
        <button
          type="button"
          key={item.key}
          className={item.key === value ? 'seg__item seg__item--active' : 'seg__item'}
          onClick={() => onChange(item.key)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function Row({
  title,
  sub,
  right,
  onClick,
}: {
  title: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
  onClick?: () => void;
}) {
  return (
    <button type="button" className="row" onClick={onClick}>
      <div className="row__main">
        <div className="row__title">{title}</div>
        {sub && <div className="row__sub">{sub}</div>}
      </div>
      {right}
    </button>
  );
}
