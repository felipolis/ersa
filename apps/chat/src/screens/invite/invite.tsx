import type { View } from '@ersa/vault';
import { Check, Copy, Share } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Picture } from '../../components/picture.tsx';
import { Stage } from '../../components/stage.tsx';
import type { Conversation } from '../../conversation/conversation.ts';
import { useLanguage } from '../../language/use-language.ts';
import { Opening } from '../opening.tsx';
import { QrCode } from './qr-code.tsx';

const COPIED_MS = 2500;
const TRIES = 3;

/** For whoever starts: the link goes one way, the code goes another. */
export function Invite({ conversation, view }: { conversation: Conversation; view: View }) {
  const { invite } = useLanguage();
  const { fragment, code, triesLeft, other } = view;
  if (!fragment) return <Opening />;
  const link = `${location.origin}/i#${fragment}`;

  const status =
    triesLeft < TRIES ? invite.wrong(triesLeft) : other.present ? invite.arrived : undefined;

  return (
    <Stage>
      <div className="flex flex-col gap-7">
        <h1 className="text-4xl sm:text-5xl">{invite.title}</h1>
        <div className="grid gap-5 lg:grid-cols-2">
          <Step number={1} title={invite.linkTitle} hint={invite.linkHint}>
            <div className="flex flex-col-reverse items-center gap-5 sm:flex-row">
              <div className="w-44 flex-none">
                <QrCode text={link} label={invite.qr} />
              </div>
              <LinkButtons link={link} />
            </div>
          </Step>
          {code ? (
            <Step number={2} title={invite.codeTitle} hint={invite.codeHint}>
              <Code digits={code} />
            </Step>
          ) : (
            <Step number={2} title={invite.noCode} hint={invite.noCodeHint}>
              <Picture name="whisper" className="mx-auto h-36" />
            </Step>
          )}
        </div>
        <div className="card flex flex-wrap items-center gap-x-5 gap-y-3 py-4 pr-5 pl-3">
          <Picture name="waiting" className="size-24" />
          <div role="status" className="min-w-52 flex-1">
            <p className="font-display text-xl font-extrabold">{status ?? invite.waiting}</p>
            <p className="text-sm text-muted">{invite.waitingHint}</p>
          </div>
          <button
            type="button"
            onClick={() => conversation.tell({ kind: 'end' })}
            className="candy candy-quiet text-base max-sm:w-full"
          >
            {invite.cancel}
          </button>
        </div>
      </div>
    </Stage>
  );
}

interface StepProps {
  number: number;
  title: string;
  hint: string;
  children: ReactNode;
}

function Step({ number, title, hint, children }: StepProps) {
  return (
    <section className="card flex flex-col gap-5 p-6">
      <div className="flex items-start gap-3.5">
        <span className="grid size-10 flex-none place-items-center rounded-full bg-dew font-display text-xl font-black text-ink">
          {number}
        </span>
        <div>
          <h2 className="text-2xl">{title}</h2>
          <p className="mt-1 leading-snug text-muted">{hint}</p>
        </div>
      </div>
      <div className="flex flex-1 flex-col justify-center">{children}</div>
    </section>
  );
}

function LinkButtons({ link }: { link: string }) {
  const { invite } = useLanguage();
  const [copied, setCopied] = useState(false);
  const canShare = 'share' in navigator;

  const copy = async () => {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), COPIED_MS);
  };
  // Closing the list of apps without choosing one is not a failure.
  const share = () => navigator.share({ title: invite.shareTitle, url: link }).catch(() => {});

  return (
    <div className="flex w-full flex-col gap-3.5">
      <button type="button" onClick={copy} className={`candy ${copied ? 'candy-leaf' : ''}`}>
        {copied ? (
          <Check size={20} strokeWidth={3} aria-hidden />
        ) : (
          <Copy size={20} strokeWidth={2.5} aria-hidden />
        )}
        <span aria-live="polite">{copied ? invite.copied : invite.copy}</span>
      </button>
      {canShare && (
        <button type="button" onClick={share} className="candy candy-quiet">
          <Share size={20} strokeWidth={2.5} aria-hidden />
          {invite.share}
        </button>
      )}
    </div>
  );
}

function Code({ digits }: { digits: string }) {
  return (
    <p
      role="img"
      aria-label={[...digits].join(' ')}
      className="flex justify-center gap-1.5 font-display text-[clamp(2.25rem,11vw,3.75rem)] font-black tabular-nums sm:gap-2"
    >
      {[...digits].map((digit, i) => (
        <span
          key={i}
          className="grid h-[1.45em] w-[0.92em] place-items-center rounded-candy bg-lemon nth-3:mr-1.5 sm:nth-3:mr-2.5"
        >
          {digit}
        </span>
      ))}
    </p>
  );
}
