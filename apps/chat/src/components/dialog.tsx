import { type ReactNode, useEffect, useRef } from 'react';

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/** Comes from the bottom on a phone and sits in the middle on a larger screen. */
export function Dialog({ title, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onClose={onClose}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className="m-auto mb-0 max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-card bg-surface text-text shadow-2xl backdrop:bg-ink/55 open:animate-rise sm:mb-auto sm:rounded-card"
    >
      <div className="flex flex-col gap-5 px-6 pt-7 pb-[max(1.75rem,env(safe-area-inset-bottom))]">
        <h2 className="pr-8 text-2xl">{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
