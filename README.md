**Languages:** English | [한국어](README.ko.md)

# Code Intelligence

**Understand an unfamiliar repository: where a feature lives, how it connects, and what to check before you change it.**

Code Intelligence analyzes a local folder or a GitHub repository, then gives you a
repository overview, searchable structured results, and the relationships and source
around any file or symbol you pick. Core exploration works without AI.

> [!IMPORTANT]
> **Pre-release.** This is a development project, not a public release. The production
> release verdict is **No-Go**: signed/notarized distribution, real-account OAuth,
> clean-machine installation and representative accuracy acceptance are still open.
> See [project status](docs/status.md) for the current candidate and validation records.

## Contents

- [What it does](#what-it-does)
- [Principles](#principles)
- [Quick start](#quick-start)
- [Desktop app](#desktop-app)
- [Development](#development)
- [How it is built](#how-it-is-built)
- [AI and privacy](#ai-and-privacy)
- [Platform status](#platform-status)
- [Documentation](#documentation)
- [Troubleshooting](#troubleshooting)

## What it does

| | |
|---|---|
| **Two ways in** | Analyze a local folder without logging in, or sign in with GitHub and import a repository. Imports are previewed and approved before anything runs. |
| **Repository overview** | See the main structure first, then narrow down by area (Backend / Frontend / Database / …) only when you need to. |
| **Search and trace** | Search structured results for a snapshot, then follow a file or symbol to nearby calls, dependencies and flows. |
| **Snapshot-backed source** | Every result links to the source retained for that analysis snapshot, so evidence does not drift when the code changes. |
| **Compare and review** | Compare snapshots, mark findings (`NEEDS_REVIEW`, `ACCEPTED`, `FALSE_POSITIVE`, `RESOLVED`), keep notes, and export summaries as Markdown or JSON. |
| **Optional AI** | Ask questions about approved, masked context. Each desktop request is reviewed and approved within daily and monthly token limits. The app does not limit money. |

Static relations are **evidence-backed candidates**, not proof of runtime behavior.
A missing relation does not prove that a change has no impact.

## Principles

1. **Deterministic first** — structure, relationships and history come from static
   analysis (AST parsers, JGit, config parsers). AI only interprets and explains; it never invents facts.
2. **Evidence-based** — every AI claim links to real source locations, commits or PRs,
   with a confidence level (`Confirmed / Likely / Possible / Unknown`).
3. **Area-neutral** — the whole repository is analyzed first; you choose which areas to explore.

## Quick start

The browser-based local workspace is the easiest way to try it.

**Requirements:** Docker with `docker compose` (running), Node.js 24, JDK 21 or newer (the build downloads its own Java 25 if you do not have one).

```bash
git clone https://github.com/minsdevs/code-intelligence.git
cd code-intelligence

cp .env.example .env
openssl rand -base64 32   # put this value in .env as TOKEN_ENC_KEY

./check-local   # checks env, Docker/Compose, Java, Node and local ports
./start-local   # starts PostgreSQL + Redis, backend and frontend
```

Open <http://localhost:5173>. Stop everything with `./stop-local`.

<details>
<summary>Start services manually or enable the language analyzers</summary>

`./start-local` is a development helper, not a production supervisor. It starts the
analyzer containers only when `TS_ANALYZER_BASE_URL` or `TREE_ANALYZER_BASE_URL` is set.
To run everything by hand, including both analyzers:

```bash
docker compose up -d

# Backend — http://127.0.0.1:8080 (health: /actuator/health)
(cd backend && ./gradlew bootRun)

# Frontend — http://localhost:5173
(cd frontend && npm ci && npm run dev)
```

To enable the sidecars, set:

```bash
TS_ANALYZER_BASE_URL=http://127.0.0.1:3040    # TypeScript / NestJS
TREE_ANALYZER_BASE_URL=http://127.0.0.1:3041  # Python / Go / Vue / Svelte (tree-sitter)
```

</details>

## Desktop app

An Electron desktop runtime lives in `desktop/`. It bundles the backend, analyzer, JRE,
PostgreSQL and Redis (Garnet on Windows), keeps credentials in OS-protected storage,
and exposes only an allowlisted renderer bridge. It is **not** a signed/notarized
distribution and has no public auto-update channel.

```bash
# macOS Apple Silicon — set CODE_INTELLIGENCE_BUILD_SEQUENCE first (see the desktop guide)
(cd desktop && npm ci && npm run stage && npm start)
```

Build on the target OS; cross-packaging is refused.

| Build host | Local directory build | Installer |
|---|---|---|
| macOS 13+ Apple Silicon | `npm --prefix desktop run pack:mac` | `dist:mac` (Developer ID signed DMG + ZIP) |
| Windows x64 | `npm --prefix desktop run pack:win` | `dist:win` (Authenticode signed NSIS) |
| Ubuntu 22.04 x64 | `npm --prefix desktop run pack:linux` | `dist:linux` (AppImage + DEB) |

Runtime provisioning, signing requirements, isolated validation, transport security,
data locations and GitHub sign-in setup are in the **[desktop guide](docs/desktop.md)**.

## Development

Run from the repository root:

```bash
# Backend: format check + tests (Testcontainers; Docker required) + build
(cd backend && ./gradlew spotlessCheck build)

# Frontend: lint, typecheck, tests, build
(cd frontend && npm ci && npm run lint && npm run typecheck && npm test -- --run && npm run build)

# ts-analyzer sidecar
(cd analyzers/ts-analyzer && npm ci && npm test && npm run typecheck && npm run build)

# tree-sitter sidecar
(cd analyzers/tree-analyzer && npm ci && npm test && npm run typecheck && npm run build)

# Docker-backed golden corpus + analyzer quality/performance thresholds
./quality-gate

# Desktop syntax and local macOS staging/package checks
(cd desktop && npm test && node --check src/main.cjs && node --check src/preload.cjs)
(cd desktop && npm run pack:mac)
```

CI runs the backend, frontend, TypeScript analyzer and tree-sitter analyzer gates on every
pull request; the backend job also runs `./quality-gate`, so its runner needs Docker.
Baseline changes are explicit reviewed edits to `quality-baseline.env`
(`QUALITY_BASELINE_UPDATE` is intentionally rejected).
See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## How it is built

```text
backend/            Spring Boot API, analysis pipeline, persistence
frontend/           React workspace UI
analyzers/
  ts-analyzer/      TypeScript / NestJS analyzer sidecar (ts-morph)
  tree-analyzer/    tree-sitter analyzer sidecar
desktop/            Electron runtime, staging and packaging
validation/         Validation runners and recorded evidence
docs/               Product plan, audits, release runbooks
```

| Part | Tech |
|---|---|
| Backend | Java 25, Spring Boot, Spring Security, JPA, Flyway, JGit, JavaParser |
| Data | PostgreSQL 16 + pgvector, Redis 7 |
| Frontend | React 19, TypeScript (strict), Vite, Tailwind CSS v4, TanStack Query, Zustand, React Flow |
| Analyzer sidecars | NestJS, ts-morph (TypeScript Compiler API), tree-sitter |
| Search | Full-text (FTS), `pg_trgm` and vector hybrid search |
| AI | Provider-abstracted (OpenAI / Gemini), pgvector embeddings, evidence-grounded assistant |
| Desktop | Electron, bundled JRE / PostgreSQL / Redis (Garnet on Windows) |

## AI and privacy

- **AI is optional.** Static analysis, graph exploration, history and search work without a provider.
- **Bring your own key.** Keys saved in Settings are encrypted per owner and never returned in plaintext.
  The key owner pays the provider; no hosted AI allowance is included.
- **You approve what is sent.** The desktop app uses daily/monthly token limits (default zero) and a
  one-time approval for each question's exact masked context.
- **Local by default.** Repository metadata and analysis stay in the local backend and database,
  which binds to loopback. Secrets are masked before AI context is built, but treat any provider
  request as sending source code externally.

Full details: [AI, privacy and analysis boundaries](docs/safety-and-ai.md) ·
[Security policy](SECURITY.md)

## Platform status

| Environment | Status |
|---|---|
| Local browser + Spring Boot backend | Supported development path |
| Docker Compose PostgreSQL / Redis / sidecars | Supported local infrastructure |
| macOS arm64 desktop | Host-local product, Keychain, backup/restore and restart verified; signed release pending |
| Windows x64 desktop | Build paths prepared; hosted acceptance fails at encrypted backup source export |
| Linux x64 desktop | Ubuntu 22.04+ build paths prepared; native build/install not executed |
| Production hosted deployment | Not provided |

The detailed table, candidate history and release sequence are in [project status](docs/status.md).

## Documentation

| Topic | Document |
|---|---|
| Current status, candidates and validation history | [docs/status.md](docs/status.md) |
| Desktop runtime, packaging and native validation | [docs/desktop.md](docs/desktop.md) |
| AI cost, privacy, import approval and analysis limits | [docs/safety-and-ai.md](docs/safety-and-ai.md) |
| Product requirements | [PRD](docs/multilanguage-plan-2026-10-02/01-prd.md) |
| Current implementation (stages A–G) | [11-first-implementation.md](docs/multilanguage-plan-2026-10-02/11-first-implementation.md) |
| Language support | [Planning handoff](docs/planning-handoff-2026-10-02.md) |
| Release runbooks | [docs/release/](docs/release/) |
| Audit reports | [docs/audit/](docs/audit/) |
| Original design (Korean) | [기획서.md](기획서.md) |

## Troubleshooting

- **Backend fails on `TOKEN_ENC_KEY`** — generate a key with `openssl rand -base64 32` and put it in `.env`.
- **Database or Redis connection errors** — run `docker compose up -d` and check `docker compose ps` before starting the backend.
- **TypeScript features are unavailable** — start `ts-analyzer` and set `TS_ANALYZER_BASE_URL=http://127.0.0.1:3040`.
  Python/Go/Vue/Svelte parsing also needs `tree-analyzer` and its base URL.
- **Desktop AI is disabled** — save a key in Settings, load the model list and pick a model, set the
  token limits (default zero) and activate them. Each request still needs its own approval; saving a key alone does not enable requests.
  Desktop never falls back to an environment key — check the availability reason shown in the app.
- **AI requests fail after enabling a key** — check the selected model, provider quota, outbound network policy
  and the provider's current API terms.

## Roadmap

| Phase | Scope |
|---|---|
| 0 — Foundation | Scaffold, DB schema, CI, 3-pane workspace shell |
| 1 — Repository Intelligence Core | GitHub OAuth, import & clone, project-area detection, Java AST analysis, code explorer, architecture view, history |
| 2 — Cross-domain Intelligence | TypeScript analyzer, FE↔BE↔DB↔Infra linking, flows, findings, impact analysis |
| 3 — AI | Context-aware assistant, why/alternative analysis, evidence-grounded answers |
| 4 — Analysis support | Notes, analysis tasks, manual verification checklists, unified search |
| 5 — Advanced | PR review, playground, what-if simulator |

This table describes implemented phase scope, not the release gate. Next up: mind maps,
broader language support, model subscription integrations and monetization.

## License

[MIT](LICENSE)
