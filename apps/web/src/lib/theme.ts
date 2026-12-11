export type Theme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'aseb.theme-preference';

export function getInitialTheme(): Theme {
  const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (savedTheme === 'light' || savedTheme === 'dark') return savedTheme;

  return typeof window.matchMedia === 'function' &&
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
  window.localStorage.setItem(THEME_STORAGE_KEY, theme);
}
