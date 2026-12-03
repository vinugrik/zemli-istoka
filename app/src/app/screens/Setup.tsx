import { useState } from 'react';
import type { GameSession } from '../../engine/types';
import { store } from '../store';
import { BigButton, Card, Screen } from '../ui';

const now = () => new Date().toISOString();

type Rolls = { energy?: number; money?: number; time?: number };

const FIELDS: { key: keyof Rolls; label: string; hint: string }[] = [
  { key: 'energy', label: 'Энергия', hint: 'D6' },
  { key: 'money', label: 'Деньги', hint: 'D6' },
  { key: 'time', label: 'Время', hint: 'D6' },
];

/**
 * Подготовка партии: знакомство и три отдельных броска D6.
 * Знания начинаются с нуля, стартовая Связь даётся один раз.
 */
export function SetupScreen({ session }: { session: GameSession }) {
  const [rolls, setRolls] = useState<Record<string, Rolls>>({});

  const pick = (playerId: string, field: keyof Rolls, value: number) => {
    const next: Rolls = { ...(rolls[playerId] ?? {}), [field]: value };
    setRolls({ ...rolls, [playerId]: next });
    if (next.energy && next.money && next.time) {
      void store.run({
        type: 'SET_START_ROLLS',
        playerId,
        energy: next.energy,
        money: next.money,
        time: next.time,
        at: now(),
      });
    }
  };

  const ready = session.players.every((player) => player.startRolls.energy !== undefined);

  return (
    <Screen>
      <Card title="Подготовка">
        <div className="small">
          «Путник без звания» уже проведён: при вводе имён каждому начислена <strong>1 Связь</strong>. Теперь для
          каждого отдельно бросается D6 на Энергию, Деньги и Время. Знания начинаются с нуля.
        </div>
      </Card>

      {session.players.map((player) => {
        const current = rolls[player.id] ?? {};
        const done = player.startRolls.energy !== undefined;
        return (
          <Card key={player.id} title={player.name}>
            <div className="stack">
              <div className="inline">
                <span className="grow small">Знакомство</span>
                {player.introConnectionAwarded ? (
                  <span className="tag">✓ пройдено · Связь +1</span>
                ) : (
                  <BigButton
                    small
                    variant="primary"
                    onClick={() => void store.run({ type: 'AWARD_INTRO', playerId: player.id, at: now() })}
                  >
                    Провели · Связь +1
                  </BigButton>
                )}
              </div>

              {done ? (
                <div className="small muted">
                  Запасы: ⚡{player.startRolls.energy} 💰{player.startRolls.money} ⏳{player.startRolls.time}
                </div>
              ) : (
                FIELDS.map((field) => (
                  <div className="field" key={field.key}>
                    <div className="field__label">
                      {field.label} · {field.hint}
                    </div>
                    <div className="dice dice--6">
                      {[1, 2, 3, 4, 5, 6].map((value) => (
                        <button
                          type="button"
                          key={value}
                          className={current[field.key] === value ? 'dice__key dice__key--chosen' : 'dice__key'}
                          onClick={() => pick(player.id, field.key, value)}
                        >
                          {value}
                        </button>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        );
      })}

      <BigButton
        variant="primary"
        disabled={!ready}
        onClick={() => {
          const first = session.players[0];
          if (first) void store.run({ type: 'START_TURN', playerId: first.id, at: now() });
        }}
      >
        {ready ? 'Начать первую очередь' : 'Внесите стартовые броски всех путников'}
      </BigButton>

      <div className="tiny muted center">
        Стартовая земля определяется отдельным D6 в первую очередь. Базар в нём не участвует.
      </div>
    </Screen>
  );
}
