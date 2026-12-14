import { randomUUID } from 'node:crypto';

import type {
  EligibilityStatus,
  EvidenceSource,
  EvidenceStatus,
  IntegrationProvider,
  IntegrationEvidenceSnapshot,
  VerificationStatus,
  Prisma,
  RecruiterPreference,
  RecruiterPreferenceVersion,
  ReportFormat,
  RequirementClass,
  ScoringCategory,
  ScreeningCandidate,
  ScreeningCriterionResult,
  EvidenceItem,
  GeneratedReport,
  ScreeningJob,
  ScreeningJobEventType,
  ScreeningRequirement,
  ScreeningBatch,
} from '../generated/prisma/client.js';
import { Prisma as PrismaNamespace } from '../generated/prisma/client.js';
import { getPrisma } from '../db/prisma.js';
import { AppError } from '../utils/errors.js';

export type ScreeningJobWithRequirements = ScreeningJob & {
  requirements: ScreeningRequirement[];
  batches: ScreeningBatch[];
};

export interface CreateJobInput {
  userId: string;
  title: string;
  description: string;
  screeningNotes: string | null;
  categoryWeights: Record<string, number> | null;
  scoringConfigurationVersion: string;
  preferenceVersion: number;
  requirementVersion: number;
  promptVersion: string;
  requirements: ReadonlyArray<{
    text: string;
    category: ScoringCategory;
    requirementClass: RequirementClass;
    weight: number;
    hardRequirement: boolean;
  }>;
}

export interface CreateCandidateInput {
  candidateName: string;
  fileName: string;
  fileSizeBytes: number;
  cvText: string;
  textHash: string;
  pageCount: number;
}

export interface CreateCandidatesInput {
  jobId: string;
  batchId: string;
  candidates: readonly CreateCandidateInput[];
}

export type ScreeningCandidateSummarySource = Pick<
  ScreeningCandidate,
  | 'id'
  | 'candidateName'
  | 'fileName'
  | 'fileSizeBytes'
  | 'state'
  | 'attempts'
  | 'pageCount'
  | 'score'
  | 'eligibilityStatus'
  | 'verificationStatus'
  | 'failureReason'
  | 'createdAt'
  | 'updatedAt'
>;

/** Bulk persistence gets a wider window than Prisma's 5-second interactive default. */
const BATCH_TRANSACTION_TIMEOUT_MS = 15_000;

export interface FinalizeJobInput {
  jobId: string;
  state: ScreeningJob['state'];
  completedAt: Date;
  failureReason: string | null;
  creditsCharged: number;
  /** Human-readable reason recorded when the state actually changes. */
  message: string;
  progress: Record<string, number>;
}

export interface CandidateScoreWrite {
  candidateId: string;
  score: number;
  eligibilityStatus: EligibilityStatus;
  strengths: readonly string[];
  gaps: readonly string[];
  uncertainties: readonly string[];
  criteria: ReadonlyArray<{
    requirementId: string;
    status: EvidenceStatus;
    confidence: number;
    earnedScore: number;
    normalisedWeight: number;
    notes: string | null;
    evidence: ReadonlyArray<{
      quote: string;
      source: EvidenceSource;
      page: number | null;
      url: string | null;
      note: string | null;
    }>;
  }>;
}

/** JSON columns reject `undefined`; normalise to a JSON-safe value first. */
function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;
}

/**
 * Recruiter preference and screening job persistence.
 *
 * The only module that touches `recruiter_preferences*` and `screening_*`. Preference
 * writes are transactional: the current row is incremented and an immutable snapshot is
 * written together, so a job can always name the exact preferences it was built from.
 */
export class ScreeningRepository {
  /* ------------------------------------------------------------------ */
  /* Recruiter preferences                                              */
  /* ------------------------------------------------------------------ */

  async findPreference(userId: string): Promise<RecruiterPreference | null> {
    return getPrisma().recruiterPreference.findUnique({ where: { userId } });
  }

  /** Increments the version and stores the immutable snapshot in one transaction. */
  async upsertPreferenceWithSnapshot(input: {
    userId: string;
    preferences: unknown;
  }): Promise<{ preference: RecruiterPreference; snapshot: RecruiterPreferenceVersion }> {
    return getPrisma().$transaction(async (tx) => {
      const preference = await tx.recruiterPreference.upsert({
        where: { userId: input.userId },
        create: {
          userId: input.userId,
          version: 1,
          preferences: toJson(input.preferences),
        },
        update: {
          version: { increment: 1 },
          preferences: toJson(input.preferences),
        },
      });

      const snapshot = await tx.recruiterPreferenceVersion.create({
        data: {
          userId: input.userId,
          version: preference.version,
          preferences: toJson(preference.preferences),
        },
      });

      return { preference, snapshot };
    });
  }

