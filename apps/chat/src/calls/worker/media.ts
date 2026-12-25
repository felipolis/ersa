// Encrypts each frame of voice and video before WebRTC sends it, and opens what arrives. The
// keys come straight from the vault's worker: the page never sees them.
import init, { MediaCipher, type MediaKeys } from '@ersa/vault';
import vaultUrl from '@ersa/vault/wasm?url';
import type { Side } from '../side.ts';

type Frame = RTCEncodedAudioFrame | RTCEncodedVideoFrame;

/** A picture that does not open needs a complete one, but asking on every frame would flood. */
const ASK_AGAIN_MS = 1000;

const loaded = init({ module_or_path: fetch(vaultUrl) });
const { promise: cipher, resolve: haveCipher } = Promise.withResolvers<MediaCipher>();

self.onmessage = ({ data: port }: MessageEvent<MessagePort>) => {
  port.onmessage = async ({ data: keys }: MessageEvent<MediaKeys>) => {
    port.close();
    await loaded;
    const opened = MediaCipher.open(keys);
    if (opened) haveCipher(opened);
  };
};

function change(cipher: MediaCipher, { direction, media }: Side, frame: Frame) {
  const bytes = new Uint8Array(frame.data);
  if (direction === 'receive') {
    return media === 'audio' ? cipher.openAudio(bytes) : cipher.openVideo(bytes);
  }
  if (media === 'audio') return cipher.sealAudio(bytes);
  return cipher.sealVideo(bytes, 'type' in frame && frame.type === 'key');
}

self.onrtctransform = ({ transformer }: RTCTransformEvent) => {
  const side = transformer.options as Side;
  let askedAt = 0;
  const frames = new TransformStream<Frame, Frame>({
    async transform(frame, output) {
      const changed = change(await cipher, side, frame);
      if (changed) {
        frame.data = changed.slice().buffer;
        output.enqueue(frame);
      } else if (side.media === 'video' && side.direction === 'receive') {
        if (Date.now() < askedAt + ASK_AGAIN_MS) return;
        askedAt = Date.now();
        // It fails when there is nobody to ask yet, and then the next frame asks again.
        transformer.sendKeyFrameRequest().catch(() => {});
      }
      // A frame that does not open is never passed on, and neither is one we could not seal.
    },
  });
  void transformer.readable.pipeThrough(frames).pipeTo(transformer.writable);
};
