# Implementation Plan: GitHub Report Verification with SHA-256

## Overview

Upgrade the existing Git Scrapper report pipeline to produce fully structured Report_JSON, compute SHA-256 integrity hashes via canonical serialisation, issue UUID certificates, persist them in Supabase, and expose a public verification system. All changes are incremental and build on the existing Next.js / TypeScript / Supabase codebase.

## Tasks

- [ ] 1. Define shared TypeScript types and the ReportJson schema
  - Create `lib/gitscrapper-types.ts` with the `ReportJson` interface, `ReportRequest`, `ReportResponse`, and `VerifyResponse` types matching the design document schema
  - Export all types for use across API routes, the template library, and the modal component
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9_

- [ ] 2. Implement canonical JSON serialiser
  - [ ] 2.1 Create `lib/canonical-json.ts` with the `canonicalJson(value: unknown): string` function
    - Recursively sort all object keys alphabetically at every nesting level
    - Preserve array element order
    - Serialise with no whitespace (`JSON.stringify` separators `[',', ':']`)
    - _Requirements: 2.1, 2.2_

  - [ ] 2.2 Write property tests for canonicalJson
    - **Property 1: Canonical JSON Determinism** — for any object, `canonicalJson(x) === canonicalJson(x)`
    - **Property 2: Canonical JSON Key Ordering** — for any nested object, all keys in output are alphabetically ordered at every level
    - **Property 4: Round-Trip Serialisation** — `JSON.parse(canonicalJson(x))` deep-equals `x`
    - Use fast-check; minimum 100 iterations per property
    - Tag: `Feature: github-report-verification, Property 1/2/4`
    - _Requirements: 2.1, 2.2_

- [ ] 3. Upgrade the report generation API route
  - [ ] 3.1 Rewrite `app/api/gitscrapper/report/route.ts` to build the full `ReportJson` object
    - Compute all `metrics`, `activity`, `work_pattern`, `code_breakdown`, `collaboration`, and `ranking` fields from the request payload and contributor weekly data
    - Generate `report_metadata.report_id` as UUID v4 (`crypto.randomUUID()`)
    - Generate `certificate.certificate_id` as UUID v4
    - Build `certificate.verification_url` as `https://${host}/verify/${certificate_id}`
    - Call `canonicalJson(reportWithoutVerification)` to get the canonical string
    - Compute SHA-256 hash with `crypto.createHash('sha256').update(canonical, 'utf8').digest('hex')`
    - Embed `verification.hash`, `verification.hash_algorithm`, and `verification.hash_input` in the report
    - Insert `{ certificate_id, contributor_id, hash, created_at }` into Supabase `report_verification` (non-blocking — catch and log errors)
    - Return `{ certificate_id, hash, generated_at, report }` as the HTTP response
    - Return HTTP 400 for missing `owner`, `repo`, or `contributor`
    - _Requirements: 1.1–1.10, 2.1–2.4, 3.1–3.5, 8.1, 8.4_

  - [ ] 3.2 Write property test for report schema completeness
    - **Property 6: Report Schema Completeness** — for any valid request payload, all required top-level keys are present in the response
    - Use fast-check to generate random valid `ReportRequest` objects
    - Tag: `Feature: github-report-verification, Property 6`
    - _Requirements: 1.1–1.9_

  - [ ] 3.3 Write property test for hash embedding
    - **Property 7: Hash Embedded in Report Matches Recomputed Hash** — strip `verification` from returned report, re-canonicalise, re-hash, assert equals `report.verification.hash`
    - **Property 3: SHA-256 Hash Stability** — hashing the same canonical string twice yields the same digest
    - Tag: `Feature: github-report-verification, Property 3/7`
    - _Requirements: 2.2, 2.3, 2.4_

  - [ ] 3.4 Write property test for certificate ID format
    - **Property 5: Certificate ID Uniqueness** — two separate calls produce distinct UUID v4 strings
    - Assert each `certificate_id` matches the UUID v4 regex `/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i`
    - Tag: `Feature: github-report-verification, Property 5`
    - _Requirements: 3.1, 8.2_

