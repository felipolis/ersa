import { useEffect, useSyncExternalStore } from 'react';
import type { Conversation } from '../conversation/conversation.ts';
import { Chat } from './chat/chat.tsx';
import { Enter } from './enter/enter.tsx';
import { Closed } from './farewell/closed.tsx';
import { Trouble } from './farewell/trouble.tsx';
import { Invite } from './invite/invite.tsx';
import { Opening } from './opening.tsx';

interface Props {
  conversation: Conversation;
  onEnter: (code: string) => void;
  onHome: () => void;
}

/** Everything one conversation may be showing, from the invite to the goodbye. */
export function Running({ conversation, onEnter, onHome }: Props) {
  const { situation, view, messages } = useSyncExternalStore(
    conversation.subscribe,
    conversation.snapshot,
  );

  useEffect(() => {
    // A phone that slept, or changed networks, comes back without waiting for the next try.
    const nudge = () => document.visibilityState === 'visible' && conversation.nudge();
    document.addEventListener('visibilitychange', nudge);
    return () => document.removeEventListener('visibilitychange', nudge);
  }, [conversation]);

  switch (situation.kind) {
    case 'starting':
      return <Opening />;
    case 'invited':
      return <Enter needsCode={situation.needsCode} onEnter={onEnter} />;
    case 'broken-invite':
      return <Trouble kind="broken" onHome={onHome} />;
    case 'missing':
      return <Trouble kind="missing" onHome={onHome} />;
    case 'unreachable':
      return <Trouble kind="unreachable" onHome={onHome} onAct={() => location.reload()} />;
    case 'failed':
      return <Trouble kind="failed" onAct={() => location.reload()} />;
    case 'elsewhere':
      return <Trouble kind="elsewhere" onAct={() => conversation.takeOver()} />;
  }

  if (!view) return <Opening />;
  if (view.link === 'replaced') return <Trouble kind="replaced" onAct={() => location.reload()} />;
  if (view.stage === 'open' || (view.closed && messages.length > 0)) {
    return <Chat conversation={conversation} view={view} messages={messages} />;
  }
  if (view.closed) return <Closed closed={view.closed} onHome={onHome} />;
  if (view.host) return <Invite conversation={conversation} view={view} />;
  return (
    <Enter
      needsCode={view.needsCode}
      view={view}
      onEnter={(code) => conversation.tell({ kind: 'try-code', code })}
    />
  );
}
