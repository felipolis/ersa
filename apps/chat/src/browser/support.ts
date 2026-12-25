/** What a conversation cannot do without. */
export function isSupported(): boolean {
  return (
    typeof WebAssembly === 'object' &&
    typeof indexedDB === 'object' &&
    'locks' in navigator &&
    'withResolvers' in Promise &&
    'OffscreenCanvas' in globalThis &&
    isSecureContext
  );
}
