import type { WordsView } from '@ersa/vault';
import { usePreferences } from '../../browser/preferences.ts';
import { Dialog } from '../../components/dialog.tsx';
import { CHECK_PICTURES } from '../../language/check-pictures.ts';
import { useLanguage } from '../../language/use-language.ts';

interface Props {
  words: WordsView;
  onSame: () => void;
  onDifferent: () => void;
  onClose: () => void;
}

/** Without a spoken code, this is what tells the other person from somebody in the middle. */
export function WordsCheck({ words, onSame, onDifferent, onClose }: Props) {
  const { words: text } = useLanguage();
  return (
    <Dialog title={text.title} onClose={onClose}>
      <p className="leading-relaxed text-muted">{text.lead}</p>
      <CheckPictures positions={words.positions} />
      <div className="flex flex-col gap-3.5 sm:flex-row-reverse">
        <button type="button" onClick={onSame} className="candy candy-leaf flex-1">
          {text.same}
        </button>
        <button type="button" onClick={onDifferent} className="candy candy-coral flex-1">
          {text.different}
        </button>
      </div>
    </Dialog>
  );
}

export function CheckPictures({ positions }: Pick<WordsView, 'positions'>) {
  const { language } = usePreferences();
  return (
    <ol className="grid grid-cols-4 gap-2.5">
      {positions.map((position, i) => {
        const picture = CHECK_PICTURES[position];
        return (
          <li
            key={i}
            className="flex flex-col items-center gap-1.5 rounded-candy bg-sky px-1 py-3.5 text-center"
          >
            <span className="text-4xl sm:text-5xl" aria-hidden>
              {picture?.emoji}
            </span>
            <span className="text-sm leading-tight font-bold">{picture?.[language]}</span>
          </li>
        );
      })}
    </ol>
  );
}
