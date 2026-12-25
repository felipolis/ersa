// Who may do what in Redis. Each service only reaches the keys it works with.
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Settings } from '../settings.ts';

const FOLDER = new URL('../generated/redis/', import.meta.url);

const CONNECT = '+hello +ping +client|setinfo +client|setname +client|id';
const SCRIPTS = '+eval +evalsha +script|load +multi +exec';

export function writeRedisUsers(settings: Settings): void {
  mkdirSync(FOLDER, { recursive: true });
  write('users.acl', [
    'user default off',
    // For health checks: learns whether a node answers and what it is, and nothing else.
    'user health on >health resetchannels -@all +ping +info',
    `user replica on >${settings.REPLICA_REDIS_PASSWORD} resetchannels -@all +psync +replconf +ping`,
    `user sentinel on >${settings.SENTINEL_REDIS_PASSWORD} allchannels -@all +multi +exec +slaveof +ping +subscribe +psubscribe +publish +info +role +config|rewrite +client|setname +client|kill +script|kill`,
    [
      `user rooms on >${settings.ROOMS_REDIS_PASSWORD} resetchannels &bus:*`,
      '~room:* ~share:* ~limit:* ~salt %W~inbox:*',
      `-@all ${CONNECT} ${SCRIPTS}`,
      '+exists +expire +get +hdel +hget +hmget +hset +incr +pexpireat +publish +set +unlink +wait',
    ].join(' '),
    [
      // The relay renews and ends the server's halves of the keys, but cannot read them.
      `user relay on >${settings.RELAY_REDIS_PASSWORD} resetchannels &bus:*`,
      '~room:* %W~share:* ~inbox:* ~present:* ~pass:*',
      `-@all ${CONNECT} ${SCRIPTS}`,
      '+del +exists +get +hdel +hexists +hgetall +hkeys +hlen +hmget +hsetex +pexpireat +publish',
      '+set +subscribe +unlink +unsubscribe',
    ].join(' '),
  ]);
  write('replication.conf', [`masterauth ${settings.REPLICA_REDIS_PASSWORD}`]);
  write('sentinel.conf', [`sentinel auth-pass ersa ${settings.SENTINEL_REDIS_PASSWORD}`]);
}

function write(name: string, lines: string[]): void {
  writeFileSync(new URL(name, FOLDER), `${lines.join('\n')}\n`);
}
