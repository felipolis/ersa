import type { Page } from '@playwright/test';
import { expect, meet, test } from '../support/two-people.ts';

/** The picture of the other person comes first, and ours is drawn over it. */
const picture = (page: Page) =>
  page.getByRole('region', { name: 'Ligação de vídeo' }).locator('video').first();

/** How many frames of the other person were really drawn so far. */
const drawn = (page: Page) =>
  picture(page).evaluate(
    (video: HTMLVideoElement) =>
      new Promise<number>((resolve) => {
        video.requestVideoFrameCallback((_, { presentedFrames }) => resolve(presentedFrames));
      }),
  );

test('a video call goes through the relay, encrypted, and leaves its mark', async ({ device }) => {
  const { host, guest } = await meet(device);
  await host.getByRole('button', { name: 'Ligar por vídeo' }).click();
  await expect(guest.getByRole('alertdialog', { name: 'Ligação de vídeo' })).toBeVisible();
  await guest.getByRole('button', { name: 'Atender' }).click();

  for (const page of [host, guest]) {
    await expect.poll(() => drawn(page), { timeout: 20_000 }).toBeGreaterThan(20);
  }

  await guest.getByRole('button', { name: 'Desligar câmera' }).click();
  await expect(picture(host)).toBeHidden();
  await guest.getByRole('button', { name: 'Desligar microfone' }).click();
  await expect(host.getByText('A outra pessoa está sem microfone')).toBeVisible();

  // The conversation goes on beside the call.
  await host.getByRole('button', { name: 'Voltar para a conversa' }).click();
  await expect(host.getByRole('textbox', { name: 'Escreva uma mensagem' })).toBeVisible();
  await host.getByRole('button', { name: 'Desligar' }).click();
  for (const page of [host, guest]) {
    await expect(
      page.getByRole('listitem').filter({ hasText: /Ligação de vídeo\d:\d\d/ }),
    ).toBeVisible();
  }
});

test('a voice call can be refused', async ({ device }) => {
  const { host, guest } = await meet(device);
  await guest.getByRole('button', { name: 'Ligar por voz' }).click();
  await expect(guest.getByRole('status').filter({ hasText: 'Chamando…' })).toBeVisible();
  await host.getByRole('button', { name: 'Recusar' }).click();
  for (const page of [host, guest]) {
    await expect(page.getByRole('listitem').filter({ hasText: 'Recusada' })).toBeVisible();
  }
});
