// What a packet changed at its target, or what the target can see of it.
import type { Effect } from '../../../model/schema.ts';

export function EffectView({ effect }: { effect: Effect }) {
  switch (effect.type) {
    case 'memory':
      return (
        <div className="effect">
          <div className="effect-title">
            {effect.op.toUpperCase()} {effect.key}
          </div>
          {effect.value && <code>{effect.value}</code>}
        </div>
      );
    case 'checks':
      return (
        <div className="effect">
          <div className="effect-title">conferido</div>
          <ul className="checks">
            {effect.checks.map((check) => (
              <li key={check}>{check}</li>
            ))}
          </ul>
        </div>
      );
    case 'crypto':
      return (
        <div className="effect">
          <div className="effect-title">🔒 {effect.op}</div>
          <p className="effect-note">{effect.note}</p>
        </div>
      );
    case 'erased':
      return (
        <div className="effect">
          <div className="effect-title">apagado de verdade</div>
          <code>{effect.what}</code>
        </div>
      );
    case 'blind':
      return (
        <div className="effect">
          <div className="effect-title">quem está aqui vê só isto</div>
          <div className="model-io">
            <span className="io-tag io-in">vê</span>
            <p>{effect.sees}</p>
            <span className="io-tag io-out">é</span>
            <p>{effect.truth}</p>
          </div>
        </div>
      );
  }
}
