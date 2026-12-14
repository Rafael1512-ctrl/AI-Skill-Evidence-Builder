import { getPrisma } from '../db/prisma.js';

export interface CreateAiUsageRowInput {
  userId: string | null;
  feature: string;
  provider: string;
  model: string;
  promptVersion: string | null;
  requestCount: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  estimatedCostUsd: number | null;
  targetRevenueUsd: number | null;
  creditsCharged: number;
  screeningJobId: string | null;
  screeningCandidateId: string | null;
  cvEnhancementId: string | null;
  latencyMs: number;
  success: boolean;
}

export class AiUsageRepository {
  async create(data: CreateAiUsageRowInput) {
    return getPrisma().aiUsageRecord.create({ data });
  }

  async findManySince(since: Date) {
    return getPrisma().aiUsageRecord.findMany({
      where: { createdAt: { gte: since } },
      select: {
        requestCount: true,
        inputTokens: true,
        outputTokens: true,
        cachedTokens: true,
        estimatedCostUsd: true,
        targetRevenueUsd: true,
        creditsCharged: true,
      },
    });
  }

  async groupByFeatureSince(since: Date) {
    return getPrisma().aiUsageRecord.groupBy({
      by: ['feature'],
      where: { createdAt: { gte: since } },
      _sum: { requestCount: true, estimatedCostUsd: true },
    });
  }

  async list(input: { skip: number; take: number; feature?: string | undefined }) {
    const prisma = getPrisma();
    const where = input.feature ? { feature: input.feature } : {};
    const [items, total] = await Promise.all([
      prisma.aiUsageRecord.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: input.skip,
        take: input.take,
      }),
      prisma.aiUsageRecord.count({ where }),
    ]);
    return { items, total };
  }
}

export const aiUsageRepository = new AiUsageRepository();
