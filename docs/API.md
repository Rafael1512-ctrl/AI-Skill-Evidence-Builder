# API contract

> Owned by Phase 15, extended by later phases. Route/controller comments remain the
> source of truth for edge cases; this file is the map.

Base path: `/api`. The API is same-origin behind the Vite dev proxy; the browser never
needs an absolute URL.

## Envelope and errors

Success:

```json
{ "data": { "...": "payload" }, "meta": { "page": 1, "pageSize": 20, "total": 42 } }
```

`meta` only appears on paginated endpoints. Failure:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid.",
    "details": [{ "where": "body", "path": "title", "message": "..." }],
    "requestId": "…"
  }
}
```

- Codes and HTTP statuses live in `packages/shared/src/constants/error-codes.ts`.
- `requestId` is echoed from `x-request-id` (or generated) and appears in the logs, so a
  user-reported failure can be traced without leaking internals.
- Messages are Bahasa Indonesia and safe to show. Internal faults are logged and reduced
  to a generic message (a developer hint is added in development only).

## Authentication

`Authorization: Bearer <token>`. Two authorities, chosen by configuration, never by
runtime chance (`PROJECT_CONTEXT.md` §6):

- **Supabase** (production): the browser keeps the session in the SDK and the API verifies
  the access token against the project's JWKS (issuer `<SUPABASE_URL>/auth/v1`, audience
  `authenticated`).
- **Dev HS256** (`AUTH_DEV_MODE=true`): `POST /auth/dev/sign-up` and `/auth/dev/sign-in`
  issue a local token for development and tests.

`requireAuth` returns `401` with `AUTHENTICATION_REQUIRED`; `requireAdmin` returns `403`
`FORBIDDEN`. Role checks read the stored user row, never the token claims.

## Endpoints

### Health

| Method | Path      | Auth | Notes                       |
| ------ | --------- | ---- | --------------------------- |
| GET    | `/health` | –    | Liveness plus configuration |

### Auth and profile

| Method | Path                      | Auth    | Notes                                        |
| ------ | ------------------------- | ------- | -------------------------------------------- |
| POST   | `/auth/dev/sign-up`       | –       | Dev only; refused when `AUTH_DEV_MODE=false` |
| POST   | `/auth/dev/sign-in`       | –       | Dev only                                     |
| GET    | `/auth/me`                | session | Idempotent account flags for the browser     |
| GET    | `/profile`                | session | Profile plus Google-link state               |
| PATCH  | `/profile`                | session | Partial update; email/role are not writable  |
| POST   | `/profile/google/connect` | session | Preflight for SDK-side identity linking      |

### CV (job seeker)

| Method | Path                                     | Auth    | Credits                             |
| ------ | ---------------------------------------- | ------- | ----------------------------------- |
| GET    | `/cv/test`                               | –       | 0                                   |
| GET    | `/cv/templates`                          | –       | 0                                   |
| GET    | `/cv/audit/usage`                        | session | 0                                   |
| POST   | `/cv/audit`                              | session | 5/day free, then `CV_DEEP_ANALYSIS` |
| GET    | `/cv/audits/:auditId`                    | session | 0                                   |
| GET    | `/cv/history`                            | session | 0                                   |
| POST   | `/cv/enhance`                            | session | `CV_ENHANCEMENT`                    |
| GET    | `/cv/enhancements/:enhancementId`        | session | 0                                   |
| POST   | `/cv/enhancements/:enhancementId/export` | session | `CV_PDF_EXPORT`                     |
| GET    | `/cv/analyses/:analysisId`               | session | 0                                   |
| DELETE | `/cv/documents/:documentId`              | session | 0                                   |

`GET /cv/history` is paginated (`page`, `pageSize`) and scoped to the signed-in account; each
`analyses` and `enhancements` row carries `fileName` (null when the row has no source document). The
web app reads it at `/audit/history` and `/enhance/history`; the owner-scoped
`GET /cv/analyses/:analysisId` and `GET /cv/enhancements/:enhancementId` back their detail routes.
An enhancement stays readable when it failed (`document: null`) or when its source CV was deleted
(`originalText: ''`, `fileName` kept). Exporting from history is charged like any other export.

Uploads are `multipart/form-data`. Both CV writing flows validate and extract the PDF before
returning `202`. The response is a durable job (`audit.status` or `enhancement.status`); AI
processing continues in the worker, and the client polls `GET /cv/audits/:auditId` or
`GET /cv/enhancements/:enhancementId` until `COMPLETED` or `FAILED`. The web pages keep those ids in
their URL query string, so a refresh resumes polling rather than losing the request.

The audit requires a session. Each account receives
`LIMITS.FREE_CV_AUDITS_PER_DAY` (5) successful audits per Jakarta calendar day; a request that
fails before producing a stored analysis releases its quota reservation. Later audits reserve and
settle the effective `CV_DEEP_ANALYSIS` price through the ledger. `GET /cv/audit/usage` returns the
remaining quota, reset time, effective paid price and available wallet credits.

### Credits and payments

| Method | Path                            | Auth    | Notes                                                |
| ------ | ------------------------------- | ------- | ---------------------------------------------------- |
| GET    | `/credits/pricing`              | –       | Effective prices (defaults + admin overrides)        |
| GET    | `/credits/packages`             | –       | Top-up packages                                      |
| GET    | `/credits/wallet`               | session | Balance, reserved, available                         |
| GET    | `/credits/transactions`         | session | Paginated ledger                                     |
| POST   | `/credits/estimate`             | session | Preflight cost for a feature                         |
| POST   | `/payments/checkout`            | session | Creates a `PENDING` transaction and an instrument    |
| GET    | `/payments`                     | session | Owner-scoped payment list                            |
| GET    | `/payments/:paymentId`          | session | Owner-scoped payment detail                          |
| POST   | `/payments/:paymentId/simulate` | session | Drives the mock provider through the real webhook    |
| POST   | `/payments/webhook/mock`        | –       | HMAC-verified, idempotent                            |
| POST   | `/payments/webhook/midtrans`    | –       | Signature-verified, idempotent, never auto-activated |

Balances only move through the ledger inside a database transaction; balances never go
negative. A repeated webhook delivery is a no-op (`PaymentWebhookEvent.event_key`).

### Screening (recruiter)

| Method | Path                                                          | Auth    | Notes                                                                                                                                                |
| ------ | ------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/screening/preferences`                                      | session | Version 0 = shared defaults, never saved                                                                                                             |
| PUT    | `/screening/preferences`                                      | session | Writes a new immutable version snapshot                                                                                                              |
| GET    | `/screening/preferences/versions`                             | session | Audit trail of saved versions                                                                                                                        |
| POST   | `/screening/jobs`                                             | session | Creates a job in `CREATED`, freezing all four versions                                                                                               |
| GET    | `/screening/jobs`                                             | session | Own jobs, newest first                                                                                                                               |
| GET    | `/screening/jobs/:jobId`                                      | session | Detail, requirements, per-batch status, and candidate counts                                                                                         |
| POST   | `/screening/jobs/:jobId/batches`                              | session | Creates the next sequential batch after the active batch has uploaded CVs and is not currently processing                                            |
| GET    | `/screening/jobs/:jobId/progress`                             | session | Polled by the UI while a batch runs                                                                                                                  |
| POST   | `/screening/jobs/:jobId/start`                                | session | Optional body `{ "runId": "...", "candidateId": "..." }`; holds credits and enqueues the selected CV or remaining queue up to the worker concurrency |
| POST   | `/screening/jobs/:jobId/start/cancel`                         | session | Body `{ "runId": "<active run id>" }`; stops new claims, waits for active CVs, then releases the hold for unprocessed CVs                            |
| POST   | `/screening/jobs/:jobId/candidates`                           | session | Uploads up to 50 PDFs or one ZIP (`files`) into the active batch; upload alone is not charged                                                        |
| GET    | `/screening/jobs/:jobId/candidates`                           | session | Active-batch metadata by default; optional `batchId` selects a session batch; never returns `cv_text`                                                |
| GET    | `/screening/jobs/:jobId/results`                              | session | Active-batch ranked results by default; optional `batchId` selects history and returns its batch ID/number plus evidence                             |
| POST   | `/screening/jobs/:jobId/reports`                              | session | Renders `{ "format": "CSV" \| "PDF", "batchId"?: "<id>" }`; omitted `batchId` means the active batch, not billed separately                          |
| GET    | `/screening/jobs/:jobId/reports`                              | session | Report history (metadata only)                                                                                                                       |
| POST   | `/screening/jobs/:jobId/candidates/:candidateId/verification` | session | Checks one eligible CV's links (GitHub/portfolio; LinkedIn never fetched), `EVIDENCE_VERIFICATION` per billable candidate                            |
| GET    | `/screening/jobs/:jobId/verification/estimate`                | session | Bulk preflight: server-resolved `unitCredits`, eligible/in-progress/already-verified/no-link counts, total plus balance and shortfall                |
| POST   | `/screening/jobs/:jobId/verification`                         | session | Bulk verification; body `{ "runId": "<unique id>" }`; one hold for the eligible set, settled for actual billable work                                |
| POST   | `/screening/jobs/:jobId/verification/cancel`                  | session | Body `{ "runId": "<active run id>" }`; requests graceful cancellation and returns `{ "cancellation": { "runId", "requested" } }                      |

Every new session starts with batch 1. Once its active batch contains uploaded CVs and is not
currently processing, `POST /screening/jobs/:jobId/batches` creates the next number; uploads and
progress refer to that active batch. A previous batch remains readable and can be exported by
passing its `batchId`, even after a new batch becomes active. Candidate and result reads default to
the active batch and accept `?batchId=<id>` to select a batch from the same session. Existing
sessions and candidates migrate into batch 1.

**Verification credits.** `EVIDENCE_VERIFICATION` is priced per candidate and resolved
server-side from the `packages/shared` defaults plus any `FeaturePricing` override; the browser
never sends a price, it only mirrors `GET /credits/pricing` for the disclosure text. Bulk and
individual verification only select candidates with `verificationStatus === 'NOT_CHECKED'`; the
bulk button and per-CV actions use the server estimate, and per-CV actions disappear after success.
The bulk action reserves before the first fetch and settles once for billable candidates; cached,
unreachable and unprocessed candidates are not charged. Cancellation is graceful: for candidate scoring, cancellation state (`cancelledAt`) is persisted in
PostgreSQL so API and BullMQ worker processes coordinate across containers; for bulk link
verification (which executes inside the API process), cancellation is tracked by `runId` on that
API instance so the active CV finishes before stopping and settling unused credits. The screening
page shows a cancellation summary with successful CVs, remaining CVs, and refunded credits once
active work finishes.

### Testimonials

| Method | Path                                      | Auth    | Notes                                                                                                               |
| ------ | ----------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------- |
| GET    | `/testimonials`                           | –       | Approved only, newest first; optional `?category=AUDIT\|ENHANCEMENT`; the public shape has no status                |
| POST   | `/testimonials`                           | session | Creates a `PENDING` review of one finished CV audit or CV enhancement of the caller (rules below)                   |
| GET    | `/testimonials/mine`                      | session | The caller's own reviews, status included; optional `?category=`                                                    |
| GET    | `/testimonials/mine/source`               | session | The caller's review for one result plus lifetime feature quota; query `category` and `sourceId`                     |
| GET    | `/testimonials/moderation`                | admin   | Paginated queue; optional `status`, `category`, `page`, `pageSize`; includes CV-free source and moderator summaries |
| PATCH  | `/testimonials/:testimonialId/moderation` | admin   | Body is exactly `{ "status": "APPROVED" \| "REJECTED" }`; records moderator and time                                |

**Categories.** A testimonial reviews exactly one finished result: `AUDIT` (a `CvAuditJob`) or
`ENHANCEMENT` (a `CvEnhancement`). HRD screening has no testimonials; `HRD` or any other category
is a `400`.

`POST /testimonials` body:

```json
{
  "category": "AUDIT",
  "auditJobId": "<audit job id>",
  "rating": 5,
  "comment": "10–1000 characters",
  "displayName": "optional, max 80"
}
```

For `ENHANCEMENT`, send `enhancementId` instead of `auditJobId`.

| Situation                                                                                          | Status |
| -------------------------------------------------------------------------------------------------- | ------ |
| Unknown category (including `HRD`), no source id, both ids, or an id that contradicts the category | 400    |
| Rating outside 1–5, comment shorter than 10 or longer than 1000 characters                         | 400    |
| Source does not exist **or belongs to another account** (existence is not revealed)                | 404    |
| Source exists but is not `COMPLETED`                                                               | 409    |
| The caller already reviewed this source (`error.details.reason = "TESTIMONIAL_ALREADY_SUBMITTED"`) | 409    |
| The account used its 3 lifetime submissions for this feature (`TESTIMONIAL_FEATURE_LIMIT_REACHED`) | 409    |
| More than 5 submissions by the account in 24 hours (existing limit, counts every attempt)          | 429    |

Each account has a separate **lifetime** allowance of three testimonials for `AUDIT` and three for
`ENHANCEMENT`. This is not reset daily. A rejected testimonial still consumes its allowance. The
per-result uniqueness rule remains in force, so these are maxima rather than a promise that every
account can reach three.

Every DTO (`testimonialSchema`, `publicTestimonialSchema`, `/mine`, moderation, `POST` response)
carries `category`. It is `null` only for legacy rows written before categories existed that were
never linked to a result (see `docs/DATABASE.md`). The moderation item also carries
`source: { id, completedAt } | null`: the reviewed result's id and completion time, never CV
text, file names or AI output. Its `category` is the source type (`AUDIT` or `ENHANCEMENT`).
Moderation responses also carry `moderator: { id, displayName } | null`; account email and other
profile fields are not returned.

`GET /testimonials/moderation` accepts optional `status=PENDING|APPROVED|REJECTED`,
`category=AUDIT|ENHANCEMENT`, `page` (default `1`) and `pageSize` (default `20`, maximum `100`).
Invalid status/category values are `400`; categories such as `HRD` are not supported. Without a
status filter, PENDING reviews are ordered first, oldest submission first, followed by the other
statuses oldest first. The endpoint requires authentication and the stored admin role (`401`
anonymous, `403` authenticated non-admin).

`PATCH /testimonials/:testimonialId/moderation` only accepts `APPROVED` or `REJECTED`; attempting
to set `PENDING` or any other value is `400`. Repeating the current moderation status is
idempotent and does not change the audit timestamp or moderator. A missing testimonial is `404`.
Changing to `APPROVED` adds it to the public list; changing to `REJECTED` removes it. The public
endpoint independently filters `status = APPROVED` in SQL, so PENDING and REJECTED are never
returned.

`GET /cv/analyses/:analysisId` now includes `auditJobId`: the id of the `COMPLETED` audit job that
produced the analysis, or `null` (older analyses), so the audit history page can offer an `AUDIT`
testimonial.

`displayName` falls back to the profile name and never to the account email.

The form calls `GET /testimonials/mine/source` before rendering. A non-null testimonial means the
caller already reviewed that exact audit or enhancement, so the form is replaced by the thank-you
notice. The source lookup is scoped to the authenticated caller; another account's review is never
returned. The response also carries `{ used, limit, remaining }` for that feature so the form can
stop before the lifetime allowance is exhausted:

```json
{
  "testimonial": null,
  "quota": { "used": 3, "limit": 3, "remaining": 0 }
}
```

### Admin

Every route below is guarded once by `requireAuth()` + `requireAdmin()` on the router: the role
is re-read from the database per request, so a stale or forged token claim changes nothing.

| Method | Path                           | Notes                                                                                                                                                                                    |
| ------ | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/admin/overview`              | Dashboard aggregates (users, credits, revenue, AI cost/margin, screening, testimonials, system) plus the effective price list                                                            |
| GET    | `/admin/reports`               | Filterable monthly revenue, monthly AI usage, and per-user credit purchase/usage reports; accepts `from`/`to` (`YYYY-MM`, Asia/Jakarta), `feature`, `search`, `sort`, `page`, `pageSize` |
| GET    | `/admin/users`                 | Paginated users with wallet balances; `search` and `role` filters                                                                                                                        |
| GET    | `/admin/transactions`          | System-wide ledger                                                                                                                                                                       |
| GET    | `/admin/payments`              | Every payment attempt                                                                                                                                                                    |
| GET    | `/admin/webhook-events`        | Verified deliveries and processing errors (invalid signatures are rejected `403` before persistence)                                                                                     |
| GET    | `/admin/ai-usage`              | Provider cost and margin (internal; never user-facing)                                                                                                                                   |
| GET    | `/admin/jobs`                  | Screening jobs with their owner                                                                                                                                                          |
| GET    | `/admin/failed-candidates`     | Failed candidates with the reason and attempt count                                                                                                                                      |
| PUT    | `/admin/pricing/:feature`      | Credit-price override through the pricing service; records who changed it                                                                                                                |
| PATCH  | `/admin/users/:userId/role`    | Grant/revoke the admin role; self-demotion is refused (409)                                                                                                                              |
| POST   | `/admin/users/:userId/credits` | Ledger-routed `ADJUSTMENT`; a balance can never go negative                                                                                                                              |

Scoping is by ownership: another recruiter's job is answered with `404`, indistinguishable
from a missing one. See `docs/DATABASE.md` and `docs/AI_PROMPTS.md` for the pipeline behind
these routes.

## Contracts

Every request body, query and response is validated with the Zod schemas in
`packages/shared/src/schemas/*`, which the browser reuses, so a contract change fails both
sides at once. Uploads are treated as untrusted bytes: the file signature decides the type,
never the extension or the declared MIME type.
