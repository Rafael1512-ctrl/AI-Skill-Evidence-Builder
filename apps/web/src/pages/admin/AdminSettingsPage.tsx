import { useState } from 'react';

import {
  formatDateTimeId,
  type TestimonialCategory,
  type TestimonialModerationInput,
  type TestimonialStatus,
} from '@aseb/shared';

import { ConfirmDialog } from '../../components/ConfirmDialog.js';
import {
  useAdminOverviewQuery,
  useAdminTestimonialsQuery,
  useModerateTestimonialMutation,
  useUpdateFeaturePricingMutation,
} from '../../lib/admin.js';
import {
  RatingStars,
  TESTIMONIAL_CATEGORY_LABELS,
  TestimonialCategoryBadge,
} from '../TestimonialsPage.js';
import { AdminEmpty, AdminError, AdminPageHeader, AdminPagination, AdminPanel } from './AdminUi.js';

const TESTIMONIAL_PAGE_SIZE = 20;

const TESTIMONIAL_STATUS_LABELS: Record<TestimonialStatus, string> = {
  PENDING: 'Menunggu',
  APPROVED: 'Tayang',
  REJECTED: 'Ditolak',
};

interface ModerationConfirmation {
  id: string;
  displayName: string;
  status: TestimonialModerationInput['status'];
}

export function AdminSettingsPage() {
  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeader
        eyebrow="Platform controls"
        title="Harga dan moderasi"
        description="Harga fitur memakai override terpusat; testimoni baru tampil setelah disetujui admin."
      />
      <PricingEditor />
      <ModerationQueue />
    </div>
  );
}

function PricingEditor() {
  const overview = useAdminOverviewQuery();
  const update = useUpdateFeaturePricingMutation();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <AdminPanel
      title="Harga kredit"
      description="Perubahan disimpan sebagai override dan langsung dipakai layanan kredit. Default tetap berasal dari paket bersama."
    >
      {notice ? <p className="px-5 pt-4 text-sm">{notice}</p> : null}
      {overview.isPending ? <p className="px-5 py-8 text-sm">Memuat harga…</p> : null}
      {overview.isError ? (
        <div className="p-4">
          <AdminError error={overview.error} />
        </div>
      ) : null}
      {overview.data?.pricing.length === 0 ? <AdminEmpty>Tidak ada harga fitur.</AdminEmpty> : null}
      <ul className="divide-y divide-[var(--color-border-subtle)]">
        {overview.data?.pricing.map((item) => (
          <li
            key={item.feature}
            className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
          >
            <span className="flex flex-col">
              <span className="text-sm font-medium">{item.label}</span>
              <span className="text-xs text-[var(--color-content-muted)]">
                {item.feature}
                {item.isOverride
                  ? ` · override (diubah ${item.updatedAt ? formatDateTimeId(item.updatedAt) : '-'})`
                  : ' · default'}
              </span>
              <span className="mt-1 max-w-xl text-xs text-[var(--color-content-muted)]">
                {item.description}
              </span>
            </span>
            <span className="flex items-center gap-2">
              <input
                aria-label={`Kredit ${item.feature}`}
                className="w-20 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-2 py-1 text-sm"
                value={drafts[item.feature] ?? String(item.credits)}
                onChange={(event) =>
                  setDrafts((current) => ({ ...current, [item.feature]: event.target.value }))
                }
              />
              <button
                type="button"
                className="rounded-lg border border-[var(--color-border-subtle)] px-3 py-1.5 text-sm font-medium disabled:opacity-60"
                disabled={update.isPending}
                onClick={() => {
                  const credits = Number(drafts[item.feature] ?? item.credits);
                  setNotice(null);
                  update.mutate(
                    { feature: item.feature, credits },
                    {
                      onSuccess: (updated) =>
                        setNotice(`${updated.label} sekarang ${updated.credits} kredit.`),
                      onError: (error) => setNotice(error.message),
                    },
                  );
                }}
              >
                Simpan
              </button>
            </span>
          </li>
        ))}
      </ul>
    </AdminPanel>
  );
}

