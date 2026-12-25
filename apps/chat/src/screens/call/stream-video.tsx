import { useEffect, useRef } from 'react';

interface Props {
  stream: MediaStream | undefined;
  muted?: boolean;
  className: string;
}

export function StreamVideo({ stream, muted = false, className }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (video.current) video.current.srcObject = stream ?? null;
  }, [stream]);
  return <video ref={video} autoPlay playsInline muted={muted} className={className} />;
}
