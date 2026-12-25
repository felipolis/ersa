import { useMemo } from 'react';
import { encode } from 'uqr';

/** Always dark over white: many cameras do not read the opposite. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const { size, path } = useMemo(() => {
    const { data, size } = encode(text, { ecc: 'M', border: 0 });
    const squares = data.flatMap((row, y) =>
      row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : [])),
    );
    return { size, path: squares.join('') };
  }, [text]);
  return (
    <div className="rounded-candy bg-white p-3.5">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} className="block w-full">
        <path d={path} fill="#0c1a33" shapeRendering="crispEdges" />
      </svg>
    </div>
  );
}
