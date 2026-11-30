import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../lib/auth.js';
import {
  configureSupabaseEnv,
  resetSupabaseMock,
  setSupabaseSession,
} from '../test/supabase-mock.js';
import { TestimonialForm, TestimonialsPage, type TestimonialSource } from './TestimonialsPage.js';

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

const AUDIT_TESTIMONIAL = {
  id: 'testi-1',
  category: 'AUDIT',
  rating: 5,
  comment: 'Audit CV-nya jelas dan membantu saya memperbaiki struktur.',
  displayName: 'Andi',
  createdAt: '2026-09-26T10:00:00.000Z',
};

const ENHANCEMENT_TESTIMONIAL = {
  id: 'testi-2',
  category: 'ENHANCEMENT',
  rating: 4,
  comment: 'Peningkatan CV-nya tidak menambah fakta baru.',
  displayName: 'Budi',
  createdAt: '2026-09-26T11:00:00.000Z',
};

const fetchMock = vi.fn();
const OPEN_TESTIMONIAL_QUOTA = { used: 0, limit: 3, remaining: 3 };

function jsonResponse(payload: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}

const PROFILE_RESPONSE = {
  data: {
    profile: PROFILE,
    googleLink: { supported: false, reason: null, method: null, redirectTo: null },
  },
};

/** Public list honours `?category=`, like the API. */
function respondWith(items: Array<{ category: string | null }>, mine: unknown[] = []) {
  fetchMock.mockImplementation(async (url: string) => {
    if (url.includes('/api/profile')) return jsonResponse(PROFILE_RESPONSE);
    if (url.includes('/api/testimonials/mine/source')) {
      return jsonResponse({ data: { testimonial: null, quota: OPEN_TESTIMONIAL_QUOTA } });
    }
    if (url.includes('/api/testimonials/mine')) {
      return jsonResponse({
        data: { testimonials: { items: mine, page: 1, pageSize: 20, total: mine.length } },
      });
    }
    const category = new URL(url, 'http://localhost').searchParams.get('category');
    const filtered = category ? items.filter((item) => item.category === category) : items;
    return jsonResponse({
      data: { testimonials: { items: filtered, page: 1, pageSize: 12, total: filtered.length } },
    });
  });
}

/** Answers the POST with `postResponse`; everything else is an empty list. */
function respondToPost(
  postResponse: () => Promise<ReturnType<typeof jsonResponse>>,
  existingSource: Record<string, unknown> | null = null,
  quota = existingSource ? { used: 1, limit: 3, remaining: 2 } : OPEN_TESTIMONIAL_QUOTA,
) {
  fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => {
    if (url.includes('/api/profile')) return jsonResponse(PROFILE_RESPONSE);
    if (url.includes('/api/testimonials/mine/source')) {
      return jsonResponse({
        data: {
          testimonial: existingSource,
          quota,
        },
      });
    }
    if (url.includes('/api/testimonials') && init?.method === 'POST') return postResponse();
    return jsonResponse({ data: { testimonials: { items: [], page: 1, pageSize: 20, total: 0 } } });
  });
}

function pendingTestimonial(category: string) {
  return jsonResponse(
    {
      data: {
        testimonial: {
          ...AUDIT_TESTIMONIAL,
          category,
          displayName: 'Siti',
          status: 'PENDING',
          moderatedAt: null,
        },
      },
    },
    201,
  );
}

