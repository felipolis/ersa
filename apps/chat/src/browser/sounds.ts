// Every sound is a drop of water, made on the spot.
import { preferences } from './preferences.ts';

let output: AudioContext | undefined;

function drop(afterSeconds: number, pitch: number, volume: number): void {
  output ??= new AudioContext();
  // Until the person touches the page the browser keeps it quiet.
  void output.resume();
  const at = output.currentTime + afterSeconds;
  const tone = output.createOscillator();
  const level = output.createGain();
  tone.frequency.setValueAtTime(pitch, at);
  tone.frequency.exponentialRampToValueAtTime(pitch * 2.4, at + 0.09);
  level.gain.setValueAtTime(0.0001, at);
  level.gain.exponentialRampToValueAtTime(volume, at + 0.012);
  level.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
  tone.connect(level).connect(output.destination);
  tone.start(at);
  tone.stop(at + 0.25);
}

export function playArrival(): void {
  if (preferences().sounds) drop(0, 420, 0.18);
}

/** Rings until the returned function is called. */
export function startRinging(): () => void {
  const ring = () => {
    if (!preferences().sounds) return;
    drop(0, 520, 0.22);
    drop(0.18, 660, 0.22);
    drop(0.36, 820, 0.22);
  };
  ring();
  const timer = setInterval(ring, 2200);
  return () => clearInterval(timer);
}
