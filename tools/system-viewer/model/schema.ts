// The Ersa system as data: pieces (nodes), the groups they sit in, and the
// flows that move between them. The viewer draws and animates only this.

export type Lang = 'ts' | 'rust';

export type NodeKind =
  | 'client' // the screen a person uses
  | 'vault' // the crypto core on the device, the only place that holds keys
  | 'edge' // the door: gateway and site
  | 'service' // our Rust services
  | 'cache' // Redis, in memory only
  | 'infra' // ready-made support pieces (call relay, keys, metrics)
  | 'external' // things we do not run
  | 'threat'; // whoever tries to read the conversation

/** Screen column, left to right: you → the blind server in the middle → the other person. */
export type Column = 'you' | 'edge' | 'services' | 'data' | 'support' | 'outside' | 'them';

export interface NodeGroup {
  readonly id: string;
  readonly label: string;
  readonly column: Column;
}

export interface SystemNode {
  readonly id: string;
  readonly label: string;
  /** Technology in one phrase, at most 24 characters: "Rust · axum", "Envoy". */
  readonly tech: string;
  readonly kind: NodeKind;
  readonly lang?: Lang;
  readonly group: string;
  /** Up to three short facts, e.g. "só na memória", "não lê nada". */
  readonly lines: readonly string[];
}

/** What travels on a step, and how it is drawn. */
export type StepKind =
  | 'request' // a call that waits for an answer
  | 'response' // the answer coming back
  | 'sealed' // encrypted content passing through, unreadable on the way
  | 'crypto' // work with keys inside a device
  | 'write' // kept in memory, with a deadline
  | 'read' // read from memory
  | 'erase' // deleted for good
  | 'attack'; // an attempt to read, steal or forge

/** What visibly changes inside the target piece when the packet arrives. */
export type Effect =
  | {
      readonly type: 'memory';
      readonly key: string;
      readonly op: 'set' | 'get' | 'incr' | 'del' | 'push' | 'expire';
      readonly value?: string;
    }
  | { readonly type: 'checks'; readonly checks: readonly string[] }
  | { readonly type: 'crypto'; readonly op: string; readonly note: string }
  | { readonly type: 'erased'; readonly what: string }
  /** What an outsider sees, beside what it really is. */
  | { readonly type: 'blind'; readonly sees: string; readonly truth: string };

export interface Step<Id extends string = string> {
  /** Needed only when another step waits on this one. */
  readonly id?: string;
  readonly from: Id;
  readonly to: Id;
  readonly kind: StepKind;
  /**
   * Starts a new chapter of the story here: a plain title such as "Trancar a
   * mensagem". Steps after it belong to it. The first step of every flow opens one.
   */
  readonly chapter?: string;
  /** Short name drawn next to the packet: "cria a sala", "envelope". */
  readonly label: string;
  /** One didactic sentence in Portuguese: what happens and why. */
  readonly detail: string;
  /** Steps that must arrive first. Default: the previous step. [] starts with the flow. */
  readonly after?: readonly string[];
  /** Time the target spends working before the next step leaves, in ms. Default 260. */
  readonly work?: number;
  /** Example content of the packet. */
  readonly payload?: unknown;
  readonly effect?: Effect;
}

export type FlowDomain = 'room' | 'chat' | 'calls' | 'ending' | 'attacks' | 'resilience';

export interface Flow<Id extends string = string> {
  readonly id: string;
  readonly title: string;
  readonly domain: FlowDomain;
  /** One plain line for the picker, the question the flow answers. */
  readonly teaser: string;
  /** Two or three sentences: who starts it and what comes out at the end. */
  readonly summary: string;
  readonly steps: readonly Step<Id>[];
}
