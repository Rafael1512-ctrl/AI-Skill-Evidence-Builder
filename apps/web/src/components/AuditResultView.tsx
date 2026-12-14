import type { ReactNode } from 'react';

import { formatDateTimeId, formatNumber, type CvAuditResult } from '@aseb/shared';

type KeywordStatus = CvAuditResult['keywordAnalysis'][number]['status'];
type FormattingStatus = CvAuditResult['formattingAnalysis'][number]['status'];
type SuggestionPriority = CvAuditResult['improvementSuggestions'][number]['priority'];

const KEYWORD_LABELS: Record<KeywordStatus, string> = {
  PRESENT: 'Ada',
  PARTIAL: 'Sebagian',
  MISSING: 'Belum ada',
};

const FORMATTING_LABELS: Record<FormattingStatus, string> = {
  GOOD: 'Baik',
  WARNING: 'Perlu perhatian',
  PROBLEM: 'Masalah',
};

const PRIORITY_LABELS: Record<SuggestionPriority, string> = {
  HIGH: 'Prioritas tinggi',
  MEDIUM: 'Prioritas sedang',
  LOW: 'Prioritas rendah',
};

function scoreBand(score: number): { label: string; barClass: string; badgeClass: string } {
  if (score >= 75) {
    return {
      label: 'Siap ATS',
      barClass: 'bg-[var(--color-success)]',
      badgeClass:
        'border-[var(--color-success)]/40 bg-[var(--color-success-soft)] text-[var(--color-success-ink)]',
    };
  }
  if (score >= 50) {
    return {
      label: 'Perlu penyempurnaan',
      barClass: 'bg-[var(--color-warning)]',
      badgeClass:
        'border-[var(--color-warning)]/40 bg-[var(--color-warning-soft)] text-[var(--color-warning-ink)]',
    };
  }
  return {
    label: 'Perlu perbaikan besar',
    barClass: 'bg-[var(--color-danger)]',
    badgeClass:
      'border-[var(--color-danger)]/40 bg-[var(--color-danger-soft)] text-[var(--color-danger-ink)]',
  };
}

function toneClass(tone: 'good' | 'warn' | 'bad'): string {
  if (tone === 'good') {
    return 'border-[var(--color-success)]/40 bg-[var(--color-success-soft)] text-[var(--color-success-ink)]';
  }
  if (tone === 'warn') {
    return 'border-[var(--color-warning)]/40 bg-[var(--color-warning-soft)] text-[var(--color-warning-ink)]';
  }
  return 'border-[var(--color-danger)]/40 bg-[var(--color-danger-soft)] text-[var(--color-danger-ink)]';
}