  async listPreferenceVersions(input: {
    userId: string;
    skip: number;
    take: number;
  }): Promise<{ items: RecruiterPreferenceVersion[]; total: number }> {
    const [items, total] = await Promise.all([
      getPrisma().recruiterPreferenceVersion.findMany({
        where: { userId: input.userId },
        orderBy: { version: 'desc' },
        skip: input.skip,
        take: input.take,
      }),
      getPrisma().recruiterPreferenceVersion.count({ where: { userId: input.userId } }),
    ]);
    return { items, total };
  }

  /** The immutable snapshot a screening job recorded, so its context can be reproduced. */
  async findPreferenceVersion(input: {
    userId: string;
    version: number;
  }): Promise<RecruiterPreferenceVersion | null> {
    return getPrisma().recruiterPreferenceVersion.findUnique({
      where: { userId_version: { userId: input.userId, version: input.version } },
    });
  }

  /* ------------------------------------------------------------------ */
  /* Screening jobs                                                     */
  /* ------------------------------------------------------------------ */

  async createJobWithRequirements(input: CreateJobInput): Promise<ScreeningJobWithRequirements> {
    const jobId = await getPrisma().$transaction(async (tx) => {
      const job = await tx.screeningJob.create({
        data: {
          userId: input.userId,
          title: input.title,
          description: input.description,
          state: 'CREATED',
          screeningNotes: input.screeningNotes,
          ...(input.categoryWeights ? { categoryWeights: toJson(input.categoryWeights) } : {}),
          scoringConfigurationVersion: input.scoringConfigurationVersion,
          preferenceVersion: input.preferenceVersion,
          requirementVersion: input.requirementVersion,
          promptVersion: input.promptVersion,
        },
      });

      await tx.screeningRequirement.createMany({
        data: input.requirements.map((requirement, index) => ({
          jobId: job.id,
          sortOrder: index + 1,
          text: requirement.text,
          category: requirement.category,
          requirementClass: requirement.requirementClass,
          weight: requirement.weight,
          hardRequirement: requirement.hardRequirement,
        })),
      });

      await tx.screeningBatch.create({
        data: { jobId: job.id, batchNumber: 1 },
      });

      await tx.screeningJobEvent.create({
        data: {
          jobId: job.id,
          type: 'STATE_CHANGED',
          message: 'Screening job dibuat.',
          payload: toJson({ state: 'CREATED', requirementCount: input.requirements.length }),
        },
      });

      return job.id;
    });

    const job = await this.findJobById(jobId);
    if (!job) {
      throw AppError.internal(new Error(`Screening job ${jobId} missing right after creation`));
    }
    return job;
  }

  async findJobById(jobId: string): Promise<ScreeningJobWithRequirements | null> {
    return getPrisma().screeningJob.findUnique({
      where: { id: jobId },
      include: {
        requirements: { orderBy: { sortOrder: 'asc' } },
        batches: { orderBy: { batchNumber: 'desc' } },
      },
    });
  }

  async createNextBatch(input: {
    jobId: string;
    userId: string;
  }): Promise<ScreeningJobWithRequirements> {
    await getPrisma().$transaction(async (tx) => {
      const job = await tx.screeningJob.findFirst({
        where: { id: input.jobId, userId: input.userId },
        include: { batches: { orderBy: { batchNumber: 'desc' }, take: 1 } },
      });
      if (!job) throw AppError.notFound('Sesi screening tidak ditemukan.');
      if (job.totalCandidates === 0) {
        throw AppError.conflict('Unggah CV ke batch aktif sebelum menambahkan batch baru.');
      }
      if (['VALIDATING', 'QUEUED', 'PROCESSING'].includes(job.state)) {
        throw AppError.conflict(
          'Batch aktif sedang diproses. Tambahkan batch baru setelah pemrosesan selesai.',
        );
      }

      const currentBatch = job.batches[0];
      if (!currentBatch) {
        throw AppError.conflict('Batch screening sebelumnya tidak ditemukan.');
      }

      const updated = await tx.screeningJob.updateMany({
        where: {
          id: job.id,
          userId: input.userId,
          state: job.state,
          totalCandidates: job.totalCandidates,
        },
        data: {
          state: 'CREATED',
          totalCandidates: 0,
          completedCandidates: 0,
          failedCandidates: 0,
          creditsReserved: 0,
          creditsCharged: 0,
          reservationId: null,
          failureReason: null,
          startedAt: null,
          completedAt: null,
          cancelledAt: null,
        },
      });
      if (updated.count !== 1) {
        throw AppError.conflict('Batch aktif berubah. Muat ulang sesi screening dan coba lagi.');
      }

      const batch = await tx.screeningBatch.create({
        data: {
          jobId: job.id,
          batchNumber: currentBatch.batchNumber + 1,
        },
      });
      await tx.screeningJobEvent.create({
        data: {
          jobId: job.id,
          type: 'STATE_CHANGED',
          message: `Batch ${batch.batchNumber} ditambahkan.`,
          payload: toJson({ state: 'CREATED', batchId: batch.id, batchNumber: batch.batchNumber }),
        },
      });
    });

    const job = await this.findJobById(input.jobId);
    if (!job || job.userId !== input.userId) {
      throw AppError.internal(
        new Error(`Screening job ${input.jobId} missing after batch creation`),
      );
    }
    return job;
  }

