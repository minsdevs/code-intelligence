**Languages:** English | [한국어](safety-and-ai.ko.md)

# AI, privacy and analysis boundaries

[← Back to README](../README.md)

## AI providers, models, and token limits

AI is optional. Static analysis, graph exploration, history and search work without
a provider. Explicit BYOK credentials in Settings are encrypted and scoped to their
owner; plaintext keys are not returned. Missing credentials or OFF/reconnect states
never opt a user in through an environment key. The key owner pays the provider;
the project includes no hosted AI allowance.

The desktop candidate supports the local owner's Assistant Q&A with an OpenAI model
that the owner picks. No model is built in or preselected: Settings loads the model
list with the owner's key, and shows the shutdown date when the provider reports one.
Loading the list sends only the key, also while desktop AI is off. The list API reports
neither reasoning support nor output limits, so the reasoning effort and the output
token cap are chosen by hand; a value the model refuses is reported after the first
request, and a refusal uses no tokens.

Saving a key performs no provider call and leaves desktop AI off. Set daily/monthly
token limits (both default to zero), then explicitly activate them. Each question
needs a fresh review and one-use approval for its exact masked context and maximum
reservation. The reservation is the size of the request in bytes plus a framing
allowance and the full output cap, so it is an upper bound, not an estimate. Main
sends once and records the reported token usage plus journal/DB settlement before
returning an answer. Unknown outcomes retain their reservation; OFF prevents new
sends but does not cancel an already issued provider request.

The app does not show or limit money. The price per token depends on the chosen
model, and the provider bills the key owner. Journal, database and backup fields keep
their older `micro_usd` names; rows with price version `token-count-v1` hold token
counts. Older rows stay in micro-USD and are never added to token totals. Updating
resets earlier USD limits to zero, so AI stays off until token limits are set.

Other desktop providers, embeddings and unapproved helper calls remain unavailable.
Paid requests, provider-reported totals against real invoices, and signed native
confinement have not been validated. The earlier USD design is recorded in the
[cost contract and limitations](audit/strict-ai-cost-integration-2026-10-03.md).
The browser development path retains OpenAI/Gemini support and the soft
`AI_DAILY_TOKEN_LIMIT` guard; it does not provide the desktop token limits.

## Privacy and trust boundaries

Repository metadata and static analysis are processed by the local backend and
database. AI requests may send only the context required by the selected
feature, such as focused source windows, findings, pull-request text, or a
playground question/snippet. Secrets are masked before AI context construction,
but users should still treat provider requests as external transmission of
potentially sensitive source code. Do not import confidential repositories with
an AI provider enabled unless the provider's current data-use policy is
acceptable for your environment. Playground snippets are text-only and are
never built or executed.

The backend binds to loopback by default. If you expose it beyond the local
machine, configure authentication, CORS, TLS, secret management, backups, and
network access controls for that deployment; the local Docker Compose setup is
not a production deployment.

## RC workflows and safety boundaries

- **Local import:** an authenticated user can open
  `/import?path=<URL-encoded-path>`, request a bounded file preview, and explicitly confirm
  its one-use approval before `POST /api/projects/local` runs. There is no automatic import or
  browser directory picker. `LOCAL_IMPORT_ALLOWED_ROOTS` is a comma-separated
  allowlist; when empty, no server filesystem roots are granted. The desktop
  native picker grants selected folders through a separate main-process-only
  capability. Refresh fingerprinting and copy share bounded selection, exclusions, and raw Git
  blob hashes. See the [local ingest policy](audit/local-ingest-policy.md)
  for ignore syntax, limits, exclusions, and the remaining filesystem race boundary.
