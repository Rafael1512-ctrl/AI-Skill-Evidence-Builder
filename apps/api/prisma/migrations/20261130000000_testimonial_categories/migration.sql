-- Testimonial categories: every new testimonial reviews exactly one finished CV audit job
-- (AUDIT) or one finished CV enhancement (ENHANCEMENT). HRD screening has no category.
--
-- Backfill strategy (honest, no invented links):
--   * a legacy row that already references an enhancement becomes ENHANCEMENT;
--   * a legacy row with no reference keeps category NULL ("legacy"). It is never attached to an
--     audit or enhancement it was not written about. It stays visible/moderatable as before,
--     but it matches no category filter.
--
-- Pre-flight: the unique indexes below fail if one user already has two testimonials for the
-- same enhancement (the API refused that before, so it is not expected). Check with:
--   SELECT user_id, enhancement_id, count(*) FROM testimonials
--   WHERE enhancement_id IS NOT NULL GROUP BY 1, 2 HAVING count(*) > 1;

CREATE TYPE "TestimonialCategory" AS ENUM ('AUDIT', 'ENHANCEMENT');

ALTER TABLE "testimonials" ADD COLUMN "category" "TestimonialCategory";
ALTER TABLE "testimonials" ADD COLUMN "audit_job_id" TEXT;

UPDATE "testimonials"
SET "category" = 'ENHANCEMENT'
WHERE "enhancement_id" IS NOT NULL;

-- A category never contradicts its source column. The source id itself may become NULL later
-- because deleting a result sets it NULL (ON DELETE SET NULL keeps the moderated review); the
-- "a new testimonial must name a finished source" rule is enforced by the API service.
-- CASE (not OR) so a NULL category cannot make the check evaluate to UNKNOWN and pass.
ALTER TABLE "testimonials" ADD CONSTRAINT "testimonials_category_source_check" CHECK (
    CASE
        WHEN "category" IS NULL THEN "audit_job_id" IS NULL AND "enhancement_id" IS NULL
        WHEN "category" = 'AUDIT' THEN "enhancement_id" IS NULL
        ELSE "audit_job_id" IS NULL
    END
);

-- One review per user per result. NULLs are distinct, so legacy rows do not collide.
CREATE UNIQUE INDEX "testimonials_user_id_audit_job_id_key"
ON "testimonials"("user_id", "audit_job_id");

CREATE UNIQUE INDEX "testimonials_user_id_enhancement_id_key"
ON "testimonials"("user_id", "enhancement_id");

CREATE INDEX "testimonials_category_status_created_at_idx"
ON "testimonials"("category", "status", "created_at");

ALTER TABLE "testimonials"
ADD CONSTRAINT "testimonials_audit_job_id_fkey" FOREIGN KEY ("audit_job_id") REFERENCES "cv_audit_jobs"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
