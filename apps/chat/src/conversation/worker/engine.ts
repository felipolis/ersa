// Carries out, one by one and in order, what the vault decides. What has to be remembered is on
// the disk before anything leaves for the network.
import type { Command, Effect, Input, MediaKeys, MessageView, Vault, View } from '@ersa/vault';
import type { FromWorker } from '../channel.ts';
import * as storage from '../storage.ts';
import { openFile, sealFile } from './files.ts';
import { withoutTraces } from './pictures.ts';
import { ask, askToClose, relayAddress } from './server.ts';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** How often the device notes that somebody is still here. */
const STAY_MS = 60_000;

interface Job {
  input: Input;
  /** The file behind an `offer-file`, which the vault only knows by name and size. */
  file?: File;
}

export class Engine {
  readonly #vault: Vault;
  readonly #kept: storage.Kept;
  readonly #tell: (message: FromWorker) => void;
  readonly #jobs: Job[] = [];
  #busy = false;
  #stopped = false;
  #socket: WebSocket | undefined;
  #alarm: ReturnType<typeof setTimeout> | undefined;
  #view: View | undefined;
  #keptAtMs = 0;
  #mediaPort: MessagePort | undefined;
  #mediaKeys: MediaKeys | undefined;

  constructor(
    vault: Vault,
    kept: Pick<storage.Kept, 'id' | 'startedAtMs' | 'holder'>,
    tell: (message: FromWorker) => void,
  ) {
    this.#vault = vault;
    this.#tell = tell;
    this.#kept = { ...kept, locator: vault.locator(), uselessAtMs: Date.now() + DAY_MS };
    this.give({ kind: 'start' });
  }

