import { Loader2 } from 'lucide-react';

export type ProcessingPhase = 'uploading' | 'queued' | 'processing';

const STEPS: ReadonlyArray<{ key: ProcessingPhase; label: string }> = [
  { key: 'uploading', label: 'Unggah' },
  { key: 'queued', label: 'Antrean' },
  { key: 'processing', label: 'Analisis AI' },
];

const PHASE_INDEX: Record<ProcessingPhase, number> = {
  uploading: 0,
  queued: 1,
  processing: 2,
};

export interface ProcessingBannerProps {
  phase: ProcessingPhase;
  title: string;
  description: string;
}

/** Live progress banner for background AI jobs (CV audit and enhancement). */
export function ProcessingBanner({ phase, title, description }: ProcessingBannerProps) {
  const activeIndex = PHASE_INDEX[phase];

  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-[var(--radius-card)] border border-[var(--color-brand)]/35 bg-[var(--color-surface-raised)] p-4 shadow-sm"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)]">
          <Loader2 aria-hidden className="h-4 w-4 animate-spin" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-[var(--color-content)]">{title}</p>
          <p className="mt-0.5 text-xs leading-5 text-[var(--color-content-muted)]">
            {description}
          </p>
          <ol className="mt-3 flex flex-wrap items-center gap-2">
            {STEPS.map((step, index) => {
              const done = index < activeIndex;
              const current = index === activeIndex;
              return (
                <li
                  key={step.key}
                  aria-current={current ? 'step' : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono-tabular text-[11px] font-medium ${
                    current
                      ? 'border-[var(--color-brand)] bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)]'
                      : done
                        ? 'border-[var(--color-success)]/40 bg-[var(--color-success-soft)] text-[var(--color-success-ink)]'
                        : 'border-[var(--color-border-subtle)] text-[var(--color-content-muted)]'
                  }`}
                >
                  <span>0{index + 1}</span>
                  <span>{step.label}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </div>
  );
}
