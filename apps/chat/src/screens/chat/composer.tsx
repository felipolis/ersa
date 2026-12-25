import { Paperclip, SendHorizontal, SmilePlus } from 'lucide-react';
import { type ClipboardEvent, type KeyboardEvent, useRef, useState } from 'react';
import type { Conversation } from '../../conversation/conversation.ts';
import { useLanguage } from '../../language/use-language.ts';
import { EmojiPicker } from './emoji-picker.tsx';

/** The vault also limits how often it tells the other person, but there is no need to insist. */
const TYPING_EVERY_MS = 2000;

interface Props {
  conversation: Conversation;
  onFiles: (files: Iterable<File>) => void;
}

export function Composer({ conversation, onFiles }: Props) {
  const { chat } = useLanguage();
  const [text, setText] = useState('');
  const [choosing, setChoosing] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const toldAt = useRef(0);

  const write = (next: string) => {
    setText(next);
    if (next && Date.now() > toldAt.current + TYPING_EVERY_MS) {
      toldAt.current = Date.now();
      conversation.tell({ kind: 'typing' });
    }
  };

  const send = () => {
    if (!text.trim()) return;
    conversation.tell({ kind: 'send-text', text });
    setText('');
    setChoosing(false);
    toldAt.current = 0;
    field.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // On a phone the key makes a new line, and in Japanese it finishes a word.
    const isEnter = event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing;
    if (!isEnter || matchMedia('(pointer: coarse)').matches) return;
    event.preventDefault();
    send();
  };

  const onPaste = (event: ClipboardEvent) => {
    if (event.clipboardData.files.length === 0) return;
    event.preventDefault();
    onFiles(event.clipboardData.files);
  };

  const insert = (emoji: string) => {
    const at = field.current?.selectionStart ?? text.length;
    write(text.slice(0, at) + emoji + text.slice(field.current?.selectionEnd ?? at));
  };

  return (
    <div className="relative z-10 flex-none px-3 pt-2 pb-[max(0.9rem,env(safe-area-inset-bottom))] sm:px-5">
      <div className="mx-auto max-w-4xl">
        {choosing && <EmojiPicker onChoose={insert} onClose={() => setChoosing(false)} />}
        <div className="card flex items-end gap-1 p-2">
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            onChange={(event) => {
              onFiles(event.target.files ?? []);
              event.target.value = '';
            }}
          />
          <ToolButton label={chat.attach} onClick={() => picker.current?.click()}>
            <Paperclip size={22} strokeWidth={2.4} aria-hidden />
          </ToolButton>
          <textarea
            ref={field}
            value={text}
            rows={1}
            aria-label={chat.write}
            placeholder={chat.message}
            enterKeyHint="enter"
            onChange={(event) => write(event.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            className="field-sizing-content max-h-40 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-1 py-2.5 text-base leading-6 outline-none placeholder:text-muted"
          />
          <ToolButton label={chat.emoji} pressed={choosing} onClick={() => setChoosing(!choosing)}>
            <SmilePlus size={22} strokeWidth={2.4} aria-hidden />
          </ToolButton>
          <button
            type="button"
            aria-label={chat.send}
            title={chat.send}
            disabled={!text.trim()}
            // Keeps the phone's keyboard open.
            onPointerDown={(event) => event.preventDefault()}
            onClick={send}
            className="candy candy-icon mb-1"
          >
            <SendHorizontal size={20} strokeWidth={2.75} aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}

interface ToolProps {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

function ToolButton({ label, pressed, onClick, children }: ToolProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-expanded={pressed}
      onClick={onClick}
      className="grid size-11 flex-none place-items-center rounded-candy text-muted transition-colors hover:bg-raised hover:text-text aria-expanded:bg-raised aria-expanded:text-text"
    >
      {children}
    </button>
  );
}
