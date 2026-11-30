import { execFile } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';

import { startTestDatabase, stopTestDatabase } from './helpers/db.js';

/**
 * Schema/migration guards for Phase 3.
 *
 * These do not need a database: they compare the two committed artifacts -
 * `schema.prisma` and the SQL under `prisma/migrations/` - so a schema edit that
 * forgot its migration (or a hand-edited migration) fails in CI.
 */
const here = dirname(fileURLToPath(import.meta.url));
const apiRoot = resolve(here, '..');
const repoRoot = resolve(apiRoot, '../..');
const schemaPath = resolve(apiRoot, 'prisma/schema.prisma');
const migrationsDir = resolve(apiRoot, 'prisma/migrations');

/** Migration folders are applied in lexicographic order; concatenate them the same way. */
function readCommittedMigration(): string {
  const folders = readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  return folders
    .map((folder) => readFileSync(join(migrationsDir, folder, 'migration.sql'), 'utf8'))
    .join('\n');
}

/**
 * Ask Prisma whether applying the committed migrations produces the schema. This compares
 * database semantics, so an `ALTER TABLE ... ADD COLUMN` in a later migration correctly
 * matches the same column declared inline in a from-empty diff.
 */
function diffDatabaseAgainstSchema(databaseUrl: string): Promise<void> {
  const prismaCli = resolve(repoRoot, 'node_modules/prisma/build/index.js');
  return new Promise((resolvePromise, reject) => {
    execFile(
      process.execPath,
      [
        prismaCli,
        'migrate',
        'diff',
        '--from-config-datasource',
        '--to-schema',
        schemaPath,
        '--exit-code',
      ],
      {
        cwd: apiRoot,
        encoding: 'utf8',
        timeout: 120_000,
        env: {
          ...process.env,
          CHECKPOINT_DISABLE: '1',
          DATABASE_URL: databaseUrl,
          DIRECT_URL: databaseUrl,
        },
      },
      (error, stdout, stderr) => {
        if (!error) {
          resolvePromise();
          return;
        }
        reject(
          new Error(
            [`Migration drift detected (exit ${error.code ?? 'unknown'}).`, stdout, stderr].join(
              '\n',
            ),
          ),
        );
      },
    );
  });
}

function schemaSource(): string {
  return readFileSync(schemaPath, 'utf8');
}

