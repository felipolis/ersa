// Starts what Ersa runs on. Every step may run again over what is already there.
//
//   node infra/local/up.ts                Redis, OpenBao, coturn, the gateway and the panels
//   node infra/local/up.ts --everything   and also the services and the pages, all in Docker
import { execSync } from 'node:child_process';
import { prepareCertificates } from './bao/certificates.ts';
import { Bao } from './bao/client.ts';
import { prepareServices } from './bao/services.ts';
import { compose } from './compose.ts';
import { writeRedisUsers } from './redis/users.ts';
import { readSettings } from './settings.ts';

const everything = process.argv.includes('--everything');

const settings = readSettings();
writeRedisUsers(settings);

compose(everything, 'up', '--detach', '--wait', 'bao');
const bao = new Bao(settings.BAO_ROOT_TOKEN);
await bao.ready();
await prepareServices(bao, settings);
await prepareCertificates(bao, settings.LAN_ADDRESS);

if (everything) {
  execSync('pnpm exec turbo run build --filter=@ersa/chat --filter=@ersa/site', {
    stdio: 'inherit',
  });
  compose(everything, 'build', 'rooms');
}
compose(everything, 'up', '--detach', '--wait', '--remove-orphans');

console.log(`${everything ? '' : '\n  A conversa e a apresentação respondem enquanto `pnpm dev` estiver ligado.\n'}
  Conversa          http://localhost:4830
  Com TLS           https://localhost:4843
  No celular        https://${settings.LAN_ADDRESS}:4843
  Apresentação      http://localhost:4831
  Painéis           http://localhost:4835
`);
