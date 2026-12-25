import { useEffect, useState } from 'react';
import { isSupported } from './browser/support.ts';
import { Conversation } from './conversation/conversation.ts';
import { Trouble } from './screens/farewell/trouble.tsx';
import { Home } from './screens/home/home.tsx';
import { Running } from './screens/running.tsx';

const INVITE = '/i';
const CONVERSATION = '/c/';

const newId = () => crypto.randomUUID();
const addressOf = (id: string) => `${CONVERSATION}${id}`;

/** What the address asks for. The invite is after the `#`, which no server ever sees. */
function fromAddress(): Conversation | undefined {
  const { pathname, hash } = location;
  if (pathname === INVITE) {
    return new Conversation({ kind: 'guest', id: newId(), fragment: hash.slice(1) });
  }
  if (pathname.startsWith(CONVERSATION)) {
    return new Conversation({ kind: 'return', id: pathname.slice(CONVERSATION.length) });
  }
  return undefined;
}

export function App() {
  const [supported] = useState(isSupported);
  const [conversation, setConversation] = useState(() => (supported ? fromAddress() : undefined));

  useEffect(() => {
    const follow = () => {
      conversation?.leave();
      setConversation(fromAddress());
    };
    addEventListener('popstate', follow);
    addEventListener('hashchange', follow);
    return () => {
      removeEventListener('popstate', follow);
      removeEventListener('hashchange', follow);
    };
  }, [conversation]);

  if (!supported) return <Trouble kind="unsupported" />;

  const goHome = () => {
    conversation?.leave();
    history.replaceState(null, '', '/');
    setConversation(undefined);
  };

  const start = (needsCode: boolean) => {
    const id = newId();
    history.pushState(null, '', addressOf(id));
    setConversation(new Conversation({ kind: 'host', id, needsCode }));
  };

  const comeBack = (id: string) => {
    history.pushState(null, '', addressOf(id));
    setConversation(new Conversation({ kind: 'return', id }));
  };

  if (!conversation) return <Home onStart={start} onComeBack={comeBack} />;
  return (
    <Running
      key={conversation.id}
      conversation={conversation}
      onEnter={(code) => {
        // The secret of the invite leaves the address bar as soon as it is used.
        history.replaceState(null, '', addressOf(conversation.id));
        conversation.enter(code);
      }}
      onHome={goHome}
    />
  );
}
