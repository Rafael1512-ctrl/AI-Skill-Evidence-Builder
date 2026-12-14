import { useState } from 'react';
import { Link } from 'react-router-dom';

import {
  LIMITS,
  TESTIMONIAL_ALREADY_SUBMITTED,
  TESTIMONIAL_FEATURE_LIMIT_REACHED,
  formatDateTimeId,
  type TestimonialCategory,
} from '@aseb/shared';

import { PublicHeader } from '../components/PublicHeader.js';
import { ApiError } from '../lib/api.js';
import {
  useMyTestimonialForSourceQuery,
  useMyTestimonialsQuery,
  usePublicTestimonialsQuery,
  useSubmitTestimonialMutation,
} from '../lib/testimonials.js';

/** Five stars, filled to `rating`; the number is also exposed to screen readers. */
export function RatingStars({ rating }: { rating: number }) {
  return (
    <span aria-label={`${rating} dari 5`} className="text-sm">
      <span aria-hidden="true">{'★'.repeat(rating)}</span>
      <span aria-hidden="true" className="text-[var(--color-content-muted)]">
        {'☆'.repeat(Math.max(0, 5 - rating))}
      </span>
    </span>
  );
}

export const TESTIMONIAL_CATEGORY_LABELS: Record<TestimonialCategory, string> = {
  AUDIT: 'Audit CV',
  ENHANCEMENT: 'Peningkatan CV',
};

/** "Audit CV" / "Peningkatan CV". Legacy reviews without a category get no badge. */
export function TestimonialCategoryBadge({ category }: { category: TestimonialCategory | null }) {
  if (!category) return null;
  return (
    <span className="rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-2 py-0.5 text-xs font-medium">
      {TESTIMONIAL_CATEGORY_LABELS[category]}
    </span>
  );
}

/** The finished result a testimonial reviews. HRD screening is deliberately not a source. */
export type TestimonialSource =
  { category: 'AUDIT'; auditJobId: string } | { category: 'ENHANCEMENT'; enhancementId: string };

const FORM_COPY: Record<TestimonialCategory, { title: string; prompt: string }> = {
  AUDIT: {
    title: 'Beri testimoni untuk audit CV ini',
    prompt: 'Bagaimana hasil audit CV ini membantu Anda?',
  },
  ENHANCEMENT: {
    title: 'Beri testimoni untuk peningkatan CV ini',
    prompt: 'Apa yang membantu dari hasil peningkatan CV ini?',
  },
};

function isAlreadySubmitted(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.status !== 409) return false;
  const details = error.details as { reason?: unknown } | undefined;
  return details?.reason === TESTIMONIAL_ALREADY_SUBMITTED;
}

function isFeatureLimitReached(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.status !== 409) return false;
  const details = error.details as { reason?: unknown } | undefined;
  return details?.reason === TESTIMONIAL_FEATURE_LIMIT_REACHED;
}

const noticeClass =
  'rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-4 text-sm';

const TESTIMONIAL_THANK_YOU =
  'Terima kasih sudah mengirimkan testimoni kepuasan Anda. Testimoni Anda sangat berguna untuk membantu kami membangun aplikasi kami menjadi lebih baik.';

/**
 * Review form for one finished CV audit or CV enhancement.
 *
 * Renders nothing unless `sourceStatus` is `COMPLETED`, so a review is always tied to a real,
 * finished result; the API checks the same rule. The review stays private until an admin
 * approves it, and the copy says so. Give it a `key` per source so switching results resets it.
 */
