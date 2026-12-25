import type { BodyView } from '@ersa/vault';
import { Download, FileText, FolderDown, ImageOff, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { IconButton } from '../../components/icon-button.tsx';
import type { Conversation } from '../../conversation/conversation.ts';
import { fileSize } from '../../language/format.ts';
import type { Language } from '../../language/portuguese.ts';
import { useLanguage } from '../../language/use-language.ts';
import { ProgressRing } from './progress-ring.tsx';

export type FileView = Extract<BodyView, { kind: 'file' }>;

/** Kinds that the browser draws without running anything. The vault knows the same list. */
const PICTURES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif'];

interface Props {
  conversation: Conversation;
  file: FileView;
  mine: boolean;
}

export function FileBody(props: Props) {
  const { file } = props;
  const drawable = PICTURES.includes(file.media) && file.stage !== 'cancelled';
  return drawable ? <Photo {...props} /> : <Document {...props} />;
}

/** A sender has every piece from the start; a receiver, only at the end. */
const isWhole = (file: FileView, mine: boolean) =>
  mine ? file.stage !== 'preparing' : file.stage === 'done';

type Shown = { url: string } | 'broken' | undefined;

function usePhoto({ conversation, file, mine }: Props): Shown {
  const [shown, setShown] = useState<Shown>();
  const { transfer, pieces, media } = file;
  const whole = isWhole(file, mine);
  useEffect(() => {
    if (!whole) return;
    let url: string | undefined;
    let here = true;
    conversation.readFile(transfer, pieces, media).then((blob) => {
      if (!here) return;
      url = blob && URL.createObjectURL(blob);
      setShown(url ? { url } : 'broken');
    });
    return () => {
      here = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [conversation, transfer, pieces, media, whole]);
  return shown;
}

function Photo(props: Props) {
  const { conversation, file, mine } = props;
  const { file: words } = useLanguage();
  const [open, setOpen] = useState(false);
  const shown = usePhoto(props);

  if (shown === 'broken') {
    return (
      <p className="flex items-center gap-2 px-4 py-3 text-sm">
        <ImageOff size={18} aria-hidden /> {words.broken}
      </p>
    );
  }
  const moving = file.stage === 'preparing' || file.stage === 'moving' || !shown;
  return (
    <div className="relative p-1">
      {shown ? (
        <button
          type="button"
          aria-label={words.view}
          onClick={() => setOpen(true)}
          className="block"
        >
          <img
            src={shown.url}
            alt={words.photo}
            className="max-h-80 min-h-20 max-w-full min-w-20 rounded-[1.15rem] object-cover"
          />
        </button>
      ) : (
        <div className="h-44 w-60 max-w-full rounded-[1.15rem] bg-raised" />
      )}
      {moving && (
        <span className="pointer-events-none absolute inset-0 grid place-items-center">
          <span className="rounded-full bg-surface p-2 text-text">
            <ProgressRing share={file.done / file.pieces} label={statusOf(file, mine, words)} />
          </span>
        </span>
      )}
      {open && shown && (
        <PhotoViewer
          url={shown.url}
          onSave={() => save(conversation, file)}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

interface ViewerProps {
  url: string;
  onSave: () => void;
  onClose: () => void;
}

function PhotoViewer({ url, onSave, onClose }: ViewerProps) {
  const { file } = useLanguage();
  return (
    <dialog
      ref={(dialog) => {
        if (dialog && !dialog.open) dialog.showModal();
      }}
      aria-label={file.photo}
      onClose={onClose}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-ink/95 p-4 backdrop:bg-ink"
    >
      <form method="dialog" className="flex h-full flex-col gap-4">
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onSave} className="candy candy-plain text-base">
            <Download size={20} strokeWidth={2.5} aria-hidden /> {file.save}
          </button>
          <button type="submit" aria-label={file.close} className="candy candy-plain candy-icon">
            <X size={22} strokeWidth={2.75} aria-hidden />
          </button>
        </div>
        <img src={url} alt={file.photo} className="min-h-0 flex-1 object-contain" />
      </form>
    </dialog>
  );
}

function statusOf(file: FileView, mine: boolean, words: Language['file']): string {
  switch (file.stage) {
    case 'preparing':
      return words.preparing;
    case 'offered':
      return mine ? words.waiting : '';
    case 'moving':
      return `${mine ? words.sending : words.receiving} ${Math.floor((100 * file.done) / file.pieces)}%`;
    case 'done':
      return mine ? words.saved : '';
    case 'cancelled':
      return words.cancelled;
  }
}

function Document({ conversation, file, mine }: Props) {
  const { file: words, locale } = useLanguage();
  const [broken, setBroken] = useState(false);
  const { transfer, stage } = file;
  const status = broken ? words.broken : statusOf(file, mine, words);
  const going = stage === 'preparing' || stage === 'offered' || stage === 'moving';

  return (
    <div className="flex items-center gap-3 p-3 pr-4">
      <span className="grid size-12 flex-none place-items-center rounded-candy bg-raised text-text">
        {stage === 'moving' ? (
          <ProgressRing share={file.done / file.pieces} label={status} />
        ) : (
          <FileText size={22} strokeWidth={2.3} aria-hidden />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 leading-tight font-semibold wrap-anywhere">{file.name}</span>
        <span className="block text-sm opacity-75">
          {fileSize(file.size, locale)}
          {status && ` · ${status}`}
        </span>
      </span>
      {!mine && stage === 'offered' && (
        <IconButton
          label={words.download}
          icon={Download}
          look=""
          onClick={() => conversation.tell({ kind: 'accept-file', transfer })}
        />
      )}
      {!mine && stage === 'done' && (
        <IconButton
          label={words.save}
          icon={FolderDown}
          look="candy-leaf"
          onClick={async () => setBroken(!(await save(conversation, file)))}
        />
      )}
      {going && (mine || stage === 'moving') && (
        <button
          type="button"
          aria-label={words.cancel}
          title={words.cancel}
          onClick={() => conversation.tell({ kind: 'cancel-file', transfer })}
          className="grid size-9 flex-none place-items-center rounded-full hover:bg-ink/10"
        >
          <X size={18} strokeWidth={2.75} aria-hidden />
        </button>
      )}
    </div>
  );
}

/** Never opens a file from the other person here: it only goes to the disk. */
async function save(conversation: Conversation, file: FileView): Promise<boolean> {
  const { transfer, pieces, name } = file;
  const blob = await conversation.readFile(transfer, pieces, 'application/octet-stream');
  if (!blob) return false;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  return true;
}
