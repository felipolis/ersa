// Two separate browsers' worth of storage, and the steps that every conversation starts with.
import { type BrowserContext, test as base, expect, type Page } from '@playwright/test';

export interface Pair {
  host: Page;
  guest: Page;
}

interface Fixtures {
  /** A page of a device that shares nothing with the others. Fails the test on any page error. */
  device: () => Promise<Page>;
}

export const test = base.extend<Fixtures>({
  device: async ({ browser, contextOptions }, use) => {
    const contexts: BrowserContext[] = [];
    const problems: string[] = [];
    await use(async () => {
      const context = await browser.newContext(contextOptions);
      contexts.push(context);
      // The clipboard belongs to the whole computer, and the tests run side by side.
      await context.addInitScript(() => {
        if (navigator.clipboard)
          navigator.clipboard.writeText = async (text) => {
            document.documentElement.dataset.copied = text;
          };
      });
      const page = await context.newPage();
      page.on('pageerror', (error) => problems.push(String(error)));
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(message.text());
      });
      return page;
    });
    await Promise.all(contexts.map((context) => context.close()));
    expect(problems).toEqual([]);
  },
});

export { expect };

/** Starts a conversation and gives what the other person needs to enter. */
export async function invite(host: Page, { withCode = true } = {}) {
  await host.goto('/');
  if (!withCode) await host.getByRole('switch', { name: 'Proteger com código falado' }).click();
  await host.getByRole('button', { name: 'Começar conversa' }).click();
  await host.getByRole('button', { name: 'Copiar link' }).click();
  const link = await host.locator('html').getAttribute('data-copied');
  const digits = host.getByRole('img', { name: /^(\d ){5}\d$/ });
  const code = withCode
    ? ((await digits.getAttribute('aria-label')) ?? '').replaceAll(' ', '')
    : '';
  return { link: link ?? '', code };
}

export async function enter(guest: Page, link: string, code: string) {
  await guest.goto(link);
  if (code) await guest.getByLabel('Código de 6 números').fill(code);
  await guest.getByRole('button', { name: 'Entrar' }).click();
}

export const message = (page: Page) => page.getByRole('textbox', { name: 'Escreva uma mensagem' });

export async function write(page: Page, text: string) {
  await message(page).fill(text);
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
}

export async function meet(device: () => Promise<Page>): Promise<Pair> {
  const [host, guest] = await Promise.all([device(), device()]);
  const { link, code } = await invite(host);
  await enter(guest, link, code);
  await expect(message(host)).toBeVisible();
  await expect(message(guest)).toBeVisible();
  return { host, guest };
}
