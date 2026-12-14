import { useEffect } from 'react';
import { Moon, Sun } from 'lucide-react';

import { applyTheme, saveThemePreference, useTheme } from '../lib/theme.js';

export function ThemeToggle() {
  const theme = useTheme();
  const nextTheme = theme === 'dark' ? 'light' : 'dark';
  const label = nextTheme === 'light' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap';
  const Icon = nextTheme === 'light' ? Sun : Moon;

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => saveThemePreference(nextTheme)}
      className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] text-[var(--color-content-muted)] transition-colors hover:border-[var(--color-border-strong)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-content)]"
    >
      <Icon aria-hidden className="h-4 w-4" />
    </button>
  );
}
