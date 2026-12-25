import type { MessageView } from '@ersa/vault';
import { Phone, PhoneMissed, PhoneOff, Smile, Video } from 'lucide-react';
import { memo, useState } from 'react';
import type { Conversation } from '../../conversation/conversation.ts';
import { clock, stopwatch } from '../../language/format.ts';
import { useLanguage } from '../../language/use-language.ts';
import { FileBody } from './file-body.tsx';
import { Receipt, type ReceiptState } from './receipt.tsx';
import { isOnlyEmoji, RichText } from './rich-text.tsx';

const REACTIONS = ['❤️', '😂', '👍', '😮', '😢', '🙏'];

interface Props {
  conversation: Conversation;
  message: MessageView;
  receipt: ReceiptState | undefined;
  /** The last of several in a row: carries the time and the tip of the drop. */
  last: boolean;
}

export const Bubble = memo(function Bubble({ conversation, message, receipt, last }: Props) {
  const { chat, locale } = useLanguage();
  const [choosing, setChoosing] = useState(false);
  const { mine, body, myReaction, theirReaction } = message;
  if (body.kind === 'call') return <CallRecord message={message} />;

  const large = body.kind === 'text' && isOnlyEmoji(body.text);
  const reactions = [...new Set([myReaction, theirReaction].filter(Boolean))];

  const react = (emoji: string) => {
    setChoosing(false);
    const next = emoji === myReaction ? '' : emoji;
    conversation.tell({ kind: 'react', mine, message: message.id, emoji: next });
  };

  let look = mine ? 'bg-dew text-ink' : 'bg-surface text-text';
  if (large) look = 'text-6xl leading-tight';
  else if (last) look += mine ? ' rounded-br-md' : ' rounded-bl-md';

  return (
    <li
      className={`group flex flex-col ${mine ? 'items-end' : 'items-start'} ${last ? 'mb-3' : 'mb-1'}`}
    >
      <div
        className={`relative flex max-w-[86%] items-center gap-2 sm:max-w-[72%] ${mine ? 'flex-row-reverse' : ''}`}
      >
        <div
          className={`min-w-0 animate-pop ${mine ? 'origin-bottom-right' : 'origin-bottom-left'} ${look} ${
            large ? '' : 'rounded-[1.4rem]'
          }`}
        >
          {body.kind === 'file' ? (
            <FileBody conversation={conversation} file={body} mine={mine} />
          ) : (
            <p
              className={`wrap-anywhere whitespace-pre-wrap ${large ? '' : 'px-4 py-2.5 leading-snug'}`}
            >
              <RichText text={body.text} />
            </p>
          )}
        </div>
        <button
          type="button"
          aria-label={chat.react}
          aria-expanded={choosing}
          onClick={() => setChoosing(!choosing)}
          className="grid size-9 flex-none place-items-center rounded-full text-muted opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-55"
        >
          <Smile size={19} strokeWidth={2.4} aria-hidden />
        </button>
        {choosing && (
          <Reactions
            chosen={myReaction}
            mine={mine}
            onChoose={react}
            onClose={() => setChoosing(false)}
          />
        )}
        {reactions.length > 0 && (
          <span
            className={`absolute -bottom-3 flex animate-pop gap-0.5 rounded-full bg-surface px-2 py-0.5 text-base shadow-[0_2px_0_var(--line)] ${mine ? 'right-3' : 'left-3'}`}
          >
            {reactions.join('')}
          </span>
        )}
      </div>
      {last && (
        <span
          className={`flex items-center gap-1.5 px-2 text-xs text-muted ${reactions.length ? 'mt-3.5' : 'mt-1'}`}
        >
          {clock(message.sentAtMs, locale)}
          {receipt && <Receipt state={receipt} />}
        </span>
      )}
      {!last && reactions.length > 0 && <span className="h-3" />}
    </li>
  );
});

interface ReactionsProps {
  chosen: string;
  mine: boolean;
  onChoose: (emoji: string) => void;
  onClose: () => void;
}

function Reactions({ chosen, mine, onChoose, onClose }: ReactionsProps) {
  const { chat } = useLanguage();
  return (
    <div
      role="toolbar"
      aria-label={chat.react}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onClose();
      }}
      onKeyDown={(event) => event.key === 'Escape' && onClose()}
      className={`absolute bottom-full z-20 mb-1 flex animate-pop gap-0.5 rounded-full bg-surface p-1.5 shadow-[0_4px_0_var(--line)] ${mine ? 'right-0' : 'left-0'}`}
    >
      {REACTIONS.map((emoji, i) => (
        <button
          key={emoji}
          type="button"
          // biome-ignore lint/a11y/noAutofocus: opened by the person, and closes when focus leaves
          autoFocus={i === 0}
          aria-pressed={emoji === chosen}
          onClick={() => onChoose(emoji)}
          className="grid size-10 place-items-center rounded-full text-2xl transition-transform hover:scale-120 aria-pressed:bg-sky"
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}

function CallRecord({ message }: { message: MessageView }) {
  const { call, locale } = useLanguage();
  if (message.body.kind !== 'call') return null;
  const { video, lastedMs, outcome } = message.body;
  const answered = lastedMs > 0;
  const Icon = answered ? (video ? Video : Phone) : outcome === 'declined' ? PhoneOff : PhoneMissed;
  return (
    <li className="my-3 flex justify-center">
      <span className="flex items-center gap-2 rounded-full bg-sky px-4 py-1.5 text-sm font-semibold">
        <Icon size={16} strokeWidth={2.5} aria-hidden />
        {video ? call.video : call.voice}
        <span className="font-normal">
          {answered ? stopwatch(lastedMs) : call.outcomes[outcome] || call.outcomes.unanswered}
          {' · '}
          {clock(message.sentAtMs, locale)}
        </span>
      </span>
    </li>
  );
}
