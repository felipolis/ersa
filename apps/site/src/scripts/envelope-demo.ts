// The same idea of the chat, with what every browser has: pad to one size, encrypt, show.
const ENVELOPE_BYTES = 4096;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
/** More than this does not fit in the box anyway. */
const SHOWN_BYTES = 560;

const message = document.querySelector<HTMLTextAreaElement>('#message');
const envelope = document.querySelector<HTMLOutputElement>('#envelope');

const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt']);

async function seal(text: string): Promise<Uint8Array> {
  const plain = new Uint8Array(ENVELOPE_BYTES - NONCE_BYTES - TAG_BYTES);
  new TextEncoder().encodeInto(text, plain);
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, plain);
  return new Uint8Array([...nonce, ...new Uint8Array(sealed)]);
}

async function show(): Promise<void> {
  if (!message || !envelope) return;
  const sealed = await seal(message.value);
  envelope.value = sealed.subarray(0, SHOWN_BYTES).toHex();
}

message?.addEventListener('input', show);
await show();
