// The three choices that outlive a conversation. None of them says anything about one.
import { useSyncExternalStore } from 'react';

export interface Preferences {
  language: 'pt' | 'en';
  theme: 'day' | 'night';
  sounds: boolean;
}

const KEY = 'ersa/preferences';
const DARK = matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

function chosen(): Partial<Preferences> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
}

function complete(own: Partial<Preferences>): Preferences {
  const portuguese = navigator.language.toLowerCase().startsWith('pt');
  return {
    language: portuguese ? 'pt' : 'en',
    theme: DARK.matches ? 'night' : 'day',
    sounds: true,
    ...own,
  };
}

let current = complete(chosen());

function apply(): void {
  current = complete(chosen());
  const page = document.documentElement;
  page.dataset.theme = current.theme;
  page.lang = current.language === 'pt' ? 'pt-BR' : 'en';
  const colour = getComputedStyle(page).getPropertyValue('--page').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colour);
  for (const listener of listeners) listener();
}

export function startPreferences(): void {
  apply();
  DARK.addEventListener('change', apply);
  addEventListener('storage', apply);
}

export function choose(change: Partial<Preferences>): void {
  localStorage.setItem(KEY, JSON.stringify({ ...chosen(), ...change }));
  apply();
}

export const preferences = (): Preferences => current;

export function usePreferences(): Preferences {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, preferences);
}
