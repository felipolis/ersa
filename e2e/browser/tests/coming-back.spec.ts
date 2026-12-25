import { expect, meet, message, test, write } from '../support/two-people.ts';

test('reloading brings everything back', async ({ device }) => {
  const { host, guest } = await meet(device);
  await write(host, 'Antes de recarregar');
  await expect(guest.getByText('Antes de recarregar')).toBeVisible();
  await guest.reload();
  await expect(guest.getByText('Antes de recarregar')).toBeVisible();
  await write(guest, 'Voltei');
  await expect(host.getByText('Voltei')).toBeVisible();
});

test('what is written while the other is away arrives when they come back', async ({ device }) => {
  const { host, guest } = await meet(device);
  const address = guest.url();
  await guest.goto('about:blank');
  await expect(host.getByText('saiu, mas pode voltar')).toBeVisible();
  for (const text of ['um', 'dois', 'três']) await write(host, text);
  await expect(host.getByRole('img', { name: 'Enviada' })).toBeVisible();
  await guest.goto(address);
  for (const text of ['um', 'dois', 'três']) {
    await expect(guest.getByText(text, { exact: true })).toBeVisible();
  }
  await expect(host.getByRole('img', { name: 'Vista' })).toBeVisible();
});

test('what is written without network leaves when it returns', async ({ device }) => {
  const { host, guest } = await meet(device);
  await guest.context().setOffline(true);
  await write(guest, 'Escrita sem internet');
  await guest.context().setOffline(false);
  await expect(host.getByText('Escrita sem internet')).toBeVisible();
});

test('the conversation is in one tab at a time', async ({ device }) => {
  const { host, guest } = await meet(device);
  const second = await guest.context().newPage();
  await second.goto(guest.url());
  await expect(
    second.getByRole('heading', { name: 'A conversa está aberta em outra aba' }),
  ).toBeVisible();
  await second.getByRole('button', { name: 'Usar aqui' }).click();
  await expect(message(second)).toBeVisible();
  await expect(message(guest)).toBeHidden();
  await write(second, 'Da outra aba');
  await expect(host.getByText('Da outra aba')).toBeVisible();
});

test('the beginning lists the conversation that was left open', async ({ device }) => {
  const { host, guest } = await meet(device);
  await write(host, 'Fica aqui');
  await expect(guest.getByText('Fica aqui')).toBeVisible();
  await guest.goto('/');
  await guest.getByRole('button', { name: /Começou às/ }).click();
  await expect(guest.getByText('Fica aqui')).toBeVisible();
});

test('ending erases both devices', async ({ device }) => {
  const { host, guest } = await meet(device);
  await write(host, 'Some já');
  await expect(guest.getByText('Some já')).toBeVisible();
  await host.getByRole('button', { name: 'Proteção da conversa' }).click();
  await host.getByRole('button', { name: 'Encerrar conversa' }).click();
  await host.getByRole('button', { name: 'Encerrar e apagar' }).click();

  await expect(host.getByRole('heading', { name: 'Evaporou' })).toBeVisible();
  await expect(guest.getByRole('heading', { name: 'A outra pessoa encerrou' })).toBeVisible();
  for (const page of [host, guest]) {
    const left = await page.evaluate(async () => {
      const opening = indexedDB.open('ersa');
      const database = await new Promise<IDBDatabase>((resolve) => {
        opening.onsuccess = () => resolve(opening.result);
      });
      const counts = [...database.objectStoreNames].map((name) => {
        const counting = database.transaction(name).objectStore(name).count();
        return new Promise<number>((resolve) => {
          counting.onsuccess = () => resolve(counting.result);
        });
      });
      return (await Promise.all(counts)).reduce((sum, count) => sum + count, 0);
    });
    expect(left).toBe(0);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Esta conversa já evaporou' })).toBeVisible();
  }
});
