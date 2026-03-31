# Design Document: GitHub Report Verification with SHA-256

## Overview

This design upgrades the existing HackMate AI Git Scrapper feature to produce fully structured contributor reports, compute SHA-256 integrity hashes, issue UUID-based certificates, persist them in Supabase, and expose a public verification system. The work touches three existing API routes, one existing library file, one existing modal component, and one existing verification page — plus adds a new optional `verify-file` route.

The core invariant of the system is: **the same report data always produces the same hash**. This is achieved by canonicalising the Report_JSON (sorted keys, no whitespace) before hashing, entirely on the server side.

---

## Architecture

```mermaid
flowchart TD
    subgraph Client
        A[git-scrapper-modal.tsx\nLeaderboard] -->|POST /api/gitscrapper/report| B
        A -->|html2pdf.js| C[PDF Download]
        D[verify/certificateId/page.tsx] -->|POST /api/gitscrapper/verify| E
        D -->|POST /api/gitscrapper/verify-file| F
    end

    subgraph Server - Next.js API Routes
        B[report/route.ts\nReport_Generator]
        E[verify/route.ts\nVerifier]
        F[verify-file/route.ts\nFile_Verifier]
    end

    subgraph Lib
        G[gitscrapper-report-template.ts\nHTML Template]
        H[canonical-json.ts\nCanonical Serialiser]
    end

    subgraph Supabase
        I[(report_verification table)]
    end

    B --> H
    B --> I
    B --> G
    E --> I
    F --> I
    A --> G
```

**Data flow for report generation:**
1. Client sends contributor data to `POST /api/gitscrapper/report`
2. Server builds the full Report_JSON
3. Server calls `canonicalJson(report)` → deterministic string
4. Server computes `SHA-256(canonicalString)` → hex hash
5. Server generates UUID certificate_id
6. Server inserts `{ certificate_id, contributor_id, hash, created_at }` into Supabase
7. Server returns Report_JSON (with embedded certificate + verification sections) to client
8. Client renders HTML template with certificate data and generates PDF via html2pdf.js

**Data flow for verification:**
1. User submits certificate_id to `POST /api/gitscrapper/verify`
2. Server queries `report_verification` by `certificate_id`
3. Server returns verified/not-verified result with details

---

## Components and Interfaces

### 1. `lib/canonical-json.ts` (new)

Responsible for producing a deterministic JSON string from any object.

```typescript
/**
 * Produces a canonical JSON string: all object keys sorted recursively,
 * no whitespace. Arrays preserve their order (only object keys are sorted).
 */
export function canonicalJson(value: unknown): string
```

Rules:
- Object keys sorted alphabetically at every nesting level
- Arrays: elements serialised in original order, but each element is itself canonicalised
- Primitives (string, number, boolean, null): serialised as standard JSON
- `undefined` values in objects are omitted (standard JSON behaviour)

### 2. `app/api/gitscrapper/report/route.ts` (upgrade)

Upgraded to build the full Report_JSON and return it.

```typescript
// Request body
interface ReportRequest {
  owner: string;
  repo: string;
  contributor: {
    login: string;
    avatar_url: string;
    commits: number;
    linesAdded: number;
    linesDeleted: number;
    score: number;
    weeks?: { w: number; a: number; d: number; c: number }[];
    name?: string;
    github_id?: string;
  };
  totalCommits: number;
  totalContributors: number;
  rank: number;
}

// Response body
interface ReportResponse {
  certificate_id: string;
  hash: string;
  generated_at: string;
  report: ReportJson; // full structured report
}
```

Key responsibilities:
- Build `ReportJson` from request data (all sections)
- Call `canonicalJson(report)` to get the canonical string
- Compute `crypto.createHash('sha256').update(canonicalString, 'utf8').digest('hex')`
- Insert into Supabase `report_verification`
- Return full report + certificate metadata

### 3. `app/api/gitscrapper/verify/route.ts` (upgrade)

Upgraded to accept `certificate_id` (UUID format) in addition to the legacy `reportId`.

```typescript
// Request body
interface VerifyRequest {
  certificate_id: string; // UUID v4
}

// Response body (success)
interface VerifyResponse {
  verified: boolean;
  message: string;
  details?: {
    contributor: string;
    hash: string;
    created_at: string;
  };
}
```

