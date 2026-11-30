-- An account may submit at most three testimonials for each reviewed feature:
-- AUDIT (CV audits) and ENHANCEMENT (CV enhancements). This is a lifetime cap, not a
-- daily allowance; REJECTED testimonials still consume it. Existing rows above the cap
-- are kept and simply cannot be followed by another submission for that feature.
--
-- The advisory lock serialises inserts for one account/category pair. The AFTER INSERT
-- trigger runs only after source uniqueness has passed, so a duplicate source still gets
-- its specific conflict while a fourth distinct source hits the feature limit.

CREATE FUNCTION "enforce_testimonial_feature_limit"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    submitted integer;
BEGIN
    IF NEW."category" IS NULL THEN
        RETURN NEW;
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtext(NEW."user_id"),
        hashtext(NEW."category"::text)
    );

    SELECT count(*)
      INTO submitted
      FROM "testimonials"
     WHERE "user_id" = NEW."user_id"
       AND "category" = NEW."category";

    IF submitted > 3 THEN
        RAISE EXCEPTION USING
            ERRCODE = '23514',
            CONSTRAINT = 'testimonials_feature_limit_check',
            MESSAGE = 'TESTIMONIAL_FEATURE_LIMIT_REACHED';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER "testimonials_feature_limit_check"
AFTER INSERT ON "testimonials"
FOR EACH ROW
EXECUTE FUNCTION "enforce_testimonial_feature_limit"();