- **Confirmed refresh:** local projects show `최신`, `변경됨`, `경로 없음`,
  `권한 재확인 필요`, or `검사 실패`. Initial import and refresh bind approval to the
  owned project/base snapshot, root identity, selection limits and actual file bytes.
  Unconsumed approvals expire after ten minutes; a consumed job receipt survives queue
  delays. The worker verifies staged bytes before replacing the repository. Changed input
  requires a new preview. Uncertain responses use an atomic outcome lookup without
  resending confirmation. Refresh performs a **full** analysis. Native filesystem
  confinement and immutable retained source remain release blockers; see the
  [approval contract](audit/e2-approval-contract-2026-10-02.md).
- **Analysis decisions:** Analysis distinguishes inventory counts from unmeasured
  analysis outcomes and unknown completeness. Local ingest exclusions are a
  separate count-only observation. It also exposes
  deterministic snapshot comparison, and per-user finding judgments
  (`NEEDS_REVIEW`, `ACCEPTED`, `FALSE_POSITIVE`, `RESOLVED`). Hidden false
  positives remain recoverable; rule/evidence changes return them to review.
- **Reuse and editing:** current-snapshot summaries export as Markdown or JSON
  after secret redaction and without source bodies. IDE links are available
  only for local projects and validate the relative path; commit mismatch is
  reported before opening the configured IDE.
- **AI control:** preview reads bounded local context and existing matching summaries
  without generating summaries or embeddings. Normal ask may retrieve additional context.
  Excluded context IDs are filtered server-side; “local data only”
  prevents the frontend from sending an AI request. This is not a guarantee
  about provider policy when a request is actually sent.
- **Copyable prompt:** Context Preview can generate a masked, copyable prompt
  without an AI key or provider request. It is a handoff artifact, not a claim
  that an external model was called.
- **Reanalysis diff:** local refresh still requires explicit approval and produces a new immutable
  snapshot. Unchanged, authenticated encrypted blobs from the current committed snapshot can be
  retained without rewriting them. Bounded in-process parser caches reuse matching inputs; dependency,
  configuration, or uncertain resolution changes trigger conservative recomputation. A cold or evicted
  cache follows the full analysis path. This does not establish the performance release gate.
  Snapshot comparison shows changed features, flows, findings, nodes, relations, coverage,
  rename candidates, and regression warnings.
- **Desktop recovery:** Protocol3 runtimes offer encrypted backups from Settings. Restore loads
  reviewed typed data and verified source objects into fresh staging, preserves prior DB/source
  images, keeps AI OFF and clears credentials, sessions and folder grants. Runtime health is
  checked behind a write barrier before completion. The unsafe legacy dump/SQL fallback remains
  unavailable. Interrupted-transaction recovery and storage retention remain release blockers;
  missing identity or safety state never silently creates replacement keys. See the
  [current audit and limits](audit/backup-restore-integration-2026-10-03.md).
- **AI connection state:** OFF deletes the stored credential while preserving provider/model
  preferences. New users and OFF/reconnect states never use an environment key.
  Desktop key storage, budget activation and approval of each question are separate
  actions. An issued request can finish after OFF and stays counted while pending.
  Local analysis and copyable context previews remain available. The browser development
  path still does not provide strict token limits.

### Current analysis boundaries

- TypeScript/NestJS keeps one complete project manifest. Large packaged inputs use a sealed
  session (at most 50,000 files and 512 MiB of source), with bounded 1 MiB transfer chunks
  and result pages. The single-request path retains its 20,000-file / 10 MiB JSON limit.
  Limits are explicit failures, not independent partial-project analysis or silent truncation.
  These protocol ceilings are not a large-monorepo performance guarantee.
- A running cancelled job stays `CANCELLING` until its current step exits. Reanalysis
  and deletion remain blocked during that interval; cancellation does not undo a
  completed step. Flyway V21 keeps this state in the active-job uniqueness constraint.
- Git submodule entries are excluded and recorded as snapshot evidence; submodule
  contents are not fetched or analyzed automatically.
- Language recognition does not imply full semantic support. See the current
  [language support and planning handoff](planning-handoff-2026-10-02.md).