/** ``@@map("users")`` -> `users`. */
function mappedTables(schema: string): string[] {
  return [...schema.matchAll(/@@map\("([^"]+)"\)/g)].map((match) => match[1] as string);
}

/** Pascal-case Prisma model names, in declaration order. */
function enumNames(schema: string): string[] {
  return [...schema.matchAll(/^enum\s+(\w+)\s*\{/gm)].map((match) => match[1] as string);
}

function modelNames(schema: string): string[] {
  return [...schema.matchAll(/^model\s+(\w+)\s*\{/gm)].map((match) => match[1] as string);
}

describe('database schema', () => {
  const schema = schemaSource();
  const migration = readCommittedMigration();

  it('keeps the migrated database in sync with schema.prisma', async () => {
    const database = await startTestDatabase();
    try {
      await expect(diffDatabaseAgainstSchema(database.url)).resolves.toBeUndefined();
    } finally {
      await stopTestDatabase();
    }
  });

  it('migrates existing screening sessions and candidates into batch 1', async () => {
    const database = new PGlite();
    await database.waitReady;
    try {
      const folders = readdirSync(migrationsDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort();
      const batchMigration = '20261129000000_screening_batches';
      const previousMigrations = folders
        .filter((folder) => folder < batchMigration)
        .map((folder) => readFileSync(join(migrationsDir, folder, 'migration.sql'), 'utf8'))
        .join('\n');

      await database.exec(previousMigrations);
      await database.exec(`
        INSERT INTO "users" ("id", "email", "updated_at")
        VALUES ('legacy-user', 'legacy@example.com', CURRENT_TIMESTAMP);
        INSERT INTO "screening_jobs" (
          "id", "user_id", "title", "description",
          "scoring_configuration_version", "preference_version", "updated_at"
        ) VALUES (
          'legacy-job', 'legacy-user', 'Legacy session', 'A session from before batches',
          'scoring-v1', 0, CURRENT_TIMESTAMP
        );
        INSERT INTO "screening_candidates" (
          "id", "job_id", "candidate_name", "file_name", "updated_at"
        ) VALUES (
          'legacy-candidate', 'legacy-job', 'Candidate', 'candidate.pdf', CURRENT_TIMESTAMP
        );
      `);
      await database.exec(
        readFileSync(join(migrationsDir, batchMigration, 'migration.sql'), 'utf8'),
      );

      const migrated = await database.query<{
        batch_number: number;
        candidate_batch_id: string;
        batch_id: string;
      }>(`
        SELECT batch."batch_number", candidate."batch_id" AS candidate_batch_id, batch."id" AS batch_id
        FROM "screening_batches" AS batch
        JOIN "screening_candidates" AS candidate ON candidate."batch_id" = batch."id"
        WHERE batch."job_id" = 'legacy-job' AND candidate."id" = 'legacy-candidate'
      `);

      expect(migrated.rows).toEqual([
        {
          batch_number: 1,
          candidate_batch_id: 'legacy-batch-legacy-job',
          batch_id: 'legacy-batch-legacy-job',
        },
      ]);
    } finally {
      await database.close();
    }
  });

  it('backfills testimonial categories without inventing a source', async () => {
    const database = new PGlite();
    await database.waitReady;
    try {
      const folders = readdirSync(migrationsDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort();
      const categoryMigration = '20261130000000_testimonial_categories';
      const previousMigrations = folders
        .filter((folder) => folder < categoryMigration)
        .map((folder) => readFileSync(join(migrationsDir, folder, 'migration.sql'), 'utf8'))
        .join('\n');

      await database.exec(previousMigrations);
      await database.exec(`
        INSERT INTO "users" ("id", "email", "updated_at")
        VALUES ('legacy-user', 'legacy@example.com', CURRENT_TIMESTAMP);
        INSERT INTO "cv_enhancements" ("id", "user_id", "status", "options", "updated_at")
        VALUES ('legacy-enhancement', 'legacy-user', 'COMPLETED', '{}', CURRENT_TIMESTAMP);
        INSERT INTO "testimonials" (
          "id", "user_id", "rating", "comment", "display_name", "enhancement_id", "updated_at"
        ) VALUES
          ('linked', 'legacy-user', 5, 'Ulasan untuk peningkatan.', 'A', 'legacy-enhancement', CURRENT_TIMESTAMP),
          ('unlinked', 'legacy-user', 4, 'Ulasan tanpa sumber.', 'B', NULL, CURRENT_TIMESTAMP);
      `);
      await database.exec(
        readFileSync(join(migrationsDir, categoryMigration, 'migration.sql'), 'utf8'),
      );

      const migrated = await database.query<{
        id: string;
        category: string | null;
        audit_job_id: string | null;
        enhancement_id: string | null;
      }>(
        `SELECT "id", "category", "audit_job_id", "enhancement_id" FROM "testimonials" ORDER BY "id"`,
      );

      expect(migrated.rows).toEqual([
        {
          id: 'linked',
          category: 'ENHANCEMENT',
          audit_job_id: null,
          enhancement_id: 'legacy-enhancement',
        },
        // No guessed link: an unlinked legacy review stays uncategorised.
        { id: 'unlinked', category: null, audit_job_id: null, enhancement_id: null },
      ]);
    } finally {
      await database.close();
    }
  });

  it('creates one table per mapped model', () => {
    const tables = mappedTables(schema);
    const createdTables = [...migration.matchAll(/CREATE TABLE "([^"]+)"/g)].map(
      (match) => match[1] as string,
    );

    expect(tables).toHaveLength(modelNames(schema).length);
    expect(new Set(createdTables)).toEqual(new Set(tables));
  });

  it('declares every enum the schema uses', () => {
    const declared = [...migration.matchAll(/CREATE TYPE "([^"]+)" AS ENUM/g)].map(
      (match) => match[1] as string,
    );

    expect(new Set(declared)).toEqual(new Set(enumNames(schema)));
    expect(declared).toHaveLength(enumNames(schema).length);
  });

  it('gives every table a primary key', () => {
    const createdTables = [...migration.matchAll(/CREATE TABLE "([^"]+)"/g)].map(
      (match) => match[1] as string,
    );

    for (const table of createdTables) {
      expect(migration).toContain(`CONSTRAINT "${table}_pkey" PRIMARY KEY ("id")`);
    }
  });

  it('protects the money and payment paths with unique indexes', () => {
    const requiredIndexes = [
      'users_email_key',
      'auth_identities_provider_provider_user_id_key',
      'credit_wallets_user_id_key',
      'credit_transactions_idempotency_key_key',
      'credit_reservations_idempotency_key_key',
      'feature_pricing_feature_key',
      'payment_transactions_order_id_key',
      'payment_webhook_events_event_key_key',
      'recruiter_preference_versions_user_id_version_key',
      'screening_requirements_job_id_sort_order_key',
      'screening_batches_job_id_batch_number_key',
      'screening_criterion_results_candidate_id_requirement_id_key',
      'testimonials_user_id_audit_job_id_key',
      'testimonials_user_id_enhancement_id_key',
    ];

    for (const index of requiredIndexes) {
      expect(migration).toContain(`CREATE UNIQUE INDEX "${index}"`);
    }
  });

  it('cascades deletion of user-owned data', () => {
    const cascadingForeignKeys = [
      'auth_identities_user_id_fkey',
      'credit_wallets_user_id_fkey',
      'credit_transactions_user_id_fkey',
      'credit_reservations_user_id_fkey',
      'payment_transactions_user_id_fkey',
      'cv_documents_user_id_fkey',
      'cv_analyses_user_id_fkey',
      'cv_enhancements_user_id_fkey',
      'screening_jobs_user_id_fkey',
      'screening_batches_job_id_fkey',
      'screening_candidates_job_id_fkey',
      'screening_candidates_batch_id_fkey',
      'screening_criterion_results_candidate_id_fkey',
      'evidence_items_candidate_id_fkey',
      'testimonials_user_id_fkey',
    ];

    for (const constraint of cascadingForeignKeys) {
      const definition = migration.match(
        new RegExp(`ADD CONSTRAINT "${constraint}" FOREIGN KEY[^;]+;`),
      )?.[0];

      expect(definition, `${constraint} should exist`).toBeDefined();
      expect(definition).toContain('ON DELETE CASCADE');
    }
  });

  it('keeps CV text optional and private by default', () => {
    expect(migration).toMatch(/"text_content" TEXT/);
    expect(migration).not.toMatch(/"text_content" TEXT NOT NULL/);

    const documents = migration.match(/CREATE TABLE "cv_documents"[\s\S]*?\);/)?.[0] ?? '';
    expect(documents).toContain('"is_ephemeral" BOOLEAN NOT NULL DEFAULT false');
  });
});
