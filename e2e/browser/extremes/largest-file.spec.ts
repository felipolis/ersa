import { createHash, randomFillSync } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { expect, meet, test } from '../support/two-people.ts';

const LIMIT = 100 * 1024 * 1024;

const fingerprint = async (from: NodeJS.ReadableStream) => {
  const hash = createHash('sha256');
  await pipeline(from, hash);
  return hash.digest('hex');
};

test('the largest file arrives whole, and one byte more does not leave', async ({
  device,
}, info) => {
  const { host, guest } = await meet(device);
  const [whole, over] = [info.outputPath('filme.mkv'), info.outputPath('demais.mkv')];
  await writeFile(whole, randomFillSync(Buffer.alloc(LIMIT)));
  await writeFile(over, Buffer.alloc(LIMIT + 1));

  await host.locator('input[type=file]').setInputFiles(over);
  await expect(host.getByRole('alert')).toContainText('100 MB');

  await host.locator('input[type=file]').setInputFiles(whole);
  const started = Date.now();
  await guest.getByRole('button', { name: 'Baixar' }).click({ timeout: 40_000 });
  const save = guest.getByRole('button', { name: 'Salvar' });
  await expect(save).toBeVisible({ timeout: 60_000 });
  info.annotations.push({ type: 'took', description: `${Date.now() - started} ms` });
  console.log(`100 MB in ${Date.now() - started} ms`);
  const [download] = await Promise.all([guest.waitForEvent('download'), save.click()]);
  const arrived = await fingerprint(await download.createReadStream());
  expect(arrived).toBe(await fingerprint(createReadStream(whole)));
});
