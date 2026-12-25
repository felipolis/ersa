import { enter, expect, invite, meet, message, test, write } from '../support/two-people.ts';

test('two people meet with the spoken code and talk', async ({ device }) => {
  const { host, guest } = await meet(device);
  // The secret of the invite does not stay in the address bar, nor in the history.
  await expect(guest).toHaveURL(/\/c\/[\w-]+$/);

  await write(host, 'Bom dia!');
  await expect(guest.getByText('Bom dia!')).toBeVisible();
  await expect(host.getByRole('img', { name: 'Vista' })).toBeVisible();

  await write(guest, 'Oi 👋\nduas linhas');
  await expect(host.getByText('Oi 👋 duas linhas')).toBeVisible();
});

test('without a code both see the same pictures', async ({ device }) => {
  const [host, guest] = await Promise.all([device(), device()]);
  const { link } = await invite(host, { withCode: false });
  await enter(guest, link, '');
  const pictures = [host, guest].map((page) =>
    page.getByRole('dialog', { name: 'Confiram as figuras' }).getByRole('listitem'),
  );
  for (const seen of pictures) await expect(seen).toHaveCount(4);
  const [mine, theirs] = await Promise.all(pictures.map((seen) => seen.allInnerTexts()));
  expect(mine).toEqual(theirs);

  await host.getByRole('button', { name: 'São iguais' }).click();
  await guest.getByRole('button', { name: 'São iguais' }).click();
  await write(guest, 'Conferido');
  await expect(host.getByText('Conferido')).toBeVisible();
});

test('different pictures end everything on both sides', async ({ device }) => {
  const [host, guest] = await Promise.all([device(), device()]);
  const { link } = await invite(host, { withCode: false });
  await enter(guest, link, '');
  await host.getByRole('button', { name: 'São diferentes' }).click();
  await expect(host.getByRole('heading', { name: 'Conversa interrompida' })).toBeVisible();
  await expect(message(guest)).toBeHidden();
});

test('three wrong codes destroy the invite', async ({ device }) => {
  const [host, guest] = await Promise.all([device(), device()]);
  const { link, code } = await invite(host);
  const wrong = code === '123456' ? '654321' : '123456';
  await enter(guest, link, wrong);
  await expect(guest.getByRole('alert')).toContainText('Restam 2 tentativas');
  await expect(host.getByText('Restam 2 tentativas')).toBeVisible();

  const field = guest.getByLabel('Código de 6 números');
  await field.fill(wrong);
  await guest.getByRole('button', { name: 'Entrar' }).click();
  await expect(guest.getByRole('alert')).toContainText('Resta 1 tentativa');
  await field.fill(wrong);
  await guest.getByRole('button', { name: 'Entrar' }).click();
  for (const page of [host, guest]) {
    await expect(page.getByRole('heading', { name: 'O convite se destruiu' })).toBeVisible();
  }
});

test('a second try with the right code gets in', async ({ device }) => {
  const [host, guest] = await Promise.all([device(), device()]);
  const { link, code } = await invite(host);
  await enter(guest, link, code === '123456' ? '654321' : '123456');
  await expect(guest.getByRole('alert')).toBeVisible();
  await guest.getByLabel('Código de 6 números').fill(code);
  await guest.getByRole('button', { name: 'Entrar' }).click();
  await expect(message(guest)).toBeVisible();
  await expect(message(host)).toBeVisible();
});

test('a used link lets nobody else in', async ({ device }) => {
  const [host, guest, third] = await Promise.all([device(), device(), device()]);
  const { link, code } = await invite(host);
  await enter(guest, link, code);
  await expect(message(guest)).toBeVisible();
  await enter(third, link, code);
  await expect(third.getByRole('heading', { name: 'Este convite já foi usado' })).toBeVisible();
  await write(guest, 'Continuamos aqui');
  await expect(host.getByText('Continuamos aqui')).toBeVisible();
});

test('a link cut in half is recognised before anything is sent', async ({ device }) => {
  const guest = await device();
  const requests: string[] = [];
  guest.on('request', (request) => requests.push(new URL(request.url()).pathname));
  await guest.goto('/i#abc');
  await expect(guest.getByRole('heading', { name: 'Este link está incompleto' })).toBeVisible();
  expect(requests.filter((path) => path.startsWith('/api'))).toEqual([]);
});
