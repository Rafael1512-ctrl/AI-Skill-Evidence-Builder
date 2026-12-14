import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import {
  CV_TEMPLATES,
  LIMITS,
  type CvEnhancementOptions,
  type CvTemplateKey,
  type UserProfile,
} from '@aseb/shared';

import { EnhancementResultView } from '../components/EnhancementResultView.js';
import { FileDropzone } from '../components/FileDropzone.js';
import { ProcessingBanner } from '../components/ProcessingBanner.js';
import { ApiError } from '../lib/api.js';
import { useAuth } from '../lib/auth.js';
import { usePricingQuery } from '../lib/credits.js';
import { useEnhanceCvMutation } from '../lib/cvEnhance.js';
import { useEnhancementDetailQuery } from '../lib/cvHistory.js';
import { TestimonialForm } from './TestimonialsPage.js';

const MAX_PDF_MB = Math.round(LIMITS.MAX_PDF_BYTES / (1024 * 1024));

interface EnhanceForm {
  targetPosition: string;
  targetCareer: string;
  githubUrl: string;
  linkedinUrl: string;
  portfolioUrl: string;
  additionalNotes: string;
  templateKey: CvTemplateKey;
  useProfileContext: boolean;
}

const INITIAL_FORM: EnhanceForm = {
  targetPosition: '',
  targetCareer: '',
  githubUrl: '',
  linkedinUrl: '',
  portfolioUrl: '',
  additionalNotes: '',
  templateKey: 'ATS_MINIMAL',
  useProfileContext: false,
};

const FROM_PROFILE_HINT = 'Terisi dari profil. Bisa diubah atau dikosongkan.';

/** Links saved on the profile become editable defaults; what is on screen is what is sent. */
function initialForm(profile: UserProfile): EnhanceForm {
  return {
    ...INITIAL_FORM,
    linkedinUrl: profile.linkedinUrl ?? '',
    githubUrl: profile.githubUrl ?? '',
    portfolioUrl: profile.portfolioUrl ?? '',
  };
}

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint ? <p className="text-xs text-[var(--color-content-muted)]">{hint}</p> : null}
    </div>
  );
}

const inputClass =
  'rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-3 py-2 text-sm';

