import type { MessageView, View } from '@ersa/vault';
import { ArrowDown } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Picture } from '../../components/picture.tsx';
import type { Conversation } from '../../conversation/conversation.ts';
import { useLanguage } from '../../language/use-language.ts';
import { Bubble } from './bubble.tsx';
import { receiptOf } from './receipt.tsx';

const NEAR_END_PX = 80;
const SAME_BREATH_MS = 5 * 60_000;

interface Props {
  conversation: Conversation;
  view: View;
  messages: readonly MessageView[];
  /** Whether somebody is looking at this page. */
  watched: boolean;
}

/** Whether a message ends a run of the same person. */
function isLast(message: MessageView, next: MessageView | undefined): boolean {
  if (!next || next.mine !== message.mine || next.body.kind === 'call') return true;
  return next.sentAtMs - message.sentAtMs > SAME_BREATH_MS;
}

export function MessageList({ conversation, view, messages, watched }: Props) {
  const { chat } = useLanguage();
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLOListElement>(null);
  const [atEnd, setAtEnd] = useState(true);
  const atEndNow = useRef(true);

  const goToEnd = (behavior: ScrollBehavior = 'instant') => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior });
  };

  // Photos that finish loading, or a smaller window, do not push the end out of sight.
  useLayoutEffect(() => {
    if (!scroller.current || !content.current) return;
    const observer = new ResizeObserver(() => atEndNow.current && goToEnd());
    observer.observe(scroller.current);
    observer.observe(content.current);
    return () => observer.disconnect();
  }, []);

  const newest = messages.at(-1);
  useLayoutEffect(() => {
    if (newest?.mine || atEndNow.current) goToEnd();
  }, [newest?.key, newest?.mine]);

  const theirs = messages.findLast(({ mine, body }) => !mine && body.kind !== 'call')?.id ?? 0;
  const [seen, setSeen] = useState(0);
  useEffect(() => {
    if (!watched || !atEnd || theirs <= seen) return;
    setSeen(theirs);
    conversation.tell({ kind: 'seen', upTo: theirs });
  }, [conversation, watched, atEnd, theirs, seen]);

  const onScroll = () => {
    const { scrollTop, scrollHeight, clientHeight } = scroller.current ?? document.body;
    atEndNow.current = scrollHeight - scrollTop - clientHeight < NEAR_END_PX;
    setAtEnd(atEndNow.current);
  };

  const unseen = messages.filter(
    ({ mine, body, id }) => !mine && body.kind !== 'call' && id > seen,
  ).length;

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={scroller} onScroll={onScroll} className="h-full overflow-y-auto overscroll-contain">
        <ol
          ref={content}
          aria-live="polite"
          className="mx-auto flex min-h-full max-w-4xl flex-col justify-end px-4 pt-16 pb-2 sm:px-6"
        >
          {messages.length === 0 && <EmptyConversation />}
          {messages.map((message, i) => (
            <Bubble
              key={message.key}
              conversation={conversation}
              message={message}
              last={isLast(message, messages[i + 1])}
              receipt={message.mine ? receiptOf(message.id, view.receipts) : undefined}
            />
          ))}
          {view.other.typing && <Typing label={chat.typing} />}
        </ol>
      </div>
      {!atEnd && (
        <button
          type="button"
          onClick={() => goToEnd('smooth')}
          className="candy absolute bottom-3 left-1/2 min-h-0 -translate-x-1/2 animate-rise py-2 text-sm"
        >
          <ArrowDown size={17} strokeWidth={3} aria-hidden />
          {unseen > 0 ? chat.newMessages(unseen) : chat.toBottom}
        </button>
      )}
    </div>
  );
}

function EmptyConversation() {
  const { chat } = useLanguage();
  return (
    <li className="m-auto flex flex-col items-center gap-2 pb-6 text-center">
      <Picture name="pair" className="h-48 sm:h-60" />
      <h2 className="text-3xl">{chat.emptyTitle}</h2>
      <p className="text-muted">{chat.emptyLead}</p>
    </li>
  );
}

function Typing({ label }: { label: string }) {
  return (
    <li aria-label={label} className="mb-3 flex">
      <span className="flex animate-pop gap-1.5 rounded-[1.4rem] rounded-bl-md bg-surface px-4 py-4">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className={`size-2.5 animate-bounce rounded-full bg-coral ${['', '[animation-delay:120ms]', '[animation-delay:240ms]'][i]}`}
          />
        ))}
      </span>
    </li>
  );
}
