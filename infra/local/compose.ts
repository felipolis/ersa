import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const file = (name: string) => fileURLToPath(new URL(name, import.meta.url));

/** With `everything`, the services and the pages also run inside Docker. */
export function compose(everything: boolean, ...args: string[]): void {
  const rest = everything ? 'compose.everything.yaml' : 'compose.host.yaml';
  const files = ['--file', file('compose.yaml'), '--file', file(rest)];
  execFileSync('docker', ['compose', '--env-file', file('.env'), ...files, ...args], {
    stdio: 'inherit',
  });
}