- [ ] 4. Checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 5. Upgrade the verify API route
  - [ ] 5.1 Rewrite `app/api/gitscrapper/verify/route.ts` to accept `certificate_id` (UUID format)
    - Normalise input to lowercase before querying Supabase
    - Query `report_verification` by `certificate_id`
    - Return `{ verified: true, message, details: { contributor, hash, created_at } }` on match
    - Return `{ verified: false, message }` when not found
    - Return HTTP 400 when `certificate_id` is missing
    - Do NOT include `hash_input` or canonical JSON in the response
    - _Requirements: 5.1–5.5, 8.3_

  - [ ] 5.2 Write unit tests for the verify route
    - Test: missing `certificate_id` → HTTP 400
    - Test: unknown certificate ID → `{ verified: false }`
    - Test: known certificate ID (mocked Supabase) → `{ verified: true }` with correct details
    - Test: case-insensitive lookup (uppercase input matches lowercase stored value)
    - **Property 8: Verification Rejects Unknown IDs** — for any ID not in DB, returns `verified: false`
    - **Property 9: Verification Accepts Known IDs** — for any ID in DB, returns `verified: true`
    - Tag: `Feature: github-report-verification, Property 8/9`
    - _Requirements: 5.1–5.5_

- [ ] 6. Create the verify-file API route (optional)
  - [ ] 6.1 Create `app/api/gitscrapper/verify-file/route.ts`
    - Accept multipart form data with a `file` field (PDF binary)
    - Parse the PDF text layer to extract the certificate ID (look for the pattern in the certificate section of the HTML template)
    - Delegate to the same Supabase lookup as the Verifier
    - Return `{ verified: true, status: 'valid' }` or `{ verified: false, status: 'tampered' }`
    - Return HTTP 400 if file is not a valid PDF or certificate ID cannot be extracted
    - _Requirements: 6.1–6.5_

  - [ ] 6.2 Write unit tests for verify-file route
    - Test: non-PDF upload → HTTP 400
    - Test: PDF with no certificate ID → HTTP 400
    - Test: PDF with valid certificate ID (mocked Supabase) → `{ verified: true }`
    - Test: PDF with tampered data → `{ verified: false, status: 'tampered' }`
    - _Requirements: 6.1–6.5_

- [ ] 7. Upgrade the HTML report template
  - Update `lib/gitscrapper-report-template.ts` to accept the full `ReportJson` object
  - Display the full UUID `certificate_id` (not the truncated hex) in the certificate section
  - Display the full SHA-256 `hash` in the certificate section
  - Embed the `certificate_id` in a machine-readable comment or hidden element to support PDF text extraction for file verification
  - Keep backward compatibility with the existing flat-parameter signature or update callers simultaneously
  - _Requirements: 4.1, 4.2_

- [ ] 8. Upgrade the modal download handler
  - Update `handleDownload` in `components/gitscrapper/git-scrapper-modal.tsx` to use the new `ReportResponse` shape (`certificate_id`, `hash`, `report`)
  - Pass the full `ReportJson` to `generateReportHTML` (or the updated template function signature)
  - Ensure the PDF filename follows the pattern `report_<username>_<certificate_id>.pdf`
  - Keep the loading state and error handling behaviour
  - _Requirements: 4.1–4.6_

- [ ] 9. Fix the verification page
  - Update `app/verify/[certificateId]/page.tsx` to call `POST /api/gitscrapper/verify` (replacing the legacy `/api/report/verify` endpoint)
  - Update the request body field from `certificateId` to `certificate_id`
  - Update the file verification fetch to call `POST /api/gitscrapper/verify-file` (replacing `/api/report/verify-file`)
  - Update response handling to use the new `VerifyResponse` shape (`verified` boolean, `details` object with `contributor`, `hash`, `created_at`)
  - Ensure the auto-verify on page load uses the corrected endpoint
  - _Requirements: 7.1–7.7_

- [ ] 10. Final checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- fast-check is the recommended PBT library (`npm install --save-dev fast-check`)
- All hashing must remain server-side only (never import `canonical-json.ts` or `crypto` in client components)
- The Supabase insert in the report route is intentionally non-blocking — a storage failure must not prevent report delivery
- The `report_verification` table upgrade (adding `certificate_id` column if not present) should be done via a Supabase migration before deploying
