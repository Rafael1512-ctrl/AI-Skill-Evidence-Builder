import { randomUUID } from 'node:crypto';

import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  LIMITS,
  TESTIMONIAL_ALREADY_SUBMITTED,
  TESTIMONIAL_FEATURE_LIMIT_REACHED,
  moderationTestimonialListSchema,
  moderationTestimonialResponseSchema,
  publicTestimonialListSchema,
  testimonialSourceResponseSchema,
  testimonialSchema,
} from '@aseb/shared';

import { resetRateLimits } from '../src/middleware/rate-limit.js';
import { bearer, signUpDevUser, type DevSession } from './helpers/auth.js';
import { stopTestDatabase, useTestDatabase } from './helpers/db.js';

/**
 * Testimonials end to end against PGlite.
 *
 * The product promise under test: every review is tied to exactly one finished CV audit or CV
 * enhancement of its author, HRD screening has no testimonials, a review is private until an
 * admin approves it, the public list never leaks a pending or rejected one, moderation is
 * server-enforced, and the display name never falls back to the account email.
 */

type AuditStatus = 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
type EnhancementStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'REFUNDED';

describe('testimonials API', () => {
  let ctx: Awaited<ReturnType<typeof useTestDatabase>>;
  let app: Express;
  let session: DevSession;

  beforeAll(async () => {
    ctx = await useTestDatabase();
    ({ app } = await import('../src/server.test-helper.js'));
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  beforeEach(async () => {
    await ctx.db.reset();
    resetRateLimits();
    session = await signUpDevUser(app);
  });

  async function makeAdmin(target: DevSession = session): Promise<DevSession> {
    await ctx.prisma.user.update({ where: { id: target.userId }, data: { role: 'ADMIN' } });
    return { ...target, role: 'ADMIN' };
  }

  async function auditJob(status: AuditStatus = 'COMPLETED', userId = session.userId) {
    return ctx.prisma.cvAuditJob.create({
      data: {
        userId,
        status,
        mode: 'FREE',
        reservationId: `test-${randomUUID()}`,
        freeAuditsUsed: 1,
        paidAuditCredits: 0,
        resetsAt: new Date(Date.now() + 86_400_000),
        completedAt: status === 'COMPLETED' ? new Date() : null,
      },
    });
  }

  async function enhancement(status: EnhancementStatus = 'COMPLETED', userId = session.userId) {
    return ctx.prisma.cvEnhancement.create({
      data: {
        userId,
        status,
        options: {},
        templateKey: 'ATS_MINIMAL',
        completedAt: status === 'COMPLETED' ? new Date() : null,
      },
    });
  }

  function submit(body: object, target: DevSession = session) {
    return request(app).post('/api/testimonials').set(bearer(target)).send(body);
  }

  async function submitForNewAudit(comment: string, rating = 5, target: DevSession = session) {
    const job = await auditJob('COMPLETED', target.userId);
    return submit({ category: 'AUDIT', auditJobId: job.id, rating, comment }, target);
  }

  function publicList(query = '') {
    return request(app).get(`/api/testimonials?page=1&pageSize=10${query}`);
  }

  function mineSource(category: 'AUDIT' | 'ENHANCEMENT', sourceId: string, target = session) {
    return request(app)
      .get(`/api/testimonials/mine/source?category=${category}&sourceId=${sourceId}`)
      .set(bearer(target));
  }

  function moderate(testimonialId: string, status: string, target: DevSession = session) {
    return request(app)
      .patch(`/api/testimonials/${testimonialId}/moderation`)
      .set(bearer(target))
      .send({ status });
  }

  it('requires a session to submit and keeps a review private until approved', async () => {
    const job = await auditJob();
    expect(
      (
        await request(app)
          .post('/api/testimonials')
          .send({ category: 'AUDIT', auditJobId: job.id, rating: 5, comment: 'Bagus sekali!' })
      ).status,
    ).toBe(401);

    const created = await submit({
      category: 'AUDIT',
      auditJobId: job.id,
      rating: 5,
      comment: 'Membantu sekali menyusun ulang CV.',
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(testimonialSchema.safeParse(created.body.data.testimonial).success).toBe(true);
    expect(created.body.data.testimonial).toMatchObject({
      status: 'PENDING',
      rating: 5,
      category: 'AUDIT',
    });
    // The fallback is the profile name, never the account email.
    expect(created.body.data.testimonial.displayName).toBe('Pengguna Uji');
    expect(created.body.data.testimonial.displayName).not.toContain('@');

    const stored = await ctx.prisma.testimonial.findUnique({
      where: { id: created.body.data.testimonial.id },
    });
    expect(stored).toMatchObject({ category: 'AUDIT', auditJobId: job.id, enhancementId: null });

    const before = await publicList();
    expect(before.status).toBe(200);
    expect(publicTestimonialListSchema.safeParse(before.body.data.testimonials).success).toBe(true);
    expect(before.body.data.testimonials.total).toBe(0);

    // The author can see their own review and its status while it waits.
    const mine = await request(app).get('/api/testimonials/mine').set(bearer(session));
    expect(mine.body.data.testimonials.items[0]).toMatchObject({
      status: 'PENDING',
      category: 'AUDIT',
    });
  });

  it('creates an ENHANCEMENT testimonial tied to a completed enhancement', async () => {
    const completed = await enhancement();

    const created = await submit({
      category: 'ENHANCEMENT',
      enhancementId: completed.id,
      rating: 5,
      comment: 'Hasilnya sesuai CV saya tanpa tambahan aneh.',
      displayName: 'Siti R.',
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(created.body.data.testimonial).toMatchObject({
      category: 'ENHANCEMENT',
      status: 'PENDING',
      displayName: 'Siti R.',
    });

    const stored = await ctx.prisma.testimonial.findUnique({
      where: { id: created.body.data.testimonial.id },
    });
    expect(stored).toMatchObject({
      category: 'ENHANCEMENT',
      enhancementId: completed.id,
      auditJobId: null,
      displayName: 'Siti R.',
    });
  });

  it("refuses another user's audit or enhancement with 404", async () => {
    const other = await signUpDevUser(app);
    const foreignAudit = await auditJob('COMPLETED', other.userId);
    const foreignEnhancement = await enhancement('COMPLETED', other.userId);

    const audit = await submit({
      category: 'AUDIT',
      auditJobId: foreignAudit.id,
      rating: 5,
      comment: 'Ulasan untuk audit orang lain.',
    });
    expect(audit.status).toBe(404);

    const enhance = await submit({
      category: 'ENHANCEMENT',
      enhancementId: foreignEnhancement.id,
      rating: 5,
      comment: 'Ulasan untuk hasil orang lain.',
    });
    expect(enhance.status).toBe(404);

    // A source that does not exist at all answers the same way.
    const missing = await submit({
      category: 'AUDIT',
      auditJobId: 'does-not-exist',
      rating: 5,
      comment: 'Ulasan untuk audit yang tidak ada.',
    });
    expect(missing.status).toBe(404);
    expect(await ctx.prisma.testimonial.count()).toBe(0);
  });

  it('refuses an audit or enhancement that is not COMPLETED with 409', async () => {
    for (const status of ['QUEUED', 'PROCESSING', 'FAILED'] as const) {
      resetRateLimits();
      const job = await auditJob(status);
      const response = await submit({
        category: 'AUDIT',
        auditJobId: job.id,
        rating: 4,
        comment: 'Ulasan untuk audit yang belum selesai.',
      });
      expect(response.status, status).toBe(409);
    }

    for (const status of ['PENDING', 'PROCESSING', 'FAILED', 'REFUNDED'] as const) {
      resetRateLimits();
      const row = await enhancement(status);
      const response = await submit({
        category: 'ENHANCEMENT',
        enhancementId: row.id,
        rating: 4,
        comment: 'Ulasan untuk hasil yang belum selesai.',
      });
      expect(response.status, status).toBe(409);
      expect(response.body.error?.details?.reason).not.toBe(TESTIMONIAL_ALREADY_SUBMITTED);
    }
    expect(await ctx.prisma.testimonial.count()).toBe(0);
  });

  it('refuses a category/source mismatch, a missing source and two sources with 400', async () => {
    const job = await auditJob();
    const completed = await enhancement();
    const comment = 'Komentar yang cukup panjang untuk lolos.';

    const cases: Array<[string, object]> = [
      ['audit with enhancementId', { category: 'AUDIT', enhancementId: completed.id }],
      ['enhancement with auditJobId', { category: 'ENHANCEMENT', auditJobId: job.id }],
      ['audit without a source', { category: 'AUDIT' }],
      ['enhancement without a source', { category: 'ENHANCEMENT' }],
      ['no category and no source', {}],
      [
        'audit with both sources',
        { category: 'AUDIT', auditJobId: job.id, enhancementId: completed.id },
      ],
      [
        'enhancement with both sources',
        { category: 'ENHANCEMENT', auditJobId: job.id, enhancementId: completed.id },
      ],
      ['blank auditJobId', { category: 'AUDIT', auditJobId: '' }],
    ];

    for (const [label, source] of cases) {
      // Every attempt counts against the daily submission limit; this test is about validation.
      resetRateLimits();
      const response = await submit({ ...source, rating: 5, comment });
      expect(response.status, label).toBe(400);
    }
    expect(await ctx.prisma.testimonial.count()).toBe(0);
  });

  it('refuses the HRD category and any unknown category with 400', async () => {
    const job = await auditJob();
    for (const category of ['HRD', 'SCREENING', 'audit', 'OTHER']) {
      const response = await submit({
        category,
        auditJobId: job.id,
        rating: 5,
        comment: 'Komentar yang cukup panjang untuk lolos.',
      });
      expect(response.status, category).toBe(400);
    }
    expect(await ctx.prisma.testimonial.count()).toBe(0);
  });

  it('refuses a second review of the same audit or enhancement with 409', async () => {
    const job = await auditJob();
    const completed = await enhancement();

    const audit = { category: 'AUDIT', auditJobId: job.id, rating: 5 };
    const enhance = { category: 'ENHANCEMENT', enhancementId: completed.id, rating: 5 };

    expect((await submit({ ...audit, comment: 'Ulasan pertama untuk audit.' })).status).toBe(201);
    expect((await submit({ ...enhance, comment: 'Ulasan pertama untuk hasil.' })).status).toBe(201);

    const secondAudit = await submit({ ...audit, comment: 'Ulasan kedua untuk audit sama.' });
    expect(secondAudit.status).toBe(409);
    expect(secondAudit.body.error.details).toEqual({ reason: TESTIMONIAL_ALREADY_SUBMITTED });

    const secondEnhance = await submit({ ...enhance, comment: 'Ulasan kedua untuk hasil sama.' });
    expect(secondEnhance.status).toBe(409);
    expect(secondEnhance.body.error.details).toEqual({ reason: TESTIMONIAL_ALREADY_SUBMITTED });

    expect(await ctx.prisma.testimonial.count()).toBe(2);
  });

  it('reports whether the caller already reviewed a specific source', async () => {
    const job = await auditJob();

    expect(
      (await request(app).get(`/api/testimonials/mine/source?category=AUDIT&sourceId=${job.id}`))
        .status,
    ).toBe(401);

    const before = await mineSource('AUDIT', job.id);
    expect(before.status).toBe(200);
    expect(before.body.data.testimonial).toBeNull();
    expect(before.body.data.quota).toEqual({ used: 0, limit: 3, remaining: 3 });

    expect(
      (
        await submit({
          category: 'AUDIT',
          auditJobId: job.id,
          rating: 5,
          comment: 'Form seharusnya langsung berganti setelah ulasan ini.',
        })
      ).status,
    ).toBe(201);

    const after = await mineSource('AUDIT', job.id);
    expect(testimonialSourceResponseSchema.safeParse(after.body.data).success).toBe(true);
    expect(after.body.data.testimonial).toMatchObject({ category: 'AUDIT', status: 'PENDING' });
    expect(after.body.data.quota).toEqual({ used: 1, limit: 3, remaining: 2 });

    const other = await signUpDevUser(app);
    const otherView = await mineSource('AUDIT', job.id, other);
    expect(otherView.status).toBe(200);
    expect(otherView.body.data.testimonial).toBeNull();
    expect(otherView.body.data.quota).toEqual({ used: 0, limit: 3, remaining: 3 });
  });

  it('caps each account at three lifetime testimonials per feature, counting rejected reviews', async () => {
    for (let index = 0; index < LIMITS.TESTIMONIALS_PER_FEATURE; index += 1) {
      const job = await auditJob();
      expect(
        (
          await submit({
            category: 'AUDIT',
            auditJobId: job.id,
            rating: 5,
            comment: `Ulasan audit ke-${index + 1} yang tetap dalam batas.`,
          })
        ).status,
      ).toBe(201);
    }

    // Moderation status does not restore the lifetime allowance.
    await ctx.prisma.testimonial.updateMany({
      where: { userId: session.userId, category: 'AUDIT' },
      data: { status: 'REJECTED' },
    });

    const fourthJob = await auditJob();
    const blocked = await submit({
      category: 'AUDIT',
      auditJobId: fourthJob.id,
      rating: 5,
      comment: 'Ulasan audit keempat harus ditolak.',
    });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.details).toEqual({
      reason: TESTIMONIAL_FEATURE_LIMIT_REACHED,
      limit: LIMITS.TESTIMONIALS_PER_FEATURE,
    });

    const exhausted = await mineSource('AUDIT', fourthJob.id);
    expect(exhausted.body.data).toMatchObject({
      testimonial: null,
      quota: { used: 3, limit: 3, remaining: 0 },
    });

    // The two features have separate allowances.
    const completedEnhancement = await enhancement();
    expect(
      (
        await submit({
          category: 'ENHANCEMENT',
          enhancementId: completedEnhancement.id,
          rating: 5,
          comment: 'Peningkatan CV masih punya kuota sendiri.',
        })
      ).status,
    ).toBe(201);

    const enhancementStatus = await mineSource('ENHANCEMENT', completedEnhancement.id);
    expect(enhancementStatus.body.data.quota).toEqual({ used: 1, limit: 3, remaining: 2 });
  });

  it('backs the one-review-per-source rule and the category pairing with the database', async () => {
    const job = await auditJob();
    const completed = await enhancement();
    const base = { userId: session.userId, rating: 5, comment: 'Langsung ke database.' };

    await ctx.prisma.testimonial.create({
      data: { ...base, displayName: 'A', category: 'AUDIT', auditJobId: job.id },
    });
    await expect(
      ctx.prisma.testimonial.create({
        data: { ...base, displayName: 'B', category: 'AUDIT', auditJobId: job.id },
      }),
    ).rejects.toThrow();

    // The CHECK constraint refuses an id that contradicts the category.
    await expect(
      ctx.prisma.testimonial.create({
        data: { ...base, displayName: 'C', category: 'AUDIT', enhancementId: completed.id },
      }),
    ).rejects.toThrow();
    await expect(
      ctx.prisma.testimonial.create({
        data: { ...base, displayName: 'D', category: null, enhancementId: completed.id },
      }),
    ).rejects.toThrow();
  });

  it('publishes an approved review, hides a rejected one and filters by category', async () => {
    const first = await submitForNewAudit('Alur auditnya jelas dan cepat.');
    const second = await submitForNewAudit('Masih ada bagian yang membingungkan.', 2);
    const completed = await enhancement();
    const third = await submit({
      category: 'ENHANCEMENT',
      enhancementId: completed.id,
      rating: 4,
      comment: 'Peningkatannya tetap jujur pada isi CV.',
    });
    const admin = await makeAdmin();

    const approved = await moderate(first.body.data.testimonial.id, 'APPROVED', admin);
    expect(approved.status).toBe(200);
    expect(approved.body.data.testimonial.status).toBe('APPROVED');
    expect(approved.body.data.testimonial.moderatedAt).not.toBeNull();

    const rejected = await moderate(second.body.data.testimonial.id, 'REJECTED', admin);
    expect(rejected.body.data.testimonial.status).toBe('REJECTED');

    expect((await moderate(third.body.data.testimonial.id, 'APPROVED', admin)).status).toBe(200);

    const published = await publicList();
    expect(published.body.data.testimonials.total).toBe(2);
    for (const item of published.body.data.testimonials.items) {
      // The public shape never exposes the moderation status or the reviewed result.
      expect(item).not.toHaveProperty('status');
      expect(item).not.toHaveProperty('auditJobId');
      expect(item).not.toHaveProperty('enhancementId');
      expect(item).not.toHaveProperty('source');
    }
    expect(
      published.body.data.testimonials.items.map((item: { comment: string }) => item.comment),
    ).not.toContain('Masih ada bagian yang membingungkan.');

    const audits = await publicList('&category=AUDIT');
    expect(audits.status).toBe(200);
    expect(audits.body.data.testimonials.total).toBe(1);
    expect(audits.body.data.testimonials.items[0]).toMatchObject({
      category: 'AUDIT',
      comment: 'Alur auditnya jelas dan cepat.',
    });

    const enhancements = await publicList('&category=ENHANCEMENT');
    expect(enhancements.body.data.testimonials.total).toBe(1);
    expect(enhancements.body.data.testimonials.items[0]).toMatchObject({
      category: 'ENHANCEMENT',
    });

    expect(
      (await moderate(first.body.data.testimonial.id, 'REJECTED', admin)).body.data.testimonial
        .status,
    ).toBe('REJECTED');
    expect((await publicList()).body.data.testimonials.total).toBe(1);

    expect(
      (await moderate(second.body.data.testimonial.id, 'APPROVED', admin)).body.data.testimonial
        .status,
    ).toBe('APPROVED');
    expect((await publicList()).body.data.testimonials.total).toBe(2);

    expect((await publicList('&category=HRD')).status).toBe(400);

    const mineAudits = await request(app)
      .get('/api/testimonials/mine?category=AUDIT')
      .set(bearer(admin));
    expect(mineAudits.body.data.testimonials.total).toBe(2);
  });

  it('filters every moderation status and category, paginates, and returns safe moderator details', async () => {
    const firstAudit = await submitForNewAudit('Ulasan audit yang lebih awal.');
    const audit = await auditJob();
    const secondAudit = await submit({
      category: 'AUDIT',
      auditJobId: audit.id,
      rating: 4,
      comment: 'Ulasan audit berikutnya.',
    });
    const completed = await enhancement();
    const enhancementReview = await submit({
      category: 'ENHANCEMENT',
      enhancementId: completed.id,
      rating: 5,
      comment: 'Hasil enhancement terasa sangat membantu.',
    });
    const laterPending = await submitForNewAudit('Ulasan pending yang datang kemudian.');
    await ctx.prisma.testimonial.update({
      where: { id: enhancementReview.body.data.testimonial.id },
      data: { createdAt: new Date('2026-09-01T00:00:00.000Z') },
    });
    await ctx.prisma.testimonial.update({
      where: { id: laterPending.body.data.testimonial.id },
      data: { createdAt: new Date('2026-10-01T00:00:00.000Z') },
    });
    const admin = await makeAdmin();

    await moderate(firstAudit.body.data.testimonial.id, 'APPROVED', admin);
    await moderate(secondAudit.body.data.testimonial.id, 'REJECTED', admin);

    const all = await request(app)
      .get('/api/testimonials/moderation?page=1&pageSize=10')
      .set(bearer(admin));
    expect(all.status).toBe(200);
    expect(moderationTestimonialListSchema.safeParse(all.body.data.testimonials).success).toBe(
      true,
    );
    expect(all.body.data.testimonials.items.map((item: { status: string }) => item.status)).toEqual(
      ['PENDING', 'PENDING', 'APPROVED', 'REJECTED'],
    );
    expect(all.body.data.testimonials.items[0].id).toBe(enhancementReview.body.data.testimonial.id);
    expect(all.body.data.testimonials.items[1].id).toBe(laterPending.body.data.testimonial.id);

    const approved = await request(app)
      .get('/api/testimonials/moderation?status=APPROVED')
      .set(bearer(admin));
    expect(approved.body.data.testimonials.items).toHaveLength(1);
    expect(approved.body.data.testimonials.items[0].status).toBe('APPROVED');

    const rejected = await request(app)
      .get('/api/testimonials/moderation?status=REJECTED')
      .set(bearer(admin));
    expect(rejected.body.data.testimonials.items).toHaveLength(1);
    expect(rejected.body.data.testimonials.items[0].status).toBe('REJECTED');

    const audits = await request(app)
      .get('/api/testimonials/moderation?category=AUDIT')
      .set(bearer(admin));
    expect(audits.body.data.testimonials.total).toBe(3);

    const page = await request(app)
      .get('/api/testimonials/moderation?page=2&pageSize=1')
      .set(bearer(admin));
    expect(page.body.data.testimonials).toMatchObject({ page: 2, pageSize: 1, total: 4 });
    expect(page.body.data.testimonials.items).toHaveLength(1);

    const approvedRow = approved.body.data.testimonials.items[0];
    expect(approvedRow.moderator).toEqual({ id: admin.userId, displayName: 'Pengguna Uji' });
    expect(approvedRow.moderator).not.toHaveProperty('email');
    const storedAuditReview = await ctx.prisma.testimonial.findUniqueOrThrow({
      where: { id: firstAudit.body.data.testimonial.id },
    });
    expect(approvedRow.source.id).toBe(storedAuditReview.auditJobId);
    expect(approvedRow.source.completedAt).toEqual(expect.any(String));
    expect(approvedRow).not.toHaveProperty('cvText');
    expect(approvedRow).not.toHaveProperty('fileName');
    expect((await moderate('missing-testimonial-id', 'APPROVED', admin)).status).toBe(404);
  });

  it('records the moderator and is idempotent when the requested status is already current', async () => {
    const created = await submitForNewAudit('Ulasan untuk pemeriksaan audit moderasi.');
    const admin = await makeAdmin();
    const id = created.body.data.testimonial.id as string;

    const first = await moderate(id, 'APPROVED', admin);
    expect(moderationTestimonialResponseSchema.safeParse(first.body.data).success).toBe(true);
    expect(first.body.data.testimonial.moderator).toEqual({
      id: admin.userId,
      displayName: 'Pengguna Uji',
    });
    expect(first.body.data.testimonial.moderatedAt).toEqual(expect.any(String));

    const stored = await ctx.prisma.testimonial.findUniqueOrThrow({ where: { id } });
    expect(stored.moderatedByUserId).toBe(admin.userId);
    expect(stored.moderatedAt).not.toBeNull();

    const repeated = await moderate(id, 'APPROVED', admin);
    expect(repeated.body.data.testimonial.moderatedAt).toBe(
      first.body.data.testimonial.moderatedAt,
    );
    expect(repeated.body.data.testimonial.moderator).toEqual(first.body.data.testimonial.moderator);
  });

  it('keeps a legacy review without a source visible to moderation but out of category filters', async () => {
    await ctx.prisma.testimonial.create({
      data: {
        userId: session.userId,
        rating: 4,
        comment: 'Testimoni lama sebelum ada kategori.',
        displayName: 'Lama',
        status: 'APPROVED',
      },
    });

    const all = await publicList();
    expect(all.body.data.testimonials.items[0]).toMatchObject({ category: null });
    expect((await publicList('&category=AUDIT')).body.data.testimonials.total).toBe(0);
  });

  it('enforces moderation server-side and shows a CV-free source summary', async () => {
    const created = await submitForNewAudit('Ringkas dan mudah dipahami.', 4);
    const id = created.body.data.testimonial.id as string;

    expect(
      (await request(app).patch(`/api/testimonials/${id}/moderation`).send({ status: 'APPROVED' }))
        .status,
    ).toBe(401);
    expect((await moderate(id, 'APPROVED')).status).toBe(403);

    expect((await request(app).get('/api/testimonials/moderation')).status).toBe(401);
    const queue = await request(app).get('/api/testimonials/moderation').set(bearer(session));
    expect(queue.status).toBe(403);

    const admin = await makeAdmin();
    const adminQueue = await request(app)
      .get('/api/testimonials/moderation?status=PENDING')
      .set(bearer(admin));
    expect(adminQueue.status).toBe(200);
    expect(
      moderationTestimonialListSchema.safeParse(adminQueue.body.data.testimonials).success,
    ).toBe(true);
    expect(adminQueue.body.data.testimonials.total).toBe(1);
    const [item] = adminQueue.body.data.testimonials.items;
    expect(item.category).toBe('AUDIT');
    expect(Object.keys(item.source).sort()).toEqual(['completedAt', 'id']);

    const enhancementsOnly = await request(app)
      .get('/api/testimonials/moderation?category=ENHANCEMENT')
      .set(bearer(admin));
    expect(enhancementsOnly.body.data.testimonials.total).toBe(0);
    expect(
      (await request(app).get('/api/testimonials/moderation?category=HRD').set(bearer(admin)))
        .status,
    ).toBe(400);
    expect(
      (await request(app).get('/api/testimonials/moderation?status=VISIBLE').set(bearer(admin)))
        .status,
    ).toBe(400);
  });

  it('validates the payload and refuses an unknown moderation status', async () => {
    const job = await auditJob();
    const source = { category: 'AUDIT', auditJobId: job.id };
    expect(
      (await submit({ ...source, rating: 6, comment: 'Terlalu tinggi nilainya.' })).status,
    ).toBe(400);
    expect(
      (await submit({ ...source, rating: 0, comment: 'Terlalu rendah nilainya.' })).status,
    ).toBe(400);
    expect((await submit({ ...source, rating: 4, comment: 'pendek' })).status).toBe(400);
    expect((await submit({ ...source, rating: 4, comment: 'x'.repeat(1001) })).status).toBe(400);

    const created = await submit({ ...source, rating: 4, comment: 'Cukup membantu proses saya.' });
    const admin = await makeAdmin();
    expect((await moderate(created.body.data.testimonial.id, 'SHADOW_BANNED', admin)).status).toBe(
      400,
    );
    expect((await moderate(created.body.data.testimonial.id, 'PENDING', admin)).status).toBe(400);
    expect(
      (
        await request(app)
          .patch(`/api/testimonials/${created.body.data.testimonial.id}/moderation`)
          .set(bearer(admin))
          .send({ status: 'APPROVED', comment: 'Admin tidak boleh mengedit isi.' })
      ).status,
    ).toBe(400);
  });
});
