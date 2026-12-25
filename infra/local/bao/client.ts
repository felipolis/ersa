import { setTimeout as wait } from 'node:timers/promises';

const ADDRESS = 'http://127.0.0.1:4838/v1/';

export class Bao {
  readonly #token: string;

  constructor(token: string) {
    this.#token = token;
  }

  async read<T>(path: string): Promise<T> {
    return (await this.#call('GET', path)) as T;
  }

  async write<T>(path: string, body: object): Promise<T> {
    return (await this.#call('POST', path, body)) as T;
  }

  /** Turns on an engine or a way to log in, unless it is already on. */
  async enable(kind: 'auth' | 'mounts', name: string): Promise<void> {
    const on = await this.read<{ data: Record<string, unknown> }>(`sys/${kind}`);
    if (!(`${name}/` in on.data)) await this.write(`sys/${kind}/${name}`, { type: name });
  }

  async #call(method: string, path: string, body?: object): Promise<unknown> {
    const response = await fetch(new URL(path, ADDRESS), {
      method,
      headers: { 'X-Vault-Token': this.#token },
      body: body && JSON.stringify(body),
    });
    if (!response.ok) {
      throw new Error(`OpenBao: ${method} ${path} → ${response.status} ${await response.text()}`);
    }
    return response.status === 204 ? undefined : response.json();
  }

  async ready(): Promise<void> {
    for (let attempt = 0; attempt < 60; attempt++) {
      const healthy = await fetch(new URL('sys/health', ADDRESS)).catch(() => undefined);
      if (healthy?.ok) return;
      await wait(500);
    }
    throw new Error('OpenBao did not start');
  }
}
