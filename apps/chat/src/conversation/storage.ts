// What stays on the device: the sealed records and pieces of each open conversation, and the
// half of the key that opens nothing without the half the server keeps.
import type { Record as SealedRecord } from '@ersa/vault';

const NAME = 'ersa';
const VERSION = 1;

export interface Kept {
  id: string;
  locator: Uint8Array;
  startedAtMs: number;
  /** After this moment the server no longer has its half, and nothing here opens. */
  uselessAtMs: number;
  /** The worker that may change this. Any other finds out as soon as it tries. */
  holder: string;
}

export class HeldElsewhere extends Error {}

let database: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('conversations', { keyPath: 'id' });
      request.result.createObjectStore('records');
      request.result.createObjectStore('pieces');
    };
    request.onsuccess = () => {
      // Lets a newer version of the page change the format.
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
  return database;
}

function answer<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

type Store = 'conversations' | 'records' | 'pieces';

/** Resolves only after the browser says that everything is on the disk. */
async function write(
  stores: Store[],
  durability: IDBTransactionDurability,
  work: (transaction: IDBTransaction) => void,
): Promise<void> {
  const transaction = (await open()).transaction(stores, 'readwrite', { durability });
  const finished = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
  work(transaction);
  await finished;
}

async function read<T>(store: Store, ask: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return answer(ask((await open()).transaction(store).objectStore(store)));
}

/** Every key that starts with these parts. */
const under = (...parts: string[]) => IDBKeyRange.bound(parts, [...parts, []]);

export function find(id: string): Promise<Kept | undefined> {
  return read('conversations', (store) => store.get(id));
}

export async function findRecords(id: string): Promise<SealedRecord[]> {
  const transaction = (await open()).transaction('records');
  const store = transaction.objectStore('records');
  const [names, sealed] = await Promise.all([
    answer(store.getAllKeys(under(id))),
    answer(store.getAll(under(id)) as IDBRequest<Uint8Array[]>),
  ]);
  return names.flatMap((key, i) => {
    const record = sealed[i];
    return record ? [{ name: (key as string[])[1] ?? '', sealed: record }] : [];
  });
}

/** From here on, whoever held the conversation before can no longer save. */
export async function claim(id: string, holder: string): Promise<Kept | undefined> {
  const kept = await find(id);
  if (!kept) return undefined;
  const claimed = { ...kept, holder };
  await write(['conversations'], 'strict', (transaction) => {
    transaction.objectStore('conversations').put(claimed);
  });
  return claimed;
}

export async function save(kept: Kept, puts: SealedRecord[], deletes: string[]): Promise<void> {
  let lost = false;
  const saved = write(['conversations', 'records'], 'strict', (transaction) => {
    const conversations = transaction.objectStore('conversations');
    const current: IDBRequest<Kept | undefined> = conversations.get(kept.id);
    current.onsuccess = () => {
      lost = current.result !== undefined && current.result.holder !== kept.holder;
      if (lost) return transaction.abort();
      conversations.put(kept);
      const records = transaction.objectStore('records');
      for (const { name, sealed } of puts) records.put(sealed, [kept.id, name]);
      for (const name of deletes) records.delete([kept.id, name]);
    };
  });
  await saved.catch((error) => {
    throw lost ? new HeldElsewhere() : error;
  });
}

/** The next strict save also takes these to the disk. */
export function savePiece(id: string, transfer: string, index: number, sealed: Uint8Array) {
  return write(['pieces'], 'relaxed', (transaction) => {
    transaction.objectStore('pieces').put(sealed, [id, transfer, index]);
  });
}

export function findPiece(id: string, transfer: string, index: number) {
  return read<Uint8Array | undefined>('pieces', (store) => store.get([id, transfer, index]));
}

export function dropPieces(id: string, transfer: string): Promise<void> {
  return write(['pieces'], 'relaxed', (transaction) => {
    transaction.objectStore('pieces').delete(under(id, transfer));
  });
}

export function erase(id: string): Promise<void> {
  return write(['conversations', 'records', 'pieces'], 'strict', (transaction) => {
    transaction.objectStore('conversations').delete(id);
    transaction.objectStore('records').delete(under(id));
    transaction.objectStore('pieces').delete(under(id));
  });
}

/** The conversations that may still be opened. Erases the others on the way. */
export async function openConversations(nowMs: number): Promise<Kept[]> {
  const all = await read<Kept[]>('conversations', (store) => store.getAll());
  const useful = all.filter((kept) => kept.uselessAtMs > nowMs);
  await Promise.all(all.filter((kept) => kept.uselessAtMs <= nowMs).map((kept) => erase(kept.id)));
  return useful.sort((a, b) => b.startedAtMs - a.startedAtMs);
}
