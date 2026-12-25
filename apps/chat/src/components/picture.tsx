import asleep from '@ersa/design/images/asleep.webp';
import burned from '@ersa/design/images/burned.webp';
import calling from '@ersa/design/images/calling.webp';
import goodbye from '@ersa/design/images/goodbye.webp';
import guard from '@ersa/design/images/guard.webp';
import hello from '@ersa/design/images/hello.webp';
import lost from '@ersa/design/images/lost.webp';
import pair from '@ersa/design/images/pair.webp';
import parcel from '@ersa/design/images/parcel.webp';
import shield from '@ersa/design/images/shield.webp';
import waiting from '@ersa/design/images/waiting.webp';
import whisper from '@ersa/design/images/whisper.webp';

const PICTURES = {
  asleep,
  burned,
  calling,
  goodbye,
  guard,
  hello,
  lost,
  pair,
  parcel,
  shield,
  waiting,
  whisper,
};

export type PictureName = keyof typeof PICTURES;

/** The drop, in one of its poses. Always beside words that say the same. */
export function Picture({ name, className = '' }: { name: PictureName; className?: string }) {
  return (
    <img
      src={PICTURES[name]}
      alt=""
      draggable={false}
      className={`object-contain select-none ${className}`}
    />
  );
}
