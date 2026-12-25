// Files between the disk and the vault: sealed before being kept, opened only to be shown.
import type { Vault } from '@ersa/vault';
import * as storage from '../storage.ts';

const PIECE_BYTES = 64 * 1024;

/** Seals the file piece by piece. False when it was cancelled halfway. */
export async function sealFile(
  vault: Vault,
  id: string,
  transfer: string,
  file: Blob,
): Promise<boolean> {
  for (let index = 0; index * PIECE_BYTES < file.size; index++) {
    const part = file.slice(index * PIECE_BYTES, (index + 1) * PIECE_BYTES);
    const sealed = vault.sealPiece(transfer, index, new Uint8Array(await part.arrayBuffer()));
    if (!sealed) return false;
    await storage.savePiece(id, transfer, index, sealed);
  }
  return true;
}

export async function openFile(
  vault: Vault,
  id: string,
  transfer: string,
  pieces: number,
  media: string,
): Promise<Blob | undefined> {
  const parts: Blob[] = [];
  for (let index = 0; index < pieces; index++) {
    const sealed = await storage.findPiece(id, transfer, index);
    const piece = sealed && vault.openPiece(transfer, index, sealed);
    if (!piece) return undefined;
    // As a Blob the browser may move it out of memory.
    parts.push(new Blob([piece.slice()]));
  }
  return new Blob(parts, { type: media });
}
