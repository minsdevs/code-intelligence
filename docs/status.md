**Languages:** English | [한국어](status.ko.md)

# Project status and validation history

[← Back to README](../README.md)

This page keeps the detailed candidate, audit and validation records that used to live on the README.
The latest dated report linked below is the source of truth for the current candidate; older records keep their historical scope.

## Current status and candidate history

Cross-platform build preparation (2026-10-22): native build paths now cover macOS arm64,
Windows x64 and Linux x64 (Ubuntu 22.04+). See [desktop packaging](desktop.md#native-desktop-packaging).
Windows/Linux packages and installation were not executed on the development Mac;
this source preparation does not change the production release verdict below.
Hosted Windows native acceptance (unsigned development runtime) passed native boundaries,
startup, import/analysis and encrypted restart. The source export failure recorded here
earlier (`CHECKPOINT_EXPORT` / `BACKUP_SOURCE_SOURCE_FAILURE`) and the later restore timeout
were fixed by #135 and #149; the hosted run for `692cf18` (2026-11-22) passed on both Windows
and macOS. The two later runs, both on 2026-12-10 for dependency-update branches, failed on
Windows within five minutes. Their reports have expired, so the cause is unknown and Windows
needs a fresh passing run before it counts as verified.

Product update (2026-10-05): repository overview, searchable snapshot results and local relationship/source navigation are implemented. Learning management is removed while stored data is preserved. See [current implementation and scoped native results](multilanguage-plan-2026-10-02/11-first-implementation.md), including the initial native FAIL, resumed PASS, account controls, and reviewed V26-to-V27 backup compatibility. Developer ID/notarization and production release remain pending. The dated audit records below retain their historical scope.

Latest packaged candidate: [performance and eligibility gates, candidate Wz3Rs9](audit/perf-gate-2026-10-13.md),
after the [release-blocker follow-up](audit/release-blockers-2026-10-12.md) and the
[install and update round](audit/install-update-2026-10-11.md).
The device-origin credential refresh/CAS and revision-bound GitHub consumers are implemented;
real-account refresh/revoke/SSO and clean-machine installation are not certified by synthetic tests.
The current candidate is a local ad-hoc Validation build, not a public release. Use the exact
candidate/claim and evidence instructions in that report, not an old bundle path below.

The [packaged owner-crash follow-up](audit/electron-owner-crash-2026-10-06.md)
verifies two actual Electron SIGKILL boundaries during restore on unchanged j5EJLB,
including source/note/history preservation, recovery and a further normal restart.
Each case passed six recorded checks;79 synthetic contracts passed. Full crash/
power-loss coverage and real-user database acceptance remain separate.

The latest development candidate is **Wz3Rs9** (`9f2583c`, 2026-10-13). It lowers incremental
memory by slicing TypeScript programs at 8MiB instead of 12MiB and running the bundled
PostgreSQL with 32MB of shared buffers. The integrated regression recorded 6,652 passes,
0 failures and 63 skips; the package passed 36 product checks, both owner-crash cases, 8 race
checks and the large incremental-versus-clean-full comparison. Medium and large incremental
RSS stayed inside the 4GiB and 6GiB limits, but every timing was taken under load and is
diagnostic only, and the second large run has an incomplete RSS sample. The formal twenty-run
gate was **not run** for this candidate. Signing, notarization, clean-machine, independent
security, human UX and legal gates are still blocked. **Formal release remains NO_GO.**
Commits after `9f2583c`, including the Windows fixes and dependency updates, are not part of
this package.

The previous development candidate, **LA8ZS9** (`19300fa`), merged ten
release-gate units (row-level matrices for G-IMPORT, G-EVIDENCE, G-JOB, G-ACCURACY,
G-PERF, G-SEC, G-COST, G-RECOVERY, G-UX, G-NATIVE/G-UPDATE and stage 7) with four
High fixes (connection-URI password redaction, stale job-worker fencing, retained-source
inspection timing, Git filter-driver execution) and the false-certainty wording and
progress announcement fixes, and ships Electron/Chromium licences and third-party
notices. It passed 36 product checks, both crash cases and the twenty-run gate (p95
**8,734ms**, maximum idle RSS **1,513,568KiB**). Open High findings remain (analyzer
isolation, updater, flow/impact verdicts) and no gate is complete.

The previous development candidate, **1lvULq** (`9211e88`), applied the review
follow-up fixes to xb6Kxe and passed 36 product checks, both crash cases and the
twenty-run gate (p95 **8,466ms**, maximum idle RSS **1,519,408KiB**).

Candidate **xb6Kxe**, built from clean `ecf6344`,
removes measured startup work (parallel inventory content checks and TLS issuance,
50ms readiness polling, history-independent journal key checks, deferred JPA
bootstrap behind readiness-gated health, helper readiness overlapping backend
startup), lowers idle memory (lazy analyzer engine, two idle PostgreSQL connections,
serial backend collector) and fixes an origin proof that rejected about 4% of
genuine PostgreSQL starts. It passes the full36-check product sequence, both
six-check owner-crash cases and the twenty-run gate: p95 **8,380ms** and maximum
sampled idle RSS **1,525,200KiB** (limits 10s/1.5GiB), with AC at every run
boundary. This is warm, initialized-profile evidence on one Mac, not cold-cache,
workload, clean-machine or signed-release acceptance. **Formal release remains NO_GO.**

The previous development candidate was **tZgvV7**, built from `69c2ad8`. It uses a
small standalone control JAR and native promise metadata for the physical runtime
inventory. A controlled stat-reentry mechanism was reproduced in Electron before
that narrow correction; old failures remain retained rather than reclassified.
This candidate passes36 functional checks and both six-check owner-crash cases.
All20 warm runs completed, but p95 **12.544s** and maximum sampled idle RSS
**1,745,680KiB** exceed10s/1.5GiB. AC was observed at each run boundary and source
and candidate identities stayed unchanged. **Formal release remains NO_GO**; synthetic recovery does not certify
all historical failures, real accounts, power loss or signed installation.

The [startup phase follow-up](audit/startup-phase-breakdown-2026-10-06.md)
merged PR99, completed a fresh three-run diagnostic on unchanged tZgvV7 and added
backend source/process/health/authorization markers. The new source passed 194
existing regressions; it was packaged later (SE9wxZ, then xb6Kxe) once space was
recovered. The old candidate's native results do not
validate those new markers or establish a performance improvement.

The later [journal cost follow-up](audit/journal-replay-performance-2026-10-06.md)
measures 1/65/257-record synthetic histories with actual Java lease workers and
overlaps three independent POSIX metadata reads while retaining every check.
At `85f889e`, 41 affected regressions and four new concurrency cases pass; the
new diagnostic has 15 passing tests. The 257-record observation fell from 949 to
784ms with identical key/lease counts, but this is one sequential observation
per size, not whole-app acceptance. This unit packaged nothing; xb6Kxe later
includes it and records the whole-app result.

The [initial Docker integration follow-up](audit/docker-integration-2026-10-06.md)
removed the earlier Docker-unavailable execution blocker. The current continuation
verifies 1,665 backend passes with12 explicit skips,12 actual-analyzer/PostgreSQL
cases,19 SSE cases and23 corpus cases. It also records436 frontend passes,
TypeScript/lint checks,271 analyzer passes and212 selected desktop/runner contracts.
Overlapping suites are not a unique-test total; real-account, independent-quality
and signed-release acceptance remain separate.

The [React export-binding follow-up](audit/react-route-binding-2026-10-06.md)
adds declaration-grounded default/alias routing, conservative unresolved results,
and same-snapshot stale-link removal. The preceding candidate `j5EJLB` contains the
validated package-entry guard, job-completion reconciliation and fixed-code
shutdown diagnostics, with rebuilt Java **and TypeScript analyzer code**.
`qUMAST`/`Imupzt` and their results remain historical. Dynamic/helper/anonymous/
star-export cases outside the supported static subset are not guessed. The latest
report identifies the exact candidate and its native results; neither unit counts
nor an older candidate establish production release approval.

Historical audit: [2026-10-02 release assessment](release-audit-2026-10-02.md).
Follow-up implementation and verification: [integrated results](audit/execution-results-2026-10-02.md),
[current execution status](audit/execution-status-2026-10-02.md), and
[independent review findings](audit/execution-review-2026-10-02.md).
The production release verdict is **No-Go**; the historical RC records below are not current acceptance evidence.
The [current restart/release audit](audit/restart-recovery-audit-2026-10-03.md) covers
authenticated transaction recovery, retained-source reconstruction, capacity/retention,
process ownership and native/analyzer fixes, including historical recovery observations and their evidence limits.
The unsafe PID-based guardian test remains quarantined.
Final commands, test counts, scope limits and source hashes are in the [validation record](audit/restart-recovery-validation-2026-10-03.json).
Compatible standalone runtimes, operational OAuth, source-consumer migration, OS isolation,
signed installation and representative accuracy acceptance remain release blockers.
The [latest synthetic HTTP→DB→SSE verification](audit/parser-http-db-sse-2026-10-03.md)
passed 14 checks and exposed a top-level function call gap, now fixed with 165 analyzer tests passing.
[Windows preparation](audit/windows-readiness-2026-10-03.md) adds path/environment handling and
gated x64 NSIS configuration. Windows native storage/runtime and installation remain blocked and unverified.
The earlier [backup/restore](audit/backup-restore-integration-2026-10-03.md) and
[cost integration](audit/strict-ai-cost-integration-2026-10-03.md) records are preserved.

## Historical RC record

> **Historical RC record / internal testing.**
> Phase 1–5 functionality is present, and the current RC adds local-folder
> import, confirmed local refresh, snapshot comparison, finding judgments, coverage,
> Markdown/JSON export, IDE deep links, AI context preview/exclusion, and a
> quality regression gate. These RC changes are staged on
> `rc/feature-freeze-20260824`; they are not described here as released on
> `main`. See [ADDITIONAL_FEATURES.md](../ADDITIONAL_FEATURES.md) for the
> implementation and validation record.
>
> **Release remains blocked** on the real browser 10-step E2E and an approved
> accuracy/false-positive oracle for representative repositories. Desktop
> backup/restore was implemented for the local macOS runtime and was blocked pending safe replacement;
> incremental reanalysis was not implemented at that historical RC. Current behavior is described below.

This repository currently ships a browser-based local workspace with a Spring
Boot backend and optional analyzer sidecars, plus an Electron desktop runtime
under `desktop/`. The desktop path stages
the backend, analyzer, JRE, PostgreSQL, and Redis (Garnet on Windows), keeps runtime credentials in
OS-protected storage, and exposes only the allowlisted renderer bridge. It is
not a signed/notarized production distribution or an auto-update channel.

## RC validation record (2026-08-24)

Recorded against the current staged RC implementation:

- Backend: `310` tests passed, `0` failed/skipped; `spotlessCheck`, compilation,
  and assemble passed with Docker/Testcontainers available.
- Frontend: lint, typecheck, build, and `19` files / `57` tests passed.
- Analyzers: ts-analyzer `8` tests and tree-analyzer `7` tests passed, with
  typecheck and build for both.
- Quality gate: `54` fixture files, backend `23s`, maximum RSS `127,616KB`
  against the reviewed `300s` / `2,097,152KB` limits.
- Flyway: fresh V1→V19 and V17→V18→V19 upgrade passed with sentinel user,
  project, snapshot, note, task, AI setting, and finding data preserved.
- Local pipeline: small/medium/current-repository copies analyzed `14/14`,
  `130/130`, and `646/646` eligible files; the largest run took `45.972s` with
  `1,541,760KB` observed JVM process-tree peak RSS.
- Cross-project service/library smoke: `1` integration test passed for confirmed
  local import, stale-preview conflict, safe full refresh, snapshot comparison,
  and cleanup.

These numbers do **not** claim browser E2E, analysis accuracy, approved
false-positive rates, backup/restore, or production readiness. See the RC record
and blockers in [ADDITIONAL_FEATURES.md](../ADDITIONAL_FEATURES.md).

## Dependency security validation (2026-10-04)

Frontend and analyzer lockfiles use Vitest/mocker 4.1.11. The reviewed security
patches also select DOMPurify 3.4.16, brace-expansion 5.0.12, multer 2.4.0 and
qs 6.16.0 where applicable; unrelated versions remain unchanged. The two backend
analysis-only fixture manifests pin Vitest 4.1.11 without installing the fixtures
or adding lockfiles. Fresh isolated frontend/TS/tree dependency audits reported
zero vulnerabilities; that is not a repository-wide or release acceptance claim.

Historical observation before the downloader-adapter replacement: desktop build
tooling included http-cache-semantics 4.2.0 through
app-builder-lib → @electron/get 3.1.0 → got → cacheable-request.
GHSA-ch52-4w7c-c8xp still reports no patched version. The newly published 4.3.0 was
also exercised directly: a security-zeroed shared response containing Set-Cookie was
returned to a second-user request with max-stale. Therefore a version bump alone is
not accepted as remediation and the production lock remains unchanged.
The chain is development-only. Two actual downloads through the locked @electron/get
GotDownloader, with different synthetic user cookies and max-stale, made two origin
requests and returned distinct fresh artifacts: default download caching did not expose
the policy bug in that scenario. This does not prove every configured build path safe.
No alert suppression or unsupported claim of a repository-wide clean audit was made.
The current downloader-adapter path is described in the packaging section above;
the candidate report records the later limited package-coordinate advisory scan.
This historical observation is not a statement that the old downloader still ships.

The patched frontend production build was exercised in an owned Chrome instance
at 980×700, 1280×800 and 1440×900. [Results and seven screenshots](../validation/ui-layout/2026-10-04/results.json)
record responsive controls, explicit-snapshot source rendering, and refusal to
substitute current source for unknown evidence. APIs were synthetic and GET-only;
no backend proxy, external request or page error was observed. The browser and
static server were closed. This is not native Electron, live analysis/DB,
Keychain, Windows, signing or installation acceptance; release remains **No-Go**.

## Supported execution and release scope

| Environment | Status |
|---|---|
| Local browser + Spring Boot backend | Supported development path |
| Docker Compose PostgreSQL/Redis/sidecars | Supported local infrastructure |
| macOS arm64 Electron runtime | Host-local product/Keychain/backup/recovery/restart and native window sizes verified; ad-hoc package integrity and VM startup verified; signed release acceptance pending |
| Windows native installer | x64 staging, unsigned directory and signed NSIS build paths prepared; hosted unsigned-runtime acceptance fails at encrypted backup source export (`CHECKPOINT_EXPORT` / `BACKUP_SOURCE_SOURCE_FAILURE`); fresh-machine installer acceptance remains unverified |
| Linux native package | Ubuntu 22.04+ x64 runtime supply and AppImage/DEB build paths prepared; native build/install not executed |
| Production hosted deployment | Deployment-specific; no release workflow is included |

After the internal and operational requirements in the current eight-stage verdict
are satisfied, the signed distribution sequence is Developer ID signing → notarization
→ staple/Gatekeeper validation → fresh-machine backup/restore/OAuth acceptance
→ final release approval. Signing alone cannot clear the pending integration,
accuracy, performance, security or user-acceptance gates. Developer ID/notary
credentials were not used for this local candidate verification.
