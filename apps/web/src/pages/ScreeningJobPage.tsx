import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import {
  LIMITS,
  formatDateTimeId,
  type BulkVerificationResult,
  type CandidateResult,
  type CriterionResult,
  type EligibilityStatus,
  type EvidenceStatus,
  type ScreeningJobState,
} from '@aseb/shared';

import { ConfirmDialog } from '../components/ConfirmDialog.js';
import { usePricingQuery, useWalletQuery } from '../lib/credits.js';
import {
  useScreeningJobQuery,
  useScreeningProgressQuery,
  useScreeningResultsQuery,
  useScreeningReportsQuery,
  useUploadCandidatesMutation,
  useCreateScreeningBatchMutation,
  useCancelScreeningMutation,
  useCancelBulkVerificationMutation,
  useExportScreeningReportMutation,
  useRefreshWhenScreeningFinishes,
  useStartScreeningMutation,
  useVerificationEstimateQuery,
  useVerifyCandidateMutation,
  useVerifyAllCandidatesMutation,
  downloadBase64Report,
  isScreeningRunning,
} from '../lib/screening.js';
import { ScreeningStateBadge } from './ScreeningPage.js';

const TERMINAL: readonly ScreeningJobState[] = [
  'COMPLETED',
  'PARTIALLY_COMPLETED',
  'FAILED',
  'CANCELLED',
];

const BATCH_STATE_LABELS: Record<ScreeningJobState, string> = {
  CREATED: 'Draf',
  VALIDATING: 'Memvalidasi',
  QUEUED: 'Dalam antrean',
  PROCESSING: 'Diproses',
  PARTIALLY_COMPLETED: 'Sebagian berhasil',
  COMPLETED: 'Berhasil',
  FAILED: 'Gagal',
  CANCELLED: 'Dibatalkan',
};

const ELIGIBILITY_LABELS: Record<EligibilityStatus, string> = {
  HIGH_MATCH: 'Sesuai',
  CONSIDER: 'Perlu dipertimbangkan',
  LOW_MATCH: 'Kurang sesuai',
  REQUIREMENT_NOT_MET: 'Syarat wajib belum terpenuhi',
};

const STATUS_LABELS: Record<EvidenceStatus, string> = {
  FOUND: 'Bukti ditemukan',
  NOT_FOUND: 'Bukti tidak ditemukan',
  UNCERTAIN: 'Perlu ditinjau',
};

/** Which step the confirmation dialog is asking about. */
type ConfirmationTarget = 'start' | 'links' | 'batch';
type ScoringCancellationSummary = {
  completedCount: number;
  totalCount: number;
  remainingCount: number;
  failedCount: number;
  creditsRefunded: number;
};

/** One line summarising a bulk run: how many of the eligible candidates were actually billed. */
function bulkVerificationNotice(result: BulkVerificationResult): string {
  if (result.cancelled) {
    const processedCount = result.eligibleCount - result.remainingCount;
    return `Proses dihentikan: ${processedCount} dari ${result.eligibleCount} CV selesai. ${result.remainingCount} CV belum dinilai; kredit untuk sisa antrean dikembalikan otomatis. ${result.creditsCharged} kredit digunakan.`;
  }
  if (result.eligibleCount === 0) {
    return 'Tidak ada kandidat yang perlu diverifikasi.';
  }
  return `Verifikasi selesai: ${result.verifiedCount} dari ${result.eligibleCount} kandidat (${result.creditsCharged} kredit).`;
}

/** "Kredit sebelum / sesudah" preview shown inside the confirmation dialog. */
function BalancePreview({ available, cost }: { available: number | null; cost: number }) {
  if (available === null) return null;
  return (
    <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--color-content-muted)]">
      <div className="flex gap-1">
        <dt>Kredit sebelum</dt>
        <dd className="font-medium">{available}</dd>
      </div>
      <div className="flex gap-1">
        <dt>Kredit sesudah</dt>
        <dd className="font-medium">{Math.max(0, available - cost)}</dd>
      </div>
    </dl>
  );
}

function EligibilityBadge({ status }: { status: EligibilityStatus | null }) {
  if (!status)
    return <span className="text-xs text-[var(--color-content-muted)]">belum dinilai</span>;
  return (
    <span
      className={
        status === 'REQUIREMENT_NOT_MET'
          ? 'rounded-full border border-amber-500 px-2 py-0.5 text-xs font-medium text-amber-700'
          : 'rounded-full border border-[var(--color-border-subtle)] px-2 py-0.5 text-xs font-medium'
      }
    >
      {ELIGIBILITY_LABELS[status]}
    </span>
  );
}

