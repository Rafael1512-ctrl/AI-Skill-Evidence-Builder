import { getPrisma } from '../db/prisma.js';

export class HealthRepository {
  async ping(): Promise<void> {
    await getPrisma().$queryRaw`SELECT 1`;
  }
}

export const healthRepository = new HealthRepository();
