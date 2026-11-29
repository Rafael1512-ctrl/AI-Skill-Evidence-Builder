-- Create a batch 1 for every existing screening session before making the relation required.
CREATE TABLE "screening_batches" (
    "id" TEXT NOT NULL,
    "job_id" TEXT NOT NULL,
    "batch_number" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "screening_batches_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "screening_candidates" ADD COLUMN "batch_id" TEXT;

INSERT INTO "screening_batches" ("id", "job_id", "batch_number", "created_at")
SELECT 'legacy-batch-' || "id", "id", 1, "created_at"
FROM "screening_jobs";

UPDATE "screening_candidates" AS candidate
SET "batch_id" = batch."id"
FROM "screening_batches" AS batch
WHERE batch."job_id" = candidate."job_id"
  AND batch."batch_number" = 1;

ALTER TABLE "screening_candidates" ALTER COLUMN "batch_id" SET NOT NULL;

CREATE UNIQUE INDEX "screening_batches_job_id_batch_number_key"
ON "screening_batches"("job_id", "batch_number");

CREATE INDEX "screening_batches_job_id_created_at_idx"
ON "screening_batches"("job_id", "created_at");

CREATE INDEX "screening_candidates_batch_id_state_idx"
ON "screening_candidates"("batch_id", "state");

ALTER TABLE "screening_batches"
ADD CONSTRAINT "screening_batches_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "screening_jobs"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "screening_candidates"
ADD CONSTRAINT "screening_candidates_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "screening_batches"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
