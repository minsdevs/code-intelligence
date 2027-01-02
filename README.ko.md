**언어:** [English](README.md) | 한국어

# Code Intelligence

**처음 보는 레포에서 기능이 어디 있는지, 무엇과 연결되는지, 고치기 전에 무엇을 확인해야 하는지 찾아 줍니다.**

로컬 폴더나 GitHub 레포를 분석한 뒤 레포 개요, 검색 가능한 구조화 결과, 그리고
선택한 파일·심볼 주변의 관계와 근거 소스를 보여 주는 워크스페이스입니다.
핵심 탐색은 AI 없이 동작합니다.

> [!IMPORTANT]
> **출시 전 개발 단계입니다.** 공개 릴리스가 아니며 정식 출시 판정은 **No-Go**입니다.
> 서명·공증 배포, 실계정 OAuth, 새 기기 설치, 대표 레포 정확도 검증이 남아 있습니다.
> 현재 후보와 검증 기록은 [프로젝트 상태](docs/status.ko.md)에서 확인할 수 있습니다.

## 목차

- [주요 기능](#주요-기능)
- [원칙](#원칙)
- [빠르게 시작하기](#빠르게-시작하기)
- [데스크톱 앱](#데스크톱-앱)
- [개발](#개발)
- [구성](#구성)
- [AI와 개인정보](#ai와-개인정보)
- [플랫폼별 상태](#플랫폼별-상태)
- [문서](#문서)
- [문제 해결](#문제-해결)

## 주요 기능

| | |
|---|---|
| **두 가지 시작 방법** | 로그인 없이 로컬 폴더를 분석하거나, GitHub로 로그인해 레포를 가져옵니다. 가져오기 전에 미리보기와 승인을 거칩니다. |
| **레포 개요** | 전체 구성을 먼저 보고, 필요할 때만 영역(Backend / Frontend / Database / …)으로 좁힙니다. |
| **검색과 추적** | 분석 시점별 결과를 검색하고, 파일·심볼에서 주변 호출·의존·흐름으로 이동합니다. |
| **스냅샷 기준 소스** | 모든 결과는 그 분석 시점에 보관한 소스로 연결되어, 코드가 바뀌어도 근거가 어긋나지 않습니다. |
| **비교와 검토** | 스냅샷을 비교하고 finding을 판정(`NEEDS_REVIEW`, `ACCEPTED`, `FALSE_POSITIVE`, `RESOLVED`)하며, 메모를 남기고 요약을 Markdown·JSON으로 내보냅니다. |
| **선택형 AI** | 승인하고 마스킹한 문맥에 대해서만 질문합니다. 데스크톱에서는 질문마다 하루·월 토큰 한도 안에서 검토·승인합니다. 금액은 제한하지 않습니다. |

정적 관계는 **근거가 있는 후보**이며 실행 동작의 증명이 아닙니다.
관계가 보이지 않는다고 변경 영향이 없다는 뜻은 아닙니다.

## 원칙

1. **결정론 우선** — 구조, 관계, 이력은 정적 분석(AST 파서, JGit, 설정 파서)으로 추출합니다.
   AI는 해석하고 설명할 뿐 사실을 만들어내지 않습니다.
2. **근거 기반** — 모든 AI 주장은 실제 소스 위치, 커밋, PR로 연결되며
   신뢰도(`Confirmed / Likely / Possible / Unknown`)를 함께 표시합니다.
3. **영역 중립** — 레포 전체를 먼저 분석한 다음 탐색할 영역을 고릅니다.

## 빠르게 시작하기

브라우저 기반 로컬 워크스페이스로 가장 쉽게 써 볼 수 있습니다.

**필요한 것:** 실행 중인 Docker(`docker compose` 포함), Node.js 24, JDK 21 이상(Java 25가 없으면 빌드가 직접 내려받습니다).

```bash
git clone https://github.com/minsdevs/code-intelligence.git
cd code-intelligence

cp .env.example .env
openssl rand -base64 32   # 이 값을 .env의 TOKEN_ENC_KEY에 넣습니다

./check-local   # 환경 변수, Docker/Compose, Java, Node, 로컬 포트 확인
./start-local   # PostgreSQL + Redis, 백엔드, 프런트엔드 시작
```

<http://localhost:5173>을 엽니다. 끝낼 때는 `./stop-local`을 실행합니다.

<details>
<summary>직접 실행하거나 언어 분석기를 켜려면</summary>

`./start-local`은 개발 도우미이며 프로덕션 supervisor가 아닙니다.
`TS_ANALYZER_BASE_URL` 또는 `TREE_ANALYZER_BASE_URL`이 설정된 경우에만 분석기 컨테이너를
시작합니다. 두 분석기를 포함해 직접 실행하려면:

```bash
docker compose up -d

# Backend — http://127.0.0.1:8080 (health: /actuator/health)
(cd backend && ./gradlew bootRun)

# Frontend — http://localhost:5173
(cd frontend && npm ci && npm run dev)
```

분석기를 켜려면 다음을 설정합니다.

```bash
TS_ANALYZER_BASE_URL=http://127.0.0.1:3040    # TypeScript / NestJS
TREE_ANALYZER_BASE_URL=http://127.0.0.1:3041  # Python / Go / Vue / Svelte (tree-sitter)
```

</details>

## 데스크톱 앱

`desktop/`에 Electron 데스크톱 런타임이 있습니다. 백엔드, 분석기, JRE, PostgreSQL,
Redis(Windows는 Garnet)를 함께 묶고, 자격증명은 OS 보호 저장소에 보관합니다.
서명·공증된 배포판이나 공개 자동 업데이트 채널은 **아직 없습니다**.

```bash
# macOS Apple Silicon — 먼저 CODE_INTELLIGENCE_BUILD_SEQUENCE를 지정합니다(데스크톱 안내 참고)
(cd desktop && npm ci && npm run stage && npm start)
```

빌드는 대상 OS에서 합니다. 다른 OS용 패키징은 거부합니다.

| 빌드 환경 | 로컬 directory 빌드 | 설치 파일 |
|---|---|---|
| macOS 13+ Apple Silicon | `npm --prefix desktop run pack:mac` | `dist:mac`(Developer ID 서명 DMG + ZIP) |
| Windows x64 | `npm --prefix desktop run pack:win` | `dist:win`(Authenticode 서명 NSIS) |
| Ubuntu 22.04 x64 | `npm --prefix desktop run pack:linux` | `dist:linux`(AppImage + DEB) |

런타임 공급품 준비, 서명 조건, 저장 위치, GitHub 로그인 설정은
**[데스크톱 안내](docs/desktop.ko.md)**에 있습니다. 격리 검증·전송 보안 같은 더 자세한
내용은 [영문 데스크톱 안내](docs/desktop.md)를 참고하십시오.

## 개발

저장소 루트에서 실행합니다.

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

# Desktop syntax 및 local macOS staging/package 검사
(cd desktop && npm test && node --check src/main.cjs && node --check src/preload.cjs)
(cd desktop && npm run pack:mac)
```

CI는 모든 pull request에서 backend, frontend, TypeScript 분석기, tree-sitter 분석기 게이트를
실행합니다. 백엔드 작업은 `./quality-gate`도 실행하므로 runner에 Docker가 필요합니다.
baseline 변경은 `quality-baseline.env`를 검토 후 직접 수정하는 방식이며,
`QUALITY_BASELINE_UPDATE`는 의도적으로 거부합니다.
pull request 전에 [CONTRIBUTING.ko.md](CONTRIBUTING.ko.md)를 확인하십시오.

## 구성

```text
backend/            Spring Boot API, 분석 파이프라인, 저장
frontend/           React 워크스페이스 UI
analyzers/
  ts-analyzer/      TypeScript / NestJS 분석기 sidecar (ts-morph)
  tree-analyzer/    tree-sitter 분석기 sidecar
desktop/            Electron 런타임, staging, 패키징
validation/         검증 실행기와 기록된 증거
docs/               제품 기획, 감사, 릴리스 런북
```

| 부분 | 기술 |
|---|---|
| Backend | Java 25, Spring Boot, Spring Security, JPA, Flyway, JGit, JavaParser |
| Data | PostgreSQL 16 + pgvector, Redis 7 |
| Frontend | React 19, TypeScript (strict), Vite, Tailwind CSS v4, TanStack Query, Zustand, React Flow |
| 분석기 sidecar | NestJS, ts-morph (TypeScript Compiler API), tree-sitter |
| 검색 | 전문 검색(FTS), `pg_trgm`, 벡터 하이브리드 검색 |
| AI | Provider 추상화(OpenAI / Gemini), pgvector embeddings, 근거 기반 어시스턴트 |
| Desktop | Electron, 내장 JRE / PostgreSQL / Redis(Windows는 Garnet) |

## AI와 개인정보

- **AI는 선택 사항입니다.** 정적 분석, 그래프 탐색, 이력, 검색은 provider 없이 동작합니다.
- **본인 키를 사용합니다.** Settings에 저장한 키는 소유자별로 암호화하며 평문으로 돌려주지 않습니다.
  비용은 키 소유자가 provider에 내며, 무료 AI 사용량은 없습니다.
- **보낼 내용을 직접 승인합니다.** 데스크톱 앱은 일·월 토큰 한도(기본값 0)를 두고,
  질문마다 마스킹된 문맥을 확인한 뒤 일회용으로 승인합니다.
- **기본은 로컬입니다.** 레포 메타데이터와 분석 결과는 loopback에 바인딩된 로컬 백엔드와
  DB에 남습니다. AI 문맥을 만들기 전에 secret을 마스킹하지만, provider 요청은 소스 코드를
  외부로 보내는 것으로 간주하십시오.

자세한 내용: [AI, 개인정보, 분석 경계](docs/safety-and-ai.ko.md) ·
[보안 정책](SECURITY.ko.md)

## 플랫폼별 상태

| 환경 | 상태 |
|---|---|
| 로컬 브라우저 + Spring Boot 백엔드 | 지원하는 개발 경로 |
| Docker Compose PostgreSQL / Redis / sidecar | 지원하는 로컬 인프라 |
| macOS arm64 데스크톱 | 로컬 실제 앱·Keychain·백업/복원·재시작 검증, 서명 릴리스 검증 대기 |
| Windows x64 데스크톱 | 빌드 경로 준비, 호스트 수용 검사가 암호화 백업 소스 내보내기에서 실패 |
| Linux x64 데스크톱 | Ubuntu 22.04+ 빌드 경로 준비, 네이티브 빌드·설치 미실행 |
| 프로덕션 호스팅 배포 | 제공하지 않음 |

자세한 표와 후보 기록, 출시 순서는 [프로젝트 상태](docs/status.ko.md)에 있습니다.

## 문서

| 주제 | 문서 |
|---|---|
| 현재 상태, 후보, 검증 기록 | [docs/status.ko.md](docs/status.ko.md) |
| 데스크톱 런타임, 패키징 | [docs/desktop.ko.md](docs/desktop.ko.md) |
| AI 비용, 개인정보, 가져오기 승인, 분석 한계 | [docs/safety-and-ai.ko.md](docs/safety-and-ai.ko.md) |
| 제품 요구사항 | [PRD](docs/multilanguage-plan-2026-10-02/01-prd.md) |
| 현재 구현(A–G 단계) | [11-first-implementation.md](docs/multilanguage-plan-2026-10-02/11-first-implementation.md) |
| 언어 지원 | [기획 인수 문서](docs/planning-handoff-2026-10-02.md) |
| 릴리스 런북 | [docs/release/](docs/release/) |
| 감사 보고서 | [docs/audit/](docs/audit/) |
| 최초 설계 | [기획서.md](기획서.md) |

## 문제 해결

- **`TOKEN_ENC_KEY` 때문에 백엔드가 시작되지 않음** — `openssl rand -base64 32`로 키를 만들어 `.env`에 넣으십시오.
- **DB 또는 Redis 연결 오류** — 백엔드를 시작하기 전에 `docker compose up -d`를 실행하고 `docker compose ps`를 확인하십시오.
- **TypeScript 기능을 쓸 수 없음** — `ts-analyzer`를 시작하고 `TS_ANALYZER_BASE_URL=http://127.0.0.1:3040`을 설정하십시오.
  Python/Go/Vue/Svelte 분석에는 `tree-analyzer`와 해당 base URL도 필요합니다.
- **데스크톱 AI가 꺼져 있음** — Settings에서 키를 저장하고 모델 목록을 불러와 고른 뒤, 토큰 한도(기본값 0)를
  정하고 활성화하십시오. 요청마다 별도 승인이 필요하며, 키 저장만으로 요청이 켜지지는 않습니다.
  데스크톱은 환경 변수 키로 대신 전환하지 않으니, 앱에 표시된 사유를 확인하십시오.
- **키를 켠 뒤 AI 요청이 실패함** — 선택한 모델, provider quota, 외부 네트워크 정책,
  provider의 현재 API 약관을 확인하십시오.

## 로드맵

| Phase | 범위 |
|---|---|
| 0 — Foundation | Scaffold, DB schema, CI, 3-pane workspace shell |
| 1 — Repository Intelligence Core | GitHub OAuth, import & clone, project-area detection, Java AST analysis, code explorer, architecture view, history |
| 2 — Cross-domain Intelligence | TypeScript analyzer, FE↔BE↔DB↔Infra linking, flows, findings, impact analysis |
| 3 — AI | Context-aware assistant, why/alternative analysis, evidence-grounded answers |
| 4 — Analysis support | Notes, analysis tasks, manual verification checklists, unified search |
| 5 — Advanced | PR review, playground, what-if simulator |

이 표는 구현된 phase 범위이며 출시 게이트를 뜻하지 않습니다. 다음 후보는 마인드맵,
지원 언어 확대, 모델 구독 연동, 수익화입니다.

## 라이선스

[MIT](LICENSE)
