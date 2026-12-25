import { Fragment } from 'react';

/** Invisible characters that turn the text around would make an address look like another. */
const LINK = /(https?:\/\/[^\s<>"\p{Bidi_Control}]*[^\s<>"\p{Bidi_Control}.,;:!?)\]}'])/gu;

export const splitLinks = (text: string) => text.split(LINK);

const ONLY_EMOJI = /^(?:\p{RGI_Emoji}\s*){1,3}$/v;

export const isOnlyEmoji = (text: string) => ONLY_EMOJI.test(text);

/** Text as it was written; only complete addresses become links, always showing where they go. */
export function RichText({ text }: { text: string }) {
  return splitLinks(text).map((part, i) => {
    const key = `${i}-${part.length}`;
    if (i % 2 === 0) return <Fragment key={key}>{part}</Fragment>;
    return (
      <a
        key={key}
        dir="ltr"
        href={part}
        target="_blank"
        rel="noopener noreferrer"
        className="[unicode-bidi:isolate] underline decoration-2 underline-offset-2"
      >
        {part}
      </a>
    );
  });
}