  async listJobs(input: {
    userId: string;
    skip: number;
    take: number;
  }): Promise<{ items: ScreeningJobWithRequirements[]; total: number }> {
    const [items, total] = await Promise.all([
      getPrisma().screeningJob.findMany({
        where: { userId: input.userId },
        orderBy: { createdAt: 'desc' },
        skip: input.skip,
        take: input.take,
        include: {
          requirements: { orderBy: { sortOrder: 'asc' } },
          batches: { orderBy: { batchNumber: 'desc' } },
        },
      }),
      getPrisma().screeningJob.count({ where: { userId: input.userId } }),
    ]);
    return { items, total };
  }

  /**
   * Stores an uploaded batch. The job stays `CREATED`: nothing runs and no credit is held
   * until the recruiter starts it (`beginJob`).
   *
   * Candidates, the job counter and the audit events are written in one transaction, so a
   * batch can never be half-recorded.
   */
  async createCandidatesForJob(
    input: CreateCandidatesInput,
  ): Promise<ScreeningCandidateSummarySource[]> {
    return getPrisma().$transaction(
      async (tx) => {
        const batch = await tx.screeningBatch.findFirst({
          where: { id: input.batchId, jobId: input.jobId },
          select: { id: true },
        });
        if (!batch) {
          throw AppError.conflict('Batch tidak terdaftar pada sesi screening ini.');
        }

        // Generate ids before the bulk write so the response keeps upload order without
        // adding a sortable column to the schema.
        const jobUpdated = await tx.screeningJob.updateMany({
          where: { id: input.jobId, state: 'CREATED', totalCandidates: 0 },
          data: { totalCandidates: { increment: input.candidates.length } },
        });
        if (jobUpdated.count !== 1) {
          throw AppError.conflict('Batch aktif sudah menerima kandidat atau tidak lagi tersedia.');
        }

        const candidates = input.candidates.map((candidate) => ({
          id: randomUUID(),
          jobId: input.jobId,
          batchId: input.batchId,
          candidateName: candidate.candidateName,
          fileName: candidate.fileName,
          fileSizeBytes: candidate.fileSizeBytes,
          state: 'QUEUED' as const,
          cvText: candidate.cvText,
          textHash: candidate.textHash,
          pageCount: candidate.pageCount,
        }));

        await tx.screeningCandidate.createMany({ data: candidates });

        await tx.screeningJobEvent.createMany({
          data: candidates.map((candidate) => ({
            jobId: input.jobId,
            type: 'CANDIDATE_QUEUED' satisfies ScreeningJobEventType,
            message: `Kandidat "${candidate.candidateName}" diunggah.`,
            payload: toJson({ candidateId: candidate.id, fileName: candidate.fileName }),
          })),
        });

        await tx.screeningJobEvent.create({
          data: {
            jobId: input.jobId,
            type: 'STATE_CHANGED' satisfies ScreeningJobEventType,
            message: 'Batch kandidat diunggah dan menunggu dimulai.',
            payload: toJson({ state: 'CREATED', candidateCount: candidates.length }),
          },
        });

        const created = await tx.screeningCandidate.findMany({
          where: { id: { in: candidates.map((candidate) => candidate.id) } },
          select: {
            id: true,
            candidateName: true,
            fileName: true,
            fileSizeBytes: true,
            state: true,
            attempts: true,
            pageCount: true,
            score: true,
            eligibilityStatus: true,
            verificationStatus: true,
            failureReason: true,
            createdAt: true,
            updatedAt: true,
          },
        });
        const byId = new Map(created.map((candidate) => [candidate.id, candidate]));

        return candidates.map((candidate) => {
          const row = byId.get(candidate.id);
          if (!row) {
            throw new Error(`Screening candidate ${candidate.id} missing right after batch insert`);
          }
          return row;
        });
      },
      { timeout: BATCH_TRANSACTION_TIMEOUT_MS },
    );
  }

