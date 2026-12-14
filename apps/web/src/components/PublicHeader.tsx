import { Link } from 'react-router-dom';

import { useAuth } from '../lib/auth.js';
import { ThemeToggle } from './ThemeToggle.js';

export function BrandMark({ subtitle = 'Dossier & Screening' }: { subtitle?: string }) {
  return (
    <span className="flex items-center gap-3">
      <img
        src="/logo.svg"
        alt=""
        width={36}
        height={36}
        className="h-9 w-9 shrink-0 rounded-lg object-contain shadow-xs"
      />
      <span className="leading-tight">
        <span className="block text-sm font-semibold tracking-tight text-[var(--color-content)]">
          AI Skill Evidence
        </span>
        <span className="block font-mono-tabular text-[11px] text-[var(--color-content-muted)]">
          {subtitle}
        </span>
      </span>
    </span>
  );
}

/**
 * Shared editorial topbar for public-facing pages (`/`, `/signin`, `/testimonials`, guest `/credits`).
 * Deliberately never renders any `/admin` link (`requireAdmin` remains enforced server-side).
 */
export function PublicHeader({ compact = false }: { compact?: boolean }) {
  const { status } = useAuth();
  const signedIn = status === 'signed-in';

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--color-border-subtle)] bg-[var(--color-surface)]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
        <Link to="/" className="min-w-0">
          <BrandMark />
        </Link>

        <nav aria-label="Navigasi publik" className="flex items-center gap-2 text-sm">
          {!compact ? (
            <>
              <Link
                to="/testimonials"
                className="hidden rounded-lg px-3 py-1.5 font-medium text-[var(--color-content-muted)] transition-colors hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-content)] sm:inline-flex"
              >
                Testimoni
              </Link>
              <Link
                to="/credits"
                className="hidden rounded-lg px-3 py-1.5 font-medium text-[var(--color-content-muted)] transition-colors hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-content)] md:inline-flex"
              >
                Harga &amp; Kredit
              </Link>
            </>
          ) : null}

          <ThemeToggle />

          {signedIn ? (
            <Link
              to="/dashboard/job-seeker"
              className="inline-flex items-center rounded-lg bg-[var(--color-brand)] px-3.5 py-2 text-xs font-semibold text-[var(--color-brand-contrast)] transition-colors hover:bg-[var(--color-brand-strong)] sm:text-sm"
            >
              Buka Dashboard
            </Link>
          ) : (
            <>
              <Link
                to="/signin"
                className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] px-3 py-1.5 text-xs font-medium transition-colors hover:border-[var(--color-border-strong)] sm:text-sm"
              >
                Masuk
              </Link>
              <Link
                to="/signin?tab=sign-up"
                className="inline-flex items-center rounded-lg bg-[var(--color-brand)] px-3.5 py-1.5 text-xs font-semibold text-[var(--color-brand-contrast)] transition-colors hover:bg-[var(--color-brand-strong)] sm:text-sm"
              >
                Daftar
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
