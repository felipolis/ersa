// The room service and the call service, always at the address the page came from.
import type { Route } from '@ersa/vault';

const PATHS: Record<Route, string> = {
  challenge: '/api/rooms/challenge',
  create: '/api/rooms/create',
  join: '/api/rooms/join',
  seat: '/api/rooms/seat',
  'call-seat': '/api/rooms/seat',
  'call-access': '/api/calls/access',
  close: '/api/rooms/close',
};
const PATIENCE_MS = 15_000;
const CLOSE_ATTEMPTS = 5;

export interface Reply {
  /** Zero when there was no answer. */
  status: number;
  body: Uint8Array;
}

export async function ask(route: Route, body: Uint8Array): Promise<Reply> {
  try {
    const reply = await fetch(PATHS[route], {
      method: 'POST',
      body: body.slice(),
      headers: { 'content-type': 'application/x-protobuf' },
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(PATIENCE_MS),
      // Saying goodbye has to survive the page being closed.
      keepalive: route === 'close',
    });
    return { status: reply.status, body: new Uint8Array(await reply.arrayBuffer()) };
  } catch {
    return { status: 0, body: new Uint8Array() };
  }
}

/** Insists for a while: until the server knows, the other device keeps the conversation. */
export async function askToClose(body: Uint8Array): Promise<void> {
  for (let attempt = 0; attempt < CLOSE_ATTEMPTS; attempt++) {
    const { status } = await ask('close', body);
    if (status > 0 && status < 500 && status !== 429) return;
    await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
  }
}

export function relayAddress(): string {
  return `${self.location.origin.replace('http', 'ws')}/relay`;
}