  async listCandidates(input: {
    jobId: string;
    batchId: string;
    skip: number;
    take: number;
  }): Promise<{ items: ScreeningCandidate[]; total: number }> {
    const [items, total] = await Promise.all([
      getPrisma().screeningCandidate.findMany({
        where: { jobId: input.jobId, batchId: input.batchId },
        // Every candidate of a batch is written in one transaction, so PostgreSQL's
        // `now()` gives them an identical `createdAt`: ordering by it would be arbitrary.
        // File name (plus `id` as a tie-breaker) keeps paging stable; the upload response
        // still returns the files in the order they were uploaded.
        orderBy: [{ fileName: 'asc' }, { id: 'asc' }],
        skip: input.skip,
        take: input.take,
      }),
      getPrisma().screeningCandidate.count({
        where: { jobId: input.jobId, batchId: input.batchId },
      }),
    ]);
    return { items, total };
  }

  /* ------------------------------------------------------------------ */
  /* Queue processing (Phase 12)                                        */
  /* ------------------------------------------------------------------ */

  async findCandidateWithJob(candidateId: string): Promise<
    | (ScreeningCandidate & {
        job: ScreeningJob & {
          requirements: ScreeningRequirement[];
          batches: ScreeningBatch[];
        };
      })
    | null
  > {
    return getPrisma().screeningCandidate.findUnique({
      where: { id: candidateId },
      include: {
        batch: true,
        job: {
          include: {
            requirements: { orderBy: { sortOrder: 'asc' } },
            batches: { orderBy: { batchNumber: 'desc' } },
          },
        },
      },
    });
  }

  /**
   * Marks one attempt as started.
   *
   * `attempts` is incremented here rather than by a driver, so the counter is identical
   * whether the work ran through BullMQ, the in-process driver, or a retry after a crash.
   */
  async markCandidateProcessing(input: { candidateId: string; startedAt: Date }): Promise<void> {
    await getPrisma().screeningCandidate.update({
      where: { id: input.candidateId },
      data: {
        state: 'PROCESSING',
        startedAt: input.startedAt,
        attempts: { increment: 1 },
        failureReason: null,
      },
    });
  }

  /**
   * Claims a candidate only while its run still owns the job's credit reservation. A cancel
   * request therefore prevents the next queued candidate from entering PROCESSING.
   */
  async claimCandidateForRun(input: {
    jobId: string;
    batchId: string;
    candidateId: string;
    runId: string;
    reservationId: string;
    startedAt: Date;
  }): Promise<boolean> {
    return getPrisma().$transaction(async (tx) => {
      const job = await tx.screeningJob.findFirst({
        where: {
          id: input.jobId,
          state: { in: ['QUEUED', 'PROCESSING'] },
          reservationId: input.reservationId,
          cancelledAt: null,
        },
        select: { state: true },
      });
      if (!job) return false;

      const activeRun = await tx.screeningJob.updateMany({
        where: {
          id: input.jobId,
          state: { in: ['QUEUED', 'PROCESSING'] },
          reservationId: input.reservationId,
          cancelledAt: null,
        },
        data: { updatedAt: input.startedAt },
      });
      if (activeRun.count !== 1) return false;

      const candidate = await tx.screeningCandidate.updateMany({
        where: {
          id: input.candidateId,
          jobId: input.jobId,
          batchId: input.batchId,
          state: { in: ['QUEUED', 'PROCESSING'] },
        },
        data: {
          state: 'PROCESSING',
          startedAt: input.startedAt,
          attempts: { increment: 1 },
          failureReason: null,
        },
      });
      if (candidate.count !== 1) return false;

      if (job.state === 'QUEUED') {
        const updated = await tx.screeningJob.updateMany({
          where: {
            id: input.jobId,
            state: 'QUEUED',
            reservationId: input.reservationId,
            cancelledAt: null,
          },
          data: { state: 'PROCESSING', startedAt: input.startedAt },
        });
        if (updated.count !== 1) {
          const currentJob = await tx.screeningJob.findFirst({
            where: {
              id: input.jobId,
              state: 'PROCESSING',
              reservationId: input.reservationId,
              cancelledAt: null,
            },
            select: { id: true },
          });
          if (!currentJob) {
            await tx.screeningCandidate.updateMany({
              where: { id: input.candidateId, state: 'PROCESSING' },
              data: { state: 'QUEUED', startedAt: null },
            });
            return false;
          }
        } else {
          await tx.screeningJobEvent.create({
            data: {
              jobId: input.jobId,
              type: 'STATE_CHANGED' satisfies ScreeningJobEventType,
              message: 'Pemrosesan batch dimulai.',
              payload: toJson({ state: 'PROCESSING', runId: input.runId }),
            },
          });
        }
      }

      return true;
    });
  }

