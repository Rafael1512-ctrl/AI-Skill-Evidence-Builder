import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SCREENING_METHODOLOGY_NOTE } from '@aseb/shared';

import { AuthProvider } from '../lib/auth.js';
import {
  configureSupabaseEnv,
  resetSupabaseMock,
  setSupabaseSession,
} from '../test/supabase-mock.js';
import { ScreeningJobPage } from './ScreeningJobPage.js';

vi.mock('@supabase/supabase-js', async () => {
  const mock = await import('../test/supabase-mock.js');
  return { createClient: mock.createClientMock } as unknown;
});

const PROFILE = {
  id: 'user-1',
  email: 'siti@example.com',
  emailVerified: true,
  role: 'USER',
  fullName: 'Siti',
  headline: null,
  phone: null,
  location: null,
  avatarUrl: null,
  linkedinUrl: null,
  githubUrl: null,
  portfolioUrl: null,
  githubUsername: null,
  hasPassword: true,
  googleConnected: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const JOB_SUMMARY = {
  id: 'job-1',
  title: 'Backend Engineer',
  currentBatchId: 'batch-1',
  currentBatchNumber: 1,
  state: 'COMPLETED',
  totalCandidates: 2,
  queuedCandidates: 0,
  processingCandidates: 0,
  completedCandidates: 2,
  failedCandidates: 0,
  creditsReserved: 0,
  creditsCharged: 2,
  categoryWeights: null,
  scoringConfigurationVersion: '1.0.0',
  preferenceVersion: 0,
  createdAt: '2026-09-26T09:00:00.000Z',
  startedAt: '2026-09-26T09:01:00.000Z',
  completedAt: '2026-09-26T09:05:00.000Z',
};

const JOB_DETAIL = {
  ...JOB_SUMMARY,
  batches: [
    {
      id: 'batch-1',
      batchNumber: 1,
      state: 'COMPLETED',
      totalCandidates: 2,
      completedCandidates: 2,
      failedCandidates: 0,
    },
  ],
  description: 'Kami mencari backend engineer berpengalaman dengan Node.js dan PostgreSQL.',
  screeningNotes: null,
  requirementVersion: 1,
  promptVersion: 'HRD_SCREENING_V1',
  failureReason: null,
  cancelledAt: null,
  updatedAt: '2026-09-26T09:05:00.000Z',
  requirements: [
    {
      id: 'req-1',
      sortOrder: 1,
      text: 'Pengalaman Node.js',
      category: 'TECHNICAL_SKILLS',
      requirementClass: 'REQUIRED',
      weight: 60,
      hardRequirement: true,
    },
  ],
};

const CRITERION_FOUND = {
  requirementId: 'req-1',
  criterion: 'Pengalaman Node.js',
  category: 'TECHNICAL_SKILLS',
  requirementClass: 'REQUIRED',
  weight: 60,
  normalisedWeight: 1,
  hardRequirement: true,
  status: 'FOUND',
  verificationStatus: 'NOT_CHECKED',
  confidence: 0.9,
  earnedScore: 100,
  evidence: [
    {
      quote: 'lima tahun pengalaman Node.js',
      source: 'CV',
      page: null,
      url: null,
      note: null,
    },
  ],
  notes: '',
};

const CANDIDATE_ANDI = {
  candidateId: 'cand-1',
  candidateName: 'Andi Pratama',
  fileName: 'andi.pdf',
  processingStatus: 'COMPLETED',
  score: 100,
  eligibilityStatus: 'HIGH_MATCH',
  criteriaResults: [CRITERION_FOUND],
  requiredCriteria: [CRITERION_FOUND],
  preferredCriteria: [],
  bonusCriteria: [],
  evidence: CRITERION_FOUND.evidence,
  strengths: ['Pengalaman Node.js'],
  gaps: [],
  uncertainties: [],
  unmetHardRequirements: [],
  portfolioEvidence: [],
  githubEvidence: [],
  verificationStatus: 'NOT_CHECKED',
  summary: 'Ringkasan hasil untuk Andi.',
  generatedAt: '2026-09-26T09:05:00.000Z',
  scoringConfigurationVersion: '1.0.0',
  preferenceVersion: 0,
  failureReason: null,
};

const CANDIDATE_BUDI = {
  ...CANDIDATE_ANDI,
  candidateId: 'cand-2',
  candidateName: 'Budi Santoso',
  fileName: 'budi.pdf',
  score: null,
  eligibilityStatus: 'REQUIREMENT_NOT_MET',
  criteriaResults: [
    {
      ...CRITERION_FOUND,
      status: 'NOT_FOUND',
      confidence: 0.2,
      earnedScore: 0,
      evidence: [],
      notes: 'Ekstraksi tidak memberikan putusan untuk kriteria ini.',
    },
  ],
  requiredCriteria: [],
  evidence: [],
  strengths: [],
  gaps: ['Pengalaman Node.js'],
  unmetHardRequirements: ['Pengalaman Node.js'],
  summary: 'Tidak ada bukti pendukung.',
};

const fetchMock = vi.fn();

const PRICING = [
  {
    feature: 'HRD_SCREEN_PER_CV',
    credits: 1,
    label: 'Screening per CV',
    description: 'Penilaian satu CV kandidat.',
    isOverride: false,
    sortOrder: 10,
    updatedAt: null,
  },
  {
    feature: 'EVIDENCE_VERIFICATION',
    credits: 2,
    label: 'Verifikasi Bukti',
    description: 'Pemeriksaan bukti tambahan seperti GitHub atau portofolio untuk satu CV.',
    isOverride: false,
    sortOrder: 60,
    updatedAt: null,
  },
];

function walletBody({
  available = 10,
  balance = available,
  reserved = 0,
}: { available?: number; balance?: number; reserved?: number } = {}) {
  return {
    data: {
      id: 'wallet-1',
      userId: 'user-1',
      balance,
      reserved,
      available,
      lifetimeCreditsIn: balance,
      lifetimeCreditsSpent: 0,
      updatedAt: '2026-09-26T00:00:00.000Z',
    },
  };
}

function estimateBody(
  overrides: Partial<{
    disabled: boolean;
    unitCredits: number;
    eligibleCount: number;
    totalCredits: number;
    available: number;
    sufficient: boolean;
    shortfall: number;
    candidates: Array<{ candidateId: string; candidateName: string }>;
  }> = {},
) {
  const available = overrides.available ?? 10;
  const totalCredits = overrides.totalCredits ?? 4;
  return {
    data: {
      estimate: {
        feature: 'EVIDENCE_VERIFICATION',
        disabled: overrides.disabled ?? false,
        unitCredits: overrides.unitCredits ?? 2,
        eligibleCount: overrides.eligibleCount ?? 2,
        totalCredits,
        alreadyVerifiedCount: 0,
        inProgressCount: 0,
        noLinkCount: 0,
        balance: available,
        reserved: 0,
        available,
        sufficient: overrides.sufficient ?? true,
        shortfall: overrides.shortfall ?? 0,
        candidates: overrides.candidates ?? [
          { candidateId: 'cand-1', candidateName: 'Andi Pratama' },
          { candidateId: 'cand-2', candidateName: 'Budi Santoso' },
        ],
      },
    },
  };
}

function jsonResponse(payload: unknown) {
  return {
    ok: true,
    status: 200,
    json: async () => payload,
  };
}

function respondWith({
  job = JOB_DETAIL,
  candidates = [CANDIDATE_ANDI, CANDIDATE_BUDI],
  wallet,
  estimate,
  bulkResponse,
}: {
  job?: unknown;
  candidates?: unknown[];
  wallet?: Parameters<typeof walletBody>[0];
  estimate?: Parameters<typeof estimateBody>[0];
  bulkResponse?: () => Promise<ReturnType<typeof jsonResponse>>;
} = {}) {
  let activeJob = job as Record<string, unknown>;
  let activeCandidates = candidates;
  fetchMock.mockImplementation(
    async (url: string, init?: { method?: string; body?: BodyInit | null }) => {
      if (url.includes('/api/profile')) {
        return jsonResponse({
          data: {
            profile: PROFILE,
            googleLink: { supported: false, reason: null, method: null, redirectTo: null },
          },
        });
      }
      if (url.includes('/api/credits/pricing')) {
        return jsonResponse({ data: PRICING });
      }
      if (url.includes('/api/credits/wallet')) {
        return jsonResponse(walletBody(wallet));
      }
      if (url.endsWith('/start') && init?.method === 'POST') {
        const requestBody = JSON.parse(String(init.body ?? '{}')) as { candidateId?: string };
        activeJob = {
          ...activeJob,
          state: 'QUEUED',
          creditsReserved:
            (Number(activeJob.queuedCandidates ?? 0) || 1) *
            (PRICING.find((item) => item.feature === 'HRD_SCREEN_PER_CV')?.credits ?? 1),
        };
        if (requestBody.candidateId) {
          activeCandidates = activeCandidates.map((candidate) =>
            (candidate as { candidateId?: string }).candidateId === requestBody.candidateId
              ? { ...candidate, processingStatus: 'COMPLETED' }
              : candidate,
          );
          activeJob = {
            ...activeJob,
            state: 'COMPLETED',
            queuedCandidates: Math.max(0, Number(activeJob.queuedCandidates ?? 0) - 1),
            completedCandidates: Number(activeJob.completedCandidates ?? 0) + 1,
          };
        }
        return jsonResponse({ data: { job: activeJob } });
      }
      if (url.endsWith('/batches') && init?.method === 'POST') {
        activeJob = {
          ...activeJob,
          currentBatchId: 'batch-2',
          currentBatchNumber: 2,
          batches: [
            {
              id: 'batch-2',
              batchNumber: 2,
              state: 'CREATED',
              totalCandidates: 0,
              completedCandidates: 0,
              failedCandidates: 0,
            },
            ...activeJob.batches,
          ],
          state: 'CREATED',
          totalCandidates: 0,
          queuedCandidates: 0,
          completedCandidates: 0,
          failedCandidates: 0,
          creditsCharged: 0,
          startedAt: null,
          completedAt: null,
        };
        return jsonResponse({ data: { job: activeJob } });
      }
      if (url.includes('/verification/estimate')) {
        return jsonResponse(estimateBody(estimate));
      }
      if (url.endsWith('/verification/cancel') && init?.method === 'POST') {
        return jsonResponse({
          data: { cancellation: { runId: 'bulk-run', requested: true } },
        });
      }
      if (url.endsWith('/start/cancel') && init?.method === 'POST') {
        const requestBody = JSON.parse(String(init.body ?? '{}')) as { runId: string };
        activeJob = {
          ...activeJob,
          state: 'CREATED',
          queuedCandidates: Math.max(0, Number(activeJob.queuedCandidates ?? 0) - 1),
          completedCandidates: Number(activeJob.completedCandidates ?? 0) + 1,
          creditsCharged: Number(activeJob.creditsCharged ?? 0) + 1,
          creditsReserved: 0,
        };
        return jsonResponse({
          data: { cancellation: { runId: requestBody.runId, requested: true } },
        });
      }
      if (
        url.includes('/candidates/') &&
        url.endsWith('/verification') &&
        init?.method === 'POST'
      ) {
        return jsonResponse({
          data: {
            verification: {
              candidateId: 'cand-1',
              verificationStatus: 'SUPPORTED',
              links: [],
              creditsCharged: 2,
              disabled: false,
            },
          },
        });
      }
      if (url.endsWith('/verification') && init?.method === 'POST') {
        if (bulkResponse) return bulkResponse();
        return jsonResponse({
          data: {
            verification: {
              jobId: 'job-1',
              feature: 'EVIDENCE_VERIFICATION',
              unitCredits: 2,
              eligibleCount: 2,
              verifiedCount: 2,
              creditsCharged: 4,
              cancelled: false,
              remainingCount: 0,
              results: [],
            },
          },
        });
      }
      if (url.includes('/progress')) {
        return jsonResponse({
          data: {
            progress: {
              jobId: 'job-1',
              state: 'COMPLETED',
              total: 2,
              completed: 2,
              failed: 0,
              processing: 0,
              queued: 0,
              percent: 100,
              partialSuccess: false,
              finished: true,
            },
          },
        });
      }
      if (url.includes('/results')) {
        const selectedCandidates =
          activeJob.currentBatchId === 'batch-2' && url.includes('batchId=batch-1')
            ? [CANDIDATE_BUDI]
            : candidates;
        const selectedBatch =
          activeJob.currentBatchId === 'batch-2' && url.includes('batchId=batch-1')
            ? { id: 'batch-1', batchNumber: 1 }
            : {
                id: activeJob.currentBatchId,
                batchNumber: activeJob.currentBatchNumber,
              };
        return jsonResponse({
          data: {
            results: {
              job: JOB_SUMMARY,
              batch: selectedBatch,
              methodologyNote: SCREENING_METHODOLOGY_NOTE,
              candidates:
                activeJob.currentBatchId === 'batch-2' && url.includes('batchId=batch-1')
                  ? selectedCandidates
                  : activeCandidates,
            },
          },
        });
      }
      if (url.includes('/reports') && init?.method === 'POST') {
        const requestBody = JSON.parse(String(init.body ?? '{}')) as {
          format: 'CSV' | 'PDF';
        };
        return jsonResponse({
          data: {
            report: {
              id: 'report-1',
              jobId: 'job-1',
              format: requestBody.format,
              fileName: `laporan-screening-backend.${requestBody.format.toLowerCase()}`,
              mimeType:
                requestBody.format === 'CSV' ? 'text/csv; charset=utf-8' : 'application/pdf',
              sizeBytes: 1,
              contentHash: 'a'.repeat(64),
              createdAt: '2026-09-26T09:06:00.000Z',
              contentBase64: 'YQ==',
              creditsCharged: 0,
            },
          },
        });
      }
      if (url.includes('/reports')) {
        return jsonResponse({ data: { reports: { items: [], page: 1, pageSize: 10, total: 0 } } });
      }
      return jsonResponse({ data: { job: activeJob } });
    },
  );
}

function renderJobPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/screening/job-1']}>
          <Routes>
            <Route path="/screening/:jobId" element={<ScreeningJobPage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('ScreeningJobPage', () => {
  beforeEach(() => {
    resetSupabaseMock();
    configureSupabaseEnv();
    setSupabaseSession({ access_token: 'token-1' });
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('renders the ranked results with the deterministic score and evidence', async () => {
    respondWith();
    renderJobPage();

    expect(await screen.findByText(/#1 Andi Pratama/)).toBeInTheDocument();
    expect(screen.getByText('100/100')).toBeInTheDocument();
    expect(screen.getByText('Sesuai')).toBeInTheDocument();
    // The evidence panel is collapsed, so its contents appear once expanded.
    expect(screen.getAllByText(/Lihat bukti per kriteria/)).toHaveLength(2);
    expect(screen.getByText(/lima tahun pengalaman Node\.js/)).toBeInTheDocument();
    expect(screen.getByText('Bukti ditemukan')).toBeInTheDocument();
    expect(screen.getByText('Ringkasan hasil untuk Andi.')).toBeInTheDocument();
    expect(
      screen.getByText(new RegExp(SCREENING_METHODOLOGY_NOTE.slice(0, 40))),
    ).toBeInTheDocument();
    // HRD screening has no testimonials, even for a completed session.
    expect(screen.queryByRole('button', { name: 'Kirim testimoni' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Testimoni')).not.toBeInTheDocument();
  });

  it('selects a previous batch and loads its results without current-batch actions', async () => {
    const historicalJob = {
      ...JOB_DETAIL,
      currentBatchId: 'batch-2',
      currentBatchNumber: 2,
      batches: [
        {
          id: 'batch-2',
          batchNumber: 2,
          state: 'CANCELLED',
          totalCandidates: 13,
          completedCandidates: 0,
          failedCandidates: 13,
        },
        {
          id: 'batch-1',
          batchNumber: 1,
          state: 'COMPLETED',
          totalCandidates: 2,
          completedCandidates: 2,
          failedCandidates: 0,
        },
      ],
      totalCandidates: 1,
    };
    respondWith({ job: historicalJob, candidates: [CANDIDATE_ANDI] });
    const user = userEvent.setup();
    renderJobPage();

    expect(await screen.findByText(/Andi Pratama/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Batch 2.*Dibatalkan/ })).toBeInTheDocument();
    expect(screen.getByText('13 kandidat · 0 berhasil · 13 gagal')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Batch 1.*Berhasil/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Batalkan batch/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Batch 1.*Berhasil/ }));

    expect(await screen.findByText(/Budi Santoso/)).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).endsWith('/results?batchId=batch-1')),
    ).toBe(true);
    expect(screen.getByRole('button', { name: 'Ekspor CSV' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Ekspor PDF' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Tambah Batch Baru' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Verifikasi semua' })).not.toBeInTheDocument();

    Object.defineProperty(URL, 'createObjectURL', {
      writable: true,
      value: vi.fn(() => 'blob:screening-report'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      writable: true,
      value: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    await user.click(screen.getByRole('button', { name: 'Ekspor CSV' }));
    await waitFor(() => {
      const exportCall = fetchMock.mock.calls.find(
        ([url, init]) => String(url).endsWith('/reports') && init?.method === 'POST',
      );
      expect(exportCall).toBeDefined();
      const body = JSON.parse(String(exportCall?.[1]?.body)) as {
        format: string;
        batchId: string;
      };
      expect(body).toEqual({ format: 'CSV', batchId: 'batch-1' });
    });
  });

  it('keeps a candidate with an unmet hard requirement visible', async () => {
    respondWith();
    renderJobPage();

    expect(await screen.findByText(/#2 Budi Santoso/)).toBeInTheDocument();
    expect(screen.getByText('Syarat wajib belum terpenuhi')).toBeInTheDocument();
    expect(screen.getAllByText(/Pengalaman Node\.js/).length).toBeGreaterThan(0);
    expect(
      screen.getByText(
        /Syarat wajib belum terpenuhi: Pengalaman Node\.js\. Kandidat tetap ditampilkan\./,
      ),
    ).toBeInTheDocument();
  });

  it('labels an unscored candidate instead of showing a zero', async () => {
    respondWith();
    renderJobPage();

    await screen.findByText(/#2 Budi Santoso/);

    expect(screen.getByText('belum dinilai')).toBeInTheDocument();
    expect(screen.queryByText('0/100')).not.toBeInTheDocument();
  });

  it('shows the upload form while a batch has no candidates', async () => {
    respondWith({
      job: {
        ...JOB_DETAIL,
        state: 'CREATED',
        totalCandidates: 0,
        completedCandidates: 0,
        creditsCharged: 0,
      },
      candidates: [],
    });
    renderJobPage();

    expect(await screen.findByText('Unggah batch CV')).toBeInTheDocument();
    expect(screen.getByLabelText('Berkas CV')).toBeInTheDocument();
    expect(screen.getByText(/Hingga 50 PDF, atau satu ZIP/)).toBeInTheDocument();
  });

  it('creates the next sequential batch from the completed session', async () => {
    const user = userEvent.setup();
    respondWith();
    renderJobPage();

    await user.click(await screen.findByRole('button', { name: 'Tambah Batch Baru' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleName('Tambah batch baru?');
    expect(dialog).toHaveTextContent('Semua CV pada batch ini sudah selesai dinilai.');
    expect(screen.getByRole('button', { name: 'Proses' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Batal' })).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) =>
          String(url).endsWith('/api/screening/jobs/job-1/batches') && init?.method === 'POST',
      ),
    ).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Proses' }));

    expect(await screen.findByText('Batch 2 siap diisi.')).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) =>
          String(url).endsWith('/api/screening/jobs/job-1/batches') && init?.method === 'POST',
      ),
    ).toBe(true);
    expect(await screen.findByText('Unggah batch CV')).toBeInTheDocument();
  });

  it('surfaces a failed results request instead of an empty table', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/api/profile')) {
        return jsonResponse({
          data: {
            profile: PROFILE,
            googleLink: { supported: false, reason: null, method: null, redirectTo: null },
          },
        });
      }
      if (url.includes('/results')) {
        return {
          ok: false,
          status: 500,
          json: async () => ({ error: { code: 'INTERNAL_ERROR', message: 'Gagal memuat hasil.' } }),
        };
      }
      if (url.includes('/reports')) {
        return jsonResponse({ data: { reports: { items: [], page: 1, pageSize: 10, total: 0 } } });
      }
      return jsonResponse({ data: { job: JOB_DETAIL } });
    });
    renderJobPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Gagal memuat hasil.');
  });

  it('shows verified link evidence without a link verification button', async () => {
    const withEvidence = {
      ...CANDIDATE_ANDI,
      verificationStatus: 'SUPPORTED',
      githubEvidence: [
        {
          quote: 'Repository publik berisi proyek Node.js.',
          source: 'GITHUB',
          page: null,
          url: 'https://github.com/andi',
          note: null,
        },
      ],
    };
    respondWith({
      candidates: [withEvidence],
      estimate: { eligibleCount: 0, totalCredits: 0, available: 10, candidates: [] },
    });

    renderJobPage();

    expect(await screen.findByText('Bukti dari tautan publik')).toBeInTheDocument();
    expect(screen.getByText(/Repository publik berisi proyek Node\.js\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Verifikasi Tautan' })).not.toBeInTheDocument();
  });

  it('shows the price and the balance before the link check is started', async () => {
    respondWith();
    renderJobPage();

    expect(await screen.findByText('Verifikasi tautan: 2 kredit/kandidat')).toBeInTheDocument();
    expect(screen.getByText('Saldo: 10 kredit')).toBeInTheDocument();
    expect(
      await screen.findByText('2 kandidat belum dinilai · total 4 kredit'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Verifikasi semua' })).toBeEnabled();
  });

  describe('a batch that was uploaded but not started', () => {
    const WAITING_JOB = {
      ...JOB_DETAIL,
      state: 'CREATED',
      completedCandidates: 0,
      queuedCandidates: 2,
      creditsCharged: 0,
      startedAt: null,
      completedAt: null,
    };
    const WAITING_CANDIDATES = [
      {
        ...CANDIDATE_ANDI,
        processingStatus: 'QUEUED',
        score: null,
        eligibilityStatus: null,
        criteriaResults: [],
      },
    ];

    function startCalls() {
      return fetchMock.mock.calls.filter(
        ([url, init]) => String(url).includes('/jobs/job-1/start') && init?.method === 'POST',
      );
    }

    it('lists the CVs and runs nothing until the recruiter confirms', async () => {
      const user = userEvent.setup();
      respondWith({ job: WAITING_JOB, candidates: WAITING_CANDIDATES });
      renderJobPage();

      expect(await screen.findByText(/#1 Andi Pratama/)).toBeInTheDocument();
      expect(screen.getByText(/menunggu penilaian/)).toBeInTheDocument();
      expect(screen.getByText(/2 CV siap/)).toBeInTheDocument();
      expect(await screen.findByText('Penilaian CV: 1 kredit/CV')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Ekspor CSV' })).toBeDisabled();
      expect(startCalls()).toHaveLength(0);

      await user.click(screen.getByRole('button', { name: 'Verifikasi semua' }));

      const dialog = await screen.findByRole('dialog');
      expect(dialog).toHaveTextContent('2 CV akan dinilai oleh AI');
      expect(dialog).toHaveTextContent('Total: 2 kredit');
      expect(startCalls()).toHaveLength(0);

      await user.click(screen.getByRole('button', { name: 'Lanjutkan' }));

      await waitFor(() => {
        expect(startCalls()).toHaveLength(1);
      });
      // The link check belongs to the next step, not to this press.
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) =>
            String(url).includes('/jobs/job-1/verification') && init?.method === 'POST',
        ),
      ).toBe(false);
    });

    it('does not start when the recruiter cancels the confirmation', async () => {
      const user = userEvent.setup();
      respondWith({ job: WAITING_JOB, candidates: WAITING_CANDIDATES });
      renderJobPage();

      await screen.findByText('Penilaian CV: 1 kredit/CV');
      await user.click(screen.getByRole('button', { name: 'Verifikasi semua' }));
      await user.click(await screen.findByRole('button', { name: 'Batal' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(startCalls()).toHaveLength(0);
    });

    it('blocks the start and explains why when the balance is too low', async () => {
      respondWith({
        job: WAITING_JOB,
        candidates: WAITING_CANDIDATES,
        wallet: { available: 1, balance: 1 },
      });
      renderJobPage();

      expect(
        await screen.findByText(/Kredit tidak cukup: butuh 2 kredit, tersedia 1 kredit\./),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Verifikasi semua' })).toBeDisabled();
    });

    it('warns about unscored CVs before opening the next batch', async () => {
      const user = userEvent.setup();
      respondWith({ job: WAITING_JOB, candidates: WAITING_CANDIDATES });
      renderJobPage();

      const addBatch = await screen.findByRole('button', { name: 'Tambah Batch Baru' });
      expect(addBatch).toBeEnabled();

      await user.click(addBatch);

      const dialog = await screen.findByRole('dialog');
      expect(dialog).toHaveAccessibleName('Tambah batch baru?');
      expect(dialog).toHaveTextContent(
        'Ada 2 CV yang belum dinilai. Jika melanjutkan, CV tersebut akan terlewatkan dari proses batch ini.',
      );
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) =>
            String(url).endsWith('/api/screening/jobs/job-1/batches') && init?.method === 'POST',
        ),
      ).toBe(false);

      await user.click(screen.getByRole('button', { name: 'Batal' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) =>
            String(url).endsWith('/api/screening/jobs/job-1/batches') && init?.method === 'POST',
        ),
      ).toBe(false);

      await user.click(addBatch);
      await user.click(await screen.findByRole('button', { name: 'Proses' }));

      expect(await screen.findByText('Batch 2 siap diisi.')).toBeInTheDocument();
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) =>
            String(url).endsWith('/api/screening/jobs/job-1/batches') && init?.method === 'POST',
        ),
      ).toBe(true);
      expect(await screen.findByText('Unggah batch CV')).toBeInTheDocument();
    });
  });

  it('blocks the bulk link check and explains why when the balance is insufficient', async () => {
    respondWith({
      wallet: { available: 0, balance: 0 },
      estimate: {
        eligibleCount: 2,
        totalCredits: 4,
        available: 0,
        sufficient: false,
        shortfall: 4,
      },
    });
    renderJobPage();

    expect(
      await screen.findByText(/Kredit tidak cukup: butuh 4 kredit, tersedia 0 kredit\./),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Verifikasi semua' })).toBeDisabled();
  });

  it('verifies all eligible candidates in one confirmed action and refreshes the wallet', async () => {
    const user = userEvent.setup();
    respondWith();
    renderJobPage();

    await screen.findByText(/#1 Andi Pratama/);
    const walletCallsBefore = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/api/credits/wallet'),
    ).length;

    await user.click(screen.getByRole('button', { name: 'Verifikasi semua' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('2 kandidat belum dinilai');
    expect(dialog).toHaveTextContent('Biaya: 2 kredit/kandidat');
    expect(dialog).toHaveTextContent('Total: 4 kredit');
    expect(dialog).toHaveTextContent(
      'Verifikasi tautan 2 kandidat akan menggunakan total 4 kredit. Lanjutkan?',
    );

    await user.click(screen.getByRole('button', { name: 'Lanjutkan' }));

    expect(
      await screen.findByText(/Verifikasi selesai: 2 dari 2 kandidat \(4 kredit\)\./),
    ).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) =>
          String(url).includes('/jobs/job-1/verification') && init?.method === 'POST',
      ),
    ).toBe(true);

    // Success refreshes the wallet, so the "sesudah" balance is read from the server.
    await waitFor(() => {
      const walletCallsAfter = fetchMock.mock.calls.filter(([url]) =>
        String(url).includes('/api/credits/wallet'),
      ).length;
      expect(walletCallsAfter).toBeGreaterThan(walletCallsBefore);
    });
  });

  it('checks one candidate link and removes its link action after success', async () => {
    const user = userEvent.setup();
    respondWith();
    renderJobPage();

    const actions = await screen.findAllByRole('button', { name: 'Verifikasi Tautan' });
    expect(actions).toHaveLength(2);
    const firstAction = actions[0];
    expect(firstAction).toBeDefined();
    if (!firstAction) throw new Error('Expected a per-CV verification action');
    await user.click(firstAction);

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Verifikasi Tautan' })).toHaveLength(1);
    });
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) =>
          String(url).includes('/candidates/cand-1/verification') && init?.method === 'POST',
      ),
    ).toBe(true);
  });

  it('shows a per-row action for each completed unchecked CV and disables ineligible rows', async () => {
    respondWith({
      estimate: {
        eligibleCount: 1,
        totalCredits: 2,
        candidates: [{ candidateId: 'cand-1', candidateName: 'Andi Pratama' }],
      },
    });
    renderJobPage();

    const actions = await screen.findAllByRole('button', { name: 'Verifikasi Tautan' });
    expect(actions).toHaveLength(2);
    expect(actions[0]).toBeEnabled();
    expect(actions[1]).toBeDisabled();
  });

  it('shows the credit impact before scoring one queued CV', async () => {
    const user = userEvent.setup();
    const waitingJob = {
      ...JOB_DETAIL,
      state: 'CREATED',
      completedCandidates: 0,
      queuedCandidates: 1,
      creditsCharged: 0,
      startedAt: null,
      completedAt: null,
    };
    const waitingCandidate = {
      ...CANDIDATE_ANDI,
      processingStatus: 'QUEUED',
      score: null,
      eligibilityStatus: null,
      criteriaResults: [],
    };
    respondWith({ job: waitingJob, candidates: [waitingCandidate] });
    renderJobPage();

    await user.click(await screen.findByRole('button', { name: 'Verifikasi CV' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleName('Verifikasi CV ini?');
    expect(dialog).toHaveTextContent('Biaya: 1 kredit');
    expect(dialog).toHaveTextContent('Kredit sebelum10');
    expect(dialog).toHaveTextContent('Kredit sesudah9');
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) => String(url).endsWith('/jobs/job-1/start') && init?.method === 'POST',
      ),
    ).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Batal' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) => String(url).endsWith('/jobs/job-1/start') && init?.method === 'POST',
      ),
    ).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Verifikasi CV' }));
    await user.click(await screen.findByRole('button', { name: 'Proses' }));

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) => String(url).endsWith('/jobs/job-1/start') && init?.method === 'POST',
        ),
      ).toBe(true);
    });
    const startCall = fetchMock.mock.calls.find(
      ([url, init]) => String(url).endsWith('/jobs/job-1/start') && init?.method === 'POST',
    );
    expect(startCall).toBeDefined();
    const body = JSON.parse(String(startCall?.[1]?.body)) as {
      runId: string;
      candidateId: string;
    };
    expect(body.runId).toBeTruthy();
    expect(body.candidateId).toBe('cand-1');
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Verifikasi CV' })).not.toBeInTheDocument();
    });
  });

  it('offers graceful cancellation while the sequential scoring queue is running', async () => {
    const user = userEvent.setup();
    const waitingJob = {
      ...JOB_DETAIL,
      state: 'CREATED',
      completedCandidates: 0,
      queuedCandidates: 2,
      creditsCharged: 0,
      startedAt: null,
      completedAt: null,
    };
    respondWith({
      job: waitingJob,
      candidates: [
        {
          ...CANDIDATE_ANDI,
          processingStatus: 'QUEUED',
          score: null,
          eligibilityStatus: null,
          criteriaResults: [],
        },
      ],
    });
    renderJobPage();

    await user.click(await screen.findByRole('button', { name: 'Verifikasi semua' }));
    await user.click(await screen.findByRole('button', { name: 'Lanjutkan' }));

    await user.click(await screen.findByRole('button', { name: 'Batalkan Proses Nilai' }));
    expect(
      await screen.findByText(
        'Pembatalan diminta. Menunggu semua CV yang sedang diproses selesai dinilai…',
      ),
    ).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) =>
          String(url).endsWith('/jobs/job-1/start/cancel') && init?.method === 'POST',
      ),
    ).toBe(true);
    expect(await screen.findByRole('dialog')).toHaveTextContent('Berhasil dinilai: 1 dari 2 CV.');
    expect(screen.getByRole('dialog')).toHaveTextContent('Belum diproses: 1 CV.');
    expect(screen.getByRole('dialog')).toHaveTextContent('Saldo dikembalikan: 1 kredit.');
    expect(screen.queryByText(/Pengembalian untuk .* CV tersisa/)).not.toBeInTheDocument();
  });

  it('disables bulk re-entry while running and requests graceful cancellation', async () => {
    const user = userEvent.setup();
    let finishBulk: (response: ReturnType<typeof jsonResponse>) => void = () => {};
    const pendingBulk = new Promise<ReturnType<typeof jsonResponse>>((resolve) => {
      finishBulk = resolve;
    });
    respondWith({ bulkResponse: () => pendingBulk });
    renderJobPage();

    await user.click(await screen.findByRole('button', { name: 'Verifikasi semua' }));
    await user.click(await screen.findByRole('button', { name: 'Lanjutkan' }));

    expect(await screen.findByRole('button', { name: 'Sedang Proses Menilai…' })).toBeDisabled();
    for (const action of screen.getAllByRole('button', { name: 'Verifikasi Tautan' })) {
      expect(action).toBeDisabled();
    }
    await user.click(await screen.findByRole('button', { name: 'Batalkan Proses Nilai' }));
    expect(
      await screen.findByText(
        'Pembatalan diminta. CV yang sedang diproses akan dituntaskan terlebih dahulu.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Menyelesaikan CV Aktif…' })).toBeDisabled();
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) => String(url).endsWith('/verification/cancel') && init?.method === 'POST',
      ),
    ).toBe(true);

    finishBulk(
      jsonResponse({
        data: {
          verification: {
            jobId: 'job-1',
            feature: 'EVIDENCE_VERIFICATION',
            unitCredits: 2,
            eligibleCount: 2,
            verifiedCount: 1,
            creditsCharged: 2,
            cancelled: true,
            remainingCount: 1,
            results: [],
          },
        },
      }),
    );

    expect(
      await screen.findByText(
        /Proses dihentikan: 1 dari 2 CV selesai\. 1 CV belum dinilai; kredit untuk sisa antrean dikembalikan otomatis/,
      ),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Verifikasi semua' })).toBeEnabled();
    });
  });

  it('disables Verifikasi semua when no candidate is eligible', async () => {
    respondWith({ estimate: { eligibleCount: 0, totalCredits: 0 } });
    renderJobPage();

    await screen.findByText(/#1 Andi Pratama/);
    expect(screen.getByRole('button', { name: 'Verifikasi semua' })).toBeDisabled();
  });
});
