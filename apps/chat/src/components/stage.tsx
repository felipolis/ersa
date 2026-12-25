import type { ReactNode } from 'react';
import { TopBar } from './top-bar.tsx';

/** The scenery of every screen that is not the conversation: hills at dawn, or under the moon. */
export function Stage({ children }: { children: ReactNode }) {
  return (
    <div className="scenery relative isolate flex min-h-dvh flex-col overflow-hidden">
      <TopBar />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-5 py-8 sm:px-8">
        {children}
      </main>
    </div>
  );
}
