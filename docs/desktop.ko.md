**언어:** [English](desktop.md) | 한국어

# 데스크톱 런타임, 패키징, 네이티브 검증

[← README로 돌아가기](../README.ko.md)

Electron 데스크톱 런타임의 staging, OS별 패키징, 저장 위치, GitHub 로그인 설정을 정리한 문서입니다.
여기의 어떤 경로도 서명된 공개 릴리스가 아닙니다.

## 로컬 macOS 데스크톱 런타임

브라우저 검증 후 로컬 macOS 데스크톱 runtime을 실행할 수 있습니다. 먼저 릴리스 소유자가
할당한 0 이상의 signed64 십진 문자열을 `CODE_INTELLIGENCE_BUILD_SEQUENCE`로 export해야 합니다.
없거나 잘못된 값이면 빌드·파일 교체 전에 중단합니다. 이 값만으로 서명된 antirollback을 증명하지 않습니다.

```bash
(cd desktop && npm ci && npm run stage && npm start)
```

macOS에서 `desktop/scripts/stage-runtime.mjs`는 arm64를 검증하고
frontend/analyzer/backend를 빌드하며, 로컬 PostgreSQL(pgvector 포함)과 Redis
binary를 요구합니다. `pack:mac`은 로컬 directory package를 생성합니다.
서명, notarization, 새 기기 설치 및 실제 OAuth는 여전히 release blocker입니다.
게시 전 Java 25·arm64·macOS 13.0 대상, 필수 실행 파일/확장 역할과 자체 포함된
라이브러리 참조를 검사합니다. 호환하는 의존성 산출물이 필요하며 현재 호스트의
Homebrew 빌드는 이 검사를 통과하지 못할 수 있습니다.
호스트의 `pgvector` bottle이 선택한 PostgreSQL major와 다르면, 해당
`pg_config`로 빌드한 extension root(`lib/postgresql` 및
`share/postgresql/extension` 포함)를 `PGVECTOR_ROOT`로 지정해야 합니다.
stage는 manifest 완성 뒤 이전 디렉터리를 보존하며 교체합니다. 중단된 트랜잭션은
잠금·복구 marker를 남깁니다. 합성 중단 시험이 서명된 업데이트 복구를 증명하지는 않습니다.

## 플랫폼별 데스크톱 패키징

해당 OS에서 빌드합니다. 다른 OS용 패키징은 staging을 바꾸기 전에 거부합니다.
Node.js 24를 설치하고 frontend, TypeScript analyzer, desktop에서 각각 `npm ci`를
실행하십시오. `CODE_INTELLIGENCE_BUILD_SEQUENCE`에는 릴리스 소유자가 배정한 값을 지정합니다.
모든 명령은 현재 소스를 빌드하고 runtime inventory를 검사하며, 자동 게시하지 않습니다.

| 빌드 환경 | 로컬 directory package | 배포 파일 |
|---|---|---|
| macOS 13+ Apple Silicon, JDK 25, 위의 PostgreSQL/pgvector·Redis 공급품 | `npm --prefix desktop run pack:mac` | `dist:mac`: Developer ID 서명·공증 DMG/ZIP |
| Windows x64, Visual Studio C++ x64 도구·Windows SDK·CMake | `npm --prefix desktop run pack:win` | `dist:win`: Authenticode 서명 NSIS |
| Ubuntu 22.04 x64, 아래 빌드 도구 | `npm --prefix desktop run pack:linux` | `dist:linux`: AppImage/DEB |

새 checkout에서는 `desktop/stage`를 먼저 만들고, 기존 폴더와 겹치지 않는 공급품
경로를 사용합니다. Windows PowerShell:

```powershell
./desktop/scripts/provision-windows-runtime.ps1 -Destination "$PWD/desktop/stage/windows-supply"
$env:CODE_INTELLIGENCE_WINDOWS_SUPPLY = "$PWD/desktop/stage/windows-supply"
# $env:CODE_INTELLIGENCE_BUILD_SEQUENCE에 배정된 값을 지정합니다.
npm --prefix desktop run pack:win
```

Linux Ubuntu 22.04 x64:

```sh
sudo apt-get install build-essential pkg-config libssl-dev zlib1g-dev patchelf binutils python3 bison flex
sudo apt-get install libx11-6 libxext6 libxi6 libxrender1 libxtst6 libfreetype6 libfontconfig1 libasound2 libsecret-1-0
node desktop/scripts/provision-linux-runtime.cjs "$PWD/desktop/stage/linux-supply"
export CODE_INTELLIGENCE_LINUX_SUPPLY="$PWD/desktop/stage/linux-supply"
# CODE_INTELLIGENCE_BUILD_SEQUENCE에 배정된 값을 export합니다.
npm --prefix desktop run pack:linux
```

공급품은 고정 SHA-256으로 확인하며 시스템 서비스를 설치하지 않습니다. Windows는
JDK/PostgreSQL/Garnet과 native helper·pgvector, Linux는 Java 25 및 TLS가 포함된
PostgreSQL/pgvector/Redis와 필요한 라이브러리·고지를 묶습니다. Windows의 .NET 의존성
복원에는 네트워크가 필요합니다. `pack:win`은 서명하지 않고, `dist:win`은 운영자가
설정한 Authenticode 서명이 필요합니다. 제거 시 기존 앱 데이터는 보존합니다.

