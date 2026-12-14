import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'aseb.theme-preference';
const THEME_CHANGE_EVENT = 'aseb:theme-change';

function readSavedPreference(): Theme | null {
  try {
    const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (savedTheme === 'light' || savedTheme === 'dark') return savedTheme;
  } catch {
    // Ignore storage access errors in restricted modes.
  }
  return null;
}

export function getInitialTheme(): Theme {
  const saved = readSavedPreference();
  if (saved) return saved;

  if (typeof document !== 'undefined') {
    if (document.documentElement.classList.contains('dark')) return 'dark';
    if (document.documentElement.classList.contains('light')) return 'light';
  }

  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.classList.toggle('light', theme === 'light');
  root.style.colorScheme = theme;
}

export function initializeTheme(): void {
  applyTheme(getInitialTheme());
}

export function saveThemePreference(theme: Theme): void {
  applyTheme(theme);
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage access errors in restricted modes.
  }
  window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: theme }));
}

function subscribeTheme(onStoreChange: () => void): () => void {
  const onCustom = () => onStoreChange();
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === THEME_STORAGE_KEY) {
      applyTheme(getInitialTheme());
      onStoreChange();
    }
  };

  window.addEventListener(THEME_CHANGE_EVENT, onCustom);
  window.addEventListener('storage', onStorage);

  const media =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;
  const onMedia = () => {
    if (!readSavedPreference()) {
      applyTheme(getInitialTheme());
      onStoreChange();
    }
  };
  media?.addEventListener?.('change', onMedia);

  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, onCustom);
    window.removeEventListener('storage', onStorage);
    media?.removeEventListener?.('change', onMedia);
  };
}

/** Reactive theme hook synchronized across all mounted toggles, tabs and OS changes. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribeTheme, getInitialTheme, (): Theme => 'light');
}
