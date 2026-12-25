// Runs one of the services outside Docker, over the infrastructure that is inside it.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readSettings } from './settings.ts';

const settings = readSettings();
const redis = (user: string, password: string) =>
  `redis://${user}:${password}@127.0.0.1:4837/?protocol=resp3`;

// Only this machine reaches them: the gateway, which is in Docker, comes through it.
const SERVICES: Record<string, Record<string, string>> = {
  rooms: {
    LISTEN: '127.0.0.1:4832',
    BAO_SECRET_ID: settings.ROOMS_SECRET_ID,
    REDIS_URL: redis('rooms', settings.ROOMS_REDIS_PASSWORD),
    LIMIT_SCALE: settings.LIMIT_SCALE,
  },
  relay: {
    LISTEN: '127.0.0.1:4833',
    BAO_SECRET_ID: settings.RELAY_SECRET_ID,
    REDIS_URL: redis('relay', settings.RELAY_REDIS_PASSWORD),
    ORIGINS: settings.ORIGINS,
  },
  calls: {
    LISTEN: '127.0.0.1:4834',
    BAO_SECRET_ID: settings.CALLS_SECRET_ID,
    TURN_URLS: settings.TURN_URLS,
  },
};

const service = process.argv[2] ?? '';
const own = SERVICES[service];
if (!own) throw new Error(`Choose one of: ${Object.keys(SERVICES).join(', ')}`);

const running = spawn('cargo', ['run', '--quiet', '--package', service], {
  cwd: fileURLToPath(new URL('../..', import.meta.url)),
  stdio: 'inherit',
  env: {
    ...process.env,
    ...own,
    BAO_ADDR: 'http://127.0.0.1:4838',
    BAO_ROLE_ID: service,
    OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:4836',
  },
});
running.on('exit', (code) => process.exit(code ?? 1));