Linux 런타임은 glibc 2.35 이상, 그래픽 세션, 잠금 해제된 Secret Service
(예: GNOME Keyring) 또는 KWallet이 필요합니다. 저장소가 없거나 잠겨 있거나
`basic_text`이면 시작을 거부합니다. AppImage는 배포판의 FUSE 호환 패키지가 필요할 수
있으며 Ubuntu에서는 DEB도 사용할 수 있습니다. Alpine/musl, Linux arm64, Intel Mac,
Windows ARM은 이번 패키징 대상에 포함하지 않습니다.

[Desktop packages](../.github/workflows/desktop-package.yml)는 수동 실행하는 GitHub Actions입니다.
세 OS에서 공급품 준비·directory package 생성 후 권한을 보존하는 압축 파일과 SHA-256을
보관합니다. 앱 실행·실계정 접근·릴리스 게시는 하지 않으며, 실제 제품 수용 검증과 별개입니다.
이번 작업에서는 이 원격 워크플로도 실행하지 않았습니다.

Windows/Linux 업데이트는 수동입니다. 기존 앱 내 서명 업데이트와 XPC 분석기 격리는
macOS 전용이며, 기본 `legacy-http` 모드를 유지하고 다른 OS의 `xpc-required` 요청은
거부합니다. Electron의 ASAR 무결성 보호도 [macOS/Windows 지원 범위](https://www.electronjs.org/docs/latest/tutorial/asar-integrity)이므로
Linux에 동일한 코드 보호가 있다고 주장하지 않습니다. 정식 배포 전에는 의존성 보안·라이선스,
플랫폼 서명, 새 기기 설치·실행 검토가 남습니다.

macOS Electron의 기본 app-data 위치는
`~/Library/Application Support/code-intelligence-desktop`입니다
(`desktop` 패키지 이름은 `code-intelligence-desktop`). 현재
`desktop/src/main.cjs` 기준으로 bundled PostgreSQL DB는 `postgres/`, Redis
상태는 `redis/`, backend data와 repositories는 `data/`, 복원 전 recovery
checkpoint는 `recovery/<transaction-UUID>/` 아래에 저장됩니다. Runtime child log는
Electron의 `app.getPath('logs')`를 사용하므로 macOS에서는 app-data 밖의
`~/Library/Logs/code-intelligence-desktop/runtime`에 기록됩니다.
안전 상태는 일반 복원 대상 밖의 `safety/`와 별도 enrollment marker에 둡니다.
암호화 복구 기록은 `backup-maintenance/`에 둡니다. 새로 staging한 protocol3 runtime은
암호화 백업·복원 버튼을 연결하며 이전 bundle은 계속 차단합니다. 아직 내부 검증 범위입니다.
과거 format1/2·다른 설치의 archive는 거부하고, 미완료 거래는 정상 시작을 막습니다.
검증 가능한 PREPARED v2 거래는 다음 시작의 복구 확인에서 같은 거래로 재개합니다.
식별자·내용을 증명할 수 없는 기록이나 임시 파일은 보존하고 정상 시작을 계속 막습니다.

로컬 unsigned directory package를 만들고 직접 실행하는 경로는 다음과
같습니다.

```bash
(cd desktop && npm run pack:mac)
open "desktop/dist/mac-arm64/Code Intelligence.app"
```

이는 `electron-builder --mac dir` 로컬 package를 생성합니다. 이 package는
macOS acceptance를 위해 직접 실행했지만 `/Applications`로 복사하지 않았고,
release·publish·deploy도 수행하지 않았습니다.

## GitHub 로그인, AI, 분석기 설정

AI는 선택 사항입니다. Native GitHub OAuth에는 공개 Client ID와 등록된 앱의 device flow
활성화가 필요합니다. Client ID는 GitHub 사용자 아이디와 다릅니다. 배포용 앱은
electron-builder의 `extraMetadata.githubNativeClientId`에 공개 ID를 넣어 Finder에서 실행해도
로그인 설정을 읽게 합니다. 개발 실행에서는 `GITHUB_NATIVE_CLIENT_ID`로 덮어쓸 수 있습니다.
누락되거나 형식이 잘못되면 GitHub 로그인만 비활성화하며 로컬 분석은 유지합니다.
빌드 metadata에는 secret을 넣지 않습니다. 앱은 일회용 코드를 표시하고 사용자가
선택할 때 GitHub 인증 페이지를 엽니다. 대기 간격·거절·만료·취소를 처리하며 client secret이나
로컬 HTTP OAuth callback 서버를 사용하지 않습니다. 설정에서 연결·계정 전환·연결 해제를
제공하고, 연결 해제는 로컬 분석 기록을 삭제하지 않습니다. PAT login은 보조 경로입니다.
운영 GitHub App의 선택 저장소·읽기 권한과 실제 계정 인증은 별도 검증 대상입니다.
device-origin access/refresh 쌍은 소유자에 결합하여 암호화하며, 갱신 요청 전에 token 없는
영속 claim을 저장합니다. 같은 revision·연결 세대·GitHub identity가 확인된 결과만 게시하고,
갱신 도중 결과가 불명확해지면 refresh material을 재전송하지 않고 재로그인을 요구합니다.
이 구현과 격리 검증을 실제 GitHub refresh·권한 철회·SSO 통과로 확대하지 않습니다.
현재 device-flow 테스트를 운영 OAuth 완료로 해석하지 않습니다. 백엔드에는 항상
`TOKEN_ENC_KEY`가 필요합니다. sidecar를
활성화하려면 `TS_ANALYZER_BASE_URL=http://127.0.0.1:3040`과
`TREE_ANALYZER_BASE_URL=http://127.0.0.1:3041`을 설정하십시오.
