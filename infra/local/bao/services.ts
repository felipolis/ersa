// What each service may ask of OpenBao, and the secrets it finds there.
import type { Settings } from '../settings.ts';
import type { Bao } from './client.ts';

const PUBLIC_KEYS = 'path "transit/keys/passes" { capabilities = ["read"] }';

/** Only `rooms` may sign a pass; the others can check one. */
const POLICIES = {
  rooms: `
    path "transit/sign/passes" { capabilities = ["update"] }
    path "secret/data/rooms" { capabilities = ["read"] }`,
  relay: PUBLIC_KEYS,
  calls: `
    ${PUBLIC_KEYS}
    path "secret/data/calls" { capabilities = ["read"] }`,
};

export async function prepareServices(bao: Bao, settings: Settings): Promise<void> {
  await bao.enable('mounts', 'transit');
  await bao.enable('auth', 'approle');
  await bao.write('transit/keys/passes', { type: 'ed25519' });
  await bao.write('secret/data/rooms', { data: { challenge_key: settings.CHALLENGE_KEY } });
  await bao.write('secret/data/calls', { data: { turn_secret: settings.TURN_SECRET } });

  const secretIds = {
    rooms: settings.ROOMS_SECRET_ID,
    relay: settings.RELAY_SECRET_ID,
    calls: settings.CALLS_SECRET_ID,
  };
  for (const service of ['rooms', 'relay', 'calls'] as const) {
    await bao.write(`sys/policies/acl/${service}`, { policy: POLICIES[service] });
    const role = `auth/approle/role/${service}`;
    await bao.write(role, { token_policies: [service], token_ttl: '1h', token_max_ttl: '24h' });
    await bao.write(`${role}/role-id`, { role_id: service });
    await bao
      .write(`${role}/custom-secret-id`, { secret_id: secretIds[service] })
      // Already registered by an earlier run.
      .catch((error: Error) => {
        if (!error.message.includes('already registered')) throw error;
      });
  }
}
