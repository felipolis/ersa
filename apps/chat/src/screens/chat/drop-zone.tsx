import { type DragEvent, type ReactNode, useRef, useState } from 'react';
import { Picture } from '../../components/picture.tsx';
import { useLanguage } from '../../language/use-language.ts';

interface Props {
  className: string;
  onFiles: (files: FileList) => void;
  children: ReactNode;
}

const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files');

export function DropZone({ className, onFiles, children }: Props) {
  const { chat } = useLanguage();
  // Every child crossed on the way announces an entry and an exit.
  const depth = useRef(0);
  const [over, setOver] = useState(false);

  const move = (change: number) => (event: DragEvent) => {
    if (!hasFiles(event)) return;
    depth.current += change;
    setOver(depth.current > 0);
  };

  return (
    <main
      className={className}
      onDragEnter={move(1)}
      onDragLeave={move(-1)}
      onDragOver={(event) => {
        if (hasFiles(event)) event.preventDefault();
      }}
      onDrop={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        depth.current = 0;
        setOver(false);
        onFiles(event.dataTransfer.files);
      }}
    >
      {children}
      {over && (
        <div className="pointer-events-none fixed inset-3 z-20 flex animate-rise flex-col items-center justify-center gap-4 rounded-card border-4 border-dashed border-dew-edge bg-sky">
          <Picture name="parcel" className="h-60" />
          <p className="font-display text-3xl font-black">{chat.drop}</p>
        </div>
      )}
    </main>
  );
}
