// The fingerprint of a version: the hash of each of its files, in an order that never changes.
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** The path of each file, as asked to the site, and the SHA-256 of what has to come. */
export type Fingerprint = Record<string, string>;

export const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

export async function fingerprint(folder: string): Promise<Fingerprint> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const paths = entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(folder.length).replaceAll('\\', '/'))
    .map((path) => (path.startsWith('/') ? path : `/${path}`))
    .sort();
  const hashes = await Promise.all(
    paths.map(async (path) => [path, hash(await readFile(join(folder, path)))] as const),
  );
  return Object.fromEntries(hashes);
}
