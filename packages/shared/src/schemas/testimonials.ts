import { z } from 'zod';

import { TESTIMONIAL_CATEGORIES, TESTIMONIAL_STATUSES } from '../constants/workflow.js';
import { paginationQuerySchema } from './common.js';

const testimonialCategorySchema = z.enum(TESTIMONIAL_CATEGORIES);
const sourceIdSchema = z.string().trim().min(1).max(64);

/**
 * `POST /api/testimonials`.
 *
 * A testimonial always reviews exactly one finished source: an `AUDIT` names its `auditJobId`,
 * an `ENHANCEMENT` names its `enhancementId`, and the other id must be absent. Anything else
 * (no source, both sources, a mismatch, an unknown category such as HRD) is a 400 here; the
 * service repeats the same rule and then checks ownership and completion.
 */
export const createTestimonialSchema = z
  .object({
    category: testimonialCategorySchema,
    auditJobId: sourceIdSchema.optional(),
    enhancementId: sourceIdSchema.optional(),
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().min(10).max(1000),
    displayName: z.string().trim().max(80).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.category === 'AUDIT') {
      if (!value.auditJobId) {
        ctx.addIssue({
          code: 'custom',
          path: ['auditJobId'],
          message: 'auditJobId wajib diisi untuk testimoni audit.',
        });
      }
      if (value.enhancementId !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['enhancementId'],
          message: 'enhancementId tidak boleh diisi untuk testimoni audit.',
        });
      }
    }
    if (value.category === 'ENHANCEMENT') {
      if (!value.enhancementId) {
        ctx.addIssue({
          code: 'custom',
          path: ['enhancementId'],
          message: 'enhancementId wajib diisi untuk testimoni peningkatan CV.',
        });
      }
      if (value.auditJobId !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['auditJobId'],
          message: 'auditJobId tidak boleh diisi untuk testimoni peningkatan CV.',
        });
      }
    }
  });

export type CreateTestimonialInput = z.infer<typeof createTestimonialSchema>;

export const testimonialModerationSchema = z
  .object({
    status: z.enum(['APPROVED', 'REJECTED']),
  })
  .strict();

export type TestimonialModerationInput = z.infer<typeof testimonialModerationSchema>;

export const testimonialSchema = z.object({
  id: z.string(),
  /**
   * `null` only for legacy rows written before categories existed that were not linked to any
   * result; they are never re-labelled with a guessed source.
   */
  category: testimonialCategorySchema.nullable(),
  rating: z.number().int().min(1).max(5),
  comment: z.string(),
  displayName: z.string(),
  status: z.enum(TESTIMONIAL_STATUSES),
  createdAt: z.string(),
  moderatedAt: z.string().nullable(),
});

export type Testimonial = z.infer<typeof testimonialSchema>;

export const publicTestimonialSchema = testimonialSchema.pick({
  id: true,
  category: true,
  rating: true,
  comment: true,
  displayName: true,
  createdAt: true,
});

export type PublicTestimonial = z.infer<typeof publicTestimonialSchema>;

export const publicTestimonialListSchema = z.object({
  items: z.array(publicTestimonialSchema),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  total: z.number().int().min(0),
});

export type PublicTestimonialList = z.infer<typeof publicTestimonialListSchema>;

/** The author's own list: status included, so the UI can say "menunggu moderasi". */
export const testimonialListSchema = z.object({
  items: z.array(testimonialSchema),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  total: z.number().int().min(0),
});

export type TestimonialList = z.infer<typeof testimonialListSchema>;

/**
 * What the moderator sees about the reviewed result: its id and when it finished. Never the
 * CV text, file name or AI output - enough to trace the review, nothing about the candidate.
 * `null` when the review is a legacy row or the result was deleted afterwards.
 */
export const testimonialSourceSummarySchema = z.object({
  id: z.string(),
  completedAt: z.string().nullable(),
});

