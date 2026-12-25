import { Dialog } from '../../components/dialog.tsx';
import { Picture } from '../../components/picture.tsx';
import { useLanguage } from '../../language/use-language.ts';

export function EndDialog({ onEnd, onClose }: { onEnd: () => void; onClose: () => void }) {
  const { end } = useLanguage();
  return (
    <Dialog title={end.title} onClose={onClose}>
      <Picture name="goodbye" className="mx-auto h-44" />
      <p className="text-lg leading-relaxed">{end.text}</p>
      <div className="flex flex-col gap-3.5 sm:flex-row-reverse">
        <button type="button" onClick={onEnd} className="candy candy-coral flex-1">
          {end.confirm}
        </button>
        <button type="button" onClick={onClose} className="candy candy-quiet flex-1">
          {end.keep}
        </button>
      </div>
    </Dialog>
  );
}
