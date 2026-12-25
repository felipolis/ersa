// Runs the tests in Firefox, inside a container: Windows may refuse to start the Firefox that
// Playwright downloads.
//
//   node support/firefox.ts [what to pass on to Playwright]
import { execFileSync, spawnSync } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import playwright from '@playwright/test/package.json' with { type: 'json' };
import { readSettings } from '../../../infra/local/settings.ts';

const NAME = 'ersa-firefox';
const PORT = 4839;
const CLI = fileURLToPath(import.meta.resolve('@playwright/test/cli'));

const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' });

docker(
  ...['run', '--detach', '--rm', '--init', '--name', NAME, '--shm-size', '1g'],
  ...['--publish', `127.0.0.1:${PORT}:${PORT}`, '--user', 'pwuser', '--workdir', '/home/pwuser'],
  `mcr.microsoft.com/playwright:v${playwright.version}-noble`,
  ...['npx', '-y', `playwright@${playwright.version}`, 'run-server'],
  // Unsafe: it accepts the preferences that give Firefox a pretend camera. Only this machine gets in.
  ...['--port', `${PORT}`, '--host', '0.0.0.0', '--unsafe'],
);

try {
  while (!docker('logs', NAME).includes('Listening')) await wait(500);
  const { status } = spawnSync(
    process.execPath,
    [CLI, 'test', '--project=firefox', ...process.argv.slice(2)],
    {
      stdio: 'inherit',
      env: {
        ...process.env,
        ERSA_URL: `https://${readSettings().LAN_ADDRESS}:4843`,
        PW_TEST_CONNECT_WS_ENDPOINT: `ws://127.0.0.1:${PORT}/`,
      },
    },
  );
  process.exitCode = status ?? 1;
} finally {
  docker('stop', NAME);
}
