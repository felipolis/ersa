import { usePreferences } from '../browser/preferences.ts';
import { english } from './english.ts';
import { type Language, portuguese } from './portuguese.ts';

export function useLanguage(): Language {
  return usePreferences().language === 'pt' ? portuguese : english;
}
