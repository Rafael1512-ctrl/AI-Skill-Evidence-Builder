import type {
  Prisma,
  Testimonial,
  TestimonialCategory,
  TestimonialStatus,
} from '../generated/prisma/client.js';
import { getPrisma } from '../db/prisma.js';

/**
 * A testimonial with only safe source and moderator summaries for the queue: ids, display name
 * and completion time, never CV text, file name, account email or AI output.
 */
export type TestimonialWithSource = Testimonial & {
  auditJob: { id: string; completedAt: Date | null } | null;
  enhancement: { id: string; completedAt: Date | null } | null;
  moderatedByUser: { id: string; fullName: string | null } | null;
};

const moderationInclude = {
  auditJob: { select: { id: true, completedAt: true } },
  enhancement: { select: { id: true, completedAt: true } },
  moderatedByUser: { select: { id: true, fullName: true } },
} as const;

/** Thrown by `create` when the (user, source) unique index rejects a second review. */
export class DuplicateTestimonialError extends Error {
  constructor() {
    super('Duplicate testimonial for the same source.');
    this.name = 'DuplicateTestimonialError';
  }
}

/** Thrown when the database enforces the three-testimonials-per-feature lifetime cap. */
export class TestimonialFeatureLimitError extends Error {
  constructor() {
    super('Testimonial feature limit reached.');
    this.name = 'TestimonialFeatureLimitError';
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function isFeatureLimitViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    String((error as { message?: unknown }).message).includes('TESTIMONIAL_FEATURE_LIMIT_REACHED')
  );
}

/**
 * Testimonial persistence.
 *
 * Moderation is a state change with an audit trail (`moderatedByUserId`, `moderatedAt`), and
 * the public read is filtered by `APPROVED` in SQL rather than in the service, so a
 * rejected testimonial can never leak through a forgotten filter.
 */
export class TestimonialRepository {
  /**
   * Inserts a PENDING review. The unique indexes on (user, audit job) and (user, enhancement)
   * are the final word on duplicates: a race past the service's pre-check surfaces as
   * `DuplicateTestimonialError` instead of a raw Prisma error.
   */
  async create(input: {
    userId: string;
    category: TestimonialCategory;
    auditJobId: string | null;
    enhancementId: string | null;
    rating: number;
    comment: string;
    displayName: string;
  }): Promise<Testimonial> {
    try {
      return await getPrisma().testimonial.create({
        data: {
          userId: input.userId,
          category: input.category,
          auditJobId: input.auditJobId,
          enhancementId: input.enhancementId,
          rating: input.rating,
          comment: input.comment,
          displayName: input.displayName,
          status: 'PENDING',
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new DuplicateTestimonialError();
      if (isFeatureLimitViolation(error)) throw new TestimonialFeatureLimitError();
      throw error;
    }
  }

  async findForModeration(id: string): Promise<TestimonialWithSource | null> {
    return getPrisma().testimonial.findUnique({
      where: { id },
      include: moderationInclude,
    });
  }

  /** An existing review by this user of the same audit job or enhancement. */
  async findBySource(input: {
    userId: string;
    auditJobId: string | null;
    enhancementId: string | null;
  }): Promise<Testimonial | null> {
    if (input.auditJobId) {
      return getPrisma().testimonial.findFirst({
        where: { userId: input.userId, auditJobId: input.auditJobId },
      });
    }
    if (input.enhancementId) {
      return getPrisma().testimonial.findFirst({
        where: { userId: input.userId, enhancementId: input.enhancementId },
      });
    }
    return null;
  }

  /** Counts every submitted status; REJECTED reviews still consume the lifetime allowance. */
  async countByUserCategory(input: {
    userId: string;
    category: TestimonialCategory;
  }): Promise<number> {
    return getPrisma().testimonial.count({
      where: { userId: input.userId, category: input.category },
    });
  }

  /** Public list: approved only, newest first, optionally one category. */
  async listApproved(input: {
    category?: TestimonialCategory | undefined;
    skip: number;
    take: number;
  }): Promise<{ items: Testimonial[]; total: number }> {
    const where: Prisma.TestimonialWhereInput = {
      status: 'APPROVED' as TestimonialStatus,
      ...(input.category ? { category: input.category } : {}),
    };
    const [items, total] = await Promise.all([
      getPrisma().testimonial.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: input.skip,
        take: input.take,
      }),
      getPrisma().testimonial.count({ where }),
    ]);
    return { items, total };
  }

  async listByUser(input: {
    userId: string;
    category?: TestimonialCategory | undefined;
    skip: number;
    take: number;
  }): Promise<{ items: Testimonial[]; total: number }> {
    const where: Prisma.TestimonialWhereInput = {
      userId: input.userId,
      ...(input.category ? { category: input.category } : {}),
    };
    const [items, total] = await Promise.all([
      getPrisma().testimonial.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: input.skip,
        take: input.take,
      }),
      getPrisma().testimonial.count({ where }),
    ]);
    return { items, total };
  }

  /** Moderation queue: every status, optionally filtered, oldest first so nothing starves. */
  async listForModeration(input: {
    status?: TestimonialStatus | undefined;
    category?: TestimonialCategory | undefined;
    skip: number;
    take: number;
  }): Promise<{ items: TestimonialWithSource[]; total: number }> {
    const where: Prisma.TestimonialWhereInput = {
      ...(input.status ? { status: input.status } : {}),
      ...(input.category ? { category: input.category } : {}),
    };
    const [items, total] = await Promise.all([
      getPrisma().testimonial.findMany({
        where,
        include: moderationInclude,
        orderBy: [{ status: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        skip: input.skip,
        take: input.take,
      }),
      getPrisma().testimonial.count({ where }),
    ]);
    return { items, total };
  }

  async moderate(input: {
    id: string;
    status: TestimonialStatus;
    moderatedByUserId: string;
  }): Promise<TestimonialWithSource | null> {
    await getPrisma().testimonial.updateMany({
      where: {
        id: input.id,
        OR: [{ status: { not: input.status } }, { moderatedByUserId: null }, { moderatedAt: null }],
      },
      data: {
        status: input.status,
        moderatedByUserId: input.moderatedByUserId,
        moderatedAt: new Date(),
      },
    });
    return this.findForModeration(input.id);
  }
}

export const testimonialRepository = new TestimonialRepository();
