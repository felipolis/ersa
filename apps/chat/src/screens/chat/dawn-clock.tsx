import { useNow } from '../../components/use-now.ts';
import { timeLeft } from '../../language/format.ts';
import { useLanguage } from '../../language/use-language.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const RADIUS = 15;
const CENTRE = { x: 18, y: 19 };
const HORIZON = `M${CENTRE.x - RADIUS} ${CENTRE.y}a${RADIUS} ${RADIUS} 0 0 1 ${2 * RADIUS} 0`;

/** The day of the conversation: the sun crosses the sky, and when it sets the dew is gone. */
export function DawnClock({ endsAtMs }: { endsAtMs: number }) {
  const { chat } = useLanguage();
  const left = Math.max(0, endsAtMs - useNow(20_000));
  const gone = Math.min(1, Math.max(0, 1 - left / DAY_MS));
  const angle = Math.PI * (1 - gone);
  const label = chat.lastsUntil(timeLeft(left));
  return (
    <div
      role="timer"
      aria-label={label}
      title={label}
      className="flex flex-none flex-col items-center rounded-candy bg-lemon px-2.5 py-1 sm:flex-row sm:gap-2 sm:px-3 sm:py-1.5"
    >
      <svg viewBox="0 0 36 22" aria-hidden className="h-4 w-7 overflow-visible sm:h-5.5 sm:w-9">
        <path
          d={HORIZON}
          className="fill-none stroke-text/20"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d={HORIZON}
          pathLength={1}
          strokeDasharray={`${gone} 1`}
          className="fill-none stroke-sun-edge"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle
          cx={CENTRE.x + RADIUS * Math.cos(angle)}
          cy={CENTRE.y - RADIUS * Math.sin(angle)}
          r="5"
          className="fill-sun stroke-text"
          strokeWidth="2"
        />
      </svg>
      <span className="font-display text-xs font-extrabold sm:text-base tabular-nums">
        {timeLeft(left)}
      </span>
    </div>
  );
}
