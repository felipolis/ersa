import type { MessageView } from '@ersa/vault';
import { useEffect, useRef, useState } from 'react';
import { playArrival } from '../../browser/sounds.ts';

/** Whether somebody is looking at this page right now. */
export function useWatched(): boolean {
  const look = () => document.visibilityState === 'visible' && document.hasFocus();
  const [watched, setWatched] = useState(look);
  useEffect(() => {
    const update = () => setWatched(look());
    document.addEventListener('visibilitychange', update);
    addEventListener('focus', update);
    addEventListener('blur', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      removeEventListener('focus', update);
      removeEventListener('blur', update);
    };
  }, []);
  return watched;
}

/** A drop falls and the tab counts, but only when nobody is looking. */
export function useAttention(messages: readonly MessageView[], watched: boolean): void {
  const arrived = messages.filter(({ mine, body }) => !mine && body.kind !== 'call').length;
  const [seen, setSeen] = useState(arrived);
  const heard = useRef(arrived);
  if (watched && seen !== arrived) setSeen(arrived);

  useEffect(() => {
    if (arrived > heard.current && !watched) playArrival();
    heard.current = arrived;
  }, [arrived, watched]);

  const waiting = watched ? 0 : arrived - seen;
  useEffect(() => {
    document.title = waiting > 0 ? `(${waiting}) Ersa` : 'Ersa';
    return () => {
      document.title = 'Ersa';
    };
  }, [waiting]);
}