  async markCandidateQueuedForRetry(input: {
    candidateId: string;
    failureReason: string;
  }): Promise<void> {
    await getPrisma().screeningCandidate.update({
      where: { id: input.candidateId },
      data: { state: 'QUEUED', failureReason: input.failureReason },
    });
  }

  async markCandidateFinished(input: {
    candidateId: string;
    state: Extract<ScreeningCandidate['state'], 'COMPLETED' | 'FAILED'>;
    failureReason: string | null;
    completedAt: Date;
    /** Set when the extraction read a name from the CV itself. */
    candidateName?: string;
    /** Any JSON-serialisable worker output; serialised on write. */
    analysisJson?: unknown;
    summary?: string | null;
  }): Promise<void> {
    const data: Prisma.ScreeningCandidateUpdateInput = {
      state: input.state,
      failureReason: input.failureReason,
      completedAt: input.completedAt,
    };
    if (input.analysisJson !== undefined) {
      // A nullable Json column needs Prisma's explicit DB-null marker, not a plain `null`.
      data.analysisJson =
        input.analysisJson === null ? PrismaNamespace.DbNull : toJson(input.analysisJson);
    }
    if (input.candidateName !== undefined) data.candidateName = input.candidateName;
    if (input.summary !== undefined) data.summary = input.summary;

    await getPrisma().screeningCandidate.update({ where: { id: input.candidateId }, data });
  }

  /**
   * Moves a batch from `CREATED` to `QUEUED` exactly once and links its credit hold, so a
   * repeated start cannot hold credits twice for the same job.
   */
  async beginJob(input: {
    jobId: string;
    runId: string;
    reservationId: string;
    creditsReserved: number;
  }): Promise<boolean> {
    return getPrisma().$transaction(async (tx) => {
      const updated = await tx.screeningJob.updateMany({
        where: {
          id: input.jobId,
          state: 'CREATED',
          reservationId: null,
          totalCandidates: { gt: 0 },
        },
        data: {
          state: 'QUEUED',
          reservationId: input.reservationId,
          creditsReserved: input.creditsReserved,
        },
      });
      if (updated.count === 0) return false;

      await tx.screeningJobEvent.create({
        data: {
          jobId: input.jobId,
          type: 'STATE_CHANGED' satisfies ScreeningJobEventType,
          message: 'Batch dimulai dan masuk antrean.',
          payload: toJson({ state: 'QUEUED', runId: input.runId }),
        },
      });
      return true;
    });
  }

  /** Undoes `beginJob` when the queue refused the batch, so the recruiter can start it again. */
  async revertJobStart(jobId: string): Promise<void> {
    await getPrisma().screeningJob.updateMany({
      where: { id: jobId, state: 'QUEUED' },
      data: { state: 'CREATED', reservationId: null, creditsReserved: 0 },
    });
  }