function posts() {
  return fetchMock.mock.calls.filter(
    ([, init]) => (init as { method?: string })?.method === 'POST',
  );
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter>
          <TestimonialsPage />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

function renderForm(
  source: TestimonialSource = { category: 'ENHANCEMENT', enhancementId: 'enh-1' },
  sourceStatus = 'COMPLETED',
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TestimonialForm source={source} sourceStatus={sourceStatus} />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('TestimonialsPage', () => {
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

  it('renders the approved testimonials with their rating and category badge', async () => {
    respondWith([AUDIT_TESTIMONIAL, ENHANCEMENT_TESTIMONIAL]);
    renderPage();

    const andi = (await screen.findByText('Andi')).closest('li') as HTMLElement;
    expect(within(andi).getByText('Audit CV')).toBeInTheDocument();
    expect(within(andi).getByLabelText('5 dari 5')).toBeInTheDocument();
    expect(screen.getByText(/Audit CV-nya jelas/)).toBeInTheDocument();

    const budi = screen.getByText('Budi').closest('li') as HTMLElement;
    expect(within(budi).getByText('Peningkatan CV')).toBeInTheDocument();
  });

  it('filters the public list by category', async () => {
    respondWith([AUDIT_TESTIMONIAL, ENHANCEMENT_TESTIMONIAL]);
    renderPage();
    const user = userEvent.setup();

    expect(await screen.findByText('Andi')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Semua' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Enhancement' }));
    expect(await screen.findByText('Budi')).toBeInTheDocument();
    expect(screen.queryByText('Andi')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toContain(
      '/api/testimonials?page=1&pageSize=12&category=ENHANCEMENT',
    );

    await user.click(screen.getByRole('button', { name: 'Audit' }));
    expect(await screen.findByText('Andi')).toBeInTheDocument();
    expect(screen.queryByText('Budi')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Audit' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps the moderation status on "Testimoni saya"', async () => {
    respondWith(
      [],
      [{ ...AUDIT_TESTIMONIAL, status: 'PENDING', moderatedAt: null, displayName: 'Siti' }],
    );
    renderPage();

    expect(await screen.findByText(/menunggu moderasi/i)).toBeInTheDocument();
  });

  it('says so when nothing has been published yet', async () => {
    respondWith([]);
    renderPage();

    expect(await screen.findByText('Belum ada testimoni yang tayang.')).toBeInTheDocument();
  });

  it('renders nothing while the source is not COMPLETED', () => {
    respondWith([]);
    renderForm({ category: 'AUDIT', auditJobId: 'job-1' }, 'PROCESSING');

    expect(screen.queryByRole('button', { name: 'Kirim testimoni' })).not.toBeInTheDocument();
  });

  it('validates the review before sending it', async () => {
    respondWith([]);
    renderForm();
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Testimoni'), 'pendek');
    await user.click(screen.getByRole('button', { name: 'Kirim testimoni' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('minimal 10 karakter');
    expect(posts()).toHaveLength(0);
  });

  it('submits an ENHANCEMENT review with the enhancement copy and reports moderation', async () => {
    respondToPost(async () => pendingTestimonial('ENHANCEMENT'));
    renderForm({ category: 'ENHANCEMENT', enhancementId: 'enh-1' });
    const user = userEvent.setup();

    await user.type(
      await screen.findByPlaceholderText('Apa yang membantu dari hasil peningkatan CV ini?'),
      'Membantu sekali, hasilnya sesuai isi CV saya.',
    );
    await user.click(screen.getByRole('button', { name: 'Kirim testimoni' }));

    expect(
      await screen.findByText(/Terima kasih sudah mengirimkan testimoni kepuasan Anda/i),
    ).toBeInTheDocument();
    const [post] = posts();
    expect(post?.[0]).toBe('/api/testimonials');
    const body = JSON.parse((post?.[1] as { body: string }).body) as Record<string, unknown>;
    expect(body).toMatchObject({ category: 'ENHANCEMENT', enhancementId: 'enh-1', rating: 5 });
    expect(body).not.toHaveProperty('auditJobId');
  });

  it('submits an AUDIT review with the audit copy', async () => {
    respondToPost(async () => pendingTestimonial('AUDIT'));
    renderForm({ category: 'AUDIT', auditJobId: 'job-1' });
    const user = userEvent.setup();

    expect(await screen.findByRole('heading', { name: /audit cv ini/i })).toBeInTheDocument();
    await user.type(
      await screen.findByPlaceholderText('Bagaimana hasil audit CV ini membantu Anda?'),
      'Sarannya jelas dan bisa langsung saya pakai.',
    );
    await user.click(screen.getByRole('button', { name: 'Kirim testimoni' }));

    expect(
      await screen.findByText(/Terima kasih sudah mengirimkan testimoni kepuasan Anda/i),
    ).toBeInTheDocument();
    const body = JSON.parse((posts()[0]?.[1] as { body: string }).body) as Record<string, unknown>;
    expect(body).toMatchObject({ category: 'AUDIT', auditJobId: 'job-1' });
    expect(body).not.toHaveProperty('enhancementId');
  });

  it('shows an "already sent" state when the API reports a duplicate', async () => {
    respondToPost(async () =>
      jsonResponse(
        {
          error: {
            code: 'CONFLICT',
            message: 'Anda sudah mengirim testimoni untuk hasil ini.',
            details: { reason: 'TESTIMONIAL_ALREADY_SUBMITTED' },
          },
        },
        409,
      ),
    );
    renderForm({ category: 'AUDIT', auditJobId: 'job-1' });
    const user = userEvent.setup();

    await user.type(
      await screen.findByLabelText('Testimoni'),
      'Ulasan kedua untuk hasil yang sama.',
    );
    await user.click(screen.getByRole('button', { name: 'Kirim testimoni' }));

    expect(
      await screen.findByText(/Terima kasih sudah mengirimkan testimoni kepuasan Anda/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kirim testimoni' })).not.toBeInTheDocument();
  });

  it('hides the form on reload when this source already has a review', async () => {
    respondToPost(async () => pendingTestimonial('AUDIT'), {
      ...AUDIT_TESTIMONIAL,
      displayName: 'Siti',
      status: 'PENDING',
      moderatedAt: null,
    });
    renderForm({ category: 'AUDIT', auditJobId: 'job-1' });

    expect(
      await screen.findByText(/Terima kasih sudah mengirimkan testimoni kepuasan Anda/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kirim testimoni' })).not.toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([url]) =>
        String(url).startsWith('/api/testimonials/mine/source?category=AUDIT'),
      ),
    ).toBe(true);
  });

  it('hides the form when the lifetime feature quota is exhausted', async () => {
    respondToPost(async () => pendingTestimonial('AUDIT'), null, {
      used: 3,
      limit: 3,
      remaining: 0,
    });
    renderForm({ category: 'AUDIT', auditJobId: 'job-4' });

    expect(
      await screen.findByText(/Batas 3 testimoni untuk fitur Audit CV sudah tercapai/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kirim testimoni' })).not.toBeInTheDocument();
  });

  it('maps a server-side feature limit conflict to the exhausted state', async () => {
    respondToPost(async () =>
      jsonResponse(
        {
          error: {
            code: 'CONFLICT',
            message: 'Batas 3 testimoni untuk fitur Audit CV sudah tercapai.',
            details: { reason: 'TESTIMONIAL_FEATURE_LIMIT_REACHED', limit: 3 },
          },
        },
        409,
      ),
    );
    renderForm({ category: 'AUDIT', auditJobId: 'job-4' });
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Testimoni'), 'Percobaan setelah batas tercapai.');
    await user.click(screen.getByRole('button', { name: 'Kirim testimoni' }));

    expect(
      await screen.findByText(/Batas 3 testimoni untuk fitur Audit CV sudah tercapai/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kirim testimoni' })).not.toBeInTheDocument();
  });

  it('keeps a generic conflict (e.g. an unfinished result) as an error, not "already sent"', async () => {
    respondToPost(async () =>
      jsonResponse(
        {
          error: {
            code: 'CONFLICT',
            message: 'Audit CV ini belum selesai, jadi belum bisa diulas.',
          },
        },
        409,
      ),
    );
    renderForm({ category: 'AUDIT', auditJobId: 'job-1' });
    const user = userEvent.setup();

    await user.type(
      await screen.findByLabelText('Testimoni'),
      'Ulasan untuk audit yang belum selesai.',
    );
    await user.click(screen.getByRole('button', { name: 'Kirim testimoni' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/belum selesai/i);
    expect(
      screen.queryByText(/Terima kasih sudah mengirimkan testimoni kepuasan Anda/i),
    ).not.toBeInTheDocument();
  });

  it('sends one request even when submit is clicked repeatedly', async () => {
    let release: () => void = () => undefined;
    respondToPost(
      () =>
        new Promise((resolve) => {
          release = () => resolve(pendingTestimonial('AUDIT'));
        }),
    );
    renderForm({ category: 'AUDIT', auditJobId: 'job-1' });
    const user = userEvent.setup();

    await user.type(
      await screen.findByLabelText('Testimoni'),
      'Klik berkali-kali tetap satu ulasan.',
    );
    await user.click(screen.getByRole('button', { name: 'Kirim testimoni' }));
    const sending = await screen.findByRole('button', { name: 'Mengirim…' });
    expect(sending).toBeDisabled();
    await user.click(sending);

    release();
    expect(
      await screen.findByText(/Terima kasih sudah mengirimkan testimoni kepuasan Anda/i),
    ).toBeInTheDocument();
    expect(posts()).toHaveLength(1);
  });
});

describe('HRD screening has no testimonials', () => {
  it('never renders the testimonial form on an HRD or screening page', () => {
    const pagesDir = dirname(fileURLToPath(import.meta.url));
    const hrdPages = [
      ...readdirSync(pagesDir).filter((name) => /^(Hrd|Screening).*\.tsx$/.test(name)),
      ...readdirSync(join(pagesDir, 'admin'))
        .filter((name) => /Screening.*\.tsx$/.test(name))
        .map((name) => join('admin', name)),
    ].filter((name) => !name.endsWith('.test.tsx'));

    expect(hrdPages.length).toBeGreaterThan(0);
    for (const page of hrdPages) {
      const source = readFileSync(join(pagesDir, page), 'utf8');
      expect(source, page).not.toMatch(/TestimonialForm|\/api\/testimonials/);
    }
  });
});
