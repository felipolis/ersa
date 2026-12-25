import type { CallView } from '@ersa/vault';
import { useEffect, useState } from 'react';
import { startRinging } from '../../browser/sounds.ts';
import { Call } from '../../calls/call.ts';
import type { Conversation } from '../../conversation/conversation.ts';

/** The call that the conversation says is going on, for as long as it says so. */
export function useCall(conversation: Conversation, view: CallView | undefined): Call | undefined {
  const [call, setCall] = useState<Call>();
  const { mine, video, ringing } = view ?? {};

  useEffect(() => {
    if (mine === undefined || video === undefined) return;
    const started = new Call(conversation, { mine, video });
    setCall(started);
    // Without this a phone turns the screen off and the camera with it.
    const awake = navigator.wakeLock?.request('screen').catch(() => undefined);
    return () => {
      started.end();
      setCall(undefined);
      void awake?.then((lock) => lock?.release());
    };
  }, [conversation, mine, video]);

  useEffect(() => {
    if (ringing === false) call?.answer();
  }, [call, ringing]);

  useEffect(() => (ringing ? startRinging() : undefined), [ringing]);
  return call;
}