  async listQueuedCandidateIds(jobId: string, batchId: string): Promise<string[]> {
    const candidates = await getPrisma().screeningCandidate.findMany({
      where: { jobId, batchId, state: 'QUEUED' },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    return candidates.map((candidate) => candidate.id);
  }

  async requestRunCancellation(input: {
    jobId: string;
    userId: string;
    runId: string;
  }): Promise<boolean> {
    return getPrisma().$transaction(async (tx) => {
      const job = await tx.screeningJob.findFirst({
        where: {
          id: input.jobId,
          userId: input.userId,
          state: { in: ['QUEUED', 'PROCESSING'] },
          cancelledAt: null,
          reservationId: { not: null },
        },
        select: { id: true, reservationId: true },
      });
      if (!job?.reservationId) return false;

      const latestStateEvent = await tx.screeningJobEvent.findFirst({
        where: { jobId: input.jobId, type: 'STATE_CHANGED' },
        orderBy: { createdAt: 'desc' },
        select: { payload: true },
      });
      const payload = latestStateEvent?.payload;
      if (
        typeof payload !== 'object' ||
        payload === null ||
        Array.isArray(payload) ||
        !('runId' in payload) ||
        payload.runId !== input.runId
      ) {
        return false;
      }

      const updated = await tx.screeningJob.updateMany({
        where: {
          id: input.jobId,
          userId: input.userId,
          state: { in: ['QUEUED', 'PROCESSING'] },
          reservationId: job.reservationId,
          cancelledAt: null,
        },
        data: { cancelledAt: new Date() },
      });
      if (updated.count !== 1) return false;

      await tx.screeningJobEvent.create({
        data: {
          jobId: input.jobId,
          type: 'PROGRESS',
          message: 'Pembatalan proses penilaian diminta.',
          payload: toJson({ runId: input.runId, cancellationRequested: true }),
        },
      });
      return true;
    });
  }

  /**
   * Returns a partially processed run to CREATED without touching any finished candidates.
   * The reservation has already been settled for the run's completed CVs.
   */
  async resetIncompleteRun(input: {
    jobId: string;
    reservationId: string;
    runId: string;
    creditsCharged: number;
    cancellationRequested: boolean;
    progress: Record<string, number>;
  }): Promise<boolean> {
    return getPrisma().$transaction(async (tx) => {
      const updated = await tx.screeningJob.updateMany({
        where: {
          id: input.jobId,
          state: 'PROCESSING',
          reservationId: input.reservationId,
        },
        data: {
          state: 'CREATED',
          reservationId: null,
          creditsReserved: 0,
          creditsCharged: { increment: input.creditsCharged },
          completedCandidates: input.progress.completed ?? 0,
          failedCandidates: input.progress.failed ?? 0,
          failureReason: null,
          startedAt: null,
          completedAt: null,
          cancelledAt: null,
        },
      });
      if (updated.count !== 1) return false;

      await tx.screeningJobEvent.create({
        data: {
          jobId: input.jobId,
          type: 'STATE_CHANGED',
          message: input.cancellationRequested
            ? 'Proses dihentikan setelah semua CV aktif selesai; sisa CV tetap menunggu.'
            : 'Penilaian CV terpilih selesai; sisa CV tetap menunggu.',
          payload: toJson({
            state: 'CREATED',
            runId: input.runId,
            cancellationRequested: input.cancellationRequested,
            ...input.progress,
          }),
        },
      });
      return true;
    });
  }

  /**
   * Moves a job from QUEUED to PROCESSING exactly once, so `startedAt` reflects the moment
   * work really began even when many workers start candidates concurrently.
   */
  async startJobProcessing(jobId: string): Promise<boolean> {
    return getPrisma().$transaction(async (tx) => {
      const updated = await tx.screeningJob.updateMany({
        where: { id: jobId, state: { in: ['CREATED', 'VALIDATING', 'QUEUED'] } },
        data: { state: 'PROCESSING', startedAt: new Date() },
      });
      if (updated.count === 0) return false;

      await tx.screeningJobEvent.create({
        data: {
          jobId,
          type: 'STATE_CHANGED' satisfies ScreeningJobEventType,
          message: 'Pemrosesan batch dimulai.',
          payload: toJson({ state: 'PROCESSING' }),
        },
      });
      return true;
    });
  }

  /**
   * Writes the batch's terminal state and its final credit numbers.
   *
   * Idempotent: a repeated finalisation rewrites the same values and appends another
   * PROGRESS event, which the ledger already guards against double-charging.
   */
  async finalizeJob(input: FinalizeJobInput): Promise<{ changed: boolean }> {
    return getPrisma().$transaction(async (tx) => {
      const job = await tx.screeningJob.findUnique({ where: { id: input.jobId } });
      if (!job) throw AppError.notFound('Sesi screening tidak ditemukan.');

      const changed = job.state !== input.state;
      await tx.screeningJob.update({
        where: { id: job.id },
        data: {
          state: input.state,
          completedAt: input.completedAt,
          failureReason: input.failureReason,
          creditsCharged: input.creditsCharged,
          completedCandidates: input.progress.completed ?? 0,
          failedCandidates: input.progress.failed ?? 0,
          // Whatever was not charged is no longer held: the reservation is settled or released.
          creditsReserved: 0,
          cancelledAt: null,
        },
      });

      if (changed) {
        await tx.screeningJobEvent.create({
          data: {
            jobId: job.id,
            type: 'STATE_CHANGED' satisfies ScreeningJobEventType,
            message: input.message,
            payload: toJson({ state: input.state, from: job.state }),
          },
        });
      }

      await tx.screeningJobEvent.create({
        data: {
          jobId: job.id,
          type: 'PROGRESS' satisfies ScreeningJobEventType,
          message: 'Progres batch diperbarui.',
          payload: toJson(input.progress),
        },
      });

      return { changed };
    });
  }

  async recordJobEvent(input: {
    jobId: string;
    type: ScreeningJobEventType;
    message: string;
    payload?: unknown;
  }): Promise<void> {
    await getPrisma().screeningJobEvent.create({
      data: {
        jobId: input.jobId,
        type: input.type,
        message: input.message,
        payload: toJson(input.payload),
      },
    });
  }

  /**
   * Replaces a candidate's scoring output in one transaction.
   *
   * Deterministic rescoring is a replace, not an append: the criterion rows are deleted and
   * rewritten (their `EvidenceItem` rows cascade), so running the engine twice can never
   * double up a verdict or leave a stale score behind. The unique
   * `(candidate_id, requirement_id)` key is the schema-level guard for the same rule.
   */
  async replaceCandidateScores(input: CandidateScoreWrite): Promise<void> {
    await getPrisma().$transaction(async (tx) => {
      await tx.screeningCriterionResult.deleteMany({ where: { candidateId: input.candidateId } });

      for (const criterion of input.criteria) {
        const row = await tx.screeningCriterionResult.create({
          data: {
            candidateId: input.candidateId,
            requirementId: criterion.requirementId,
            status: criterion.status,
            confidence: criterion.confidence,
            earnedScore: criterion.earnedScore,
            normalisedWeight: criterion.normalisedWeight,
            notes: criterion.notes,
          },
        });

        if (criterion.evidence.length > 0) {
          await tx.evidenceItem.createMany({
            data: criterion.evidence.map((item) => ({
              candidateId: input.candidateId,
              criterionResultId: row.id,
              quote: item.quote,
              source: item.source,
              page: item.page,
              url: item.url,
              note: item.note,
            })),
          });
        }
      }

      await tx.screeningCandidate.update({
        where: { id: input.candidateId },
        data: {
          score: input.score,
          eligibilityStatus: input.eligibilityStatus,
          strengths: toJson(input.strengths),
          gaps: toJson(input.gaps),
          uncertainties: toJson(input.uncertainties),
        },
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /* Results and reports (Phase 15)                                     */
  /* ------------------------------------------------------------------ */

  /**
   * Every candidate in the active batch with its scored criteria and evidence.
   *
   * One query per level (candidates, criteria, evidence) instead of a nested include:
   * a 50-CV batch with 40 criteria each is 2 000 rows, and the join is cheaper to reason
   * about when the assembly happens in the service.
   */
  async findResultsForJob(
    jobId: string,
    batchId: string,
  ): Promise<{
    candidates: ScreeningCandidate[];
    criteria: Array<ScreeningCriterionResult & { requirement: ScreeningRequirement }>;
    evidence: EvidenceItem[];
  }> {
    const candidates = await getPrisma().screeningCandidate.findMany({
      where: { jobId, batchId },
      orderBy: [{ score: 'desc' }, { candidateName: 'asc' }, { id: 'asc' }],
    });

    const candidateIds = candidates.map((candidate) => candidate.id);
    if (candidateIds.length === 0) {
      return { candidates, criteria: [], evidence: [] };
    }

    const [criteria, evidence] = await Promise.all([
      getPrisma().screeningCriterionResult.findMany({
        where: { candidateId: { in: candidateIds } },
        include: { requirement: true },
        orderBy: [{ requirement: { sortOrder: 'asc' } }],
      }),
      getPrisma().evidenceItem.findMany({
        where: { candidateId: { in: candidateIds } },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    return { candidates, criteria, evidence };
  }

  /**
   * Active-batch candidates for the bulk-verification preflight, in the same order the results
   * screen shows them (`score` desc, then name, then id).
   *
   * The full row is returned because eligibility needs `cv_text` (to find fetchable links)
   * and `state` (a CV that is still queued/processing is never verified yet). The caller is
   * the server; nothing here reaches the browser.
   */
  async listCandidatesForVerification(
    jobId: string,
    batchId: string,
  ): Promise<ScreeningCandidate[]> {
    return getPrisma().screeningCandidate.findMany({
      where: { jobId, batchId },
      orderBy: [{ score: 'desc' }, { candidateName: 'asc' }, { id: 'asc' }],
    });
  }

  async createReport(input: {
    jobId: string;
    createdByUserId: string;
    format: ReportFormat;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    contentHash: string;
  }): Promise<GeneratedReport> {
    return getPrisma().generatedReport.create({
      data: {
        screeningJobId: input.jobId,
        createdByUserId: input.createdByUserId,
        format: input.format,
        fileName: input.fileName,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        contentHash: input.contentHash,
        // No storage provider yet: the bytes are streamed to the client, not persisted.
        storagePath: null,
      },
    });
  }

  async listReports(input: {
    jobId: string;
    skip: number;
    take: number;
  }): Promise<{ items: GeneratedReport[]; total: number }> {
    const [items, total] = await Promise.all([
      getPrisma().generatedReport.findMany({
        where: { screeningJobId: input.jobId },
        orderBy: { createdAt: 'desc' },
        skip: input.skip,
        take: input.take,
      }),
      getPrisma().generatedReport.count({ where: { screeningJobId: input.jobId } }),
    ]);
    return { items, total };
  }

  /* ------------------------------------------------------------------ */
  /* Integration evidence (Phase 16)                                    */
  /* ------------------------------------------------------------------ */

  /**
   * The most recent snapshot for one URL.
   *
   * There is no unique constraint on `(user_id, provider, source_url)`, so this is a lookup
   * rather than an upsert; a repeated verification updates the newest row for that URL.
   */
  async findIntegrationSnapshot(input: {
    userId: string;
    provider: IntegrationProvider;
    sourceUrl: string;
  }): Promise<IntegrationEvidenceSnapshot | null> {
    return getPrisma().integrationEvidenceSnapshot.findFirst({
      where: { userId: input.userId, provider: input.provider, sourceUrl: input.sourceUrl },
      orderBy: { fetchedAt: 'desc' },
    });
  }

  async saveIntegrationSnapshot(input: {
    userId: string;
    provider: IntegrationProvider;
    sourceUrl: string;
    status: VerificationStatus;
    payload: unknown;
    failureReason: string | null;
    expiresAt: Date | null;
    existingId?: string | undefined;
  }): Promise<IntegrationEvidenceSnapshot> {
    if (input.existingId) {
      return getPrisma().integrationEvidenceSnapshot.update({
        where: { id: input.existingId },
        data: {
          status: input.status,
          payload: toJson(input.payload),
          failureReason: input.failureReason,
          fetchedAt: new Date(),
          expiresAt: input.expiresAt,
        },
      });
    }

    return getPrisma().integrationEvidenceSnapshot.create({
      data: {
        userId: input.userId,
        provider: input.provider,
        sourceUrl: input.sourceUrl,
        status: input.status,
        payload: toJson(input.payload),
        failureReason: input.failureReason,
        expiresAt: input.expiresAt,
      },
    });
  }

  /** Candidate-level evidence rows: no criterion result, so the results payload shows them. */
  async addCandidateEvidence(input: {
    candidateId: string;
    items: ReadonlyArray<{
      quote: string;
      source: EvidenceSource;
      url: string | null;
      note: string | null;
    }>;
  }): Promise<number> {
    if (input.items.length === 0) return 0;
    const created = await getPrisma().evidenceItem.createMany({
      data: input.items.map((item) => ({
        candidateId: input.candidateId,
        criterionResultId: null,
        quote: item.quote,
        source: item.source,
        page: null,
        url: item.url,
        note: item.note,
      })),
    });
    return created.count;
  }

  /** Removes the previous verification evidence so a re-run replaces instead of stacking. */
  async clearCandidateVerificationEvidence(candidateId: string): Promise<number> {
    const deleted = await getPrisma().evidenceItem.deleteMany({
      where: { candidateId, criterionResultId: null, source: { in: ['GITHUB', 'PORTFOLIO'] } },
    });
    return deleted.count;
  }

  async setCandidateVerificationStatus(input: {
    candidateId: string;
    status: VerificationStatus;
  }): Promise<void> {
    await getPrisma().screeningCandidate.update({
      where: { id: input.candidateId },
      data: { verificationStatus: input.status },
    });
  }

  /**
   * Candidate counts per state for one or more jobs, in a single query.
   *
   * Progress and the job list both derive `queued`/`processing` from this, rather than
   * loading candidate rows.
   */
  async countCandidatesByState(
    jobIds: readonly string[],
  ): Promise<Map<string, Record<string, number>>> {
    const result = new Map<string, Record<string, number>>();
    if (jobIds.length === 0) return result;

    const grouped = await getPrisma().screeningCandidate.groupBy({
      by: ['jobId', 'state'],
      where: { jobId: { in: [...jobIds] } },
      _count: { _all: true },
    });

    for (const row of grouped) {
      const counts = result.get(row.jobId) ?? {};
      counts[row.state] = row._count._all;
      result.set(row.jobId, counts);
    }
    return result;
  }

  async countCandidatesByBatchState(
    batchIds: readonly string[],
  ): Promise<Map<string, Record<string, number>>> {
    const result = new Map<string, Record<string, number>>();
    if (batchIds.length === 0) return result;

    const grouped = await getPrisma().screeningCandidate.groupBy({
      by: ['batchId', 'state'],
      where: { batchId: { in: [...batchIds] } },
      _count: { _all: true },
    });

    for (const row of grouped) {
      const counts = result.get(row.batchId) ?? {};
      counts[row.state] = row._count._all;
      result.set(row.batchId, counts);
    }
    return result;
  }

  async findCancelledCandidateBatchIds(batchIds: readonly string[]): Promise<Set<string>> {
    if (batchIds.length === 0) return new Set();

    const candidates = await getPrisma().screeningCandidate.findMany({
      where: {
        batchId: { in: [...batchIds] },
        state: 'FAILED',
        failureReason: { contains: 'dibatalkan', mode: 'insensitive' },
      },
      distinct: ['batchId'],
      select: { batchId: true },
    });
    return new Set(candidates.map((candidate) => candidate.batchId));
  }
}
