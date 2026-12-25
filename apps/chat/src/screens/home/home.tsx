import { useState } from 'react';
import { Picture } from '../../components/picture.tsx';
import { Stage } from '../../components/stage.tsx';
import { Switch } from '../../components/switch.tsx';
import { useLanguage } from '../../language/use-language.ts';
import { OpenConversations } from './open-conversations.tsx';

interface Props {
  onStart: (needsCode: boolean) => void;
  onComeBack: (id: string) => void;
}

export function Home({ onStart, onComeBack }: Props) {
  const { home, tagline } = useLanguage();
  const [needsCode, setNeedsCode] = useState(true);
  return (
    <Stage>
      <div className="grid items-center gap-8 lg:grid-cols-[1.1fr_1fr]">
        <div className="flex flex-col gap-6">
          <h1 className="max-w-[13ch] text-5xl sm:text-6xl lg:text-7xl">{tagline}</h1>
          <p className="max-w-[34ch] text-lg leading-relaxed text-pretty sm:text-xl">
            {home.lead}{' '}
            <a
              href={import.meta.env.VITE_SITE_URL}
              className="rounded-small font-semibold whitespace-nowrap underline decoration-2 underline-offset-4"
            >
              {home.how}
            </a>
          </p>
          <div className="card flex max-w-md flex-col gap-5 p-5 sm:p-6">
            <button type="button" onClick={() => onStart(needsCode)} className="candy text-xl">
              {home.start}
            </button>
            <Switch
              title={home.codeTitle}
              hint={needsCode ? home.codeOn : home.codeOff}
              on={needsCode}
              onChange={setNeedsCode}
            />
            <OpenConversations onComeBack={onComeBack} />
          </div>
        </div>
        <Picture
          name="pair"
          className="mx-auto max-h-[52dvh] w-full max-w-lg max-lg:order-first max-lg:max-h-52"
        />
      </div>
    </Stage>
  );
}
