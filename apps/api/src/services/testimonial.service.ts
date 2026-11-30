import {
  ERROR_CODES,
  LIMITS,
  TESTIMONIAL_ALREADY_SUBMITTED,
  TESTIMONIAL_FEATURE_LIMIT_REACHED,
  type CreateTestimonialInput,
  type ModerationTestimonial,
  type ModerationTestimonialList,
  type PublicTestimonial,
  type PublicTestimonialList,
  type Testimonial as TestimonialDto,
  type TestimonialCategory,
  type TestimonialList,
  type TestimonialModerationInput,
  type TestimonialModerationQuery,
  type TestimonialSourceResponse,
  type TestimonialStatus,
} from '@aseb/shared';

import type { Testimonial } from '../generated/prisma/client.js';
import { CvRepository } from '../repositories/cv.repository.js';
import {
  DuplicateTestimonialError,
  TestimonialRepository,
  TestimonialFeatureLimitError,
  type TestimonialWithSource,
} from '../repositories/testimonial.repository.js';
import { UserRepository } from '../repositories/user.repository.js';
import { AppError } from '../utils/errors.js';

/** Used when the author leaves the display name blank; never the account email. */
const ANONYMOUS_DISPLAY_NAME = 'Pengguna AI Skill Evidence Builder';

function alreadySubmitted(): AppError {
  return new AppError(ERROR_CODES.CONFLICT, {
    message: 'Anda sudah mengirim testimoni untuk hasil ini.',
    details: { reason: TESTIMONIAL_ALREADY_SUBMITTED },
  });
}

function featureLimitReached(category: TestimonialCategory): AppError {
  const label = category === 'AUDIT' ? 'Audit CV' : 'Peningkatan CV';
  return new AppError(ERROR_CODES.CONFLICT, {
    message: `Batas ${LIMITS.TESTIMONIALS_PER_FEATURE} testimoni untuk fitur ${label} sudah tercapai.`,
    details: {
      reason: TESTIMONIAL_FEATURE_LIMIT_REACHED,
      limit: LIMITS.TESTIMONIALS_PER_FEATURE,
    },
  });
}

/**
 * Testimonials (Phase 17, categories added 2026-11-30).
 *
 * A review always belongs to exactly one finished result of the author - a CV audit job
 * (`AUDIT`) or a CV enhancement (`ENHANCEMENT`) - and becomes public only after an admin
 * approves it. HRD screening has no testimonials. `displayName` is chosen by the author
 * (falling back to their profile name), never derived from the account email.
 */
export class TestimonialService {
  constructor(
    private readonly repository = new TestimonialRepository(),
    private readonly cvRepository = new CvRepository(),
    private readonly users = new UserRepository(),
  ) {}

  private toDto(row: Testimonial): TestimonialDto {
    return {
      id: row.id,
      category: row.category,
      rating: row.rating,
      comment: row.comment,
      displayName: row.displayName,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      moderatedAt: row.moderatedAt ? row.moderatedAt.toISOString() : null,
    };
  }