export function TestimonialForm({
  source,
  sourceStatus,
}: {
  source: TestimonialSource;
  sourceStatus: string;
}) {
  const submit = useSubmitTestimonialMutation();
  const sourceId = source.category === 'AUDIT' ? source.auditJobId : source.enhancementId;
  const existing = useMyTestimonialForSourceQuery(source.category, sourceId);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState(false);
  const [featureLimitReached, setFeatureLimitReached] = useState(false);

  if (sourceStatus !== 'COMPLETED') return null;

  const copy = FORM_COPY[source.category];

  if (existing.isPending) {
    return (
      <p role="status" className={noticeClass}>
        Memeriksa status testimoni…
      </p>
    );
  }

  if (submit.isSuccess || duplicate || existing.data?.testimonial) {
    return (
      <p role="status" className={noticeClass}>
        {TESTIMONIAL_THANK_YOU}
      </p>
    );
  }

  if (featureLimitReached || existing.data?.quota.remaining === 0) {
    return (
      <p role="status" className={noticeClass}>
        Batas {existing.data?.quota.limit ?? LIMITS.TESTIMONIALS_PER_FEATURE} testimoni untuk fitur{' '}
        {TESTIMONIAL_CATEGORY_LABELS[source.category]} sudah tercapai. Terima kasih sudah berbagi
        masukan untuk fitur ini.
      </p>
    );
  }

  return (
    <form
      className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        // One request at a time: a double click must not send the review twice.
        if (submit.isPending) return;
        setError(null);
        if (comment.trim().length < 10) {
          setError('Tulis testimoni minimal 10 karakter.');
          return;
        }
        submit.mutate(
          {
            ...source,
            rating,
            comment: comment.trim(),
            ...(displayName.trim().length > 0 ? { displayName: displayName.trim() } : {}),
          },
          {
            onError: (mutationError) => {
              if (isAlreadySubmitted(mutationError)) {
                setDuplicate(true);
                return;
              }
              if (isFeatureLimitReached(mutationError)) {
                setFeatureLimitReached(true);
                return;
              }
              setError(mutationError.message);
            },
          },
        );
      }}
    >
      <h2 className="font-medium">{copy.title}</h2>
      <p className="text-xs text-[var(--color-content-muted)]">
        Testimoni tampil publik hanya setelah ditinjau admin. Nama tampilan tidak pernah diambil
        dari email akun Anda.
      </p>

      <label className="flex items-center gap-2 text-sm">
        <span className="font-medium">Penilaian</span>
        <select
          className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-2 py-1"
          value={rating}
          onChange={(event) => setRating(Number(event.target.value))}
        >
          {[5, 4, 3, 2, 1].map((value) => (
            <option key={value} value={value}>
              {value} dari 5
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Testimoni</span>
        <textarea
          className="min-h-20 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-3 py-2 outline-none focus:border-[var(--color-brand)]"
          value={comment}
          maxLength={1000}
          onChange={(event) => setComment(event.target.value)}
          placeholder={copy.prompt}
        />
      </label>

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Nama tampilan (opsional)</span>
        <input
          className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-3 py-2 outline-none focus:border-[var(--color-brand)]"
          value={displayName}
          maxLength={80}
          onChange={(event) => setDisplayName(event.target.value)}
          placeholder="Nama yang Anda ingin tampilkan"
        />
      </label>

      {error ? (
        <p role="alert" className="text-sm text-[var(--color-danger-ink)]">
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={submit.isPending}
        className="self-start rounded-lg bg-[var(--color-brand)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
      >
        {submit.isPending ? 'Mengirim…' : 'Kirim testimoni'}
      </button>
    </form>
  );
}

const CATEGORY_FILTERS: Array<{ value: TestimonialCategory | null; label: string }> = [
  { value: null, label: 'Semua' },
  { value: 'AUDIT', label: 'Audit' },
  { value: 'ENHANCEMENT', label: 'Enhancement' },
];

export function TestimonialsPage() {
  const [category, setCategory] = useState<TestimonialCategory | null>(null);
  const testimonials = usePublicTestimonialsQuery(1, 12, category);
  const mine = useMyTestimonialsQuery();

  return (
    <>
      <PublicHeader />
      <main className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-3xl flex-col gap-8 px-6 py-12">
        <header className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">Testimoni pengguna</h1>
          <p className="text-sm text-[var(--color-content-muted)]">
            Ditulis oleh pengguna untuk hasil audit atau peningkatan CV yang benar-benar selesai,
            dan ditinjau admin sebelum tampil. Kami tidak menampilkan nama atau email akun tanpa
            izin.
          </p>
        </header>

        <div role="group" aria-label="Filter kategori testimoni" className="flex flex-wrap gap-2">
          {CATEGORY_FILTERS.map((filter) => (
            <button
              key={filter.label}
              type="button"
              aria-pressed={category === filter.value}
              onClick={() => setCategory(filter.value)}
              className={`rounded-full border px-3 py-1 text-sm font-medium ${
                category === filter.value
                  ? 'border-[var(--color-brand)] bg-[var(--color-brand)] text-white'
                  : 'border-[var(--color-border-subtle)]'
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>

        {testimonials.isPending ? <p className="text-sm">Memuat…</p> : null}
        {testimonials.isError ? (
          <p role="alert" className="text-sm text-[var(--color-danger-ink)]">
            {(testimonials.error as Error).message}
          </p>
        ) : null}
        {testimonials.data && testimonials.data.testimonials.items.length === 0 ? (
          <p className="text-sm text-[var(--color-content-muted)]">
            Belum ada testimoni yang tayang.
          </p>
        ) : null}

        <ul className="flex flex-col gap-3">
          {testimonials.data?.testimonials.items.map((testimonial) => (
            <li
              key={testimonial.id}
              className="rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{testimonial.displayName}</span>
                  <TestimonialCategoryBadge category={testimonial.category} />
                </span>
                <RatingStars rating={testimonial.rating} />
              </div>
              <p className="mt-2 text-sm">{testimonial.comment}</p>
              <p className="mt-1 text-xs text-[var(--color-content-muted)]">
                {formatDateTimeId(testimonial.createdAt)}
              </p>
            </li>
          ))}
        </ul>

        {mine.data && mine.data.testimonials.total > 0 ? (
          <section className="flex flex-col gap-2">
            <h2 className="font-medium">Testimoni saya</h2>
            <ul className="flex flex-col gap-1 text-sm text-[var(--color-content-muted)]">
              {mine.data.testimonials.items.map((testimonial) => (
                <li key={testimonial.id} className="flex flex-wrap items-center gap-2">
                  <TestimonialCategoryBadge category={testimonial.category} />
                  <span>
                    {testimonial.status === 'APPROVED'
                      ? 'Tayang'
                      : testimonial.status === 'PENDING'
                        ? 'Menunggu moderasi'
                        : 'Tidak ditayangkan'}{' '}
                    · {testimonial.comment.slice(0, 60)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <Link to="/" className="text-sm font-medium text-[var(--color-brand)]">
          ← Kembali ke beranda
        </Link>
      </main>
    </>
  );
}
