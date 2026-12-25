interface Props {
  label: string;
  digits: number;
  value: string;
  wrong: boolean;
  onChange: (value: string) => void;
}

/** One real field under six squares, so pasting, deleting and phone keyboards just work. */
export function CodeInput({ label, digits, value, wrong, onChange }: Props) {
  return (
    <label className="relative block">
      <span className="sr-only">{label}</span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, digits))}
        inputMode="numeric"
        autoComplete="off"
        // biome-ignore lint/a11y/noAutofocus: it is the only thing to do on this screen
        autoFocus
        className="peer absolute inset-0 z-10 w-full cursor-text opacity-0"
      />
      <span
        aria-hidden
        className={`flex justify-center gap-1.5 font-display text-4xl font-black peer-focus:[&_.next]:border-dew ${wrong ? 'animate-shake' : ''}`}
      >
        {Array.from({ length: digits }, (_, i) => (
          <span
            key={i}
            className={`grid h-15 flex-1 place-items-center rounded-small border-3 nth-3:mr-2 ${
              value[i] ? 'animate-pop border-transparent bg-lemon' : 'border-line bg-raised'
            } ${i === value.length ? 'next' : ''}`}
          >
            {value[i]}
          </span>
        ))}
      </span>
    </label>
  );
}
