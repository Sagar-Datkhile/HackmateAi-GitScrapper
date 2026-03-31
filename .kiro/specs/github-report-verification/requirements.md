# Requirements Document

## Introduction

This feature upgrades the existing GitHub contributor report system in HackMate AI to produce a fully structured JSON report, compute a SHA-256 integrity hash from a canonical representation of that report, attach a UUID-based certificate ID, store the certificate and hash in Supabase, and expose a verification system so that anyone can confirm a report's authenticity. The feature also upgrades the PDF generation to embed the certificate and hash, and adds a dedicated public verification page.

## Glossary

- **Report_Generator**: The Next.js API route (`POST /api/gitscrapper/report`) responsible for building the structured report JSON, computing the hash, and persisting the certificate record.
- **Canonical_JSON**: A deterministic string representation of the report object produced by recursively sorting all object keys and serialising with no extra whitespace.
- **Hash**: The SHA-256 digest (hex string) of the Canonical_JSON, used as the integrity fingerprint of a report.
- **Certificate**: A record containing a UUID `certificate_id`, the `hash`, and metadata stored in the `report_verification` Supabase table.
- **Certificate_ID**: A UUID v4 string that uniquely identifies one generated report.
- **Verification_URL**: The public URL `/verify/:certificate_id` at which anyone can check a report's authenticity.
- **PDF_Generator**: The client-side html2pdf.js pipeline that converts the report HTML template into a downloadable PDF.
- **Verifier**: The Next.js API route (`POST /api/gitscrapper/verify`) that looks up a certificate by ID and confirms the stored hash.
- **File_Verifier**: The optional Next.js API route (`POST /api/gitscrapper/verify-file`) that accepts a PDF upload, extracts the embedded certificate ID, and re-runs verification.
- **Verification_Page**: The Next.js page at `/verify/[certificateId]` that provides a UI for certificate-ID and PDF-upload verification.
- **Leaderboard**: The contributor ranking table rendered inside `git-scrapper-modal.tsx`.
- **Report_JSON**: The structured object matching the target JSON schema defined in this document.
- **report_verification**: The Supabase PostgreSQL table that stores certificate records.

## Requirements

### Requirement 1: Structured Report JSON Generation

**User Story:** As a developer, I want the report API to produce a fully structured JSON object matching the defined schema, so that downstream consumers (PDF renderer, verifier) have a consistent, complete data contract.

#### Acceptance Criteria

1. WHEN a `POST /api/gitscrapper/report` request is received with valid `owner`, `repo`, and `contributor` fields, THE Report_Generator SHALL produce a Report_JSON object containing all top-level sections: `report_metadata`, `repository`, `contributor`, `metrics`, `activity`, `work_pattern`, `code_breakdown`, `collaboration`, `ranking`, `certificate`, `verification`, and `summary`.
2. THE Report_Generator SHALL populate `report_metadata.report_id` with a UUID v4 string, `report_metadata.generated_at` with the current UTC ISO-8601 timestamp, and `report_metadata.version` with the string `"1.0"`.
3. THE Report_Generator SHALL populate `repository.name`, `repository.owner`, and `repository.url` from the request payload.
4. THE Report_Generator SHALL populate all `metrics` fields (`total_commits`, `lines_added`, `lines_deleted`, `net_lines`, `contribution_percentage`, `contribution_score`) derived from the contributor data in the request.
5. THE Report_Generator SHALL populate all `activity` fields (`first_commit_date`, `last_commit_date`, `active_days`, `longest_streak`, `average_commits_per_day`, `average_lines_per_commit`) derived from the contributor's weekly data.
6. THE Report_Generator SHALL populate `work_pattern` fields (`large_commit_ratio`, `small_commit_ratio`, `most_active_day`) derived from the contributor's weekly data.
7. THE Report_Generator SHALL populate `code_breakdown` fields (`files_changed`, `top_files`, `modules`) with computed or estimated values from the contributor data.
8. THE Report_Generator SHALL populate `collaboration` fields (`pull_requests`, `merged_commits`, `coauthored_commits`) with computed or estimated values.
9. THE Report_Generator SHALL populate `ranking` fields (`rank`, `total_contributors`, `comparison_with_top`) from the request payload.
10. IF the request body is missing `owner`, `repo`, or `contributor`, THEN THE Report_Generator SHALL return HTTP 400 with a descriptive error message.

