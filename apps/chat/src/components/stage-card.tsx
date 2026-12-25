import type { ReactNode } from 'react';
import { Picture, type PictureName } from './picture.tsx';

interface Props {
  picture: PictureName;
  title: string;
  text: string;
  children?: ReactNode;
}

/** One thing to say, with the drop peeking over the edge of the card. */
export function StageCard({ picture, title, text, children }: Props) {
  return (
    <section className="card mx-auto mt-28 flex w-full max-w-lg flex-col items-center gap-4 px-6 pb-8 text-center sm:mt-36 sm:px-10">
      <Picture name={picture} className="-mt-28 h-52 animate-pop sm:-mt-36 sm:h-64" />
      <h1 className="text-4xl sm:text-5xl">{title}</h1>
      <p className="text-lg leading-relaxed text-pretty text-muted">{text}</p>
      {children}
    </section>
  );
}
