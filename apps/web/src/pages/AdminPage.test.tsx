import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminShell } from '../components/AdminShell.js';
import { AuthProvider } from '../lib/auth.js';
import type { ModerationTestimonial } from '@aseb/shared';
import {
  configureSupabaseEnv,
  resetSupabaseMock,
  setSupabaseSession,
} from '../test/supabase-mock.js';
import { TestimonialsPage } from './TestimonialsPage.js';
import { AdminPage } from './AdminPage.js';

vi.mock('@supabase/supabase-js', async () => {
  const mock = await import('../test/supabase-mock.js');
  return { createClient: mock.createClientMock } as unknown;
});

function profile(role: 'USER' | 'ADMIN') {
  return {
    id: 'user-1',
    email: 'siti@example.com',
    emailVerified: true,
    role,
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
}

const OVERVIEW = {
  users: { total: 12, newLast7Days: 3, admins: 1 },
  credits: {
    outstanding: 240,
    reserved: 5,
    creditsInLast30Days: 200,
    creditsSpentLast30Days: 12,
  },
  revenue: { paidIdrLast30Days: 150_000, pendingIdr: 50_000, paidTransactionsLast30Days: 3 },
  ai: {
    requestsLast30Days: 40,
    estimatedCostUsdLast30Days: 1.5,
    targetRevenueUsdLast30Days: 3,
    tokensLast30Days: { input: 100, output: 50, cached: 0 },
    byFeature: [{ feature: 'HRD_SCREEN_PER_CV', requests: 30, estimatedCostUsd: 1.2 }],
  },
  screening: {
    totalJobs: 4,
    activeJobs: 1,
    failedCandidates: 1,
    totalCandidates: 9,
    failureRate: 0.11,
  },
  testimonials: { pending: 1, approved: 2, rejected: 0 },
  system: {
    nodeVersion: 'v24.0.0',
    uptimeSeconds: 120,
    database: 'connected',
    redis: 'in-process',
    aiProvider: 'mock',
    paymentProvider: 'mock',
    queueDriver: 'in-process',
    environment: 'test',
  },
};

const PRICING = [
  {
    feature: 'CV_ENHANCEMENT',
    credits: 5,
    label: 'Peningkatan CV',
    description: 'Penyempurnaan isi CV.',
    isOverride: false,
    sortOrder: 30,
    updatedAt: null,
  },
];

const PENDING_TESTIMONIAL = {
  id: 'testi-1',
  category: 'AUDIT',
  rating: 5,
  comment: 'Audit CV-nya membantu sekali.',
  displayName: 'Andi',
  status: 'PENDING',
  createdAt: '2026-09-26T10:00:00.000Z',
  moderatedAt: null,
  moderator: null,
  source: { id: 'audit-job-12345678', completedAt: '2026-09-26T09:59:00.000Z' },
} satisfies ModerationTestimonial;

const USER = {
  id: 'user-2',
  email: 'budi@example.com',
  fullName: 'Budi',
  role: 'USER',
  isActive: true,
  emailVerified: true,
  balance: 25,
  reserved: 0,
  createdAt: '2026-09-26T10:00:00.000Z',
  updatedAt: '2026-09-26T10:00:00.000Z',
};

const REPORT = {
  range: { from: '2026-10', to: '2026-11' },
  summary: {
    revenueIdr: 150_000,
    payments: 3,
    creditsPurchased: 200,
    creditsUsed: 12,
    aiRequests: 40,
    aiEstimatedCostUsd: 1.5,
    aiCreditsCharged: 8,
  },
  monthlyRevenue: [
    { month: '2026-10', revenueIdr: 100_000, payments: 2, creditsSold: 100 },
    { month: '2026-11', revenueIdr: 50_000, payments: 1, creditsSold: 50 },
  ],
  monthlyAiUsage: [
    {
      month: '2026-10',
      requests: 25,
      failedRequests: 1,
      inputTokens: 100,
      outputTokens: 50,
      cachedTokens: 0,
      estimatedCostUsd: 1,
      creditsCharged: 5,
    },
    {
      month: '2026-11',
      requests: 15,
      failedRequests: 0,
      inputTokens: 60,
      outputTokens: 30,
      cachedTokens: 0,
      estimatedCostUsd: 0.5,
      creditsCharged: 3,
    },
  ],
  perUser: {
    items: [
      {
        userId: 'user-2',
        email: 'budi@example.com',
        fullName: 'Budi',
        role: 'USER',
        balance: 25,
        reserved: 0,
        creditsPurchased: 100,
        purchaseCount: 2,
        creditsUsed: 75,
        usageCount: 4,
      },
    ],
    page: 1,
    pageSize: 20,
    total: 1,
  },
};

const fetchMock = vi.fn();

function jsonResponse(payload: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}

function respond(
  role: 'USER' | 'ADMIN',
  options: {
    moderationItems?: ModerationTestimonial[];
    moderationTotal?: number;
    moderationError?: boolean;
    moderationMutationError?: boolean;
    moderationDelay?: Promise<void>;
    includePublic?: boolean;
  } = {},
) {
  let publicStatus: 'APPROVED' | 'REJECTED' | null = null;
  fetchMock.mockImplementation(async (url: string, init?: { method?: string; body?: string }) => {
    if (url.includes('/api/profile')) {
      return jsonResponse({
        data: {
          profile: profile(role),
          googleLink: { supported: false, reason: null, method: null, redirectTo: null },
        },
      });
    }
    if (url.includes('/api/admin/overview')) {
      return jsonResponse({ data: { overview: OVERVIEW, pricing: PRICING } });
    }
    if (url.includes('/api/admin/reports')) {
      return jsonResponse({ data: { report: REPORT } });
    }
    if (url.includes('/api/admin/failed-candidates')) {
      return jsonResponse({
        data: {
          failed: {
            items: [
              {
                id: 'cand-1',
                jobId: 'job-1',
                jobTitle: 'Backend Engineer',
                userId: 'user-1',
                candidateName: 'Budi',
                fileName: 'budi.pdf',
                attempts: 3,
                failureReason: 'Penyedia AI tidak tersedia.',
                updatedAt: '2026-09-26T10:00:00.000Z',
              },
            ],
            page: 1,
            pageSize: 20,
            total: 1,
          },
        },
      });
    }
    if (url.includes('/api/admin/jobs')) {
      return jsonResponse({
        data: { jobs: { items: [], page: 1, pageSize: 20, total: 0 } },
      });
    }
    if (url.includes('/api/admin/users/') && init?.method === 'PATCH') {
      return jsonResponse({
        data: {
          user: {
            id: USER.id,
            email: USER.email,
            role: 'ADMIN',
            updatedAt: '2026-09-26T11:00:00.000Z',
          },
        },
      });
    }
    if (url.includes('/api/admin/users')) {
      return jsonResponse({
        data: { users: { items: [USER], page: 1, pageSize: 20, total: 1 } },
      });
    }
    if (url.includes('/api/admin/pricing/')) {
      return jsonResponse({
        data: {
          pricing: {
            ...PRICING[0],
            credits: 7,
            isOverride: true,
            updatedAt: '2026-09-26T11:00:00.000Z',
          },
        },
      });
    }
    if (url.includes('/api/testimonials/moderation')) {
      if (options.moderationDelay) await options.moderationDelay;
      if (options.moderationError) {
        return jsonResponse(
          { error: { code: 'INTERNAL_ERROR', message: 'Gagal memuat antrean testimoni.' } },
          500,
        );
      }
      const items = options.moderationItems ?? [PENDING_TESTIMONIAL];
      return jsonResponse({
        data: {
          testimonials: {
            items,
            page: 1,
            pageSize: 20,
            total: options.moderationTotal ?? items.length,
          },
        },
      });
    }
    if (url.includes('/moderation') && init?.method === 'PATCH') {
      if (options.moderationMutationError) {
        return jsonResponse(
          { error: { code: 'INTERNAL_ERROR', message: 'Moderasi gagal disimpan.' } },
          500,
        );
      }
      const requestStatus = JSON.parse(init.body ?? '{}').status as 'APPROVED' | 'REJECTED';
      publicStatus = requestStatus;
      return jsonResponse({
        data: {
          testimonial: {
            ...PENDING_TESTIMONIAL,
            status: requestStatus,
            moderatedAt: '2026-09-26T11:00:00.000Z',
            moderator: { id: 'admin-1', displayName: 'Siti' },
          },
        },
      });
    }
    if (url.includes('/api/testimonials/mine')) {
      return jsonResponse({
        data: { testimonials: { items: [], page: 1, pageSize: 20, total: 0 } },
      });
    }
    if (url.startsWith('/api/testimonials?')) {
      const items =
        options.includePublic && publicStatus === 'APPROVED'
          ? [
              {
                id: 'testi-1',
                category: 'AUDIT',
                rating: 5,
                comment: PENDING_TESTIMONIAL.comment,
                displayName: PENDING_TESTIMONIAL.displayName,
                createdAt: PENDING_TESTIMONIAL.createdAt,
              },
            ]
          : [];
      return jsonResponse({
        data: { testimonials: { items, page: 1, pageSize: 12, total: items.length } },
      });
    }
    return jsonResponse({ data: {} });
  });
}

function renderAdminPage(path = '/admin') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <AdminShell>
            <AdminPage />
          </AdminShell>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

function renderAdminWithPublicTestimonials() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/admin/settings']}>
          <AdminShell>
            <AdminPage />
          </AdminShell>
          <TestimonialsPage />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('AdminPage', () => {
  beforeEach(() => {
    resetSupabaseMock();
    configureSupabaseEnv();
    setSupabaseSession({ access_token: 'token-1' });
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    window.localStorage.clear();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('gates the console for a non-admin without calling admin endpoints', async () => {
    respond('USER');
    renderAdminPage();

    expect(await screen.findByText(/Halaman ini hanya untuk admin/)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/admin/'))).toBe(false);
  });

  it('does not open the admin panel when there is no authenticated session', async () => {
    setSupabaseSession(null);
    respond('ADMIN');
    renderAdminPage('/admin/settings');

    expect(await screen.findByText(/Halaman ini hanya untuk admin/)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/admin/'))).toBe(false);
  });

  it('shows the admin overview shell and recent operations', async () => {
    respond('ADMIN');
    renderAdminPage();

    expect(await screen.findByText('Pengguna')).toBeInTheDocument();
    expect(await screen.findByText('12')).toBeInTheDocument();
    expect(screen.getByText('1 menunggu')).toBeInTheDocument();
    expect(screen.getByText('connected')).toBeInTheDocument();
    expect(screen.getAllByText('Budi').length).toBeGreaterThan(0);
    expect(screen.getByText(/Penyedia AI tidak tersedia/)).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Navigasi admin' })).toBeInTheDocument();
  });

  it('renders monthly revenue, AI usage and per-user credit reports', async () => {
    respond('ADMIN');
    renderAdminPage('/admin/reports');

    expect(await screen.findByText('Laporan operasional')).toBeInTheDocument();
    expect(await screen.findByText('Pendapatan per bulan')).toBeInTheDocument();
    expect(screen.getByText('Pemakaian AI per bulan')).toBeInTheDocument();
    expect(screen.getByText('Kredit per pengguna')).toBeInTheDocument();
    expect(await screen.findByText('budi@example.com')).toBeInTheDocument();
  });

  it('applies report filters to the API query', async () => {
    respond('ADMIN');
    renderAdminPage('/admin/reports');
    const user = userEvent.setup();

    await screen.findByText('Laporan operasional');
    await user.selectOptions(screen.getByLabelText('Fitur AI'), 'CV_ENHANCEMENT');
    await user.type(screen.getByLabelText('Cari pengguna'), 'budi');
    await user.selectOptions(screen.getByLabelText('Urutkan pengguna'), 'purchases');
    await user.click(screen.getByRole('button', { name: 'Terapkan filter' }));

    expect(
      fetchMock.mock.calls.some(([url]) => {
        const value = String(url);
        return (
          value.includes('/api/admin/reports?') &&
          value.includes('feature=CV_ENHANCEMENT') &&
          value.includes('search=budi') &&
          value.includes('sort=purchases')
        );
      }),
    ).toBe(true);
  });

  it('saves a credit price override from settings', async () => {
    respond('ADMIN');
    renderAdminPage('/admin/settings');
    const user = userEvent.setup();

    const input = await screen.findByLabelText('Kredit CV_ENHANCEMENT');
    await user.clear(input);
    await user.type(input, '7');
    await user.click(screen.getByRole('button', { name: 'Simpan' }));

    const put = fetchMock.mock.calls.find(
      ([, init]) => (init as { method?: string })?.method === 'PUT',
    );
    expect(put?.[0]).toBe('/api/admin/pricing/CV_ENHANCEMENT');
    expect(JSON.parse((put?.[1] as { body: string }).body)).toEqual({ credits: 7 });
  });

  it('confirms moderation before sending a request', async () => {
    respond('ADMIN');
    renderAdminPage('/admin/settings');
    const user = userEvent.setup();

    expect(await screen.findByText('Andi')).toBeInTheDocument();
    expect(screen.getAllByText('Audit CV').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Menunggu').length).toBeGreaterThan(0);
    // The reviewed result is identified by id only, never by CV content.
    expect(screen.getByText(/Sumber: Audit CV #12345678/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Setujui testimoni Andi' }));
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Setujui testimoni?');
    expect(
      fetchMock.mock.calls.some(([, init]) => (init as { method?: string })?.method === 'PATCH'),
    ).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Setujui testimoni' }));

    const patch = fetchMock.mock.calls.find(
      ([, init]) => (init as { method?: string })?.method === 'PATCH',
    );
    expect(patch?.[0]).toBe('/api/testimonials/testi-1/moderation');
    expect(JSON.parse((patch?.[1] as { body: string }).body)).toEqual({ status: 'APPROVED' });
  });

  it('sends status and category filters and shows status/category badges', async () => {
    const approved: ModerationTestimonial = {
      ...PENDING_TESTIMONIAL,
      id: 'testi-approved',
      status: 'APPROVED',
      category: 'ENHANCEMENT',
      moderatedAt: '2026-09-26T11:00:00.000Z',
      moderator: { id: 'admin-1', displayName: 'Siti' },
    };
    const rejected: ModerationTestimonial = {
      ...PENDING_TESTIMONIAL,
      id: 'testi-rejected',
      status: 'REJECTED',
      moderatedAt: '2026-09-26T11:00:00.000Z',
      moderator: { id: 'admin-1', displayName: 'Siti' },
    };
    respond('ADMIN', { moderationItems: [PENDING_TESTIMONIAL, approved, rejected] });
    renderAdminPage('/admin/settings');
    const user = userEvent.setup();

    expect(await screen.findAllByText('Andi')).toHaveLength(3);
    expect(screen.getAllByText('Menunggu').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Tayang').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Ditolak').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Peningkatan CV').length).toBeGreaterThan(0);
    expect(
      screen.getByRole('button', {
        name: 'Tolak atau cabut persetujuan testimoni Andi',
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Setujui testimoni Andi' })).toHaveLength(2);
    const reviewRows = screen
      .getAllByText('Andi')
      .map((name) => name.closest('li'))
      .filter((row): row is HTMLLIElement => row !== null);
    const moderatedItems = reviewRows.filter((item) =>
      item.textContent?.includes('Dimoderasi oleh'),
    );
    expect(moderatedItems).toHaveLength(2);
    expect(moderatedItems[0]?.textContent).toContain('Siti');

    await user.selectOptions(screen.getByLabelText('Status testimoni'), 'REJECTED');
    await user.selectOptions(screen.getByLabelText('Kategori testimoni'), 'AUDIT');

    const filteredRequest = fetchMock.mock.calls
      .map(([url]) => String(url))
      .find(
        (url) =>
          url.includes('/api/testimonials/moderation?') &&
          url.includes('status=REJECTED') &&
          url.includes('category=AUDIT'),
      );
    expect(filteredRequest).toBeDefined();
    const params = new URL(filteredRequest ?? '', 'http://localhost').searchParams;
    expect(params.get('status')).toBe('REJECTED');
    expect(params.get('category')).toBe('AUDIT');
  });

  it('shows loading and empty states for the moderation queue', async () => {
    let releaseQueue: () => void = () => undefined;
    const moderationDelay = new Promise<void>((resolve) => {
      releaseQueue = resolve;
    });
    respond('ADMIN', { moderationItems: [], moderationDelay });
    renderAdminPage('/admin/settings');

    await screen.findByRole('heading', { name: 'Moderasi Testimoni' });
    expect(screen.getByRole('status')).toHaveTextContent('Memuat testimoni');
    releaseQueue();
    expect(await screen.findByText('Tidak ada testimoni untuk filter ini.')).toBeInTheDocument();
  });

  it('shows moderation request errors inside the panel', async () => {
    respond('ADMIN', { moderationError: true });
    renderAdminPage('/admin/settings');

    expect(await screen.findByRole('alert')).toHaveTextContent('Gagal memuat antrean testimoni.');
    expect(screen.getByRole('heading', { name: 'Moderasi Testimoni' })).toBeInTheDocument();
  });

  it('shows moderation mutation errors in the confirmation dialog', async () => {
    respond('ADMIN', { moderationMutationError: true });
    renderAdminPage('/admin/settings');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Setujui testimoni Andi' }));
    await user.click(screen.getByRole('button', { name: 'Setujui testimoni' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Moderasi gagal disimpan.');
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Setujui testimoni?');
  });

  it('paginates the moderation queue through the API query', async () => {
    respond('ADMIN', { moderationTotal: 21 });
    renderAdminPage('/admin/settings');
    const user = userEvent.setup();

    await screen.findByText('Andi');
    expect(screen.getByText('Halaman 1 dari 2 · 21 baris')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));

    await waitFor(() => {
      const requestUrl = fetchMock.mock.calls
        .map(([url]) => String(url))
        .find((url) => url.includes('/api/testimonials/moderation?') && url.includes('page=2'));
      expect(requestUrl).toBeDefined();
    });
  });

  it('disables moderation controls while the confirmed request is in flight', async () => {
    let release: () => void = () => undefined;
    respond('ADMIN');
    fetchMock.mockImplementation(async (url: string, init?: { method?: string; body?: string }) => {
      if (url.includes('/api/profile')) {
        return jsonResponse({
          data: {
            profile: profile('ADMIN'),
            googleLink: { supported: false, reason: null, method: null, redirectTo: null },
          },
        });
      }
      if (url.includes('/api/admin/overview')) {
        return jsonResponse({ data: { overview: OVERVIEW, pricing: PRICING } });
      }
      if (url.includes('/api/testimonials/moderation')) {
        return jsonResponse({
          data: {
            testimonials: {
              items: [PENDING_TESTIMONIAL],
              page: 1,
              pageSize: 20,
              total: 1,
            },
          },
        });
      }
      if (url.includes('/moderation') && init?.method === 'PATCH') {
        return new Promise((resolve) => {
          release = () =>
            resolve(
              jsonResponse({
                data: {
                  testimonial: {
                    ...PENDING_TESTIMONIAL,
                    status: 'APPROVED',
                    moderatedAt: '2026-09-26T11:00:00.000Z',
                    moderator: { id: 'admin-1', displayName: 'Siti' },
                  },
                },
              }),
            );
        });
      }
      return jsonResponse({ data: {} });
    });
    renderAdminPage('/admin/settings');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Setujui testimoni Andi' }));
    await user.click(screen.getByRole('button', { name: 'Setujui testimoni' }));
    expect(screen.getByRole('button', { name: 'Memproses…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Batal' })).toBeDisabled();
    release();
    expect(await screen.findByRole('status')).toHaveTextContent(/disetujui dan kini tayang/);
  });

  it('refreshes the dashboard summary and public list after approval', async () => {
    respond('ADMIN', { includePublic: true });
    renderAdminWithPublicTestimonials();
    const user = userEvent.setup();

    expect(await screen.findByText('Belum ada testimoni yang tayang.')).toBeInTheDocument();
    const initialOverviewRequests = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/api/admin/overview'),
    ).length;
    const initialMineRequests = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/api/testimonials/mine'),
    ).length;

    await user.click(await screen.findByRole('button', { name: 'Setujui testimoni Andi' }));
    await user.click(screen.getByRole('button', { name: 'Setujui testimoni' }));

    await waitFor(() => {
      expect(screen.getAllByText(PENDING_TESTIMONIAL.comment)).toHaveLength(2);
    });
    await waitFor(() => {
      expect(
        fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/admin/overview')).length,
      ).toBeGreaterThan(initialOverviewRequests);
      expect(
        fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/testimonials/mine'))
          .length,
      ).toBeGreaterThan(initialMineRequests);
    });
    expect(fetchMock.mock.calls.some(([url]) => String(url).startsWith('/api/testimonials?'))).toBe(
      true,
    );

    await user.click(screen.getByRole('button', { name: 'Tolak testimoni Andi' }));
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Tolak testimoni?');
    await user.click(screen.getByRole('button', { name: 'Tolak testimoni' }));
    expect(await screen.findByText('Belum ada testimoni yang tayang.')).toBeInTheDocument();
  });

  it('changes a user role only after confirmation', async () => {
    respond('ADMIN');
    renderAdminPage('/admin/users');
    const user = userEvent.setup();

    const role = await screen.findByLabelText('Peran budi@example.com');
    await user.selectOptions(role, 'ADMIN');
    await user.click(screen.getByRole('button', { name: 'Simpan' }));
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Ubah peran pengguna');
    await user.click(screen.getByRole('button', { name: 'Simpan peran' }));

    const patch = fetchMock.mock.calls.find(
      ([url, init]) =>
        String(url).includes('/api/admin/users/user-2/role') &&
        (init as { method?: string })?.method === 'PATCH',
    );
    expect(JSON.parse((patch?.[1] as { body: string }).body)).toEqual({ role: 'ADMIN' });
  });
});
