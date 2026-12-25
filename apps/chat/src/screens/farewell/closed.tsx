import type { ClosedReason, Closed as ClosedView } from '@ersa/vault';
import type { PictureName } from '../../components/picture.tsx';
import { useLanguage } from '../../language/use-language.ts';
import { Farewell } from './farewell.tsx';

const PICTURES: Record<ClosedReason, PictureName> = {
  ended: 'goodbye',
  burned: 'burned',
  absent: 'asleep',
  expired: 'goodbye',
  mismatch: 'shield',
  taken: 'guard',
  gone: 'lost',
  'too-many': 'asleep',
};

export function Closed({ closed, onHome }: { closed: ClosedView; onHome: () => void }) {
  const { closed: words } = useLanguage();
  const { reason, byMe } = closed;
  const { title, text } = reason === 'ended' && byMe ? words.byMe : words.reasons[reason];
  return (
    <Farewell picture={PICTURES[reason]} title={title} text={text}>
      <button type="button" onClick={onHome} className="candy">
        {words.again}
      </button>
    </Farewell>
  );
}