### 4. `app/api/gitscrapper/verify-file/route.ts` (new, optional)

Accepts a multipart PDF upload, extracts the certificate ID from the PDF text layer, and delegates to the same Supabase lookup as the Verifier.

```typescript
// Multipart form: field "file" = PDF binary
// Response: same shape as VerifyResponse
```

### 5. `lib/gitscrapper-report-template.ts` (upgrade)

Updated to accept the full `ReportJson` object (or the existing flat parameters) and render the certificate section with the full UUID `certificate_id` and the complete SHA-256 `hash`.

### 6. `components/gitscrapper/git-scrapper-modal.tsx` (upgrade)

- `handleDownload` updated to use the new `ReportResponse` shape (field `certificate_id` instead of `certId`, `hash` instead of `certHash`)
- Passes full `ReportJson` to the HTML template

### 7. `app/verify/[certificateId]/page.tsx` (upgrade)

- Fix API endpoint from `/api/report/verify` → `/api/gitscrapper/verify`
- Fix file verification endpoint from `/api/report/verify-file` → `/api/gitscrapper/verify-file`
- Update request body field from `certificateId` → `certificate_id`
- Update response handling to match new `VerifyResponse` shape (`verified` boolean, `details` object)

---

## Data Models

### Report_JSON Schema (TypeScript)

```typescript
export interface ReportJson {
  report_metadata: {
    report_id: string;        // UUID v4
    generated_at: string;     // ISO-8601 UTC
    version: string;          // "1.0"
  };
  repository: {
    name: string;
    owner: string;
    url: string;
  };
  contributor: {
    name: string;
    username: string;
    github_id: string;
    profile_url: string;
    avatar_url: string;
    role: string;
  };
  metrics: {
    total_commits: number;
    lines_added: number;
    lines_deleted: number;
    net_lines: number;
    contribution_percentage: number;
    contribution_score: number;
  };
  activity: {
    first_commit_date: string;   // YYYY-MM-DD
    last_commit_date: string;    // YYYY-MM-DD
    active_days: number;
    longest_streak: number;
    average_commits_per_day: number;
    average_lines_per_commit: number;
  };
  work_pattern: {
    large_commit_ratio: number;
    small_commit_ratio: number;
    most_active_day: string;
  };
  code_breakdown: {
    files_changed: number;
    top_files: { file: string; changes: number }[];
    modules: { name: string; percentage: number }[];
  };
  collaboration: {
    pull_requests: number;
    merged_commits: number;
    coauthored_commits: number;
  };
  ranking: {
    rank: number;
    total_contributors: number;
    comparison_with_top: number;
  };
  certificate: {
    certificate_id: string;    // UUID v4
    verification_url: string;
  };
  verification: {
    hash_algorithm: string;    // "SHA-256"
    hash: string;              // hex digest
    hash_input: string;        // canonical JSON string
  };
  summary: string;
}
```

### Supabase Table: `report_verification`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | Primary key, default `gen_random_uuid()` |
| `certificate_id` | `text` | Unique, UUID v4 string |
| `contributor_id` | `text` | GitHub username |
| `hash` | `text` | SHA-256 hex digest |
| `created_at` | `timestamptz` | Default `now()` |

The existing table may have additional columns (`repo`, `content_hash`, `file_hash`, `blockchain_txn`). The upgrade must be backward-compatible — new inserts use the new column names; the query in the Verifier selects by `certificate_id`.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Canonical JSON Determinism

*For any* valid Report_JSON object, calling `canonicalJson` twice on the same value must produce identical strings.

**Validates: Requirements 2.1, 2.2**

### Property 2: Canonical JSON Key Ordering

*For any* object with arbitrarily ordered keys, the output of `canonicalJson` must have all keys in alphabetical order at every nesting level.

**Validates: Requirements 2.1**

### Property 3: SHA-256 Hash Stability

*For any* Report_JSON, computing the SHA-256 of `canonicalJson(report)` twice must yield the same hex digest.

**Validates: Requirements 2.2, 2.3**

