import other from '@ersa/design/images/other.webp';
import type { View } from '@ersa/vault';
import { Phone, ShieldCheck, Video } from 'lucide-react';
import { canCall } from '../../calls/call.ts';
import { IconButton } from '../../components/icon-button.tsx';
import type { Language } from '../../language/portuguese.ts';
import { useLanguage } from '../../language/use-language.ts';
import { DawnClock } from './dawn-clock.tsx';

const BUTTON = 'candy-quiet max-sm:size-10';

interface Props {
  view: View;
  onCall: (video: boolean) => void;
  onDetails: () => void;
}

function presence(view: View, { chat }: Language): string {
  if (view.link === 'connecting') return chat.connecting;
  if (view.link !== 'online') return chat.offline;
  if (view.other.typing) return chat.typing;
  return view.other.present ? chat.here : chat.away;
}

export function Header({ view, onCall, onDetails }: Props) {
  const language = useLanguage();
  const { chat } = language;
  const here = view.link === 'online' && view.other.present;
  const able = canCall();
  const cannot = able ? (here ? undefined : chat.absentCall) : chat.cannotCall;
  return (
    <header className="z-10 flex-none bg-surface pt-[env(safe-area-inset-top)] shadow-[0_4px_0_var(--line)]">
      <div className="mx-auto flex max-w-4xl items-center gap-1.5 px-2.5 py-2.5 sm:gap-3.5 sm:px-5">
        <span className="relative flex-none">
          <img
            src={other}
            alt=""
            className="size-10 rounded-full sm:size-12 bg-peach object-cover"
          />
          <span
            className={`absolute right-0 bottom-0 size-3.5 rounded-full border-3 border-surface ${here ? 'bg-leaf' : 'bg-muted'}`}
          />
        </span>
        <div className="ml-1 min-w-0 flex-1 sm:ml-0">
          <h1 className="truncate text-base sm:text-lg">{chat.other}</h1>
          <p role="status" className="truncate text-xs text-muted sm:text-sm">
            {presence(view, language)}
          </p>
        </div>
        {view.expiresAtMs && <DawnClock endsAtMs={view.expiresAtMs} />}
        <IconButton
          label={cannot ?? chat.voiceCall}
          icon={Phone}
          look={BUTTON}
          disabled={Boolean(cannot) || Boolean(view.call)}
          onClick={() => onCall(false)}
        />
        <IconButton
          label={cannot ?? chat.videoCall}
          icon={Video}
          look={BUTTON}
          disabled={Boolean(cannot) || Boolean(view.call)}
          onClick={() => onCall(true)}
        />
        <IconButton label={chat.details} icon={ShieldCheck} look={BUTTON} onClick={onDetails} />
      </div>
    </header>
  );
}
