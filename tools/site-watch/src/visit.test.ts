import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { type Fingerprint, fingerprint } from './files.ts';
import { visit } from './visit.ts';

let folder: string;
let server: Server;
let site: string;
let published: Fingerprint;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'site-watch-'));
  await mkdir(join(folder, 'assets'));
  await writeFile(join(folder, 'index.html'), '<script src="/assets/chat.js"></script>');
  await writeFile(join(folder, 'assets/chat.js'), 'talk()');
  published = await fingerprint(folder);
  server = createServer(async (request, response) => {
    const path = request.url?.startsWith('/assets/') ? request.url : '/index.html';
    const file = await readFile(join(folder, path)).catch(() => undefined);
    response.writeHead(file ? 200 : 404).end(file);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  server.close();
  await rm(folder, { recursive: true });
});

test('says nothing when everything is as published', async () => {
  expect(Object.keys(published)).toEqual(['/assets/chat.js', '/index.html']);
  expect(await visit(site, published)).toEqual([]);
});

test('notices one changed letter in a file', async () => {
  await writeFile(join(folder, 'assets/chat.js'), 'talk();spy()');
  expect((await visit(site, published)).map(({ path }) => path)).toEqual(['/assets/chat.js']);
});

test('notices a page that calls something new, at every door', async () => {
  await writeFile(join(folder, 'index.html'), '<script src="/spy.js"></script>');
  expect((await visit(site, published)).map(({ path }) => path)).toEqual(['/', '/i', '/c/watch']);
});

test('notices what is missing and a site that does not answer', async () => {
  await rm(join(folder, 'assets/chat.js'));
  expect(await visit(site, published)).toEqual([
    { path: '/assets/chat.js', problem: 'answered 404' },
  ]);
  expect(await visit('http://127.0.0.1:1', published)).toHaveLength(4);
});
