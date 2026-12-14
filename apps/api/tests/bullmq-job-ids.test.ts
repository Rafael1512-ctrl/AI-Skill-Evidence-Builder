import { describe, expect, it, vi } from 'vitest';

import { BullMqScreeningQueue } from '../src/queues/bullmq.queue.js';
import { BullMqCvProcessingQueue } from '../src/queues/cv-processing.queue.js';

const { add, addBulk } = vi.hoisted(() => ({ add: vi.fn(), addBulk: vi.fn() }));
vi.mock('ioredis', () => ({
  Redis: class {
    on = vi.fn();
  },
}));
vi.mock('bullmq', () => ({
  Queue: class {
    add = add;
    addBulk = addBulk;
  },
}));

const options = { url: 'redis://localhost:6379', concurrency: 1, attempts: 1, backoffMs: 0 };

describe('BullMQ custom job IDs', () => {
  it('scopes candidates to their reservation or screening job using a Redis-safe separator', async () => {
    const queue = new BullMqScreeningQueue(options);
    await queue.enqueueCandidates({ jobId: 'job1', candidateIds: ['c1', 'c2'] });
    await queue.enqueueCandidates({ jobId: 'job1', reservationId: 'r1', candidateIds: ['c1'] });

    const entry = (jobId: string) =>
      expect.objectContaining({ opts: expect.objectContaining({ jobId }) });
    expect(addBulk).toHaveBeenNthCalledWith(1, [entry('job1-c1'), entry('job1-c2')]);
    expect(addBulk).toHaveBeenNthCalledWith(2, [entry('r1-c1')]);
  });

  it.each(['AUDIT', 'ENHANCEMENT'] as const)(
    'scopes a %s job ID to its operation',
    async (kind) => {
      const queue = new BullMqCvProcessingQueue(options.url, options);
      await queue.enqueue({ kind, id: 'cv1' });
      expect(add).toHaveBeenCalledWith(
        'process-cv',
        expect.anything(),
        expect.objectContaining({ jobId: `${kind}-cv1` }),
      );
    },
  );
});