export type TestimonialSourceSummary = z.infer<typeof testimonialSourceSummarySchema>;

export const testimonialModeratorSchema = z.object({
  id: z.string(),
  displayName: z.string(),
});

export type TestimonialModerator = z.infer<typeof testimonialModeratorSchema>;

export const moderationTestimonialSchema = testimonialSchema.extend({
  source: testimonialSourceSummarySchema.nullable(),
  moderator: testimonialModeratorSchema.nullable(),
});

export type ModerationTestimonial = z.infer<typeof moderationTestimonialSchema>;

export const moderationTestimonialListSchema = z.object({
  items: z.array(moderationTestimonialSchema),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  total: z.number().int().min(0),
});

export type ModerationTestimonialList = z.infer<typeof moderationTestimonialListSchema>;

export const publicTestimonialListResponseSchema = z.object({
  testimonials: publicTestimonialListSchema,
});

export type PublicTestimonialListResponse = z.infer<typeof publicTestimonialListResponseSchema>;

export const testimonialListResponseSchema = z.object({
  testimonials: testimonialListSchema,
});

export type TestimonialListResponse = z.infer<typeof testimonialListResponseSchema>;

export const moderationTestimonialListResponseSchema = z.object({
  testimonials: moderationTestimonialListSchema,
});

export type ModerationTestimonialListResponse = z.infer<
  typeof moderationTestimonialListResponseSchema
>;

export const testimonialResponseSchema = z.object({ testimonial: testimonialSchema });

export type TestimonialResponse = z.infer<typeof testimonialResponseSchema>;

/** Lifetime submission usage for one testimonial feature. */
export const testimonialQuotaSchema = z.object({
  used: z.number().int().min(0),
  limit: z.number().int().positive(),
  remaining: z.number().int().min(0),
});

export type TestimonialQuota = z.infer<typeof testimonialQuotaSchema>;

/** The caller's review for one result plus their remaining lifetime quota for that feature. */
export const testimonialSourceResponseSchema = z.object({
  testimonial: testimonialSchema.nullable(),
  quota: testimonialQuotaSchema,
});

export type TestimonialSourceResponse = z.infer<typeof testimonialSourceResponseSchema>;

export const moderationTestimonialResponseSchema = z.object({
  testimonial: moderationTestimonialSchema,
});

export type ModerationTestimonialResponse = z.infer<typeof moderationTestimonialResponseSchema>;

/** `GET /api/testimonials` and `/mine`: pagination plus an optional category filter. */
export const testimonialListQuerySchema = paginationQuerySchema.extend({
  category: testimonialCategorySchema.optional(),
});

export type TestimonialListQuery = z.infer<typeof testimonialListQuerySchema>;

/** `GET /api/testimonials/mine/source`: identify one reviewed audit or enhancement. */
export const myTestimonialSourceQuerySchema = z.object({
  category: testimonialCategorySchema,
  sourceId: sourceIdSchema,
});

export type MyTestimonialSourceQuery = z.infer<typeof myTestimonialSourceQuerySchema>;

/** Moderation queue filter; omit `status` and/or `category` for everything. */
export const testimonialModerationQuerySchema = z.object({
  status: z.enum(TESTIMONIAL_STATUSES).optional(),
  category: testimonialCategorySchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type TestimonialModerationQuery = z.infer<typeof testimonialModerationQuerySchema>;

/**
 * Error `details.reason` for a second review of the same result, so the UI can say "already
 * sent" instead of treating it like a generic conflict (e.g. a result that is not finished).
 */
export const TESTIMONIAL_ALREADY_SUBMITTED = 'TESTIMONIAL_ALREADY_SUBMITTED' as const;

/** Error `details.reason` when the account has used all lifetime submissions for a feature. */
export const TESTIMONIAL_FEATURE_LIMIT_REACHED = 'TESTIMONIAL_FEATURE_LIMIT_REACHED' as const;
