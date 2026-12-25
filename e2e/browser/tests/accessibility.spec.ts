import { expectReadable } from '../support/readable.ts';
import { expect, invite, meet, test, write } from '../support/two-people.ts';

for (const theme of ['light', 'dark'] as const) {
  test.describe(theme, () => {
    test.use({ colorScheme: theme });

    test('every screen can be read and used by everybody', async ({ device }) => {
      const page = await device();
      await page.goto('/');
      await expectReadable(page);
      await invite(page);
      await expectReadable(page);

      const { host, guest } = await meet(device);
      await expectReadable(host);
      await write(host, 'Oi');
      await expect(guest.getByText('Oi')).toBeVisible();
      await write(guest, 'Olá');
      await expect(host.getByText('Olá')).toBeVisible();
      await expectReadable(host);
      await host.getByRole('button', { name: 'Proteção da conversa' }).click();
      await expectReadable(host);
      await host.getByRole('button', { name: 'Encerrar conversa' }).click();
      await expectReadable(host);
    });
  });
}
