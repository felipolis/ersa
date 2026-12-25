// What the page and the worker that holds the vault tell each other.
import type { Command, MessageView, View } from '@ersa/vault';

export type Opening =
  | { kind: 'host'; id: string; needsCode: boolean }
  | { kind: 'guest'; id: string; fragment: string }
  | { kind: 'return'; id: string };

export type ToWorker =
  | { kind: 'open'; opening: Opening }
  /** The guest pressed the button: only now the seat is taken. */
  | { kind: 'enter'; code: string }
  /** Brings the conversation here from another tab. */
  | { kind: 'take-over' }
  | { kind: 'command'; command: Command }
  | { kind: 'send-file'; file: File }
  | { kind: 'read-file'; request: number; transfer: string; pieces: number; media: string }
  /** Where the keys of a call go, without passing through the page. */
  | { kind: 'media-port'; port: MessagePort }
  /** The page is visible again, or the network came back. */
  | { kind: 'nudge' };

/** Everything that may happen before, or instead of, a conversation. */
export type Situation =
  | { kind: 'starting' }
  | { kind: 'invited'; needsCode: boolean }
  | { kind: 'broken-invite' }
  | { kind: 'running' }
  | { kind: 'elsewhere' }
  /** Nothing is kept here under this address any more. */
  | { kind: 'missing' }
  | { kind: 'unreachable' }
  | { kind: 'failed' };

export type CallSignal =
  | { kind: 'call-access'; urls: string[]; username: string; credential: string }
  | { kind: 'call-description'; offer: boolean; sdp: string }
  | { kind: 'call-candidate'; candidate: string; mid: string; line: number };

export type FromWorker =
  | { kind: 'situation'; situation: Situation }
  | { kind: 'view'; view: View }
  | { kind: 'messages'; messages: MessageView[] }
  | { kind: 'file'; request: number; blob: Blob | undefined }
  | CallSignal;
