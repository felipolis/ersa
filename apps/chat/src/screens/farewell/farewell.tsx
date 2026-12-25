import type { ReactNode } from 'react';
import type { PictureName } from '../../components/picture.tsx';
import { Stage } from '../../components/stage.tsx';
import { StageCard } from '../../components/stage-card.tsx';

interface Props {
  picture: PictureName;
  title: string;
  text: string;
  children?: ReactNode;
}

/** The end of the road, whatever the reason: what happened and what to do now. */
export function Farewell({ picture, title, text, children }: Props) {
  return (
    <Stage>
      <StageCard picture={picture} title={title} text={text}>
        <div className="mt-2 flex w-full flex-col justify-center gap-4 sm:flex-row">{children}</div>
      </StageCard>
    </Stage>
  );
}