  give(input: Input, file?: File): void {
    if (this.#stopped) return;
    this.#jobs.push({ input, file });
    if (!this.#busy) void this.#work();
  }

  tell(command: Command): void {
    this.give({ kind: 'command', command });
  }

  async sendFile(original: File): Promise<void> {
    const file = await withoutTraces(original);
    const { name, type: media, size } = file;
    this.give({ kind: 'command', command: { kind: 'offer-file', name, media, size } }, file);
  }

  readFile(transfer: string, pieces: number, media: string): Promise<Blob | undefined> {
    return openFile(this.#vault, this.#kept.id, transfer, pieces, media).catch(() => undefined);
  }

  connectMedia(port: MessagePort): void {
    this.#mediaPort = port;
    this.#handOverMediaKeys();
  }

  /** Another tab has the conversation now: this one touches nothing else. */
  stop(): void {
    this.#stopped = true;
    this.#jobs.length = 0;
    clearTimeout(this.#alarm);
    this.#hangUp();
  }

  async #work(): Promise<void> {
    this.#busy = true;
    try {
      for (let job = this.#jobs.shift(); job && !this.#stopped; job = this.#jobs.shift()) {
        await this.#handle(job);
      }
    } catch (error) {
      this.stop();
      const kind = error instanceof storage.HeldElsewhere ? 'elsewhere' : 'failed';
      if (kind === 'failed') console.error(error);
      this.#tell({ kind: 'situation', situation: { kind } });
    }
    this.#busy = false;
  }

  async #handle({ input, file }: Job): Promise<void> {
    clearTimeout(this.#alarm);
    const messages: MessageView[] = [];
    for (const effect of this.#vault.handle(input, Date.now())) {
      if (this.#stopped) return;
      if (effect.kind === 'message') messages.push(effect.message);
      else await this.#carryOut(effect, file);
    }
    if (messages.length > 0) this.#tell({ kind: 'messages', messages });
    await this.#noteThatWeAreHere();
  }

  async #carryOut(effect: Exclude<Effect, { kind: 'message' }>, file?: File): Promise<void> {
    const { id } = this.#kept;
    switch (effect.kind) {
      case 'request': {
        const { route, body } = effect;
        if (route === 'close') void askToClose(body);
        else void ask(route, body).then((reply) => this.give({ kind: 'reply', route, ...reply }));
        return;
      }
      case 'connect':
        return this.#dial();
      case 'disconnect':
        return this.#hangUp();
      case 'send':
        // A socket that is closing says so by itself.
        if (this.#socket?.readyState === WebSocket.OPEN) this.#socket.send(effect.frame.slice());
        return;
      case 'save':
        this.#kept.uselessAtMs = this.#whenUseless();
        this.#keptAtMs = Date.now();
        return storage.save(this.#kept, effect.puts, effect.deletes);
      case 'erase':
        this.#keptAtMs = 0;
        return storage.erase(id);
      case 'wake':
        this.#alarm = setTimeout(() => this.give({ kind: 'tick' }), effect.atMs - Date.now());
        return;
      case 'view':
        this.#view = effect.view;
        return this.#tell(effect);
      case 'prepare-file':
        void this.#prepare(effect.transfer, file);
        return;
      case 'read-piece': {
        const { transfer, index } = effect;
        const sealed = await storage.findPiece(id, transfer, index);
        if (sealed) this.give({ kind: 'piece-read', transfer, index, sealed });
        else this.give({ kind: 'file-failed', transfer });
        return;
      }
      case 'store-piece': {
        const { transfer, index, sealed } = effect;
        try {
          await storage.savePiece(id, transfer, index, sealed);
          this.give({ kind: 'piece-stored', transfer, index });
        } catch {
          // There is no room left on the device.
          this.give({ kind: 'file-failed', transfer });
        }
        return;
      }
      case 'drop-pieces':
        return storage.dropPieces(id, effect.transfer);
      case 'media-keys':
        this.#mediaKeys = effect.keys;
        return this.#handOverMediaKeys();
      case 'call-access':
      case 'call-description':
      case 'call-candidate':
        return this.#tell(effect);
    }
  }

  #dial(): void {
    const socket = new WebSocket(relayAddress());
    socket.binaryType = 'arraybuffer';
    this.#socket = socket;
    const isCurrent = () => this.#socket === socket;
    socket.onopen = () => isCurrent() && this.give({ kind: 'connected' });
    socket.onmessage = ({ data }) => {
      if (isCurrent()) this.give({ kind: 'frame', bytes: new Uint8Array(data as ArrayBuffer) });
    };
    socket.onclose = () => {
      if (!isCurrent()) return;
      this.#socket = undefined;
      this.give({ kind: 'disconnected' });
    };
  }

  #hangUp(): void {
    const socket = this.#socket;
    this.#socket = undefined;
    socket?.close();
  }

  async #prepare(transfer: string, file?: File): Promise<void> {
    try {
      const { id } = this.#kept;
      const sealed = file && (await sealFile(this.#vault, id, transfer, file));
      if (sealed) this.give({ kind: 'file-prepared', transfer });
      // What was sealed before the person changed their mind.
      else await storage.dropPieces(id, transfer);
    } catch {
      this.give({ kind: 'file-failed', transfer });
    }
  }

  #handOverMediaKeys(): void {
    if (!this.#mediaPort || !this.#mediaKeys) return;
    this.#mediaPort.postMessage(this.#mediaKeys);
    this.#mediaPort = undefined;
    this.#mediaKeys = undefined;
  }

  /** The server waits one hour for each person, or until the end of an invite nobody used. */
  #whenUseless(): number {
    const ends = this.#view?.expiresAtMs ?? Date.now() + DAY_MS;
    return this.#view?.other.joined ? Math.min(ends, Date.now() + HOUR_MS) : ends;
  }

  async #noteThatWeAreHere(): Promise<void> {
    const online = this.#view?.link === 'online';
    if (this.#keptAtMs === 0 || !online || Date.now() < this.#keptAtMs + STAY_MS) return;
    this.#keptAtMs = Date.now();
    this.#kept.uselessAtMs = this.#whenUseless();
    await storage.save(this.#kept, [], []);
  }
}
