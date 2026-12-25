const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

export function clock(atMs: number, locale: string): string {
  return new Date(atMs).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
}

/** "21 h", "35 min": how long something still lasts, rounded up. */
export function timeLeft(ms: number): string {
  if (ms > 2 * HOUR_MS) return `${Math.ceil(ms / HOUR_MS)} h`;
  return `${Math.max(1, Math.ceil(ms / MINUTE_MS))} min`;
}

/** "3:07": how long a call has been going on. */
export function stopwatch(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const two = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return `${hours ? `${hours}:${two(minutes)}` : minutes}:${two(seconds % 60)}`;
}

export function fileSize(bytes: number, locale: string): string {
  const units = ['B', 'KB', 'MB'];
  const unit = Math.min(
    units.length - 1,
    Math.floor(Math.log(Math.max(1, bytes)) / Math.log(1024)),
  );
  const value = bytes / 1024 ** unit;
  const digits = value < 10 && unit > 0 ? 1 : 0;
  return `${value.toLocaleString(locale, { maximumFractionDigits: digits })} ${units[unit]}`;
}
