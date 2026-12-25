import { expect, test } from '@playwright/test';
import { expectReadable } from '../support/readable.ts';

const site = process.env.ERSA_SITE_URL ?? 'http://localhost:4831';

for (const { path, start, language } of [
  { path: '/', start: 'Começar conversa', language: 'pt-BR' },
  { path: '/en/', start: 'Start a conversation', language: 'en' },
]) {
  test(`the page in ${language} can be read and leads to the chat`, async ({ page }) => {
    await page.goto(site + path);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await expectReadable(page);
    await page.getByRole('link', { name: start }).first().click();
    await expect(page).toHaveTitle('Ersa');
    expect(page.url()).not.toContain(site);
  });
}

test('the envelope changes with every letter and never with the size', async ({ page }) => {
  await page.goto(site);
  const envelope = page.getByRole('status');
  await expect(envelope).toHaveText(/^[0-9a-f]+$/);
  const first = await envelope.innerText();
  await page.getByRole('textbox').fill('Oi');
  await expect(envelope).not.toHaveText(first);
  expect(await envelope.innerText()).toHaveLength(first.length);
});

test('a wrong address shows the way back', async ({ page }) => {
  await page.goto(`${site}/nothing-here`);
  await expectReadable(page);
  await page.getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Conversas que somem como orvalho',
  );
});
