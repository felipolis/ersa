import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { buffer as readAll } from 'node:stream/consumers';
import type { Download, Page } from '@playwright/test';
import { expect, meet, message, test, write } from '../support/two-people.ts';

const attach = (page: Page, ...files: { name: string; mimeType: string; buffer: Buffer }[]) =>
  page.locator('input[type=file]').setInputFiles(files);

/** The browser may be on another machine, so the file comes as a stream and not as a path. */
async function contentOf(download: Download): Promise<Buffer> {
  return readAll(await download.createReadStream());
}

test('typing, reacting and leaving a mark', async ({ device }) => {
  const { host, guest } = await meet(device);
  await message(host).pressSequentially('Escrev');
  await expect(guest.getByRole('status')).toHaveText('escrevendo…');

  await write(host, 'Reaja a isto');
  const bubble = guest.getByRole('listitem').filter({ hasText: 'Reaja a isto' });
  await bubble.hover();
  await bubble.getByRole('button', { name: 'Reagir' }).click();
  await guest.getByRole('button', { name: '👍' }).click();
  const mine = host.getByRole('listitem').filter({ hasText: 'Reaja a isto' });
  await expect(mine.getByText('👍')).toBeVisible();

  await bubble.getByRole('button', { name: 'Reagir' }).click();
  await guest.getByRole('button', { name: '👍' }).click();
  await expect(mine.getByText('👍')).toBeHidden();
});

test('many messages at once arrive once each and in order', async ({ device }) => {
  const { host, guest } = await meet(device);
  // More than one change of keys, in both directions at the same time.
  const count = 70;
  const send = async (page: Page, name: string) => {
    for (let i = 0; i < count; i++) {
      await message(page).fill(`${name} ${i}`);
      await message(page).press('Enter');
    }
  };
  await Promise.all([send(host, 'A'), send(guest, 'B')]);
  for (const [page, name] of [
    [guest, 'A'],
    [host, 'B'],
  ] as const) {
    const texts = page.getByRole('paragraph').filter({ hasText: new RegExp(`^${name} \\d+$`) });
    await expect(texts).toHaveText(Array.from({ length: count }, (_, i) => `${name} ${i}`));
  }
});

test('markup is only text, and an address becomes a safe link', async ({ device }) => {
  const { host, guest } = await meet(device);
  await write(host, '<img src=x onerror=alert(1)> veja https://exemplo.org/a?b=1.');
  const link = guest.getByRole('link', { name: 'https://exemplo.org/a?b=1' });
  await expect(link).toHaveAttribute('href', 'https://exemplo.org/a?b=1');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(guest.getByText('<img src=x onerror=alert(1)>')).toBeVisible();
});

test('a document arrives byte by byte', async ({ device }) => {
  const { host, guest } = await meet(device);
  const buffer = randomBytes(1_500_000);
  await attach(host, { name: 'relatório.pdf', mimeType: 'application/pdf', buffer });
  await guest.getByRole('button', { name: 'Baixar' }).click();
  const [download] = await Promise.all([
    guest.waitForEvent('download'),
    guest.getByRole('button', { name: 'Salvar' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('relatório.pdf');
  expect(buffer.equals(await contentOf(download))).toBe(true);
  await expect(host.getByText('Entregue')).toBeVisible();
});

test('a photo arrives without the place where it was taken', async ({ device }) => {
  const { host, guest } = await meet(device);
  const photo = await readFile(new URL('../support/photo-with-place.jpg', import.meta.url));
  expect(photo.includes('Exif')).toBe(true);
  await attach(host, { name: 'praia.jpg', mimeType: 'image/jpeg', buffer: photo });
  const shown = guest.getByRole('button', { name: 'Ver foto' });
  await expect(shown).toBeVisible();
  await shown.click();
  const [download] = await Promise.all([
    guest.waitForEvent('download'),
    guest.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click(),
  ]);
  const arrived = await contentOf(download);
  expect(arrived.length).toBeGreaterThan(1000);
  expect(arrived.includes('Exif')).toBe(false);
});

test('a file can be cancelled, and what does not fit is refused', async ({ device }) => {
  const { host, guest } = await meet(device);
  await attach(host, { name: 'vazio.txt', mimeType: 'text/plain', buffer: Buffer.alloc(0) });
  await expect(host.getByRole('alert')).toHaveText('Este arquivo está vazio.');
  await attach(host, { name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('oi') });
  await expect(guest.getByRole('button', { name: 'Baixar' })).toBeVisible();
  await host.getByRole('button', { name: 'Cancelar' }).click();
  await expect(guest.getByText('Cancelado')).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Baixar' })).toBeHidden();
});
