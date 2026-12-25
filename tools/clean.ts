/**
 * Frees the disk of everything working on Ersa generates or downloads: builds, installed
 * dependencies, test results, and what it keeps in Docker. Turns Ersa off first, because the pages
 * it serves come from folders that are deleted here.
 *
 *   pnpm clean:all
 *
 * The script is not called `clean` because `pnpm ci` runs a script of that name before it
 * installs, and installing the dependencies must never turn Ersa off.
 *
 * Only what is listed here is deleted. The secrets of this machine stay, and so do the caches of
 * pnpm and Cargo, which every project uses, and the images that containers of others need.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, statfsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compose } from '../infra/local/compose.ts';
import { readSettings } from '../infra/local/settings.ts';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const DOCKERFILE = join(ROOT, 'infra', 'local', 'service.Dockerfile');

/** Folders that are generated wherever in the repository they appear. */
const GENERATED = new Set([
  'node_modules',
  'target',
  'dist',
  'pkg',
  '.astro',
  '.turbo',
  'test-results',
  'playwright-report',
]);

const BYTES_PER_GB = 1024 ** 3;

function generatedIn(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== '.git')
    .flatMap((entry) => {
      const path = join(folder, entry.name);
      return GENERATED.has(entry.name) ? [path] : generatedIn(path);
    });
}

/**
 * Deletes a folder, whole or not at all: Windows refuses to rename one with a file in use, so a
 * server left on never loses half of what it runs from.
 */
function remove(folder: string): void {
  const doomed = `${folder}.deleting`;
  // Left behind when an earlier run was interrupted.
  rmSync(doomed, { recursive: true, force: true });
  if (existsSync(folder)) {
    renameSync(folder, doomed);
    rmSync(doomed, { recursive: true });
    console.log(`Apagado: ${folder}`);
  }
}

function docker(...args: string[]): string {
  return execFileSync('docker', args, { encoding: 'utf8' });
}

/** Everything of Ersa inside Docker, and nothing of the other projects. */
function cleanDocker(): void {
  // Compose does not read its files without them.
  readSettings();
  // Compose skips an image that a container of another project needs, even one that is off.
  compose(true, 'down', '--rmi', 'all', '--remove-orphans');

  const firefox = docker('image', 'ls', '--quiet', 'mcr.microsoft.com/playwright').split('\n');
  for (const image of new Set(firefox.filter(Boolean))) docker('image', 'rm', image);

  // Docker describes each piece of its cache with the image, the stage or the command behind it.
  const recipe = readFileSync(DOCKERFILE, 'utf8');
  const names = recipe.match(/(?<=^FROM (\S+ AS )?)\S+|cargo build [\w -]+\w/gm) ?? [];
  const ours = `description~="${names.join('|')}"`;
  console.log(docker('buildx', 'prune', '--all', '--force', '--filter', ours));
}

function freeBytes(): number {
  const disk = statfsSync(ROOT);
  return disk.bavail * disk.bsize;
}

const failures: string[] = [];

function attempt(what: string, clean: () => void): void {
  try {
    clean();
  } catch (error) {
    failures.push(`${what}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

const before = freeBytes();
attempt('Docker', cleanDocker);
for (const folder of generatedIn(ROOT)) attempt(folder, () => remove(folder));
console.log(`\nLiberou ${((freeBytes() - before) / BYTES_PER_GB).toFixed(1)} GB.`);

if (failures.length > 0) {
  console.error(`\nNão deu para limpar:\n${failures.map((failure) => `  ${failure}`).join('\n')}`);
  console.error('Abra o Docker, feche o editor e o `pnpm dev`, e rode de novo.');
  process.exitCode = 1;
}
