import type { LucideIcon } from 'lucide-react';

interface Props {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  look?: string;
  disabled?: boolean;
  pressed?: boolean;
}

export function IconButton({ label, icon: Icon, onClick, look, disabled, pressed }: Props) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={`candy candy-icon ${look ?? 'candy-plain'}`}
    >
      <Icon size={20} strokeWidth={2.5} aria-hidden />
    </button>
  );
}