function Pill({ label, tone }: { label: string; tone: 'good' | 'warn' | 'bad' }) {
  return (
    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${toneClass(tone)}`}>
      {label}
    </span>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-5">
      <h3 className="text-base font-semibold">{title}</h3>
      <div className="mt-3 text-sm">{children}</div>
    </section>
  );
}

function BulletList({ items, empty }: { items: readonly string[]; empty: string }) {
  if (items.length === 0) return <p className="text-[var(--color-content-muted)]">{empty}</p>;
  return (
    <ul className="flex list-disc flex-col gap-1.5 pl-5">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

/** The structured audit result, shared by the fresh audit and the stored history detail. */
export function AuditResultView({ result }: { result: CvAuditResult }) {
  const clampedScore = Math.max(0, Math.min(100, result.atsScore));
  const band = scoreBand(clampedScore);

  return (
    <div className="flex flex-col gap-4">
      <section
        aria-labelledby="audit-score-heading"
        className="rounded-[var(--radius-card)] border border-[var(--color-border-strong)] bg-[var(--color-surface-raised)] p-5 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="audit-score-heading" className="text-lg font-semibold">
            Hasil Audit CV
          </h2>
          <span
            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${band.badgeClass}`}
          >
            {band.label}
          </span>
        </div>

        <div className="mt-3 flex items-baseline gap-2">
          <p className="font-mono-tabular text-4xl font-semibold tracking-tight">
            {result.atsScore}
            <span className="text-base font-normal text-[var(--color-content-muted)]"> / 100</span>
          </p>
        </div>

        <div
          aria-hidden
          className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--color-surface-sunken)]"
        >
          <div
            className={`h-full rounded-full transition-all ${band.barClass}`}
            style={{ width: `${clampedScore}%` }}
          />
        </div>

        <p className="mt-3 text-xs leading-5 text-[var(--color-content-muted)]">
          Skor Kesiapan ATS adalah metrik analisis platform ini, bukan ukuran ilmiah yang universal.
          Skor menilai kualitas dokumen CV, bukan nilai pribadi Anda.
        </p>
        <p className="mt-3 text-sm leading-6">{result.professionalSummary}</p>
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <Section title="Kekuatan">
          <BulletList items={result.strengths} empty="Belum ada kekuatan yang dapat ditandai." />
        </Section>
        <Section title="Yang perlu diperbaiki">
          <BulletList items={result.weaknesses} empty="Tidak ada catatan perbaikan." />
        </Section>
      </div>

      <Section title="Bagian yang belum ditemukan">
        <BulletList items={result.missingSections} empty="Semua bagian utama sudah terdeteksi." />
      </Section>

      <Section title="Analisis kata kunci">
        {result.keywordAnalysis.length === 0 ? (
          <p className="text-[var(--color-content-muted)]">Belum ada kata kunci yang dianalisis.</p>
        ) : (
          <ul className="divide-y divide-[var(--color-border-subtle)]">
            {result.keywordAnalysis.map((item) => (
              <li
                key={item.keyword}
                className="flex flex-wrap items-start justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
              >
                <div>
                  <p className="font-medium">{item.keyword}</p>
                  {item.note ? (
                    <p className="text-[var(--color-content-muted)]">{item.note}</p>
                  ) : null}
                </div>
                <Pill
                  label={KEYWORD_LABELS[item.status]}
                  tone={
                    item.status === 'PRESENT' ? 'good' : item.status === 'PARTIAL' ? 'warn' : 'bad'
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Format & keterbacaan ATS">
        {result.formattingAnalysis.length === 0 ? (
          <p className="text-[var(--color-content-muted)]">Tidak ada temuan format.</p>
        ) : (
          <ul className="divide-y divide-[var(--color-border-subtle)]">
            {result.formattingAnalysis.map((item) => (
              <li
                key={item.aspect}
                className="flex flex-wrap items-start justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
              >
                <div>
                  <p className="font-medium">{item.aspect}</p>
                  {item.note ? (
                    <p className="text-[var(--color-content-muted)]">{item.note}</p>
                  ) : null}
                </div>
                <Pill
                  label={FORMATTING_LABELS[item.status]}
                  tone={
                    item.status === 'GOOD' ? 'good' : item.status === 'WARNING' ? 'warn' : 'bad'
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Saran perbaikan">
        {result.improvementSuggestions.length === 0 ? (
          <p className="text-[var(--color-content-muted)]">Belum ada saran perbaikan.</p>
        ) : (
          <ol className="flex list-decimal flex-col gap-3 pl-5">
            {result.improvementSuggestions.map((suggestion) => (
              <li key={suggestion.title}>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{suggestion.title}</p>
                  <Pill
                    label={PRIORITY_LABELS[suggestion.priority]}
                    tone={
                      suggestion.priority === 'HIGH'
                        ? 'bad'
                        : suggestion.priority === 'MEDIUM'
                          ? 'warn'
                          : 'good'
                    }
                  />
                </div>
                <p className="mt-1 text-[var(--color-content-muted)]">{suggestion.detail}</p>
              </li>
            ))}
          </ol>
        )}
      </Section>

      <Section title="Kecocokan peran">
        {result.careerFit.length === 0 ? (
          <p className="text-[var(--color-content-muted)]">
            Belum ada peran yang dapat dicocokkan.
          </p>
        ) : (
          <ul className="flex flex-col gap-3.5">
            {result.careerFit.map((item) => {
              const clampedFit = Math.max(0, Math.min(100, item.fit));
              return (
                <li key={item.role}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-medium">{item.role}</p>
                    <p className="font-mono-tabular text-xs font-semibold text-[var(--color-content)]">
                      {item.fit}%
                    </p>
                  </div>
                  <div
                    aria-hidden
                    className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-surface-sunken)]"
                  >
                    <div
                      className="h-full rounded-full bg-[var(--color-brand)]"
                      style={{ width: `${clampedFit}%` }}
                    />
                  </div>
                  {item.reason ? (
                    <p className="mt-1.5 text-xs leading-5 text-[var(--color-content-muted)]">
                      {item.reason}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <section className="rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4 text-xs text-[var(--color-content-muted)]">
        <h3 className="font-mono-tabular text-[11px] font-semibold tracking-wide text-[var(--color-content)] uppercase">
          Metadata Berkas
        </h3>
        <dl className="mt-2.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-[var(--color-content-muted)]">Berkas</dt>
            <dd className="mt-0.5 truncate font-medium text-[var(--color-content)]">
              Nama File: {result.extraction.fileName ?? 'CV'}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--color-content-muted)]">Jumlah halaman</dt>
            <dd className="font-mono-tabular mt-0.5 font-medium text-[var(--color-content)]">
              {result.extraction.pageCount}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--color-content-muted)]">Jumlah karakter</dt>
            <dd className="font-mono-tabular mt-0.5 font-medium text-[var(--color-content)]">
              {formatNumber(result.extraction.charCount)}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--color-content-muted)]">Tanggal analisis</dt>
            <dd className="mt-0.5 font-medium text-[var(--color-content)]">
              {formatDateTimeId(result.analyzedAt)}
            </dd>
          </div>
        </dl>
        <p className="mt-3 border-t border-[var(--color-border-subtle)] pt-2.5">
          {result.ephemeral
            ? 'Karena Anda belum masuk, berkas ini diproses di memori dan tidak disimpan.'
            : 'Hasil ini tersimpan di akun Anda.'}
        </p>
      </section>
    </div>
  );
}