### Property 4: Round-Trip Report Serialisation

*For any* valid Report_JSON object, serialising it with `canonicalJson` and then parsing the result with `JSON.parse` must produce an object that is deeply equal to the original (modulo key order).

**Validates: Requirements 2.1, 2.4**

### Property 5: Certificate ID Uniqueness

*For any* two separate calls to the report generation function, the returned `certificate_id` values must be distinct UUID v4 strings.

**Validates: Requirements 3.1**

### Property 6: Report Schema Completeness

*For any* valid request payload, the returned Report_JSON must contain all required top-level keys: `report_metadata`, `repository`, `contributor`, `metrics`, `activity`, `work_pattern`, `code_breakdown`, `collaboration`, `ranking`, `certificate`, `verification`, and `summary`.

**Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9**

### Property 7: Hash Embedded in Report Matches Recomputed Hash

*For any* Report_JSON returned by the generator, stripping the `verification` section, re-canonicalising, and re-hashing must produce the same hash that is stored in `verification.hash`.

**Validates: Requirements 2.3, 2.4**

### Property 8: Verification Rejects Unknown Certificate IDs

*For any* certificate ID string that was never inserted into `report_verification`, the Verifier must return `{ verified: false }`.

**Validates: Requirements 5.3**

### Property 9: Verification Accepts Known Certificate IDs

*For any* certificate ID that was previously inserted by the Report_Generator, the Verifier must return `{ verified: true }` with matching contributor and hash details.

**Validates: Requirements 5.1, 5.2**

---

## Error Handling

| Scenario | Component | Behaviour |
|---|---|---|
| Missing `owner`/`repo`/`contributor` in request | Report_Generator | HTTP 400 + descriptive message |
| Supabase insert failure | Report_Generator | Log error server-side; still return Report_JSON to client (non-blocking) |
| Missing `certificate_id` in verify request | Verifier | HTTP 400 + descriptive message |
| Certificate ID not found in DB | Verifier | HTTP 200 `{ verified: false }` |
| PDF upload not a valid PDF | File_Verifier | HTTP 400 + descriptive message |
| Certificate ID not extractable from PDF | File_Verifier | HTTP 400 + descriptive message |
| Report API call fails on client | PDF_Generator | Show error alert; re-enable download button |
| html2pdf.js fails | PDF_Generator | Show error alert; re-enable download button |

---

## Testing Strategy

### Unit Tests

Unit tests cover specific examples and edge cases:

- `canonicalJson` with flat objects, nested objects, arrays, mixed types
- `canonicalJson` with empty object, null values, numeric keys
- Report_Generator: missing fields return 400
- Verifier: unknown certificate ID returns `verified: false`
- Verifier: known certificate ID returns `verified: true` with correct details
- Hash computation: known input → known SHA-256 output (golden test)

### Property-Based Tests

Property-based tests use a PBT library to validate universal properties across many generated inputs. The chosen library is **fast-check** (TypeScript/Node.js, widely used in Next.js projects).

Each property test runs a minimum of **100 iterations**.

Tag format: `Feature: github-report-verification, Property {N}: {property_text}`

| Property | Test Description |
|---|---|
| Property 1 | Generate random objects; assert `canonicalJson(x) === canonicalJson(x)` |
| Property 2 | Generate random objects; assert all keys in output are alphabetically ordered at every level |
| Property 3 | Generate random Report_JSON; assert `sha256(canonicalJson(r)) === sha256(canonicalJson(r))` |
| Property 4 | Generate random Report_JSON; assert `JSON.parse(canonicalJson(r))` deep-equals `r` |
| Property 5 | Call `generateCertificateId()` N times; assert all values are distinct and match UUID v4 regex |
| Property 6 | Generate random valid request payloads; assert all required keys present in response |
| Property 7 | Generate random Report_JSON; strip `verification`, re-hash, assert equals `report.verification.hash` |
| Properties 8 & 9 | Covered by unit tests (DB interaction mocked) |

### Integration Tests

- End-to-end: POST `/api/gitscrapper/report` → verify certificate ID via POST `/api/gitscrapper/verify`
- Supabase interactions tested against a local/test Supabase instance or mocked with `jest.mock`
