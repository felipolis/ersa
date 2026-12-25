import type { CallView } from '@ersa/vault';
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneOff,
  SwitchCamera,
  Video,
  VideoOff,
} from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { type Call, type CallScreen, canCall } from '../../calls/call.ts';
import { IconButton } from '../../components/icon-button.tsx';
import { Picture } from '../../components/picture.tsx';
import { useNow } from '../../components/use-now.ts';
import type { Conversation } from '../../conversation/conversation.ts';
import { stopwatch } from '../../language/format.ts';
import { useLanguage } from '../../language/use-language.ts';
import { StreamVideo } from './stream-video.tsx';
import { Waves } from './waves.tsx';

interface Props {
  conversation: Conversation;
  view: CallView;
  call: Call;
}

export function CallOverlay({ conversation, view, call }: Props) {
  const screen = useSyncExternalStore(call.subscribe, call.screen);
  const [small, setSmall] = useState(false);
  const label = useLabel(view);
  const hangUp = () => conversation.tell({ kind: 'hang-up', reason: 'ended' });

  if (view.ringing && !view.mine) return <Incoming conversation={conversation} view={view} />;

  const theirPicture = view.theirCamera && !view.ringing;
  return (
    <section
      aria-label={label}
      className={`fixed z-30 flex flex-col overflow-hidden bg-ink text-white ${
        small
          ? 'top-24 right-3 h-52 w-36 animate-pop rounded-card border-3 border-surface shadow-2xl sm:right-5 sm:h-44 sm:w-64'
          : 'inset-0'
      }`}
    >
      {/* Also plays the voice, so it is here even without a picture. */}
      <StreamVideo
        stream={screen.remote}
        className={`absolute inset-0 size-full ${small ? 'object-cover' : 'object-contain'} ${theirPicture ? '' : 'invisible'}`}
      />
      {!theirPicture && <Waves small={small} moving={screen.state !== 'connected'} />}
      {small ? (
        <div className="relative mt-auto flex justify-between p-2">
          <GrowAndEnd onGrow={() => setSmall(false)} onEnd={hangUp} />
        </div>
      ) : (
        <>
          <Status view={view} screen={screen} onShrink={() => setSmall(true)} />
          {screen.camera && screen.local && (
            <StreamVideo
              stream={screen.local}
              muted
              className={`absolute right-4 bottom-32 h-44 w-30 rounded-candy border-3 border-white/85 bg-black object-cover sm:h-36 sm:w-60 ${
                screen.facing === 'user' ? '-scale-x-100' : ''
              }`}
            />
          )}
          <Controls call={call} screen={screen} onEnd={hangUp} />
        </>
      )}
    </section>
  );
}

function useLabel({ video }: CallView): string {
  const { call } = useLanguage();
  return video ? call.video : call.voice;
}

function Incoming({ conversation, view }: Omit<Props, 'call'>) {
  const { call, chat } = useLanguage();
  const able = canCall();
  const label = useLabel(view);
  return (
    <section
      role="alertdialog"
      aria-label={label}
      className="fixed inset-0 z-30 flex flex-col items-center justify-center gap-6 bg-ink px-6 text-center text-white"
    >
      <Picture name="calling" className="h-64 animate-float sm:h-72" />
      <h2 className="text-4xl">{label}</h2>
      {!able && <p className="max-w-sm text-white/80">{chat.cannotCall}</p>}
      <div className="flex w-full max-w-sm gap-4">
        <button
          type="button"
          onClick={() => conversation.tell({ kind: 'hang-up', reason: 'declined' })}
          className="candy candy-coral flex-1"
        >
          <PhoneOff size={21} strokeWidth={2.6} aria-hidden /> {call.decline}
        </button>
        {able && (
          <button
            type="button"
            // biome-ignore lint/a11y/noAutofocus: a call interrupts whatever was being done
            autoFocus
            onClick={() => conversation.tell({ kind: 'accept-call' })}
            className="candy candy-leaf flex-1"
          >
            <Phone size={21} strokeWidth={2.6} aria-hidden /> {call.accept}
          </button>
        )}
      </div>
    </section>
  );
}

interface StatusProps {
  view: CallView;
  screen: CallScreen;
  onShrink: () => void;
}

function Status({ view, screen, onShrink }: StatusProps) {
  const { call } = useLanguage();
  const now = useNow(1000);
  const text = {
    waiting: call.calling,
    connecting: call.connecting,
    connected: stopwatch(now - (view.startedAtMs ?? now)),
    reconnecting: call.reconnecting,
  }[screen.state];
  const { trouble } = screen;
  let notice: string | undefined;
  if (trouble) notice = trouble === 'microphone' ? call.noMicrophone : call.noCamera;
  else if (!view.ringing && !view.theirMicrophone) notice = call.theyMuted;
  return (
    <header className="relative flex items-start gap-3 p-4 pt-[max(1rem,env(safe-area-inset-top))]">
      <div className="flex flex-1 flex-wrap gap-2">
        <p
          role="status"
          className="rounded-full bg-ink/75 px-4 py-2 font-display text-lg font-extrabold tabular-nums"
        >
          {text}
        </p>
        {notice && (
          <p className="flex items-center gap-2 rounded-full bg-sun px-4 py-2 text-sm font-semibold text-ink">
            <MicOff
              size={16}
              strokeWidth={2.6}
              aria-hidden
              className={trouble === 'camera' ? 'hidden' : ''}
            />
            {notice}
          </p>
        )}
      </div>
      <IconButton label={call.shrink} icon={Minimize2} onClick={onShrink} />
    </header>
  );
}

function GrowAndEnd({ onGrow, onEnd }: { onGrow: () => void; onEnd: () => void }) {
  const { call } = useLanguage();
  return (
    <>
      <IconButton label={call.grow} icon={Maximize2} onClick={onGrow} />
      <IconButton label={call.hangUp} icon={PhoneOff} look="candy-coral" onClick={onEnd} />
    </>
  );
}

function Controls({ call, screen, onEnd }: { call: Call; screen: CallScreen; onEnd: () => void }) {
  const { call: words } = useLanguage();
  const { microphone, camera } = screen;
  const isPhone = matchMedia('(pointer: coarse)').matches;
  return (
    <footer className="relative mt-auto flex justify-center gap-4 p-5 pb-[max(2rem,env(safe-area-inset-bottom))]">
      <IconButton
        label={microphone ? words.microphoneOff : words.microphoneOn}
        icon={microphone ? Mic : MicOff}
        look={`size-15 ${microphone ? 'candy-plain' : ''}`}
        onClick={() => void call.toggleMicrophone()}
      />
      <IconButton
        label={camera ? words.cameraOff : words.cameraOn}
        icon={camera ? Video : VideoOff}
        look={`size-15 ${camera ? 'candy-plain' : ''}`}
        onClick={() => void call.toggleCamera()}
      />
      {camera && isPhone && (
        <IconButton
          label={words.turn}
          icon={SwitchCamera}
          look="candy-plain size-15"
          onClick={() => void call.turnCamera()}
        />
      )}
      <IconButton label={words.hangUp} icon={PhoneOff} look="candy-coral size-15" onClick={onEnd} />
    </footer>
  );
}
