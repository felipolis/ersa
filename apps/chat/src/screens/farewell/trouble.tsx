import type { PictureName } from '../../components/picture.tsx';
import type { Language } from '../../language/portuguese.ts';
import { useLanguage } from '../../language/use-language.ts';
import { Farewell } from './farewell.tsx';

type Kind = Exclude<keyof Language['trouble'], 'home' | 'retry'>;

interface Props {
  kind: Kind;
  onAct?: () => void;
  onHome?: () => void;
}

const PICTURES: Record<Kind, PictureName> = {
  broken: 'lost',
  elsewhere: 'guard',
  replaced: 'guard',
  missing: 'goodbye',
  unreachable: 'asleep',
  failed: 'lost',
  unsupported: 'lost',
};

export function Trouble({ kind, onAct, onHome }: Props) {
  const { trouble } = useLanguage();
  const words = trouble[kind];
  return (
    <Farewell picture={PICTURES[kind]} title={words.title} text={words.text}>
      {onAct && (
        <button type="button" onClick={onAct} className="candy">
          {'action' in words ? words.action : trouble.retry}
        </button>
      )}
      {onHome && (
        <button type="button" onClick={onHome} className={`candy ${onAct ? 'candy-plain' : ''}`}>
          {trouble.home}
        </button>
      )}
    </Farewell>
  );
}
