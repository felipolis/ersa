// Visits a site as anybody would, and compares what comes with what was published.
import { type Fingerprint, hash } from './files.ts';

export interface Difference {
  path: string;
  problem: string;
}

/** What the browser shows as the page, whatever the address of the conversation. */
const PAGE = '/index.html';
const DOORS = ['/', '/i', '/c/watch'];

async function compare(address: URL, path: string, expected: string): Promise<Difference[]> {
  let answer: Response;
  try {
    answer = await fetch(address, { cache: 'no-store', redirect: 'manual' });
  } catch (error) {
    return [{ path, problem: `did not answer: ${error}` }];
  }
  if (answer.status !== 200) return [{ path, problem: `answered ${answer.status}` }];
  const found = hash(await answer.bytes());
  if (found !== expected) return [{ path, problem: `is ${found}, and should be ${expected}` }];
  return [];
}

export async function visit(site: string, published: Fingerprint): Promise<Difference[]> {
  const page = published[PAGE];
  if (!page) throw new Error('This fingerprint has no page');
  const files = Object.entries(published).filter(([path]) => path !== PAGE);
  const asked = [...DOORS.map((door) => [door, page] as const), ...files];
  const compared = asked.map(([path, expected]) => compare(new URL(path, site), path, expected));
  return (await Promise.all(compared)).flat();
}
