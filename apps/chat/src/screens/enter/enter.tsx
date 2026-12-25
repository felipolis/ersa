import type { View } from '@ersa/vault';
import { type SubmitEvent, useState } from 'react';
import type { PictureName } from '../../components/picture.tsx';
import { Stage } from '../../components/stage.tsx';
import { StageCard } from '../../components/stage-card.tsx';
import { useLanguage } from '../../language/use-language.ts';
import { CodeInput } from './code-input.tsx';

interface Props {
  needsCode: boolean;
  /** Absent until the person decides to enter. */
  view?: View;
  onEnter: (code: string) => void;
}

const DIGITS = 6;

/** For whoever receives the link. Nothing happens on the server until the button is pressed. */
export function Enter({ needsCode, view, onEnter }: Props) {
  const { enter } = useLanguage();
  const [code, setCode] = useState('');
  const refused = view?.codeStatus === 'refused';
  const waiting = view !== undefined && !refused;
  const alone = waiting && view.link === 'online' && !view.other.present;

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    onEnter(code);
    setCode('');
  };

  let picture: PictureName = needsCode ? 'whisper' : 'pair';
  if (alone) picture = 'waiting';

  return (
    <Stage>
      <StageCard picture={picture} title={enter.title} text={enter.lead}>
        <form onSubmit={submit} className="mt-2 flex w-full flex-col gap-5">
          {needsCode && !waiting && (
            <>
              <div>
                <h2 className="text-2xl">{enter.codeTitle}</h2>
                <p className="mt-1.5 leading-snug text-muted">{enter.codeHint}</p>
              </div>
              <CodeInput
                label={enter.codeLabel}
                digits={DIGITS}
                value={code}
                onChange={setCode}
                wrong={refused && code === ''}
              />
            </>
          )}
          {refused && (
            <p role="alert" className="font-semibold text-alert">
              {enter.wrong(view.triesLeft)}
            </p>
          )}
          {waiting ? (
            <p role="status" className="py-3 font-display text-xl font-extrabold text-balance">
              {alone ? enter.absent : needsCode ? enter.checking : enter.entering}
            </p>
          ) : (
            <button
              type="submit"
              disabled={needsCode && code.length < DIGITS}
              className="candy text-xl"
            >
              {enter.enter}
            </button>
          )}
        </form>
      </StageCard>
    </Stage>
  );
}
