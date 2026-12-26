**언어:** [English](status.md) | 한국어

# 프로젝트 상태와 검증 기록

[← README로 돌아가기](../README.ko.md)

예전에 README 첫 화면에 있던 후보·감사·검증 기록을 모은 문서입니다.
현재 후보는 아래에 연결된 최신 날짜 보고서를 기준으로 하며, 이전 기록은 당시 범위를 그대로 유지합니다.

## 현재 상태와 후보 기록

크로스플랫폼 빌드 준비(2026-10-22): macOS arm64, Windows x64, Linux x64
(Ubuntu 22.04+)의 네이티브 빌드 경로를 추가·정리했습니다.
[플랫폼별 패키징](desktop.ko.md#플랫폼별-데스크톱-패키징)을 참고하십시오.
개발 맥에서 Windows/Linux 빌드·설치는 실행하지 않았으며, 아래 정식 릴리스 판정은 유지합니다.
GitHub 호스트 Windows 네이티브 수용 검사(unsigned 개발 런타임)는 native 경계, 시작,
가져오기·분석, 암호화 재시작까지 통과했습니다. 이전에 여기에 적었던 소스 내보내기 실패
(`CHECKPOINT_EXPORT` / `BACKUP_SOURCE_SOURCE_FAILURE`)와 그 뒤의 복원 시간 초과는 #135와
#149에서 고쳤고, `692cf18`의 호스트 실행(2026-11-22)이 Windows와 macOS 모두 통과했습니다.
이후 2026-12-10에 의존성 업데이트 브랜치에서 돈 두 번은 Windows에서 5분 안에 실패했습니다.
보고서 보관 기간이 지나 원인은 알 수 없으므로, 새 실행이 통과해야 Windows를 검증된 것으로 봅니다.

2026-10-05 제품 개편: 레포 개요·분석 시점별 검색 표·선택 주변 관계·보관 소스 탐색을 구현했습니다. 학습 관리는 제거하고 기존 데이터는 보존했습니다. [현재 구현과 실제 앱 검증 범위](multilanguage-plan-2026-10-02/11-first-implementation.md)에 최초 native FAIL/후속 PASS, 계정 연결 관리, 검토된 V26→V27 백업 호환성을 구분했습니다. Developer ID 서명·공증·정식 배포는 아직 완료하지 않았습니다. 아래 날짜별 감사 기록은 과거 범위를 유지합니다.

최신 패키징 후보는 [성능 측정·자격 게이트와 Wz3Rs9](audit/perf-gate-2026-10-13.md)와 그 앞의
[출시 차단 항목 후속](audit/release-blockers-2026-10-12.md),
[설치·업데이트 라운드](audit/install-update-2026-10-11.md)를 따릅니다. device-origin 인증 갱신의 영속 claim/CAS와 GitHub 소비자의 자격증명 revision 검증을
구현했습니다. 합성 시험은 실계정 refresh·철회·SSO나 새 기기 설치를 인증하지 않습니다.
후보는 로컬 ad-hoc Validation 앱이며 공개 릴리스가 아닙니다. 아래 과거 앱 경로가 아니라
최신 보고서의 정확한 후보·격리 claim 및 증거를 사용하십시오.

[실제 앱 강제종료 복구 후속](audit/electron-owner-crash-2026-10-06.md)에서
변경하지 않은 j5EJLB의 복원 두 경계를 SIGKILL로 중단한 뒤 소스·메모·기록 보존,
복구와 추가 정상 재시작을 확인했습니다. 각6개 점검과 합성 회귀79개가 통과했습니다.
전체 중단·전원손실 시험과 기존 사용자 DB 적용 검증은 별도로 남아 있습니다.

최신 개발 후보는 **Wz3Rs9**(`9f2583c`, 2026-10-13)입니다. TypeScript 프로그램을 나누는 크기를
12MiB에서 8MiB로, 내장 PostgreSQL의 공유 버퍼를 32MB로 줄여 증분 분석 메모리를 낮췄습니다.
통합 회귀는 통과 6,652개, 실패 0개, 건너뜀 63개입니다. 패키지는 기능 36개, 강제종료 두 경계,
경합 8개, 대규모 증분 분석과 전체 재분석의 결과 비교를 통과했습니다. medium·large 증분 RSS는
4GiB·6GiB 상한 안이었지만, 시간은 모두 부하가 있는 상태에서 잰 진단값이고 large 둘째 회차는
RSS 표본이 불완전합니다. 이 후보로 정식 20회 측정은 **실행하지 않았습니다**. 서명·공증·새 기기·
독립 보안·사람 UX·법무 게이트도 막혀 있습니다. **정식 출시는 여전히 No-Go**입니다.
`9f2583c` 뒤의 커밋(Windows 수정, 의존성 업데이트 등)은 이 패키지에 들어 있지 않습니다.

이전 개발 후보 **LA8ZS9**(`19300fa`)는 출시 게이트 단위 10개(G-IMPORT·G-EVIDENCE·G-JOB·G-ACCURACY·
G-PERF·G-SEC·G-COST·G-RECOVERY·G-UX·G-NATIVE/G-UPDATE·7단계의 행 단위 검증표)를 병합했습니다. High 결함
4건(연결 URI 비밀번호 노출, 이전 작업 worker의 상태 덮어쓰기, 보관 소스 쓰기의 검사 시간 산입, Git filter
driver 실행)과 확정처럼 보이던 관계 문구·분석 진행 알림을 고쳤고, Electron/Chromium 라이선스와 제3자 고지를
앱에 포함했습니다. 전체 기능36개·강제종료 두 경계·20회 성능 게이트(p95 **8,734ms**, 유휴 RSS 최대
**1,513,568KiB**)를 통과했습니다. 분석기 격리·업데이터·흐름/영향 판정 등 High 항목이 남아 있어 완료된 게이트는 없습니다.

이전 후보 **1lvULq**(`9211e88`)는 xb6Kxe에 리뷰 후속 수정을 반영했고, 전체 기능36개·강제종료
두 경계·20회 성능 게이트(p95 **8,466ms**, 유휴 RSS 최대 **1,519,408KiB**)를 통과했습니다.

후보 **xb6Kxe**는 변경 없는 작업트리의 `ecf6344`에서 제작했습니다. 측정으로 확인한
시작 작업을 줄였습니다. 런타임 파일 내용 검증·TLS 발급 병렬화, 준비 확인 50ms 간격,
기록 수와 무관한 원장 키 검증, readiness 게이트 뒤의 JPA 지연 부트스트랩, 백엔드 기동과
보조 서비스 준비 대기 겹치기가 해당합니다. 유휴 메모리는 분석 엔진 지연 로드, 유휴
PostgreSQL 연결 2개, 백엔드 직렬 GC로 줄였습니다. 정상 PostgreSQL 시작의 약4%를 거부하던
원점 검사도 고쳤습니다. 전체 기능36개, 강제종료 복구 두 경계 각6개, 20회 성능 게이트를
통과했습니다. p95 **8,380ms**, 유휴 RSS 최대 **1,525,200KiB**로 10초/1.5GiB 기준 이내이고 매
회차 경계에서 AC를 관측했습니다. 이는 한 대의 Mac에서 초기화된 프로필의 warm 시작 결과이며,
cold cache·작업 규모·새 기기·정식 서명 설치 수용은 아닙니다. **정식 출시는 여전히 No-Go**입니다.

이전 개발 후보 **tZgvV7**는 `69c2ad8`에서 제작했습니다. 제어용 JAR를 분리하고,
Electron에서 파일 종류를 잘못 읽는 재진입 현상을 합성 시험으로 재현한 뒤 물리
런타임 검증에만 원본 Promise 조회를 적용했습니다. 전체 기능36개와 강제종료 복구
두 경계의 각6개 점검이 통과했습니다.20회 모두 시작·정상 종료했지만 p95 **12.544초**,
idle RSS 최대 **1,745,680KiB**로10초/1.5GiB 기준을 넘었습니다. 매 회차 경계에서
AC를 관측했고 소스·후보도 불변입니다. **정식 출시는 여전히 No-Go**이며,
이번 통과가 모든 과거 오류·실계정·전원손실·정식 서명 설치를 인증하지는 않습니다.

[시작 구간 계측 후속](audit/startup-phase-breakdown-2026-10-06.md)에서 PR99를
병합하고 같은 tZgvV7의 새 프로필에서 정상 시작 3회를 진단했습니다. 백엔드의
소스 준비·프로세스 생성·응답 대기·폴더 권한 복원을 나누는 계측 코드는 기존 회귀
194개를 통과했습니다. 당시 여유 공간 6.11GiB가 8GiB 기준에 미달해 새 후보를
제작하지 않았고, 이후 공간을 회수해 SE9wxZ와 xb6Kxe에 포함했습니다. 이전 후보의 실제 앱 결과를 새 계측의 검증이나 성능 개선으로
해석하지 않습니다.

이어 [원장 검증 비용 후속](audit/journal-replay-performance-2026-10-06.md)에서
합성 기록 1·65·257개를 실제 Java 잠금 도우미로 진단하고, 검사 수를 유지하며
POSIX 파일 상태 조회 세 개의 대기를 겹치도록 수정했습니다. `85f889e`의 영향 범위
회귀 41개와 새 동시성 검사 4개, 새 진단 도구 검사 15개가 통과했습니다. 기록
257개의 관측 시간은 949→784ms였지만 크기별 단일 순차 관측이며 전체 앱 성능
수용 결과가 아닙니다. 당시에는 패키지를 만들지 않았고, 이후 xb6Kxe에
포함해 전체 앱 결과를 기록했습니다.

[초기 Docker 통합 후속](audit/docker-integration-2026-10-06.md)에서 이전 실행환경
차단을 해소했습니다. 최신 후속은 기본 백엔드1,665개 통과/12개 명시적 제외,
실제 분석기·PostgreSQL12개, SSE19개, corpus23개를 검증했습니다. 프런트436개와
타입/lint, 분석기271개, desktop·검증기 선택212개도 통과했습니다. 시험 범위가
겹치므로 고유 시험 수로 합산하지 않으며, 실계정·독립 품질·정식 서명 배포의
수용조건은 별도입니다.

[React export 연결 후속](audit/react-route-binding-2026-10-06.md)에서 실제 선언에
근거한 default/alias 화면 연결과 미해결 처리, 같은 스냅샷 재분석의 오래된 연결
철회를 구현했습니다. 이전 후보 **j5EJLB**는 검증을 마친 패키지 entry 보호 수정,
작업 완료 알림 복구와 고정 코드 종료 진단을 포함하며 Java와 **TypeScript 분석기
코드를 함께 다시 빌드**했습니다. qUMAST/Imupzt의 증거는 과거 기록으로 보존합니다.
지원 범위 밖의 동적·helper·익명·star export를 추측해 연결하지 않습니다. 정확한
후보와 실제 앱 검증 결과는 최신 보고서를 따르며, 시험 수나 이전 후보의 통과를
정식 출시 승인으로 확대하지 않습니다.

과거 감사: [2026-10-02 출시 점검 보고서](release-audit-2026-10-02.md).
후속 구현과 검증은 [통합 결과](audit/execution-results-2026-10-02.md),
[현재 실행 상태](audit/execution-status-2026-10-02.md)와
[독립 리뷰 기록](audit/execution-review-2026-10-02.md)을 참조하십시오.
프로덕션 출시는 **No-Go**이며, 아래 과거 RC 기록은 현재 인수 검증을 대신하지 않습니다.
[현재 재시작·출시 감사](audit/restart-recovery-audit-2026-10-03.md)는 인증된 거래 복구,
보존 소스 재구성, 공간·보존 정책, 프로세스 소유권과 native/analyzer 수정을 기록합니다.
과거 복구 관찰과 증거의 한계를 구분하며, 위험한 PID 기반 guardian 시험은 계속 격리합니다.
최종 명령·시험 수·검증 범위·소스 SHA는
[검증 기록](audit/restart-recovery-validation-2026-10-03.json)에 있습니다. 호환하는 독립 실행 번들, 운영 OAuth,
일반 source 소비자 이행, OS 격리, 서명 설치와 대표 정확도 수용은 출시 차단점입니다.
[최신 합성 HTTP→DB→SSE 검증](audit/parser-http-db-sse-2026-10-03.md)은 14개 점검을 통과했고,
추가로 재현한 최상위 함수 호출 누락을 수정해 분석기 165개 테스트가 통과했습니다.
[Windows 준비](audit/windows-readiness-2026-10-03.md)에는 경로·환경 처리와 차단된 x64 NSIS 설정을
추가했습니다. Windows native 보관·runtime·설치 검증은 아직 미완료입니다.
이전 [백업·복원](audit/backup-restore-integration-2026-10-03.md)과
[비용 통합](audit/strict-ai-cost-integration-2026-10-03.md) 기록은 보존합니다.

## 과거 RC 기록

> **과거 RC 기록 / 내부 테스트.**
> Phase 1–5 기능이 구현되어 있으며, 현재 RC에는 로컬 폴더 가져오기,
> 확인 후 로컬 새로고침, 스냅샷 비교, finding 판정, coverage,
> Markdown/JSON 내보내기, IDE 딥 링크, AI 컨텍스트 미리보기/제외,
> 품질 회귀 게이트가 추가되었습니다. 이러한 RC 변경 사항은
> `rc/feature-freeze-20260824`에 스테이징되어 있으며, 여기서는 `main`에
> 릴리스된 것으로 설명하지 않습니다. 구현 및 검증 기록은
> [ADDITIONAL_FEATURES.md](../ADDITIONAL_FEATURES.md)를 참조하십시오.
>
> **릴리스는 여전히** 실제 브라우저 10단계 E2E와 대표 저장소에 대해 승인된
> 정확도/오탐 oracle 때문에 차단되어 있습니다. 사용자 데이터 백업/복원은
> 로컬 macOS runtime에 구현됐으나 안전한 대체 구현 전까지 차단합니다. 로드맵 P2 증분 재분석은 구현되지
> 않았습니다.

이 저장소는 현재 Spring Boot 백엔드와 선택적 analyzer sidecar를 갖춘
브라우저 기반 로컬 워크스페이스와 `desktop/`의 Electron 데스크톱 runtime을
제공합니다. 데스크톱 경로는 backend, analyzer, JRE, PostgreSQL, Redis
(Windows는 Garnet)를 staging하고 OS 보호 저장소에 runtime credential을 보관합니다.
서명/notarization된 프로덕션 배포나 자동 업데이트 채널은
아직 아닙니다.

## RC 검증 기록 (2026-08-24)

현재 스테이징된 RC 구현을 기준으로 기록했습니다.

- Backend: `310`개 테스트 통과, 실패/skip `0`; Docker/Testcontainers를 사용할
  수 있는 상태에서 `spotlessCheck`, compilation, assemble 통과.
- Frontend: lint, typecheck, build 및 `19`개 파일 / `57`개 테스트 통과.
- Analyzer: ts-analyzer `8`개 테스트와 tree-analyzer `7`개 테스트 통과,
  둘 다 typecheck와 build 통과.
- Quality gate: fixture 파일 `54`개, backend `23s`, 최대 RSS `127,616KB`로
  검토된 제한 `300s` / `2,097,152KB` 이내.
- Flyway: sentinel user, project, snapshot, note, task, AI setting, finding 데이터를
  보존하면서 신규 V1→V19와 V17→V18→V19 upgrade 통과.
- 로컬 파이프라인: 소형/중형/현재 저장소 사본에서 적격 파일 `14/14`, `130/130`,
  `646/646` 분석; 가장 큰 실행은 `45.972s`, 관측된 JVM process-tree 최대 RSS는
  `1,541,760KB`.
- 교차 프로젝트 service/library smoke: 확인된 로컬 가져오기, stale-preview
  conflict, 안전한 전체 새로고침, 스냅샷 비교, 정리를 다루는 integration test
  `1`개 통과.

이 수치는 브라우저 E2E, 분석 정확도, 승인된 오탐률, 백업/복원 또는 프로덕션
준비 완료를 주장하지 **않습니다**. RC 기록과 blocker는
[ADDITIONAL_FEATURES.md](../ADDITIONAL_FEATURES.md)를 참조하십시오.

## 지원되는 실행 및 릴리스 범위

| 환경 | 상태 |
|---|---|
| 로컬 브라우저 + Spring Boot backend | 지원되는 개발 경로 |
| Docker Compose PostgreSQL/Redis/sidecar | 지원되는 로컬 인프라 |
| macOS arm64 Electron runtime | 로컬 staging/package RC; unsigned/notarized acceptance 대기 |
| Windows 네이티브 설치 프로그램 | x64 staging·unsigned directory·서명 NSIS 빌드 경로 준비; 호스트 unsigned 런타임 수용 검사는 암호화 백업 소스 내보내기(`CHECKPOINT_EXPORT` / `BACKUP_SOURCE_SOURCE_FAILURE`)에서 실패; 새 기기 설치 프로그램 수용 검증 미완료 |
| Linux 네이티브 패키지 | Ubuntu 22.04+ x64 공급품·AppImage/DEB 빌드 경로 준비; native 빌드·설치 미실행 |
| 프로덕션 호스팅 배포 | 배포별로 다름; 릴리스 워크플로가 포함되지 않음 |

최신8단계 판정에 남은 내부 검증·운영 조건을 충족한 뒤 Developer ID 서명 →
notarization → staple/Gatekeeper 검증 → 새 기기 backup/restore/OAuth 수용 →
최종 공개 승인 순서로 진행합니다. 서명만으로 통합·정확도·성능·보안·사용자 검증의
미완료 조건이 해소되지는 않습니다. 이번 후보 검증에서 Developer ID/notary 자격은
사용하지 않았습니다.
