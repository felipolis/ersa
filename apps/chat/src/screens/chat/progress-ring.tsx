export function ProgressRing({ share, label }: { share: number; label: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(share * 100)}
      className="size-9 -rotate-90"
    >
      <circle cx="18" cy="18" r="14" className="fill-none stroke-line" strokeWidth="5" />
      <circle
        cx="18"
        cy="18"
        r="14"
        pathLength={1}
        strokeDasharray={`${Math.max(0.03, share)} 1`}
        strokeLinecap="round"
        className="fill-none stroke-leaf-edge transition-[stroke-dasharray] duration-200"
        strokeWidth="5"
      />
    </svg>
  );
}
