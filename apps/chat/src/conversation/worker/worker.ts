// The one place of the page where a conversation is readable by machine: vault, disk and network
// live here, and the screen only gets what it has to show.
import init, { Vault } from '@ersa/vault';
import vaultUrl from '@ersa/vault/wasm?url';
import type { FromWorker, Opening, Situation, ToWorker } from '../channel.ts';
import * as storage from '../storage.ts';
import { Engine } from './engine.ts';
import { ask } from './server.ts';

const tell = (message: FromWorker) => self.postMessage(message);
const describe = (situation: Situation) => tell({ kind: 'situation', situation });

const holder = crypto.randomUUID();
const ready = init({ module_or_path: fetch(vaultUrl) });
let opening: Opening | undefined;
let engine: Engine | undefined;

function run(id: string, vault: Vault, startedAtMs = Date.now()): void {
  engine = new Engine(vault, { id, startedAtMs, holder }, tell);
  describe({ kind: 'running' });
}

/** Asks the server for its half of the key and opens what this device kept. */
async function comeBack(id: string): Promise<void> {
  const kept = await storage.claim(id, holder);
  const request = kept && Vault.returnRequest(kept.locator);
  if (!kept || !request) return describe({ kind: 'missing' });

  const { status, body } = await ask('seat', request);
  if (status === 0 || status === 429 || status >= 500) return describe({ kind: 'unreachable' });
  const records = await storage.findRecords(id);
  const vault = status === 200 ? Vault.restore(kept.locator, body, records, Date.now()) : undefined;
  if (vault) return run(id, vault, kept.startedAtMs);

  await storage.erase(id);
  describe({ kind: 'missing' });
}

/** Two tabs over the same keys would ruin the conversation, so only one holds it at a time. */
function hold(id: string, steal: boolean, work: () => Promise<void> | void): void {
  const held = async (lock: Lock | null) => {
    if (!lock) return describe({ kind: 'elsewhere' });
    await work();
    // Until the tab closes, or another one asks for it.
    await new Promise(() => {});
  };
  const options: LockOptions = steal ? { steal } : { ifAvailable: true };
  navigator.locks.request(`ersa/${id}`, options, held).catch((error) => {
    const lost = error instanceof DOMException && error.name === 'AbortError';
    if (!lost) console.error(error);
    engine?.stop();
    describe({ kind: lost ? 'elsewhere' : 'failed' });
  });
}

async function open(asked: Opening): Promise<void> {
  opening = asked;
  await ready;
  switch (asked.kind) {
    case 'host':
      return hold(asked.id, false, () => run(asked.id, Vault.host(asked.needsCode)));
    case 'return':
      return hold(asked.id, false, () => comeBack(asked.id));
    case 'guest': {
      const needsCode = Vault.inviteNeedsCode(asked.fragment);
      if (needsCode === undefined) describe({ kind: 'broken-invite' });
      else describe({ kind: 'invited', needsCode });
    }
  }
}

function enter(code: string): void {
  if (opening?.kind !== 'guest' || engine) return;
  const { id, fragment } = opening;
  const vault = Vault.guest(fragment, code);
  if (vault) hold(id, false, () => run(id, vault));
}

self.onmessage = ({ data }: MessageEvent<ToWorker>) => {
  switch (data.kind) {
    case 'open':
      open(data.opening).catch((error) => {
        console.error(error);
        describe({ kind: 'failed' });
      });
      return;
    case 'enter':
      return enter(data.code);
    case 'take-over': {
      const id = opening?.id;
      if (id) hold(id, true, () => comeBack(id));
      return;
    }
    case 'command':
      return engine?.tell(data.command);
    case 'send-file':
      void engine?.sendFile(data.file);
      return;
    case 'read-file': {
      const { request, transfer, pieces, media } = data;
      void engine?.readFile(transfer, pieces, media).then((blob) => {
        tell({ kind: 'file', request, blob });
      });
      return;
    }
    case 'media-port':
      return engine?.connectMedia(data.port);
    case 'nudge':
      engine?.give({ kind: 'nudge' });
  }
};

self.addEventListener('online', () => engine?.give({ kind: 'nudge' }));
