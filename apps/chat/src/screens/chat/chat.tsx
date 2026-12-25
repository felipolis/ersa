import type { MessageView, View } from '@ersa/vault';
import { useEffect, useState } from 'react';
import { useNow } from '../../components/use-now.ts';
import type { Conversation } from '../../conversation/conversation.ts';
import { timeLeft } from '../../language/format.ts';
import { useLanguage } from '../../language/use-language.ts';
import { CallOverlay } from '../call/call-overlay.tsx';
import { useCall } from '../call/use-call.ts';
import { Composer } from './composer.tsx';
import { Details } from './details.tsx';
import { DropZone } from './drop-zone.tsx';
import { EndDialog } from './end-dialog.tsx';
import { Header } from './header.tsx';
import { MessageList } from './message-list.tsx';
import { useAttention, useWatched } from './use-attention.ts';
import { WordsCheck } from './words-check.tsx';

const FILE_LIMIT = 100 * 1024 * 1024;
const NOTICE_MS = 5000;
const LAST_HOUR_MS = 60 * 60 * 1000;
/** As long as the longest animation of `evaporate`, in styles.css. */
const EVAPORATION_MS = 1900;

interface Props {
  conversation: Conversation;
  view: View;
  messages: readonly MessageView[];
}

type Sheet = 'none' | 'details' | 'end' | 'words';

export function Chat({ conversation, view, messages }: Props) {
  const { chat } = useLanguage();
  const { closed, words } = view;
  const [sheet, setSheet] = useState<Sheet>('none');
  const [notice, setNotice] = useState('');
  const watched = useWatched();
  const call = useCall(conversation, view.call);
  useAttention(messages, watched);

  const unchecked = words?.confirmed === false;
  useEffect(() => {
    if (unchecked) setSheet('words');
  }, [unchecked]);

  useEffect(() => {
    if (!closed) return;
    setSheet('none');
    const timer = setTimeout(() => conversation.forget(), EVAPORATION_MS);
    return () => clearTimeout(timer);
  }, [conversation, closed]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const sendFiles = (files: Iterable<File>) => {
    for (const file of files) {
      if (file.size > FILE_LIMIT) setNotice(chat.tooLarge);
      else if (file.size === 0) setNotice(chat.empty);
      else conversation.sendFile(file);
    }
  };

  const close = () => setSheet('none');
  const answer = (kind: 'confirm-words' | 'words-differ') => {
    conversation.tell({ kind });
    close();
  };

  return (
    <>
      <DropZone
        onFiles={sendFiles}
        className={`flex h-dvh flex-col bg-page ${closed ? 'evaporating' : ''}`}
      >
        <Header
          view={view}
          onCall={(video) => conversation.tell({ kind: 'start-call', video })}
          onDetails={() => setSheet('details')}
        />
        <Notices view={view} onWords={() => setSheet('words')} />
        <MessageList
          conversation={conversation}
          view={view}
          messages={messages}
          watched={watched && sheet === 'none'}
        />
        {notice && (
          <p
            role="alert"
            className="mx-auto mb-1 animate-rise rounded-full bg-coral px-4 py-2 font-semibold text-ink"
          >
            {notice}
          </p>
        )}
        <Composer conversation={conversation} onFiles={sendFiles} />
      </DropZone>
      {view.call && call && (
        <CallOverlay conversation={conversation} view={view.call} call={call} />
      )}
      {sheet === 'words' && words && (
        <WordsCheck
          words={words}
          onSame={() => answer('confirm-words')}
          onDifferent={() => answer('words-differ')}
          onClose={close}
        />
      )}
      {sheet === 'details' && <Details view={view} onEnd={() => setSheet('end')} onClose={close} />}
      {sheet === 'end' && (
        <EndDialog onEnd={() => conversation.tell({ kind: 'end' })} onClose={close} />
      )}
    </>
  );
}

/** What deserves attention without stopping the conversation. */
function Notices({ view, onWords }: { view: View; onWords: () => void }) {
  const { chat, words } = useLanguage();
  const left = (view.expiresAtMs ?? Number.POSITIVE_INFINITY) - useNow(20_000);
  const look = 'mx-auto w-full max-w-4xl px-4 py-2 text-center text-sm font-semibold sm:px-6';
  return (
    <div className="flex-none pt-1">
      {view.words && !view.words.confirmed && (
        <p className={look}>
          {words.remind}{' '}
          <button
            type="button"
            onClick={onWords}
            className="rounded-small underline underline-offset-3"
          >
            {words.remindAction}
          </button>
        </p>
      )}
      {left < LAST_HOUR_MS && <p className={look}>{chat.warning(timeLeft(left))}</p>}
      {view.gap && <p className={look}>{chat.gap}</p>}
    </div>
  );
}
