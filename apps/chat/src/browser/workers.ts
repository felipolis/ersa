// The page's policy only lets code in through here, and only code that came with the page.
interface TrustedTypes {
  createPolicy(
    name: string,
    rules: { createScriptURL(url: string): string },
  ): {
    createScriptURL(url: string): string;
  };
}

function ours(url: string): string {
  const { origin, href } = new URL(url, location.href);
  if (origin !== location.origin) throw new Error(`Refused to run ${url}`);
  return href;
}

const { trustedTypes } = globalThis as { trustedTypes?: TrustedTypes };
const policy = trustedTypes?.createPolicy('ersa', { createScriptURL: ours });

export function startWorker(url: string): Worker {
  return new Worker(policy ? policy.createScriptURL(url) : ours(url), { type: 'module' });
}
