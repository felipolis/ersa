import { execFileSync } from 'node:child_process';
import { expect, meet, test, write } from '../support/two-people.ts';

// Needs `pnpm stack:up`: these tests kill containers of this machine and bring them back.
test.describe.configure({ mode: 'serial' });

const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' }).trim();

/** Kills one container while the two people write, and nothing they wrote may be missing. */
const deaths = [
  { name: 'one copy of the relay', find: () => 'ersa-relay-1' },
  { name: 'the other copy of the relay', find: () => 'ersa-relay-2' },
  {
    name: 'the Redis everybody writes to',
    find: () => {
      const nodes = ['ersa-redis-1-1', 'ersa-redis-2-1', 'ersa-redis-3-1'];
      const ask = ['redis-cli', '--user', 'health', '--pass', 'health', 'info', 'replication'];
      const primary = nodes.find((node) => docker('exec', node, ...ask).includes('role:master'));
      return primary ?? 'no primary';
    },
  },
  { name: 'the gateway', find: () => 'ersa-gateway-1' },
];

for (const { name, find } of deaths) {
  test(`the conversation goes on when ${name} dies`, async ({ device }) => {
    const { host, guest } = await meet(device);
    await write(host, 'antes');
    await expect(guest.getByText('antes')).toBeVisible();
    const container = find();
    docker('kill', container);
    try {
      await write(host, 'durante, de um lado');
      await write(guest, 'durante, do outro');
      // The gateway is the only door: with it, the server only comes back when it does.
      if (container === 'ersa-gateway-1') docker('start', container);
      const patience = { timeout: 30_000 };
      await expect(guest.getByText('durante, de um lado')).toBeVisible(patience);
      await expect(host.getByText('durante, do outro')).toBeVisible(patience);
    } finally {
      docker('start', container);
    }
    await write(guest, 'depois');
    await expect(host.getByText('depois')).toBeVisible({ timeout: 30_000 });
    for (const text of ['antes', 'durante, de um lado', 'durante, do outro', 'depois']) {
      await expect(host.getByText(text)).toHaveCount(1);
      await expect(guest.getByText(text)).toHaveCount(1);
    }
  });
}
