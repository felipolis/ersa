// The page's side of a conversation: what to show now, and how to ask for something.
import type { Command, MessageView, View } from '@ersa/vault';
import { startWorker } from '../browser/workers.ts';
import type { CallSignal, FromWorker, Opening, Situation, ToWorker } from './channel.ts';
import workerUrl from './worker/worker.ts?worker&url';

export interface Snapshot {
  situation: Situation;
  view: View | undefined;
  /** In the order they were sent or arrived. */
  messages: readonly MessageView[];
}

export class Conversation {
  readonly id: string;
  readonly #worker: Worker;
  readonly #listeners = new Set<() => void>();
  readonly #signals = new Set<(signal: CallSignal) => void>();
  readonly #requests = new Map<number, (blob: Blob | undefined) => void>();
  readonly #messages = new Map<string, MessageView>();
  #lastRequest = 0;
  #snapshot: Snapshot = { situation: { kind: 'starting' }, view: undefined, messages: [] };

  constructor(opening: Opening) {
    this.id = opening.id;
    this.#worker = startWorker(workerUrl);
    this.#worker.onmessage = ({ data }: MessageEvent<FromWorker>) => this.#hear(data);
    this.#worker.onerror = () => this.#show({ situation: { kind: 'failed' } });
    this.#ask({ kind: 'open', opening });
  }

  readonly subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  readonly snapshot = (): Snapshot => this.#snapshot;

  onSignal(listener: (signal: CallSignal) => void): () => void {
    this.#signals.add(listener);
    return () => {
      this.#signals.delete(listener);
    };
  }

  enter(code: string): void {
    this.#ask({ kind: 'enter', code });
  }

  takeOver(): void {
    this.#messages.clear();
    this.#show({ situation: { kind: 'starting' }, view: undefined, messages: [] });
    this.#ask({ kind: 'take-over' });
  }

  tell(command: Command): void {
    this.#ask({ kind: 'command', command });
  }

  sendFile(file: File): void {
    this.#ask({ kind: 'send-file', file });
  }

  readFile(transfer: string, pieces: number, media: string): Promise<Blob | undefined> {
    const request = ++this.#lastRequest;
    return new Promise((resolve) => {
      this.#requests.set(request, resolve);
      this.#ask({ kind: 'read-file', request, transfer, pieces, media });
    });
  }

  connectMedia(port: MessagePort): void {
    this.#worker.postMessage({ kind: 'media-port', port } satisfies ToWorker, [port]);
  }

  nudge(): void {
    this.#ask({ kind: 'nudge' });
  }

  /** Nothing said stays in the memory of the page after the goodbye. */
  forget(): void {
    this.#messages.clear();
    this.#show({ messages: [] });
  }

  /** Leaves this page. The conversation goes on waiting on the device. */
  leave(): void {
    this.#worker.terminate();
    this.#listeners.clear();
  }

  #ask(message: ToWorker): void {
    this.#worker.postMessage(message);
  }

  #show(change: Partial<Snapshot>): void {
    this.#snapshot = { ...this.#snapshot, ...change };
    for (const listener of this.#listeners) listener();
  }

  #hear(message: FromWorker): void {
    switch (message.kind) {
      case 'situation':
        this.#show({ situation: message.situation });
        return;
      case 'view':
        this.#show({ view: message.view });
        return;
      case 'messages': {
        for (const view of message.messages) this.#messages.set(view.key, view);
        const messages = [...this.#messages.values()].sort((a, b) => a.position - b.position);
        this.#show({ messages });
        return;
      }
      case 'file':
        this.#requests.get(message.request)?.(message.blob);
        this.#requests.delete(message.request);
        return;
      default:
        for (const listener of this.#signals) listener(message);
    }
  }
}