function CriterionRow({ criterion }: { criterion: CriterionResult }) {
  return (
    <li className="border-t border-[var(--color-border-subtle)] px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{criterion.criterion}</span>
        <span className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-content-muted)]">
          <span>{criterion.requirementClass}</span>
          {criterion.hardRequirement ? <span className="font-medium">WAJIB</span> : null}
          <span>{STATUS_LABELS[criterion.status]}</span>
          <span>keyakinan {criterion.confidence.toFixed(2)}</span>
          <span>
            nilai {criterion.earnedScore.toFixed(0)} · bobot{' '}
            {(criterion.normalisedWeight * 100).toFixed(1)}%
          </span>
        </span>
      </div>

      {criterion.evidence.length > 0 ? (
        <ul className="mt-1 flex flex-col gap-1">
          {criterion.evidence.map((item, index) => (
            <li
              key={`${criterion.requirementId}-${index}`}
              className="text-xs text-[var(--color-content-muted)]"
            >
              <span className="italic">“{item.quote}”</span>
              {item.page === null ? null : <> · hal. {item.page}</>}
              {' · '}
              {item.source}
              {item.url ? <> · {item.url}</> : null}
            </li>
          ))}
        </ul>
      ) : null}

      {criterion.notes ? <p className="mt-1 text-xs text-amber-700">{criterion.notes}</p> : null}
    </li>
  );
}

