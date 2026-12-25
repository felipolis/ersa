// node src/watch.ts <address> <fingerprint.json> : fails if the site delivers anything else.
import { readFile } from 'node:fs/promises';
import type { Fingerprint } from './files.ts';
import { visit } from './visit.ts';

const [site, file] = process.argv.slice(2);
if (!site || !file) throw new Error('Which site, and which fingerprint?');
const published: Fingerprint = JSON.parse(await readFile(file, 'utf8'));
const differences = await visit(site, published);
for (const { path, problem } of differences) console.error(`${path} ${problem}`);
if (differences.length > 0) process.exit(1);
console.log(`${Object.keys(published).length} files, all as published`);
