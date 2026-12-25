import type { View } from '@ersa/vault';
import {
  EyeOff,
  Languages,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { choose, usePreferences } from '../../browser/preferences.ts';
import { Dialog } from '../../components/dialog.tsx';
import { IconButton } from '../../components/icon-button.tsx';
import { Picture } from '../../components/picture.tsx';
import { useLanguage } from '../../language/use-language.ts';
import { CheckPictures } from './words-check.tsx';

const ITEMS = [
  { name: 'readers', icon: EyeOff, colour: 'bg-sky' },
  { name: 'quantum', icon: ShieldCheck, colour: 'bg-lilac' },
  { name: 'rotation', icon: RefreshCw, colour: 'bg-mint' },
  { name: 'nothing', icon: Trash2, colour: 'bg-peach' },
] as const;

interface Props {
  view: View;
  onEnd: () => void;
  onClose: () => void;
}

export function Details({ view, onEnd, onClose }: Props) {
  const { details, settings, words } = useLanguage();
  const { language, theme, sounds } = usePreferences();
  const night = theme === 'night';
  return (
    <Dialog title={details.title} onClose={onClose}>
      <ul className="flex flex-col gap-4">
        {ITEMS.map(({ name, icon: Icon, colour }) => {
          const { title, text } = details.items[name];
          return (
            <li key={title} className="flex gap-3.5">
              <span className={`grid size-11 flex-none place-items-center rounded-candy ${colour}`}>
                <Icon size={21} strokeWidth={2.4} aria-hidden />
              </span>
              <span>
                <span className="block font-display text-lg leading-tight font-extrabold">
                  {title}
                </span>
                <span className="block leading-snug text-muted">{text}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <div className="flex items-center gap-4 rounded-candy bg-raised p-4">
        <Picture name="guard" className="size-20 flex-none" />
        {view.words ? (
          <div className="flex-1">
            <p className="mb-2 font-semibold">
              {view.words.confirmed ? words.confirmed : words.remind}
            </p>
            <CheckPictures positions={view.words.positions} />
          </div>
        ) : (
          <p className="font-semibold">{details.code}</p>
        )}
      </div>
      <p className="text-sm leading-snug text-muted">{details.limit}</p>
      <div className="flex items-center gap-2.5 sm:gap-3">
        <IconButton
          label={settings.language}
          icon={Languages}
          look="candy-quiet"
          onClick={() => choose({ language: language === 'pt' ? 'en' : 'pt' })}
        />
        <IconButton
          label={night ? settings.toDay : settings.toNight}
          icon={night ? Sun : Moon}
          look="candy-quiet"
          onClick={() => choose({ theme: night ? 'day' : 'night' })}
        />
        <IconButton
          label={sounds ? settings.mute : settings.unmute}
          icon={sounds ? Volume2 : VolumeX}
          look="candy-quiet"
          onClick={() => choose({ sounds: !sounds })}
        />
        <button
          type="button"
          onClick={onEnd}
          className="candy candy-coral ml-auto px-4 text-base sm:px-6"
        >
          {details.end}
        </button>
      </div>
    </Dialog>
  );
}