### Requirement 2: Canonical JSON and SHA-256 Hashing

**User Story:** As a security engineer, I want the report hash to be computed from a deterministic canonical representation of the report data, so that the same report always produces the same hash and any tampering is detectable.

#### Acceptance Criteria

1. THE Report_Generator SHALL produce a Canonical_JSON string by recursively sorting all object keys alphabetically and serialising with no whitespace separators.
2. WHEN the same Report_JSON data is provided on two separate calls, THE Report_Generator SHALL produce identical Canonical_JSON strings on both calls.
3. THE Report_Generator SHALL compute the Hash by applying SHA-256 to the UTF-8 encoded Canonical_JSON string using Node.js's built-in `crypto` module.
4. THE Report_Generator SHALL embed the Hash in `verification.hash`, the algorithm name `"SHA-256"` in `verification.hash_algorithm`, and the Canonical_JSON string in `verification.hash_input` within the returned Report_JSON.
5. THE Report_Generator SHALL NOT expose the hashing implementation details (e.g., the canonical serialisation function) in any client-side bundle.

### Requirement 3: Certificate Generation and Storage

**User Story:** As a contributor, I want each generated report to have a unique certificate ID and a verification URL, so that I can share proof of my contributions that others can independently verify.

#### Acceptance Criteria

1. THE Report_Generator SHALL generate a Certificate_ID as a UUID v4 string for each report.
2. THE Report_Generator SHALL embed the Certificate_ID in `certificate.certificate_id` and the Verification_URL (`https://<host>/verify/<certificate_id>`) in `certificate.verification_url` within the Report_JSON.
3. WHEN a report is successfully generated, THE Report_Generator SHALL insert a row into the `report_verification` Supabase table containing `certificate_id`, `contributor_id` (contributor's GitHub username), `hash`, and `created_at`.
4. IF the Supabase insert fails, THEN THE Report_Generator SHALL still return the Report_JSON to the client and log the error server-side, so that report generation is not blocked by a storage failure.
5. THE Report_Generator SHALL return the `certificate_id`, `hash`, `generated_at`, and the full Report_JSON in the HTTP response.

### Requirement 4: PDF Generation with Embedded Certificate

**User Story:** As a contributor, I want to download a PDF report that visually displays my contribution data and embeds the certificate ID and hash, so that the PDF itself serves as a verifiable credential.

#### Acceptance Criteria

1. WHEN a user clicks the Download Report button in the Leaderboard, THE PDF_Generator SHALL call `POST /api/gitscrapper/report`, receive the Report_JSON and certificate metadata, and render the HTML template using `lib/gitscrapper-report-template.ts`.
2. THE PDF_Generator SHALL pass the `certificate_id` and `hash` to the HTML template so they are visibly displayed in the certificate section of the rendered PDF.
3. THE PDF_Generator SHALL use html2pdf.js (already installed) to convert the rendered HTML to a PDF file and trigger a browser download.
4. THE PDF_Generator SHALL name the downloaded file `report_<username>_<certificate_id>.pdf`.
5. WHILE a PDF is being generated for a contributor, THE Leaderboard SHALL display a loading indicator on that contributor's Download button and disable it to prevent duplicate submissions.
6. IF the report API call fails, THEN THE PDF_Generator SHALL display an error message to the user without crashing the page.

### Requirement 5: Certificate-ID Verification

**User Story:** As a recruiter or reviewer, I want to verify a contributor report by entering its certificate ID, so that I can confirm the report is authentic and has not been tampered with.

#### Acceptance Criteria

1. WHEN a `POST /api/gitscrapper/verify` request is received with a valid `certificate_id`, THE Verifier SHALL query the `report_verification` table for a matching row.
2. WHEN a matching row is found, THE Verifier SHALL return HTTP 200 with `{ "verified": true, "message": "Report is authentic and verified.", "details": { ... } }` including contributor username, repository, hash, and `created_at`.
3. WHEN no matching row is found, THE Verifier SHALL return HTTP 200 with `{ "verified": false, "message": "No report found with this Certificate ID." }`.
4. IF the `certificate_id` field is missing from the request body, THEN THE Verifier SHALL return HTTP 400 with a descriptive error message.
5. THE Verifier SHALL accept the certificate ID in both upper-case and lower-case formats by normalising the input before querying.

### Requirement 6: PDF File Verification (Optional)

**User Story:** As a reviewer, I want to upload a PDF report and have the system verify its integrity, so that I can confirm the PDF has not been modified since it was generated.

#### Acceptance Criteria

1. WHEN a `POST /api/gitscrapper/verify-file` request is received with a PDF file, THE File_Verifier SHALL extract the certificate ID embedded in the PDF.
2. WHEN the certificate ID is extracted, THE File_Verifier SHALL query the `report_verification` table and compare the stored hash against a freshly computed hash of the extracted report data.
3. WHEN the hashes match, THE File_Verifier SHALL return `{ "verified": true, "status": "valid" }`.
4. WHEN the hashes do not match, THE File_Verifier SHALL return `{ "verified": false, "status": "tampered" }`.
5. IF the uploaded file is not a valid PDF or the certificate ID cannot be extracted, THEN THE File_Verifier SHALL return HTTP 400 with a descriptive error message.

### Requirement 7: Verification Page UI

**User Story:** As a user, I want a dedicated public verification page where I can verify a report by certificate ID or by uploading a PDF, so that I can easily confirm report authenticity without needing API access.

#### Acceptance Criteria

1. THE Verification_Page SHALL be accessible at `/verify/[certificateId]` and SHALL auto-trigger verification when a `certificateId` path parameter is present.
2. THE Verification_Page SHALL display a certificate-ID input tab and a PDF-upload tab.
3. WHEN verification succeeds, THE Verification_Page SHALL display a green "Verified & Authentic" result panel showing contributor name, repository, hash, and `created_at`.
4. WHEN verification fails, THE Verification_Page SHALL display a red "Verification Failed" result panel with an explanatory message.
5. WHILE a verification request is in flight, THE Verification_Page SHALL display a loading indicator and disable the submit controls.
6. THE Verification_Page SHALL call `POST /api/gitscrapper/verify` (not the legacy `/api/report/verify` endpoint) for certificate-ID verification.
7. THE Verification_Page SHALL call `POST /api/gitscrapper/verify-file` for PDF-upload verification.

### Requirement 8: Security and Integrity Constraints

**User Story:** As a system architect, I want the hashing and certificate system to be secure and tamper-resistant, so that forged or modified reports cannot pass verification.

#### Acceptance Criteria

1. THE Report_Generator SHALL perform all SHA-256 hashing exclusively on the server side within the Next.js API route, using Node.js's `crypto` module.
2. THE Report_Generator SHALL validate that the `certificate_id` in any incoming request is a valid UUID v4 format before processing.
3. THE Verifier SHALL NOT return the full Canonical_JSON or internal hash inputs in the verification response to prevent reverse-engineering.
4. THE Report_Generator SHALL sanitise all string fields in the Report_JSON (owner, repo, contributor username) to remove characters that could alter the canonical serialisation.
5. WHERE the `report_verification` table is queried, THE Verifier SHALL use parameterised queries via the Supabase client to prevent SQL injection.