function EnhanceWorkspace({ profile }: { profile: UserProfile }) {
  const prefix = useId();
  const [searchParams, setSearchParams] = useSearchParams();
  const enhancementId = searchParams.get('enhancementId');
  const [file, setFile] = useState<File | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [form, setForm] = useState<EnhanceForm>(() => initialForm(profile));
  const enhance = useEnhanceCvMutation();
  const detail = useEnhancementDetailQuery(enhancementId ?? '');
  const pricing = usePricingQuery();

  const price = pricing.data?.find((entry) => entry.feature === 'CV_ENHANCEMENT');
  const priceLabel = price ? `${price.credits} kredit` : 'biaya kredit sesuai daftar harga';

  function update<K extends keyof EnhanceForm>(key: K, value: EnhanceForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function handleFilesSelected(selectedFiles: File[]) {
    const selected = selectedFiles[0] ?? null;
    setLocalError(null);

    if (selected && !/\.pdf$/i.test(selected.name)) {
      setFile(null);
      setLocalError('Berkas harus berupa PDF.');
      return;
    }
    if (selected && selected.size > LIMITS.MAX_PDF_BYTES) {
      setFile(null);
      setLocalError(`Ukuran berkas melebihi ${MAX_PDF_MB} MB.`);
      return;
    }
    setFile(selected);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setLocalError((current) => current ?? 'Pilih berkas PDF terlebih dahulu.');
      return;
    }
    setLocalError(null);

    const options: CvEnhancementOptions = {
      templateKey: form.templateKey,
      useProfileContext: form.useProfileContext,
      ...(form.targetPosition.trim() ? { targetPosition: form.targetPosition.trim() } : {}),
      ...(form.targetCareer.trim() ? { targetCareer: form.targetCareer.trim() } : {}),
      ...(form.githubUrl.trim() ? { githubUrl: form.githubUrl.trim() } : {}),
      ...(form.linkedinUrl.trim() ? { linkedinUrl: form.linkedinUrl.trim() } : {}),
      ...(form.portfolioUrl.trim() ? { portfolioUrl: form.portfolioUrl.trim() } : {}),
      ...(form.additionalNotes.trim() ? { additionalNotes: form.additionalNotes.trim() } : {}),
    };

    enhance.mutate(
      { file, options },
      {
        onSuccess: ({ id }) => {
          setFile(null);
          const next = new URLSearchParams(searchParams);
          next.set('enhancementId', id);
          setSearchParams(next);
        },
      },
    );
  }

  const currentEnhancement = detail.data ?? enhance.data ?? null;
  const activeJob =
    currentEnhancement?.status === 'PENDING' || currentEnhancement?.status === 'PROCESSING'
      ? currentEnhancement
      : null;
  const errorMessage =
    localError ??
    (enhance.isError ? enhance.error.message : null) ??
    (detail.isError ? detail.error.message : null) ??
    detail.data?.failureReason ??
    null;
  const errorHint =
    !localError && enhance.error instanceof ApiError ? `Kode: ${enhance.error.code}` : null;
  const shortOnCredits =
    enhance.error instanceof ApiError && enhance.error.code === 'INSUFFICIENT_CREDITS';

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div>
        <p className="text-sm font-medium tracking-wide text-[var(--color-brand)] uppercase">
          Pencari Kerja
        </p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">Peningkatan CV</h1>
        <p className="mt-2 text-[var(--color-content-muted)]">
          AI menyempurnakan kalimat, struktur, dan kata kunci ATS tanpa menambah pengalaman,
          keahlian, angka, atau tanggal yang tidak ada di CV Anda. Setiap poin yang berasal dari CV
          menyertakan kutipan sumbernya.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-4 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-5"
      >
        <FileDropzone
          id={`${prefix}-file`}
          label={`Berkas CV (PDF, maksimal ${MAX_PDF_MB} MB)`}
          accept="application/pdf,.pdf"
          helperText="Seret dan lepas berkas PDF di sini, atau klik untuk memilih dari perangkat."
          files={file ? [file] : []}
          disabled={enhance.isPending || activeJob !== null}
          onSelectFiles={handleFilesSelected}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={`${prefix}-position`} label="Posisi target" hint="Opsional.">
            <input
              id={`${prefix}-position`}
              value={form.targetPosition}
              onChange={(event) => update('targetPosition', event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field id={`${prefix}-career`} label="Bidang karier target" hint="Opsional.">
            <input
              id={`${prefix}-career`}
              value={form.targetCareer}
              onChange={(event) => update('targetCareer', event.target.value)}
              className={inputClass}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field
            id={`${prefix}-linkedin`}
            label="LinkedIn"
            hint={profile.linkedinUrl ? FROM_PROFILE_HINT : 'Opsional, ditampilkan apa adanya.'}
          >
            <input
              id={`${prefix}-linkedin`}
              value={form.linkedinUrl}
              onChange={(event) => update('linkedinUrl', event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field
            id={`${prefix}-github`}
            label="GitHub"
            hint={profile.githubUrl ? FROM_PROFILE_HINT : 'Opsional, ditampilkan apa adanya.'}
          >
            <input
              id={`${prefix}-github`}
              value={form.githubUrl}
              onChange={(event) => update('githubUrl', event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field
            id={`${prefix}-portfolio`}
            label="Portofolio"
            hint={profile.portfolioUrl ? FROM_PROFILE_HINT : 'Opsional.'}
          >
            <input
              id={`${prefix}-portfolio`}
              value={form.portfolioUrl}
              onChange={(event) => update('portfolioUrl', event.target.value)}
              className={inputClass}
            />
          </Field>
        </div>

        <Field id={`${prefix}-template`} label="Template ekspor">
          <select
            id={`${prefix}-template`}
            value={form.templateKey}
            onChange={(event) => update('templateKey', event.target.value as CvTemplateKey)}
            className={inputClass}
          >
            {CV_TEMPLATES.map((template) => (
              <option key={template.key} value={template.key}>
                {template.name}
              </option>
            ))}
          </select>
        </Field>

        <Field
          id={`${prefix}-notes`}
          label="Catatan tambahan"
          hint="Data, bukan instruksi. Jangan meminta AI menambah fakta."
        >
          <textarea
            id={`${prefix}-notes`}
            value={form.additionalNotes}
            onChange={(event) => update('additionalNotes', event.target.value)}
            rows={3}
            className={inputClass}
          />
        </Field>

        <div className="flex items-start gap-2 text-sm">
          <input
            id={`${prefix}-consent`}
            type="checkbox"
            checked={form.useProfileContext}
            onChange={(event) => update('useProfileContext', event.target.checked)}
            className="mt-1"
          />
          <label htmlFor={`${prefix}-consent`}>
            Gunakan data profil saya (nama, headline, lokasi, tautan tersimpan) sebagai konteks.
            <span className="mt-0.5 block text-xs text-[var(--color-content-muted)]">
              Tanpa izin ini, nama, headline, dan lokasi tidak dikirim ke AI. Tautan yang terisi di
              atas tetap dipakai; kosongkan jika tidak ingin.
            </span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={enhance.isPending || activeJob !== null}
            className="rounded-lg bg-[var(--color-brand)] px-4 py-2 text-sm font-medium text-[var(--color-brand-contrast)] disabled:opacity-60"
          >
            {enhance.isPending || activeJob ? 'Sedang diproses…' : 'Sempurnakan CV'}
          </button>
          <span className="text-xs text-[var(--color-content-muted)]">
            {priceLabel} · dipotong hanya jika berhasil
          </span>
        </div>
      </form>

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-[var(--radius-card)] border border-[var(--color-danger)]/50 p-4 text-sm"
        >
          <p className="font-medium text-[var(--color-danger)]">{errorMessage}</p>
          {errorHint ? (
            <p className="mt-1 text-xs text-[var(--color-content-muted)]">{errorHint}</p>
          ) : null}
          {shortOnCredits ? (
            <Link to="/credits" className="mt-2 inline-block font-medium text-[var(--color-brand)]">
              Lihat paket kredit
            </Link>
          ) : null}
        </div>
      ) : null}

      {enhance.isPending ? (
        <ProcessingBanner
          phase="uploading"
          title="Mengunggah dan menyiapkan peningkatan CV…"
          description="Berkas PDF sedang divalidasi sebelum masuk ke antrean peningkatan."
        />
      ) : null}

      {detail.isPending && enhancementId ? (
        <p className="text-sm text-[var(--color-content-muted)]">Memuat status peningkatan…</p>
      ) : null}

      {activeJob ? (
        <ProcessingBanner
          phase={activeJob.status === 'PENDING' ? 'queued' : 'processing'}
          title={
            activeJob.status === 'PENDING'
              ? 'Dalam antrean proses'
              : 'Peningkatan CV sedang diproses AI'
          }
          description={
            activeJob.status === 'PENDING'
              ? 'Peningkatan CV menunggu antrean. Halaman ini dapat di-refresh; proses tetap berjalan.'
              : 'Peningkatan CV sedang berjalan di latar belakang. Halaman ini dapat di-refresh.'
          }
        />
      ) : null}

      {detail.data?.status === 'COMPLETED' ? (
        <EnhancementResultView enhancement={detail.data} />
      ) : null}

      {/* Social proof tied to this finished result; the API keeps it private until moderated. */}
      {detail.data?.status === 'COMPLETED' ? (
        <TestimonialForm
          key={detail.data.id}
          source={{ category: 'ENHANCEMENT', enhancementId: detail.data.id }}
          sourceStatus={detail.data.status}
        />
      ) : null}

      <div className="border-t border-[var(--color-border-subtle)] pt-4">
        <Link
          to="/enhance/history"
          className="inline-flex w-fit rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-surface-raised)] px-4 py-2 text-sm font-medium transition-colors hover:bg-[var(--color-surface-muted)]"
        >
          Lihat riwayat peningkatan
        </Link>
      </div>
    </div>
  );
}

/** Mounts the form only once the profile exists, so its saved links can be the initial values. */
export function EnhancePage() {
  const { status, profile } = useAuth();

  if (status !== 'signed-in' || !profile) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col justify-center gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">Peningkatan CV Berbayar</h1>
        <p className="text-[var(--color-content-muted)]">
          Masuk terlebih dahulu untuk menyempurnakan CV. Setiap penyempurnaan memakai kredit dari
          dompet Anda.
        </p>
        <Link to="/signin" className="font-medium text-[var(--color-brand)]">
          Masuk atau daftar
        </Link>
      </div>
    );
  }

  return <EnhanceWorkspace profile={profile} />;
}