  private toPublicDto(row: Testimonial): PublicTestimonial {
    return {
      id: row.id,
      category: row.category,
      rating: row.rating,
      comment: row.comment,
      displayName: row.displayName,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private toModerationDto(row: TestimonialWithSource): ModerationTestimonial {
    const source =
      row.category === 'AUDIT'
        ? row.auditJob
        : row.category === 'ENHANCEMENT'
          ? row.enhancement
          : null;
    return {
      ...this.toDto(row),
      source: source
        ? {
            id: source.id,
            completedAt: source.completedAt ? source.completedAt.toISOString() : null,
          }
        : null,
      moderator: row.moderatedByUser
        ? {
            id: row.moderatedByUser.id,
            displayName: row.moderatedByUser.fullName?.trim() || 'Admin',
          }
        : null,
    };
  }

  /**
   * Resolves and checks the reviewed result. The Zod contract already enforces the
   * category/source pairing; it is repeated here so the rule holds for every caller.
   */
  private async resolveSource(
    userId: string,
    body: CreateTestimonialInput,
  ): Promise<{
    category: TestimonialCategory;
    auditJobId: string | null;
    enhancementId: string | null;
  }> {
    if (body.category === 'AUDIT') {
      if (!body.auditJobId || body.enhancementId) {
        throw AppError.validation(
          undefined,
          'Testimoni audit harus menyertakan auditJobId saja, tanpa enhancementId.',
        );
      }
      const job = await this.cvRepository.findAuditJob(body.auditJobId);
      // Another account's audit answers like a missing one, so its existence never leaks.
      if (!job || job.userId !== userId) {
        throw AppError.notFound('Hasil audit CV tidak ditemukan.');
      }
      if (job.status !== 'COMPLETED') {
        throw AppError.conflict('Audit CV ini belum selesai, jadi belum bisa diulas.');
      }
      return { category: 'AUDIT', auditJobId: job.id, enhancementId: null };
    }

    if (body.category === 'ENHANCEMENT') {
      if (!body.enhancementId || body.auditJobId) {
        throw AppError.validation(
          undefined,
          'Testimoni peningkatan CV harus menyertakan enhancementId saja, tanpa auditJobId.',
        );
      }
      const enhancement = await this.cvRepository.findEnhancement(body.enhancementId);
      if (!enhancement || enhancement.userId !== userId) {
        throw AppError.notFound('Hasil peningkatan CV tidak ditemukan.');
      }
      if (enhancement.status !== 'COMPLETED') {
        throw AppError.conflict('Peningkatan CV ini belum selesai, jadi belum bisa diulas.');
      }
      return { category: 'ENHANCEMENT', auditJobId: null, enhancementId: enhancement.id };
    }

    throw AppError.validation(undefined, 'Kategori testimoni tidak dikenal.');
  }

  /**
   * Submits a review for moderation (PENDING). The source must belong to the caller and be
   * COMPLETED; one review per user per result.
   */
  async submit(input: { userId: string; body: CreateTestimonialInput }): Promise<TestimonialDto> {
    const source = await this.resolveSource(input.userId, input.body);

    const existing = await this.repository.findBySource({ userId: input.userId, ...source });
    if (existing) throw alreadySubmitted();

    // The fallback is the profile name, never the account email.
    const author = await this.users.findById(input.userId);
    const displayName =
      input.body.displayName?.trim() || author?.fullName?.trim() || ANONYMOUS_DISPLAY_NAME;

    try {
      const created = await this.repository.create({
        userId: input.userId,
        ...source,
        rating: input.body.rating,
        comment: input.body.comment,
        displayName: displayName.slice(0, 80),
      });
      return this.toDto(created);
    } catch (error) {
      if (error instanceof DuplicateTestimonialError) throw alreadySubmitted();
      if (error instanceof TestimonialFeatureLimitError) throw featureLimitReached(source.category);
      throw error;
    }
  }

  /**
   * Returns the caller's review for one result, or null when it has not been reviewed.
   * The UI uses this before rendering the form so a reload does not offer a duplicate.
   */
  async findMineForSource(input: {
    userId: string;
    category: TestimonialCategory;
    sourceId: string;
  }): Promise<TestimonialSourceResponse> {
    const [existing, used] = await Promise.all([
      this.repository.findBySource({
        userId: input.userId,
        auditJobId: input.category === 'AUDIT' ? input.sourceId : null,
        enhancementId: input.category === 'ENHANCEMENT' ? input.sourceId : null,
      }),
      this.repository.countByUserCategory({
        userId: input.userId,
        category: input.category,
      }),
    ]);
    return {
      testimonial: existing ? this.toDto(existing) : null,
      quota: {
        used,
        limit: LIMITS.TESTIMONIALS_PER_FEATURE,
        remaining: Math.max(0, LIMITS.TESTIMONIALS_PER_FEATURE - used),
      },
    };
  }

  /** The public list: approved only, optionally one category. */
  async listPublic(input: {
    page: number;
    pageSize: number;
    category?: TestimonialCategory | undefined;
  }): Promise<PublicTestimonialList> {
    const { items, total } = await this.repository.listApproved({
      category: input.category,
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
    });

    return {
      items: items.map((row) => this.toPublicDto(row)),
      page: input.page,
      pageSize: input.pageSize,
      total,
    };
  }

  /** The author's own reviews, so the UI can show "menunggu moderasi". */
  async listMine(input: {
    userId: string;
    page: number;
    pageSize: number;
    category?: TestimonialCategory | undefined;
  }): Promise<TestimonialList> {
    const { items, total } = await this.repository.listByUser({
      userId: input.userId,
      category: input.category,
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
    });

    return {
      items: items.map((row) => this.toDto(row)),
      page: input.page,
      pageSize: input.pageSize,
      total,
    };
  }

  /** Admin-only moderation queue, with a CV-content-free summary of each reviewed result. */
  async listForModeration(query: TestimonialModerationQuery): Promise<ModerationTestimonialList> {
    const { items, total } = await this.repository.listForModeration({
      status: query.status,
      category: query.category,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });

    return {
      items: items.map((row) => this.toModerationDto(row)),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  /** Admin-only: approving makes a testimonial public, rejecting keeps it private. */
  async moderate(input: {
    testimonialId: string;
    moderatorId: string;
    body: TestimonialModerationInput;
  }): Promise<ModerationTestimonial> {
    const existing = await this.repository.findForModeration(input.testimonialId);
    if (!existing) throw AppError.notFound('Testimoni tidak ditemukan.');

    const status: TestimonialStatus = input.body.status;
    if (existing.status === status && existing.moderatedAt && existing.moderatedByUserId) {
      return this.toModerationDto(existing);
    }

    const updated = await this.repository.moderate({
      id: existing.id,
      status,
      moderatedByUserId: input.moderatorId,
    });
    if (!updated) throw AppError.notFound('Testimoni tidak ditemukan.');

    return this.toModerationDto(updated);
  }
}

export const testimonialService = new TestimonialService();
