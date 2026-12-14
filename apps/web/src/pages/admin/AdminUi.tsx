import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export function AdminPageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
      <div className="max-w-3xl">
        <p className="text-xs font-semibold tracking-[0.18em] text-[var(--color-accent-ink)] uppercase">
          {eyebrow}
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--color-content-muted)]">{description}</p>
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

export function AdminMetric({
  icon: Icon,
  label,
  value,
  hint,
  tone = 'amber',
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hint: string;
  tone?: 'amber' | 'blue' | 'emerald' | 'violet';
}) {
  const toneClass = {
    amber: 'bg-[var(--color-accent-soft)] text-[var(--color-accent-ink)]',
    blue: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
    emerald: 'bg-[var(--color-success-soft)] text-[var(--color-success-ink)]',
    violet: 'bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)]',
  }[tone];

  return (
    <article className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium tracking-wide text-[var(--color-content-muted)] uppercase">
            {label}
          </p>
          <p className="mt-3 text-2xl font-semibold tracking-tight">{value}</p>
        </div>
        <span className={`grid h-10 w-10 place-items-center rounded-xl ${toneClass}`}>
          <Icon aria-hidden className="h-5 w-5" />
        </span>
      </div>
      <p className="mt-2 text-xs text-[var(--color-content-muted)]">{hint}</p>
    </article>
  );
}

export function AdminPanel({
  title,
  description,
  actions,
  children,
  className = '',
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`overflow-hidden rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] shadow-sm ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-border-subtle)] px-5 py-4">
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          {description ? (
            <p className="mt-1 text-sm text-[var(--color-content-muted)]">{description}</p>
          ) : null}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function AdminError({ error }: { error: unknown }) {
  return (
    <p
      role="alert"
      className="rounded-xl bg-[var(--color-danger-soft)] px-4 py-3 text-sm text-[var(--color-danger-ink)]"
    >
      {error instanceof Error ? error.message : 'Data admin tidak dapat dimuat.'}
    </p>
  );
}

export function AdminPagination({
  page,
  pageSize,
  total,
  onChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border-subtle)] px-5 py-3 text-sm">
      <p className="text-[var(--color-content-muted)]">
        Halaman {page} dari {pages} · {total} baris
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
          className="rounded-lg border border-[var(--color-border-subtle)] px-3 py-1.5 font-medium disabled:opacity-40"
        >
          Sebelumnya
        </button>
        <button
          type="button"
          disabled={page >= pages}
          onClick={() => onChange(page + 1)}
          className="rounded-lg border border-[var(--color-border-subtle)] px-3 py-1.5 font-medium disabled:opacity-40"
        >
          Berikutnya
        </button>
      </div>
    </div>
  );
}

export function AdminEmpty({ children }: { children: ReactNode }) {
  return (
    <p className="px-5 py-10 text-center text-sm text-[var(--color-content-muted)]">{children}</p>
  );
}