function ModerationQueue() {
  const [status, setStatus] = useState<TestimonialStatus | null>(null);
  const [category, setCategory] = useState<TestimonialCategory | null>(null);
  const [page, setPage] = useState(1);
  const [confirmation, setConfirmation] = useState<ModerationConfirmation | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );
  const queue = useAdminTestimonialsQuery(status, category, page, TESTIMONIAL_PAGE_SIZE);
  const moderate = useModerateTestimonialMutation();

  function statusFromFilter(value: string): TestimonialStatus | null {
    if (value === 'PENDING' || value === 'APPROVED' || value === 'REJECTED') return value;
    return null;
  }

  function categoryFromFilter(value: string): TestimonialCategory | null {
    if (value === 'AUDIT' || value === 'ENHANCEMENT') return value;
    return null;
  }

  function requestModeration(
    id: string,
    displayName: string,
    nextStatus: TestimonialModerationInput['status'],
  ) {
    setFeedback(null);
    setConfirmation({ id, displayName, status: nextStatus });
  }

  return (
    <>
      <AdminPanel
        title="Moderasi Testimoni"
        description="Testimoni hanya tampil untuk publik setelah disetujui. Referensi sumber tidak menampilkan isi CV."
      >
        <div className="grid gap-3 border-b border-[var(--color-border-subtle)] px-5 py-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm font-medium">
            Status
            <select
              aria-label="Status testimoni"
              className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-3 py-2"
              value={status ?? ''}
              onChange={(event) => {
                setStatus(statusFromFilter(event.target.value));
                setPage(1);
              }}
            >
              <option value="">Semua status</option>
              <option value="PENDING">Menunggu</option>
              <option value="APPROVED">Tayang</option>
              <option value="REJECTED">Ditolak</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Kategori
            <select
              aria-label="Kategori testimoni"
              className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-3 py-2"
              value={category ?? ''}
              onChange={(event) => {
                setCategory(categoryFromFilter(event.target.value));
                setPage(1);
              }}
            >
              <option value="">Semua kategori</option>
              <option value="AUDIT">Audit CV</option>
              <option value="ENHANCEMENT">Peningkatan CV</option>
            </select>
          </label>
        </div>
        {feedback?.type === 'success' ? (
          <p role="status" aria-live="polite" className="px-5 pt-4 text-sm text-emerald-800">
            {feedback.message}
          </p>
        ) : null}
        {feedback?.type === 'error' && confirmation === null ? (
          <div className="px-5 pt-4">
            <AdminError error={new Error(feedback.message)} />
          </div>
        ) : null}
        {queue.isPending ? (
          <p role="status" className="px-5 py-8 text-sm">
            Memuat testimoni…
          </p>
        ) : null}
        {queue.isError ? (
          <div className="p-4" role="group" aria-label="Kesalahan memuat testimoni">
            <AdminError error={queue.error} />
          </div>
        ) : null}
        {queue.data && queue.data.testimonials.items.length === 0 ? (
          <AdminEmpty>
            {status === 'PENDING'
              ? 'Tidak ada testimoni menunggu.'
              : 'Tidak ada testimoni untuk filter ini.'}
          </AdminEmpty>
        ) : null}
        <ul className="divide-y divide-[var(--color-border-subtle)]">
          {queue.data?.testimonials.items.map((testimonial) => (
            <li
              key={testimonial.id}
              className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:justify-between"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">{testimonial.displayName}</span>
                  <TestimonialCategoryBadge category={testimonial.category} />
                  {testimonial.category === null ? (
                    <span className="rounded-full border border-[var(--color-border-subtle)] px-2 py-0.5 text-xs">
                      Kategori lama tidak diketahui
                    </span>
                  ) : null}
                  <span className="rounded-full border border-[var(--color-border-subtle)] px-2 py-0.5 text-xs font-medium">
                    {TESTIMONIAL_STATUS_LABELS[testimonial.status]}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <RatingStars rating={testimonial.rating} />
                  <span className="text-xs text-[var(--color-content-muted)]">
                    Dikirim {formatDateTimeId(testimonial.createdAt)}
                  </span>
                </div>
                <p className="mt-3 break-words text-sm leading-6">{testimonial.comment}</p>
                <p className="mt-2 text-xs text-[var(--color-content-muted)]">
                  {testimonial.source && testimonial.category
                    ? `Sumber: ${TESTIMONIAL_CATEGORY_LABELS[testimonial.category]} #${testimonial.source.id.slice(-8)}${
                        testimonial.source.completedAt
                          ? ` · selesai ${formatDateTimeId(testimonial.source.completedAt)}`
                          : ''
                      }`
                    : 'Sumber tidak tersedia (testimoni lama atau hasilnya sudah dihapus).'}
                </p>
                {testimonial.moderatedAt ? (
                  <p className="mt-1 text-xs text-[var(--color-content-muted)]">
                    Dimoderasi oleh {testimonial.moderator?.displayName ?? 'Admin'} ·{' '}
                    {formatDateTimeId(testimonial.moderatedAt)}
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-start gap-2 sm:justify-end">
                {testimonial.status !== 'APPROVED' ? (
                  <button
                    type="button"
                    aria-label={`Setujui testimoni ${testimonial.displayName}`}
                    className="rounded-lg bg-[var(--color-brand)] px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60"
                    disabled={moderate.isPending}
                    onClick={() =>
                      requestModeration(testimonial.id, testimonial.displayName, 'APPROVED')
                    }
                  >
                    Setujui
                  </button>
                ) : null}
                {testimonial.status !== 'REJECTED' ? (
                  <button
                    type="button"
                    aria-label={
                      testimonial.status === 'APPROVED'
                        ? `Tolak atau cabut persetujuan testimoni ${testimonial.displayName}`
                        : `Tolak testimoni ${testimonial.displayName}`
                    }
                    className="rounded-lg border border-[var(--color-border-subtle)] px-3 py-1.5 text-sm font-medium disabled:opacity-60"
                    disabled={moderate.isPending}
                    onClick={() =>
                      requestModeration(testimonial.id, testimonial.displayName, 'REJECTED')
                    }
                  >
                    {testimonial.status === 'APPROVED' ? 'Tolak / Cabut persetujuan' : 'Tolak'}
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        {queue.data ? (
          <AdminPagination
            page={queue.data.testimonials.page}
            pageSize={queue.data.testimonials.pageSize}
            total={queue.data.testimonials.total}
            onChange={setPage}
          />
        ) : null}
      </AdminPanel>
      <ConfirmDialog
        open={confirmation !== null}
        title={confirmation?.status === 'APPROVED' ? 'Setujui testimoni?' : 'Tolak testimoni?'}
        confirmLabel={confirmation?.status === 'APPROVED' ? 'Setujui testimoni' : 'Tolak testimoni'}
        busy={moderate.isPending}
        onCancel={() => setConfirmation(null)}
        onConfirm={() => {
          if (!confirmation) return;
          moderate.mutate(
            { id: confirmation.id, status: confirmation.status },
            {
              onSuccess: () => {
                setConfirmation(null);
                setFeedback({
                  type: 'success',
                  message:
                    confirmation.status === 'APPROVED'
                      ? `Testimoni ${confirmation.displayName} disetujui dan kini tayang.`
                      : `Testimoni ${confirmation.displayName} ditolak dan tidak ditampilkan ke publik.`,
                });
              },
              onError: (error) => {
                setFeedback({ type: 'error', message: error.message });
              },
            },
          );
        }}
      >
        {feedback?.type === 'error' ? <AdminError error={new Error(feedback.message)} /> : null}
        <p>
          {confirmation?.status === 'APPROVED'
            ? `Testimoni ${confirmation?.displayName} akan tampil di daftar publik.`
            : `Testimoni ${confirmation?.displayName} akan disembunyikan dari daftar publik.`}
        </p>
        <p>Status dapat diubah kembali nanti tanpa mengedit isi testimoni.</p>
      </ConfirmDialog>
    </>
  );
}
