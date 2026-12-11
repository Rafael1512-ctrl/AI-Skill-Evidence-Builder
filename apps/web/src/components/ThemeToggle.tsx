import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

import { applyTheme, getInitialTheme, saveThemePreference } from '../lib/theme.js';

export function ThemeToggle() {
  const [theme, setTheme] = useState(getInitialTheme);
  const nextTheme = theme === 'dark' ? 'light' : 'dark';
  const label = nextTheme === 'light' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap';
  const Icon = nextTheme === 'light' ? Sun : Moon;

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  function toggleTheme() {
    saveThemePreference(nextTheme);
    setTheme(nextTheme);
  }

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={toggleTheme}
      className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] text-[var(--color-content-muted)] transition hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-content)]"
    >
      <Icon aria-hidden className="h-4 w-4" />
    </button>
  );
}
