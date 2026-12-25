import { Picture } from '../components/picture.tsx';
import { Stage } from '../components/stage.tsx';
import { useLanguage } from '../language/use-language.ts';

export function Opening() {
  const { invite } = useLanguage();
  return (
    <Stage>
      <div role="status" className="flex flex-col items-center gap-4 text-center">
        <Picture name="hello" className="size-44 animate-float" />
        <p className="font-display text-xl font-extrabold">{invite.preparing}</p>
      </div>
    </Stage>
  );
}
