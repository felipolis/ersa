interface Props {
  title: string;
  hint: string;
  on: boolean;
  onChange: (on: boolean) => void;
}

export function Switch({ title, hint, on, onChange }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="flex w-full items-center gap-4 rounded-candy text-left"
    >
      <span className="flex-1">
        <span className="block font-display text-lg font-extrabold">{title}</span>
        <span className="block text-sm leading-snug text-muted">{hint}</span>
      </span>
      <span
        className={`flex h-9 w-15 flex-none items-center rounded-full p-1 transition-colors ${on ? 'bg-leaf' : 'bg-line'}`}
      >
        <span
          className={`size-7 rounded-full bg-white shadow-md transition-transform duration-300 ease-drop ${on ? 'translate-x-6' : ''}`}
        />
      </span>
    </button>
  );
}