function CandidateCard({
  candidate,
  rank,
  jobId,
  showVerificationAction,
  canVerify,
  verificationRunning,
  showScoringAction,
  canScore,
  scoreCredits,
  availableCredits,
  scoringRunning,
  onScore,
}: {
  candidate: CandidateResult;
  rank: number;
  jobId: string;
  showVerificationAction: boolean;
  canVerify: boolean;
  verificationRunning: boolean;
  showScoringAction: boolean;
  canScore: boolean;
  scoreCredits: number | null;
  availableCredits: number | null;
  scoringRunning: boolean;
  onScore: () => void;
}) {
  const verifyCandidate = useVerifyCandidateMutation(jobId);
  const [confirmScore, setConfirmScore] = useState(false);
  const [verified, setVerified] = useState(false);
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const rating = candidate.score === null ? 'belum dinilai' : `${candidate.score}/100`;
  const externalEvidence = [...candidate.githubEvidence, ...candidate.portfolioEvidence];

  return (
    <li className="rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)]">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-col">
          <span className="font-medium">
            #{rank} {candidate.candidateName}
          </span>
          <span className="text-xs text-[var(--color-content-muted)]">
            {candidate.fileName} ·{' '}
            {candidate.processingStatus === 'QUEUED'
              ? 'menunggu penilaian'
              : candidate.processingStatus.toLowerCase()}{' '}
            · verifikasi{' '}
            {candidate.verificationStatus}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-semibold">{rating}</span>
          <EligibilityBadge status={candidate.eligibilityStatus} />
          {showScoringAction ? (
            <button
              type="button"
              className="rounded-lg border border-[var(--color-border-subtle)] px-3 py-1.5 text-xs font-medium disabled:opacity-60"
              disabled={!canScore || scoringRunning}
              title={!canScore ? 'CV ini belum dapat dinilai.' : undefined}
              onClick={() => setConfirmScore(true)}
            >
              {candidate.processingStatus === 'PROCESSING' ? 'Sedang dinilai…' : 'Verifikasi CV'}
            </button>
          ) : null}
          {showVerificationAction && !verified ? (
            <button
              type="button"
              className="rounded-lg border border-[var(--color-border-subtle)] px-3 py-1.5 text-xs font-medium disabled:opacity-60"
              disabled={!canVerify || verificationRunning || verifyCandidate.isPending || scoringRunning}
              title={!canVerify ? 'Verifikasi belum tersedia untuk CV ini.' : undefined}
              onClick={() => {
                setVerificationError(null);
                verifyCandidate.mutate(candidate.candidateId, {
                  onSuccess: () => setVerified(true),
                  onError: (error) => setVerificationError(error.message),
                });
              }}
            >
              {verifyCandidate.isPending ? 'Memverifikasi…' : 'Verifikasi Tautan'}
            </button>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={confirmScore}
        title="Verifikasi CV ini?"
        confirmLabel="Proses"
        busy={scoringRunning}
        confirmDisabled={!canScore || scoreCredits === null}
        onCancel={() => setConfirmScore(false)}
        onConfirm={() => {
          setConfirmScore(false);
          onScore();
        }}
      >
        <p>CV {candidate.candidateName} akan dinilai oleh AI.</p>
        {scoreCredits !== null ? (
          <p className="font-medium">Biaya: {scoreCredits} kredit</p>
        ) : null}
        {scoreCredits !== null && availableCredits !== null ? (
          <BalancePreview available={availableCredits} cost={scoreCredits} />
        ) : (
          <p>Informasi saldo kredit belum tersedia.</p>
        )}
        <p>Kredit dipotong saat pemrosesan CV dimulai. Lanjutkan?</p>
      </ConfirmDialog>

      {verificationError ? (
        <p role="alert" className="px-4 pb-2 text-xs text-red-600">
          {verificationError}
        </p>
      ) : null}

      {candidate.failureReason ? (
        <p className="px-4 pb-2 text-xs text-red-600">{candidate.failureReason}</p>
      ) : null}

      {candidate.summary ? (
        <p className="px-4 pb-2 text-sm text-[var(--color-content-muted)]">{candidate.summary}</p>
      ) : null}

      {candidate.unmetHardRequirements.length > 0 ? (
        <p className="px-4 pb-2 text-xs text-amber-700">
          Syarat wajib belum terpenuhi: {candidate.unmetHardRequirements.join(', ')}. Kandidat tetap
          ditampilkan.
        </p>
      ) : null}

      {externalEvidence.length > 0 ? (
        <div className="px-4 pb-2">
          <p className="text-xs font-medium">Bukti dari tautan publik</p>
          <ul className="mt-1 flex flex-col gap-1">
            {externalEvidence.map((item, index) => (
              <li
                key={`${item.url ?? 'link'}-${index}`}
                className="text-xs text-[var(--color-content-muted)]"
              >
                <span className="italic">“{item.quote}”</span> · {item.source}
                {item.url ? <> · {item.url}</> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {candidate.criteriaResults.length === 0 ? (
        <p className="px-4 pb-3 text-xs text-[var(--color-content-muted)]">
          Belum ada kriteria yang dinilai untuk kandidat ini.
        </p>
      ) : (
        <details className="border-t border-[var(--color-border-subtle)]">
          <summary className="cursor-pointer px-4 py-2 text-sm font-medium">
            Lihat bukti per kriteria ({candidate.criteriaResults.length})
          </summary>
          <ul>
            {candidate.criteriaResults.map((criterion) => (
              <CriterionRow key={criterion.requirementId} criterion={criterion} />
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

/**
 * One screening batch: upload, live progress, ranked evidence and report export.
 *
 * The screen never computes anything: the score, the eligibility and the derived lists come
 * from the API's stored, reproducible result.
 */
export function ScreeningJobPage() {
  const { jobId } = useParams<{ jobId: string }>();
  const job = useScreeningJobQuery(jobId);
  const detail = job.data?.job;
  const [selectedBatchId, setSelectedBatchId] = useState<string | undefined>();
  const selectedBatch =
    detail?.batches.find((batch) => batch.id === selectedBatchId) ??
    detail?.batches.find((batch) => batch.id === detail.currentBatchId) ??
    detail?.batches[0];
  const viewingCurrentBatch = selectedBatch?.id === detail?.currentBatchId;
  const progress = useScreeningProgressQuery(viewingCurrentBatch ? detail : undefined);
  const running = viewingCurrentBatch && isScreeningRunning(detail?.state);
  const start = useStartScreeningMutation(jobId ?? '');
  const cancelScoring = useCancelScreeningMutation(jobId ?? '');
  const verifyAll = useVerifyAllCandidatesMutation(jobId ?? '');
  const cancelBulkVerification = useCancelBulkVerificationMutation(jobId ?? '');
  const results = useScreeningResultsQuery(
    jobId,
    selectedBatch?.id,
    Boolean(selectedBatch),
    running || start.isPending || verifyAll.isPending,
  );
  useRefreshWhenScreeningFinishes(jobId, running);
  const reports = useScreeningReportsQuery(jobId);
  const upload = useUploadCandidatesMutation(jobId ?? '');
  const createBatch = useCreateScreeningBatchMutation(jobId ?? '');
  const exportReport = useExportScreeningReportMutation(jobId ?? '');
  const pricing = usePricingQuery();
  const wallet = useWalletQuery();
  const verificationEstimate = useVerificationEstimateQuery(
    jobId,
    Boolean(viewingCurrentBatch && detail && detail.totalCandidates > 0),
    verifyAll.isPending,
  );

  const [files, setFiles] = useState<File[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<ConfirmationTarget | null>(null);
  const [activeBulkRunId, setActiveBulkRunId] = useState<string | null>(null);
  const [activeScoringRunId, setActiveScoringRunId] = useState<string | null>(null);
  const [activeScoringRunIsBulk, setActiveScoringRunIsBulk] = useState(false);
  const [scoringRunObserved, setScoringRunObserved] = useState(false);
  const [scoringRunBaseline, setScoringRunBaseline] = useState<{
    creditsCharged: number;
    creditsReserved: number;
    queuedCandidates: number;
    failedCandidates: number;
  } | null>(null);
  const [cancellationSummary, setCancellationSummary] =
    useState<ScoringCancellationSummary | null>(null);
  const [cancelRequested, setCancelRequested] = useState(false);

  useEffect(() => {
    if (activeScoringRunId && running) {
      setScoringRunObserved(true);
    } else if (
      activeScoringRunId &&
      !start.isPending &&
      (scoringRunObserved || (detail !== undefined && TERMINAL.includes(detail.state)))
    ) {
      if (cancelRequested && activeScoringRunIsBulk && detail && scoringRunBaseline) {
        const chargedDuringRun = Math.max(
          0,
          detail.creditsCharged - scoringRunBaseline.creditsCharged,
        );
        const creditsRefunded = Math.max(
          0,
          scoringRunBaseline.creditsReserved - chargedDuringRun,
        );
        const remainingCount = detail.queuedCandidates;
        setCancellationSummary({
          completedCount: detail.completedCandidates,
          totalCount: detail.totalCandidates,
          remainingCount,
          failedCount: Math.max(
            0,
            detail.failedCandidates - scoringRunBaseline.failedCandidates,
          ),
          creditsRefunded,
        });
      }
      setActiveScoringRunId(null);
      setActiveScoringRunIsBulk(false);
      setScoringRunObserved(false);
      setScoringRunBaseline(null);
      setCancelRequested(false);
    }
  }, [
    activeScoringRunId,
    activeScoringRunIsBulk,
    cancelRequested,
    detail,
    running,
    scoringRunBaseline,
    scoringRunObserved,
    start.isPending,
  ]);

  if (job.isPending) {
    return <div className="max-w-4xl text-sm">Memuat sesi…</div>;
  }
  if (job.isError) {
    return (
      <div className="max-w-4xl">
        <p role="alert" className="text-sm text-red-600">
          {(job.error as Error).message}
        </p>
      </div>
    );
  }
  if (!detail) return null;
  const loadedDetail = detail;

  const finished = viewingCurrentBatch && TERMINAL.includes(detail.state);
  const batch = upload.data;
  const awaitingStart =
    viewingCurrentBatch && detail.state === 'CREATED' && detail.queuedCandidates > 0;

  // The price is read from the centralized pricing service (admin overrides included), never
  // duplicated here. `available` drops the credits already held by an active reservation.
  const unitCredits =
    pricing.data?.find((item) => item.feature === 'EVIDENCE_VERIFICATION')?.credits ?? null;
  const screeningUnitCredits =
    pricing.data?.find((item) => item.feature === 'HRD_SCREEN_PER_CV')?.credits ?? null;
  const screeningTotalCredits =
    screeningUnitCredits === null ? null : screeningUnitCredits * detail.queuedCandidates;
  const availableCredits = wallet.data?.available ?? null;
  const insufficientToStart =
    screeningTotalCredits !== null &&
    availableCredits !== null &&
    availableCredits < screeningTotalCredits;
  const estimate = verificationEstimate.data;
  const eligibleCandidateIds = new Set(
    estimate?.candidates.map((candidate) => candidate.candidateId),
  );
  const insufficientForOne =
    unitCredits !== null && availableCredits !== null && availableCredits < unitCredits;
  const bulkBlocked =
    estimate === undefined ||
    estimate.disabled ||
    estimate.eligibleCount === 0 ||
    !estimate.sufficient;
  const verifyAllDisabled =
    !viewingCurrentBatch ||
    running ||
    (awaitingStart
      ? screeningTotalCredits === null || insufficientToStart || start.isPending
      : bulkBlocked || verifyAll.isPending || detail.totalCandidates === 0);

  function startScoring(candidateId?: string, isBulk = false): void {
    const runId = globalThis.crypto.randomUUID();
    setCancellationSummary(null);
    setActiveScoringRunId(runId);
    setActiveScoringRunIsBulk(isBulk);
    setScoringRunObserved(false);
    setScoringRunBaseline({
      creditsCharged: loadedDetail.creditsCharged,
      creditsReserved: 0,
      queuedCandidates: candidateId ? 1 : loadedDetail.queuedCandidates,
      failedCandidates: loadedDetail.failedCandidates,
    });
    setCancelRequested(false);
    start.mutate(
      { runId, ...(candidateId ? { candidateId } : {}) },
      {
        onSuccess: (startedJob) => {
          setScoringRunBaseline((baseline) =>
            baseline ? { ...baseline, creditsReserved: startedJob.creditsReserved } : baseline,
          );
          setNotice(
            candidateId
              ? 'Penilaian CV dimulai. Hasil akan muncul setelah selesai.'
              : 'Penilaian CV dimulai. Hasil akan muncul di daftar kandidat.',
          );
          if (!isScreeningRunning(startedJob.state)) {
            setActiveScoringRunId(null);
            setActiveScoringRunIsBulk(false);
            setScoringRunObserved(false);
            setScoringRunBaseline(null);
          }
        },
        onError: (error) => {
          setActiveScoringRunId(null);
          setActiveScoringRunIsBulk(false);
          setScoringRunObserved(false);
          setScoringRunBaseline(null);
          setNotice(error.message);
        },
      },
    );
  }

  async function handleExport(format: 'CSV' | 'PDF'): Promise<void> {
    if (!selectedBatch) return;
    setNotice(null);
    try {
      const report = await exportReport.mutateAsync({ format, batchId: selectedBatch.id });
      downloadBase64Report(report);
      setNotice(`Laporan ${format} dibuat: ${report.fileName}`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Ekspor gagal.');
    }
  }

  function createNextBatch(): void {
    createBatch.mutate(undefined, {
      onSuccess: (nextJob) => {
        upload.reset();
        setFiles([]);
        setSelectedBatchId(nextJob.currentBatchId);
        setNotice(`Batch ${nextJob.currentBatchNumber} siap diisi.`);
      },
      onError: (error) => setNotice(error.message),
    });
  }

  function confirmDialogAction(): void {
    if (confirmation === 'batch') {
      setConfirmation(null);
      createNextBatch();
      return;
    }

    if (confirmation === 'start') {
      setConfirmation(null);
      startScoring(undefined, true);
      return;
    }

    const runId = globalThis.crypto.randomUUID();
    setActiveBulkRunId(runId);
    setCancelRequested(false);
    setConfirmation(null);
    verifyAll.mutate(runId, {
      onSuccess: (result) => {
        setNotice(bulkVerificationNotice(result));
      },
      onError: (error) => {
        setNotice(error.message);
      },
      onSettled: () => {
        setActiveBulkRunId(null);
        setCancelRequested(false);
      },
    });
  }

  function requestScoringCancellation(): void {
    if (!activeScoringRunId || !activeScoringRunIsBulk || cancelRequested) return;

    setCancelRequested(true);
    cancelScoring.mutate(activeScoringRunId, {
      onSuccess: (result) => {
        if (result.requested) {
          setNotice('Pembatalan diminta. Menunggu semua CV yang sedang diproses selesai dinilai…');
        } else {
          setCancelRequested(false);
          setNotice('Proses penilaian sudah selesai.');
        }
      },
      onError: (error) => {
        setCancelRequested(false);
        setNotice(error.message);
      },
    });
  }

  function requestBulkCancellation(): void {
    if (!activeBulkRunId || cancelRequested) return;

    setCancelRequested(true);
    cancelBulkVerification.mutate(activeBulkRunId, {
      onSuccess: (result) => {
        setNotice(
          result.requested
            ? 'Pembatalan diminta. CV yang sedang diproses akan dituntaskan terlebih dahulu.'
            : 'Proses verifikasi sudah selesai.',
        );
      },
      onError: (error) => {
        setCancelRequested(false);
        setNotice(error.message);
      },
    });
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
      <header className="flex flex-col gap-2">
        <Link to="/screening" className="text-sm text-[var(--color-brand)]">
          ← Semua sesi
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{detail.title}</h1>
          {viewingCurrentBatch ? (
            <ScreeningStateBadge state={detail.state} batchNumber={detail.currentBatchNumber} />
          ) : null}
        </div>
        {selectedBatch ? (
          <p className="text-sm font-medium">Detail batch {selectedBatch.batchNumber}</p>
        ) : null}
        <p className="text-sm text-[var(--color-content-muted)]">{detail.description}</p>
        <p className="text-xs text-[var(--color-content-muted)]">
          Konfigurasi skor {detail.scoringConfigurationVersion} · versi preferensi{' '}
          {detail.preferenceVersion} · versi prompt {detail.promptVersion}
        </p>
      </header>

      <section
        aria-labelledby="screening-batch-history-heading"
        className="rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-5"
      >
        <h2 id="screening-batch-history-heading" className="font-medium">
          Riwayat batch
        </h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {[...detail.batches]
            .sort((left, right) => left.batchNumber - right.batchNumber)
            .map((batchOption) => (
              <li key={batchOption.id}>
                <button
                  type="button"
                  aria-pressed={selectedBatch?.id === batchOption.id}
                  disabled={verifyAll.isPending || start.isPending || running}
                  onClick={() => setSelectedBatchId(batchOption.id)}
                  className="flex w-full flex-col gap-2 rounded-lg border border-[var(--color-border-subtle)] p-3 text-left hover:border-[var(--color-brand)] aria-pressed:border-[var(--color-brand)]"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">
                      Batch {batchOption.batchNumber}
                      {batchOption.id === detail.currentBatchId ? ' · aktif' : ''}
                    </span>
                    <span className="rounded-full border border-[var(--color-border-subtle)] px-2 py-0.5 text-xs">
                      {BATCH_STATE_LABELS[batchOption.state]}
                    </span>
                  </span>
                  <span className="text-xs text-[var(--color-content-muted)]">
                    {batchOption.totalCandidates} kandidat · {batchOption.completedCandidates}{' '}
                    berhasil · {batchOption.failedCandidates} gagal
                  </span>
                </button>
              </li>
            ))}
        </ul>
      </section>

      {viewingCurrentBatch ? (
        <section className="rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-5">
          <h2 className="font-medium">Progres</h2>
          {awaitingStart ? (
            <p className="mt-2 text-sm text-[var(--color-content-muted)]">
              {detail.queuedCandidates} CV siap dinilai. Tekan Verifikasi semua untuk memproses antrean.
            </p>
          ) : progress.data ? (
            <>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--color-border-subtle)]">
                <div
                  className="h-full bg-[var(--color-brand)]"
                  style={{ width: `${progress.data.progress.percent}%` }}
                />
              </div>
              <p className="mt-2 text-sm text-[var(--color-content-muted)]">
                {progress.data.progress.completed} selesai · {progress.data.progress.failed} gagal ·{' '}
                {progress.data.progress.queued} antre · {progress.data.progress.processing} diproses
                {progress.data.progress.partialSuccess ? ' · selesai sebagian' : ''}
              </p>
            </>
          ) : (
            <p className="mt-2 text-sm">Belum ada progres.</p>
          )}
        </section>
      ) : null}

      {viewingCurrentBatch && detail.totalCandidates === 0 ? (
        <section className="rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-5">
          <h2 className="font-medium">Unggah batch CV</h2>
          <p className="mt-1 text-sm text-[var(--color-content-muted)]">
            Hingga {LIMITS.MAX_SCREENING_CVS} PDF, atau satu ZIP. Teks diekstrak saat unggah; PDF
            hasil pindai belum didukung.
          </p>
          <input
            className="mt-3 w-full cursor-pointer rounded-lg border border-[var(--color-border-subtle)] bg-transparent px-3 py-2 text-sm file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-[var(--color-surface-muted)] file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-[var(--color-content)] file:transition-colors hover:file:bg-[var(--color-border-subtle)]"
            type="file"
            multiple
            accept=".pdf,.zip"
            aria-label="Berkas CV"
            onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
          />
          <button
            type="button"
            className="mt-3 rounded-lg bg-[var(--color-brand)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            disabled={files.length === 0 || upload.isPending}
            onClick={() =>
              upload.mutate(files, {
                onSuccess: () => setFiles([]),
                onError: (error) => setNotice(error.message),
              })
            }
          >
            {upload.isPending ? 'Mengunggah…' : `Unggah ${files.length || ''} berkas`}
          </button>
          {upload.isError ? (
            <p role="alert" className="mt-2 text-sm text-red-600">
              {(upload.error as Error).message}
            </p>
          ) : null}
          {batch ? (
            <p className="mt-2 text-sm">
              {batch.acceptedCount} diterima, {batch.rejectedCount} ditolak
              {batch.rejected.length > 0
                ? ` (${batch.rejected.map((item) => `${item.fileName}: ${item.message}`).join('; ')})`
                : ''}
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-medium">Hasil</h2>
          <div className="flex flex-wrap items-center gap-2">
            {viewingCurrentBatch ? (
              <>
                <button
                  type="button"
                  className="rounded-lg border border-[var(--color-border-subtle)] px-3 py-1.5 text-sm font-medium disabled:opacity-60"
                  disabled={verifyAllDisabled}
                  onClick={() => setConfirmation(awaitingStart ? 'start' : 'links')}
                >
                  {cancelRequested && (activeScoringRunId || activeBulkRunId)
                    ? 'Menyelesaikan CV Aktif…'
                    : running
                      ? 'Sedang Menilai CV…'
                      : verifyAll.isPending
                      ? 'Sedang Proses Menilai…'
                      : start.isPending
                        ? 'Memulai Penilaian…'
                        : 'Verifikasi semua'}
                </button>
                {running && activeScoringRunId && activeScoringRunIsBulk ? (
                  <button
                    type="button"
                    className="rounded-lg border border-[var(--color-border-subtle)] px-3 py-1.5 text-sm font-medium disabled:opacity-60"
                    disabled={cancelRequested || cancelScoring.isPending}
                    onClick={requestScoringCancellation}
                  >
                    {cancelRequested || cancelScoring.isPending
                      ? 'Menunggu CV Aktif Selesai…'
                      : 'Batalkan Proses Nilai'}
                  </button>
                ) : null}
                {verifyAll.isPending && activeBulkRunId ? (
                  <button
                    type="button"
                    className="rounded-lg border border-[var(--color-border-subtle)] px-3 py-1.5 text-sm font-medium disabled:opacity-60"
                    disabled={cancelRequested || cancelBulkVerification.isPending}
                    onClick={requestBulkCancellation}
                  >
                    {cancelRequested || cancelBulkVerification.isPending
                      ? 'Menunggu CV Aktif Selesai…'
                      : 'Batalkan Proses Nilai'}
                  </button>
                ) : null}
                {(finished || awaitingStart) && detail.totalCandidates > 0 ? (
                  <button
                    type="button"
                    className="rounded-lg border border-[var(--color-border-subtle)] px-3 py-1.5 text-sm font-medium disabled:opacity-60"
                    disabled={createBatch.isPending || verifyAll.isPending || start.isPending}
                    onClick={() => setConfirmation('batch')}
                  >
                    {createBatch.isPending ? 'Membuat batch…' : 'Tambah Batch Baru'}
                  </button>
                ) : null}
              </>
            ) : null}
            <button
              type="button"
              className="rounded-lg border border-[var(--color-border-subtle)] px-3 py-1.5 text-sm font-medium disabled:opacity-60"
              disabled={
                exportReport.isPending ||
                !selectedBatch ||
                selectedBatch.totalCandidates === 0 ||
                (viewingCurrentBatch && awaitingStart)
              }
              onClick={() => void handleExport('CSV')}
            >
              Ekspor CSV
            </button>
            <button
              type="button"
              className="rounded-lg border border-[var(--color-border-subtle)] px-3 py-1.5 text-sm font-medium disabled:opacity-60"
              disabled={
                exportReport.isPending ||
                !selectedBatch ||
                selectedBatch.totalCandidates === 0 ||
                (viewingCurrentBatch && awaitingStart)
              }
              onClick={() => void handleExport('PDF')}
            >
              Ekspor PDF
            </button>
          </div>
        </div>

        {viewingCurrentBatch && awaitingStart && screeningTotalCredits !== null ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-content-muted)]">
            <span>Penilaian CV: {screeningUnitCredits} kredit/CV</span>
            {availableCredits !== null ? <span>Saldo: {availableCredits} kredit</span> : null}
            <span>
              {detail.queuedCandidates} CV · total {screeningTotalCredits} kredit
            </span>
          </p>
        ) : null}

        {viewingCurrentBatch && awaitingStart && insufficientToStart ? (
          <p role="alert" className="text-sm text-red-600">
            Kredit tidak cukup: butuh {screeningTotalCredits} kredit, tersedia {availableCredits}{' '}
            kredit.
          </p>
        ) : null}

        {viewingCurrentBatch && !awaitingStart && unitCredits !== null ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-content-muted)]">
            <span>Verifikasi tautan: {unitCredits} kredit/kandidat</span>
            {availableCredits !== null ? <span>Saldo: {availableCredits} kredit</span> : null}
            {estimate ? (
              <span>
                {estimate.eligibleCount} kandidat belum dinilai · total {estimate.totalCredits}{' '}
                kredit
              </span>
            ) : null}
          </p>
        ) : null}

        {viewingCurrentBatch &&
        !awaitingStart &&
        estimate &&
        estimate.eligibleCount > 0 &&
        !estimate.sufficient ? (
          <p role="alert" className="text-sm text-red-600">
            Kredit tidak cukup: butuh {estimate.totalCredits} kredit, tersedia {estimate.available}{' '}
            kredit.
          </p>
        ) : null}

        {viewingCurrentBatch && estimate?.disabled ? (
          <p className="text-sm text-[var(--color-content-muted)]">
            Verifikasi bukti sedang dinonaktifkan.
          </p>
        ) : null}

        {viewingCurrentBatch &&
        !awaitingStart &&
        insufficientForOne &&
        (estimate === undefined || estimate.eligibleCount === 0) ? (
          <p role="alert" className="text-sm text-red-600">
            Kredit tidak cukup untuk verifikasi (butuh {unitCredits} kredit, tersedia{' '}
            {availableCredits} kredit).
          </p>
        ) : null}

        {notice ? <p className="text-sm text-[var(--color-content-muted)]">{notice}</p> : null}
        {createBatch.isError ? (
          <p role="alert" className="text-sm text-red-600">
            {createBatch.error.message}
          </p>
        ) : null}
        {results.isError ? (
          <p role="alert" className="text-sm text-red-600">
            {(results.error as Error).message}
          </p>
        ) : null}

        {viewingCurrentBatch && detail.totalCandidates === 0 ? (
          <p className="text-sm text-[var(--color-content-muted)]">
            Belum ada kandidat yang diunggah.
          </p>
        ) : results.isPending ? (
          <p className="text-sm">Memuat hasil…</p>
        ) : (results.data?.results.candidates.length ?? 0) === 0 ? (
          <p className="text-sm text-[var(--color-content-muted)]">Belum ada hasil.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {results.data?.results.candidates.map((candidate, index) => (
              <CandidateCard
                key={candidate.candidateId}
                candidate={candidate}
                rank={index + 1}
                jobId={jobId ?? ''}
                showVerificationAction={
                  viewingCurrentBatch &&
                  candidate.processingStatus === 'COMPLETED' &&
                  candidate.verificationStatus === 'NOT_CHECKED'
                }
                canVerify={
                  estimate !== undefined &&
                  !estimate.disabled &&
                  estimate.available >= estimate.unitCredits &&
                  eligibleCandidateIds.has(candidate.candidateId)
                }
                verificationRunning={verifyAll.isPending || running}
                showScoringAction={
                  viewingCurrentBatch &&
                  ['QUEUED', 'PROCESSING'].includes(candidate.processingStatus)
                }
                canScore={
                  detail.state === 'CREATED' &&
                  !running &&
                  screeningUnitCredits !== null &&
                  availableCredits !== null &&
                  availableCredits >= screeningUnitCredits
                }
                scoreCredits={screeningUnitCredits}
                availableCredits={availableCredits}
                scoringRunning={running || start.isPending}
                onScore={() => startScoring(candidate.candidateId)}
              />
            ))}
          </ul>
        )}

        {results.data ? (
          <p className="text-xs text-[var(--color-content-muted)]">
            {results.data.results.methodologyNote}
          </p>
        ) : null}
      </section>

      {reports.data && reports.data.reports.total > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-medium">Riwayat laporan</h2>
          <ul className="text-sm">
            {reports.data.reports.items.map((report) => (
              <li key={report.id} className="text-[var(--color-content-muted)]">
                {report.fileName} · {report.format} · {formatDateTimeId(report.createdAt)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {confirmation ? (
        <ConfirmDialog
          open
          title={
            confirmation === 'start'
              ? 'Mulai penilaian CV'
              : confirmation === 'batch'
                ? 'Tambah batch baru?'
                : 'Konfirmasi verifikasi semua'
          }
          confirmLabel={confirmation === 'batch' ? 'Proses' : 'Lanjutkan'}
          busy={verifyAll.isPending || start.isPending || createBatch.isPending}
          confirmDisabled={
            confirmation === 'batch'
              ? false
              : confirmation === 'start'
                ? verifyAllDisabled
                : bulkBlocked
          }
          onCancel={() => setConfirmation(null)}
          onConfirm={confirmDialogAction}
        >
          {confirmation === 'batch' ? (
            <>
              {detail.queuedCandidates > 0 ? (
                <p role="alert">
                  Ada {detail.queuedCandidates} CV yang belum dinilai. Jika melanjutkan, CV
                  tersebut akan terlewatkan dari proses batch ini.
                </p>
              ) : (
                <p>Semua CV pada batch ini sudah selesai dinilai.</p>
              )}
              <p>
                Batch sebelumnya tetap tersimpan dan dapat diekspor sebagai CSV atau PDF.
              </p>
              <p>Lanjut membuat batch baru?</p>
            </>
          ) : null}

          {confirmation === 'start' && screeningTotalCredits !== null ? (
            <>
              <p>{detail.queuedCandidates} CV akan dinilai oleh AI</p>
              <p>Biaya: {screeningUnitCredits} kredit/CV</p>
              <p className="font-medium">Total: {screeningTotalCredits} kredit</p>
              <p>CV yang gagal diproses tidak ditagihkan. Lanjutkan?</p>
              <BalancePreview available={availableCredits} cost={screeningTotalCredits} />
            </>
          ) : null}

          {confirmation === 'links' && estimate ? (
            <>
              <p>{estimate.eligibleCount} kandidat belum dinilai</p>
              <p>Biaya: {estimate.unitCredits} kredit/kandidat</p>
              <p className="font-medium">Total: {estimate.totalCredits} kredit</p>
              <p>
                Verifikasi tautan {estimate.eligibleCount} kandidat akan menggunakan total{' '}
                {estimate.totalCredits} kredit. Lanjutkan?
              </p>
              <BalancePreview available={availableCredits} cost={estimate.totalCredits} />
            </>
          ) : null}
        </ConfirmDialog>
      ) : null}
      {cancellationSummary ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="screening-cancellation-summary-title"
            className="w-full max-w-md rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-5 shadow-lg"
          >
            <h2 id="screening-cancellation-summary-title" className="text-lg font-semibold">
              Ringkasan pembatalan
            </h2>
            <div className="mt-2 flex flex-col gap-2 text-sm">
              <p>
                Berhasil dinilai: {cancellationSummary.completedCount} dari{' '}
                {cancellationSummary.totalCount} CV.
              </p>
              <p>Belum diproses: {cancellationSummary.remainingCount} CV.</p>
              <p>
                Saldo dikembalikan: {cancellationSummary.creditsRefunded} kredit.
              </p>
              {cancellationSummary.failedCount > 0 ? (
                <p>
                  {cancellationSummary.failedCount} CV gagal dinilai dan kreditnya juga
                  dikembalikan.
                </p>
              ) : null}
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                className="rounded-lg bg-[var(--color-brand)] px-3 py-1.5 text-sm font-medium text-white"
                onClick={() => setCancellationSummary(null)}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
