// Secrets and addresses of this machine. Written once, never committed.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { parseEnv } from 'node:util';

const FILE = new URL('.env', import.meta.url);

/** One random secret for each name. They stay the same between runs. */
const SECRETS = [
  'BAO_ROOT_TOKEN',
  'CALLS_SECRET_ID',
  'CHALLENGE_KEY',
  'RELAY_REDIS_PASSWORD',
  'RELAY_SECRET_ID',
  'REPLICA_REDIS_PASSWORD',
  'ROOMS_REDIS_PASSWORD',
  'ROOMS_SECRET_ID',
  'SENTINEL_REDIS_PASSWORD',
  'TURN_SECRET',
] as const;

export type Settings = Record<(typeof SECRETS)[number], string> & {
  LAN_ADDRESS: string;
  LIMIT_SCALE: string;
  ORIGINS: string;
  TURN_URLS: string;
};

export function readSettings(): Settings {
  const saved = existsSync(FILE) ? parseEnv(readFileSync(FILE, 'utf8')) : {};
  const secrets = Object.fromEntries(
    SECRETS.map((name) => [name, saved[name] ?? randomBytes(24).toString('hex')]),
  );
  const address = lanAddress();
  const settings = {
    ...secrets,
    LAN_ADDRESS: address,
    // The tests open hundreds of rooms from this one address. Where strangers arrive, this is 1.
    LIMIT_SCALE: saved.LIMIT_SCALE ?? '1000',
    ORIGINS: [
      'http://localhost:4830',
      'https://localhost:4843',
      `http://${address}:4830`,
      `https://${address}:4843`,
    ].join(','),
    TURN_URLS: ['udp', 'tcp'].map((how) => `turn:${address}:3478?transport=${how}`).join(','),
  } as Settings;
  const lines = Object.entries(settings).map(([name, value]) => `${name}=${value}`);
  writeFileSync(FILE, `${lines.join('\n')}\n`);
  return settings;
}

/** The address other devices of the same network use, so a phone can be one of the two. */
function lanAddress(): string {
  const addresses = Object.entries(networkInterfaces())
    .filter(([name]) => !/^(vEthernet|docker|br-|veth|utun|tailscale)/i.test(name))
    .flatMap(([, found]) => found ?? [])
    .filter((found) => found.family === 'IPv4' && !found.internal)
    .map((found) => found.address);
  const home = addresses.find((found) => /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(found));
  return home ?? addresses[0] ?? '127.0.0.1';
}
