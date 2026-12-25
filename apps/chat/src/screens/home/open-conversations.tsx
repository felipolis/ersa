import { ArrowRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { type Kept, openConversations } from '../../conversation/storage.ts';
import { clock } from '../../language/format.ts';
import { useLanguage } from '../../language/use-language.ts';

/** Conversations whose page was closed and that still have a way back. */
export function OpenConversations({ onComeBack }: { onComeBack: (id: string) => void }) {
  const { home, locale } = useLanguage();
  const [kept, setKept] = useState<Kept[]>([]);
  useEffect(() => {
    let here = true;
    // Without storage there is nothing to come back to.
    openConversations(Date.now()).then((found) => here && setKept(found), console.warn);
    return () => {
      here = false;
    };
  }, []);
  if (kept.length === 0) return null;
  return (
    <section className="flex flex-col gap-3 border-t-3 border-line pt-5">
      <h2 className="text-lg">{home.openTitle}</h2>
      <ul className="flex flex-col gap-3">
        {kept.map(({ id, startedAtMs }) => (
          <li key={id}>
            <button
              type="button"
              onClick={() => onComeBack(id)}
              className="candy candy-quiet w-full justify-between text-base"
            >
              {home.startedAt(clock(startedAtMs, locale))}
              <span className="flex items-center gap-1.5">
                {home.open} <ArrowRight size={18} strokeWidth={2.75} aria-hidden />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
