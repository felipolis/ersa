import { Languages, Moon, Sun } from 'lucide-react';
import { choose, usePreferences } from '../browser/preferences.ts';
import { useLanguage } from '../language/use-language.ts';
import { IconButton } from './icon-button.tsx';

/** The name and the choices, on every screen except the conversation itself. */
export function TopBar() {
  const { language, theme } = usePreferences();
  const { settings } = useLanguage();
  const night = theme === 'night';
  return (
    <header className="mx-auto flex w-full max-w-6xl items-center gap-3 px-5 pt-5 sm:px-8">
      <a href="/" className="mr-auto rounded-small font-display text-3xl font-black tracking-tight">
        ersa
      </a>
      <IconButton
        label={settings.language}
        icon={Languages}
        onClick={() => choose({ language: language === 'pt' ? 'en' : 'pt' })}
      />
      <IconButton
        label={night ? settings.toDay : settings.toNight}
        icon={night ? Sun : Moon}
        onClick={() => choose({ theme: night ? 'day' : 'night' })}
      />
    </header>
  );
}
