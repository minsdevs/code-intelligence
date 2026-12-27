**Languages:** English | [한국어](desktop.ko.md)

# Desktop runtime, packaging and native validation

[← Back to README](../README.md)

Detailed notes for the Electron desktop runtime: staging, native packages per OS, isolated validation,
transport security, storage locations and GitHub sign-in configuration.
None of these paths is a signed public release.

## Local macOS desktop runtime

For the local macOS desktop runtime, use a staged bundle after the browser
checks pass. The release owner must first export `CODE_INTELLIGENCE_BUILD_SEQUENCE` as an
assigned nonnegative signed64 decimal string. Staging refuses a missing or invalid value
before building or replacing files; the value alone is not signed antirollback proof.

```bash
(cd desktop && npm ci && npm run stage && npm start)
```

On macOS, `desktop/scripts/stage-runtime.mjs` verifies arm64, builds the
frontend/analyzer/backend, and requires local PostgreSQL with pgvector and
Redis binaries. `pack:mac` creates a local directory package; signing,
notarization, fresh-machine install, and real OAuth remain release blockers.
Staging checks Java 25, arm64, macOS 13.0 deployment targets, required executable/extension
roles and self-contained library references before publication. Compatible dependency artifacts
are required; existing host Homebrew builds may fail these checks.
When the host `pgvector` bottle targets a different PostgreSQL major, set
`PGVECTOR_ROOT` to a matching build root containing `lib/postgresql` and
`share/postgresql/extension` before staging; the previous stage is replaced after the new manifest is
complete. The previous stage is retained; an interrupted transaction leaves a lock/recovery
marker for inspection. Synthetic crash-path tests do not certify signed update recovery.

## Native desktop packaging

Build on the target OS; cross-packaging is refused before staging changes files.
Install Node.js 24 and the locked frontend, TypeScript analyzer and desktop dependencies:

```sh
npm --prefix frontend ci
npm --prefix analyzers/ts-analyzer ci
npm --prefix desktop ci
```

Set `CODE_INTELLIGENCE_BUILD_SEQUENCE` to the release owner's assigned sequence first.
All commands below build current source, stage a verified runtime inventory and use
`--publish never`. `pack:*` creates a local directory build; `dist:*` creates installers.

| Native build host | Directory build | Distribution artifacts |
|---|---|---|
| macOS 13+ Apple Silicon, JDK 25, compatible PostgreSQL/pgvector and Redis as above | `npm --prefix desktop run pack:mac` | `dist:mac`: Developer ID signed/notarized DMG + ZIP |
| Windows x64, Visual Studio C++ x64 tools/Windows SDK, CMake | `npm --prefix desktop run pack:win` | `dist:win`: Authenticode signed NSIS installer |
| Ubuntu 22.04 x64, tools listed below | `npm --prefix desktop run pack:linux` | `dist:linux`: AppImage + DEB |

Windows PowerShell, using a fresh absolute supply destination:

```powershell
./desktop/scripts/provision-windows-runtime.ps1 -Destination "$PWD/desktop/stage/windows-supply"
$env:CODE_INTELLIGENCE_WINDOWS_SUPPLY = "$PWD/desktop/stage/windows-supply"
# Set $env:CODE_INTELLIGENCE_BUILD_SEQUENCE to the assigned sequence.
npm --prefix desktop run pack:win
```

The destination's parent must exist; create `desktop/stage` if this is a fresh checkout.
The provisioner downloads checksum-pinned JDK/PostgreSQL/Garnet sources and binaries,
builds the native helper and pgvector, and installs no services. It also requires network
access for the pinned .NET dependency restore. `pack:win` does not sign; `dist:win`
requires the operator's Authenticode configuration. Existing app data is preserved on uninstall.

Linux, on Ubuntu 22.04 x64:

```sh
sudo apt-get install build-essential pkg-config libssl-dev zlib1g-dev patchelf binutils python3 bison flex
sudo apt-get install libx11-6 libxext6 libxi6 libxrender1 libxtst6 libfreetype6 libfontconfig1 libasound2 libsecret-1-0
node desktop/scripts/provision-linux-runtime.cjs "$PWD/desktop/stage/linux-supply"
export CODE_INTELLIGENCE_LINUX_SUPPLY="$PWD/desktop/stage/linux-supply"
# Export CODE_INTELLIGENCE_BUILD_SEQUENCE with the assigned sequence.
npm --prefix desktop run pack:linux
# Use npm --prefix desktop run dist:linux for AppImage and DEB artifacts.
```

The Linux provisioner builds checksum-pinned PostgreSQL/pgvector/Redis with TLS and
bundles Java 25, required libraries and notices. It checks x64 ELF files, library closure
and a glibc 2.35 baseline; Alpine/musl, Linux arm64, Intel Mac and Windows ARM are not
package targets. Runtime requires a graphical session and an unlocked Secret Service
(for example GNOME Keyring) or KWallet. Missing, locked or `basic_text` storage stops
startup; no plaintext key fallback is allowed. AppImage may require the distribution's
FUSE compatibility package; DEB is the alternative on Ubuntu.

[Desktop packages](../.github/workflows/desktop-package.yml) is a manual GitHub Actions
workflow for all three native hosts. It provisions runtimes, builds directory packages
and uploads permission-preserving archives with SHA-256 checksums. It does not launch
the application, access user accounts, publish a release or provide native acceptance evidence.
The existing native acceptance workflow remains a separate step.

Windows/Linux use manual updates; the current in-app signed updater and XPC analyzer
isolation remain macOS-specific. Default `legacy-http` analyzer mode is retained;
requesting `xpc-required` on other platforms is rejected. Electron's embedded ASAR
integrity protection is [supported on macOS and Windows](https://www.electronjs.org/docs/latest/tutorial/asar-integrity),
so Linux must not be described as having equivalent code integrity. Before public release,
review current dependency security/licences, platform signing and fresh-machine behavior.

For isolated desktop validation, prepare a **new** private parent directory and a
separate runtime directory, then run this preparation-only command with canonical
absolute paths (on macOS, resolve `/tmp` and `/var` aliases first):

```bash
node desktop/scripts/prepare-isolated-run.cjs \
  --isolated-run-parent "$ISOLATED_PARENT" \
  --isolated-runtime-root "$ISOLATED_RUNTIME"
```

The parent must be owned by the current user with mode `0700`; the runtime directory
must be owned by that user and must not be group/world-writable. Preparation creates
fresh private userData, sessionData, logs, temporary, crash, home and output paths.
It rejects symlinks, claimed run reuse and overlap with this checkout's stage/dist
and the conventional app-data location. It does not inspect runtime contents,
build a bundle, change staging outputs, start services or access credentials.
Success reports `PREPARED`, `launchAllowed: true` and the path of the newly created
claim. A later launch uses `--isolated-run-claim <claimFile>`; opening that exact
claim validates its identity and roots, and permits restart of that isolated run.
Preparation itself does not launch Electron, prove native credentials work, or
certify runtime integrity. It never adopts or deletes another claim.

Electron opens the claim before its single-instance lock, then validates the
runtime, credentials and owned authenticated service connections during startup.
Actual helper ownership and TLS/capability checks are required; free ports and
health responses alone are not authority. The synthetic automation runners use
mock Keychain and fresh claims explicitly; their results do not certify the real
macOS credential store. These filesystem checks are not an OS sandbox against
hostile concurrent same-user renames. This POSIX preparation path refuses Windows;
the separate Windows storage and release gates remain independent.

Independent code builds use a clean committed source snapshot and their own writable
work copy, dependency copies, HOME, temporary directories and caches:

```bash
node desktop/scripts/build-isolated.cjs \
  --source-root "$SOURCE_CHECKOUT" --build-parent "$ISOLATED_BUILD_PARENT"
# Include the backend using explicitly selected existing JDK 25 and Gradle inputs:
node desktop/scripts/build-isolated.cjs \
  --source-root "$SOURCE_CHECKOUT" --build-parent "$ISOLATED_BUILD_PARENT" \
  --java-home "$JDK25_HOME" --gradle-distribution "$GRADLE_DISTRIBUTION" \
  --gradle-modules-cache "$GRADLE_MODULES_CACHE"
```

The parent must be an existing canonical private `0700` directory outside the source
checkout and app-data roots. Every invocation creates a new claimed run; failed runs
are retained. Only allowlisted files from a clean tracked Git HEAD enter the source
snapshot; local `.env`, npm configuration, untracked files and prior build outputs
are excluded. Installed node dependencies are copied with bounded reads, internal
relative links only, and byte checks; they are never linked back to the original.
This reuses local dependencies without proving their lockfile provenance or supply-chain
integrity. Build commands receive a fixed tool PATH and explicit private environment.

The default command compiles frontend/analyzer code and creates a **desktop source
ASAR**, with byte-verified readback. The three optional backend inputs are required
together: an existing JDK 25, the distribution matching the committed Gradle wrapper,
and its `modules-2` cache directory. Gradle uses private copies, excludes lock files
and user initialization/configuration, and runs offline without automatic toolchain
downloads. JAR frontend assets and migrations are verified in a separate Node process.
The commands retain JSON results and logs under the new run's output directory. They
do not stage a native runtime, produce an installable application, start services,
access OS credential storage, sign, notarize or publish. Offline dependency resolution
and path checks are not an OS network/process sandbox. Native packaging and desktop
acceptance remain required before release; Windows execution is unverified.

The analyzer also supports an explicitly configured authenticated HTTPS connection.
On the analyzer, set all of `TS_ANALYZER_TLS_CERT_FILE`, `TS_ANALYZER_TLS_KEY_FILE`
and `TS_ANALYZER_AUTH_TOKEN`. The certificate/key must be canonical absolute paths
to owned regular files; the private key must have no group/other permissions. Bind
`TS_ANALYZER_HOST` to `127.0.0.1` or `::1`. On the backend, set
`TS_ANALYZER_BASE_URL` to that HTTPS loopback origin with its explicit port,
`TS_ANALYZER_TLS_CERT_SHA256` to the SHA-256 fingerprint of the DER leaf certificate,
and the same `TS_ANALYZER_AUTH_TOKEN` (64 hexadecimal characters).

The backend checks the exact certificate, validity and IP subject alternative name
before sending the caller token or source; it does not use a proxy, follow redirects
or fall back to HTTP. The analyzer authenticates before parsing request JSON.
Incomplete TLS configuration is rejected, including HTTPS without a pin. Development
HTTP remains available for the browser development profile when no TLS settings are
supplied. Electron startup now generates separate launch-scoped loopback certificates
for PostgreSQL, Redis, the analyzer and the backend in an owned private directory;
it never changes the system trust store. PostgreSQL requires SCRAM over verify-full TLS,
Redis requires a launch password over TLS, and analyzer/backend requests require the
current capability after peer authentication. Backend health and static resources are
not authentication exceptions. Session and CSRF cookies are Secure in the desktop profile.
Certificates are regenerated on each full application launch and are valid for one year;
they are removed only after owned children stop. They are never long-term OS trust anchors.

Native GitHub authentication uses device flow and has no HTTP loopback callback
server. Browser-profile OAuth remains a separate web redirect path. Do not reuse
browser callback instructions or OAuth client secrets in the native bundle.

Windows runtime IO is restricted to retained fixed-NTFS roots. `WI1` identities bind the
volume and file ID; `WS1` states also include size, actual allocation size, last-write and
change timestamps. Writes use bounded chunks, full-state preconditions, file flush and
readback. Protected SID/DACL checks reject reparse points and hardlinks. Directory
rename/unlink is not claimed power-loss durable.
Retained directory and ancestor pins request list access so share-delete exclusion applies;
canonical DOS paths use internal extended-length paths without accepting device paths on
the wire. A write commit finalizes actual NTFS allocation and timestamps through the same retained
writer before acknowledging its state; closing cannot change that token. No-op append
preserves the previous state, and empty/shorter inactive-slot writes truncate the old suffix.
Safety state and folder grants use authenticated retained storage; missing/torn slots or
enrollment markers require recovery.
The native boundary suite exercises real Java25 Unicode socket paths through UTF-8 bootstrap,
full-size source frames, FIN/EOF and capability/epoch refusal. Guardian-death acceptance waits
on pre-retained query/synchronization process handles, not PID-existence polling. Passing these
boundaries alone does not attest Electron credential-store restart or full product acceptance.
The standalone Electron credential probe uses normal `app.quit()` shutdown: an immediate
`app.exit()` from Electron44's ready callback can bypass the Local State commit. This
restart proof does not attest crash or power-loss durability. Native product actions share
one nine-minute monotonic deadline across all restarts; cleanup is reserved within ten minutes.
Each Electron launch plus first window has a 90-second deadline. Build commands are separate
and limited to eight minutes; the disposable OS job has a 20-minute infrastructure backstop
including provisioning, builds and evidence upload, rather than waiting 45–75 minutes.
Only static startup phases/error codes and bounded public runtime dependency names enter reports.
Primary failures are saved before cleanup; forced termination of the SDK-owned launcher can
never pass clean-shutdown acceptance.

Main owns the encrypted source vault and private source broker. Java receives one bounded
version2 JSON+EOF bootstrap for both AI and source capabilities, never environment fallback.
Backup quiescence closes backend/analyzer, drains the broker and closes the vault before
source export/swap. Failed drain retains safety ownership and prevents ordinary exit.
The native product scenario drives Settings backup, restore and restoration of the
pre-replacement recovery checkpoint through the real trusted IPC and storage pipeline.
It checks database snapshots, encrypted source contents, refusal of the old API token,
service resumption and persistence after restarting the process. Only the OS file-picker
selection is a single-use controlled fixture; the report does not claim native picker
interaction or replace PostgreSQL, the vault, archive IO or quiescence with test adapters.
Source enrollment has its own immutable authenticated marker, independent of paid-AI
fresh-install eligibility; missing source keys or markers are never silently regenerated.
Existing local data does not grant a new paid-AI enrollment exemption.

Before a restore changes, swaps or drops a database, it checks that no other session uses it. It waits
up to 5 seconds for a finished client to leave, and it ignores PostgreSQL's own autovacuum workers. It
never ends a session. A session that stays is reported as `BACKUP_PRODUCT_STATE_SESSIONS` or
`BACKUP_DATABASE_SESSIONS`, and unfinished analysis work as `BACKUP_PRODUCT_STATE_ACTIVE_WORK`.

The Windows supply pins PostgreSQL 16.10, pgvector 0.8.1, Temurin25 and self-contained
Microsoft Garnet 2.2.0 built from source with pinned .NET dependencies. The framework-
dependent official Garnet executable is not shipped. PE architecture/import closure,
checksums, provenance and notices are verified before native helper execution. Windows
release packaging remains blocked pending reviewed native product evidence, signed
installer/update, clean interactive Windows11, power-loss and provider/license gates.
Windows JRE linking excludes the pinned JDK's compatibility copies of allowlisted inbox
UCRT and API-set DLLs. App-local MSVC redistributables remain included and byte-identical;
the system-DLL shadow, architecture and transitive import gates are not relaxed.

The native-acceptance.yml workflow runs on fresh hosted machines, on trusted same-repository
PRs and explicit manual dispatch. It exercises normal Electron startup rather than
bypassing isolated-launch guards. Windows requires a fresh standard-user token, verified
loaded profile and CurrentUser DPAPI before native NTFS/AF_UNIX/backup/TLS checks,
Garnet Spring Session/Lua/pub-sub compatibility and the complete unsigned product flow.
Its build selects an installed x64 MSVC/Windows SDK after a compile/link/run probe
under that same token, then pins the installation and versions for the helper and
pgvector. CMake uses explicit NMake/compiler/SDK paths; the runner's PATH and developer
environment are not inherited.
Native checks may not pass by skipping. Artifacts separate unsigned product results from
signed release acceptance; raw runtime logs and credential stores are never exported.
Windows physical-device acceptance remains operator-owned and was not run on the macOS host.
`npm run check:windows` reports outstanding gates; `pack:win` and `dist:win` remain
fail-closed until native evidence and signed installer/update/recovery review are complete.
For CI-independent macOS functional validation, run
`npm run accept:mac:local` from `desktop/` only after explicitly approving creation of
the validation-only macOS Keychain item `Code Intelligence Validation Safe Storage`
(account `Code Intelligence Validation Key`). The command accepts no path or identity
overrides. It copies current source into a fresh mode-0700 host work root, removes provider
credentials from the child environment, and uses a short-lived mode-0600 context descriptor.
The ordinary safeStorage restart probe uses app name `Code Intelligence Validation`;
the Playwright whole-product flow uses the separate `Code Intelligence Acceptance`
identity and a private reusable claim for userData, sessionData, temp, logs and crash data.
Those identities map to bundle IDs `dev.codeintelligence.desktop.validation` and
`dev.codeintelligence.desktop.acceptance` and do not reuse the production app profile
or Keychain namespace. Installed JDK25 is used only when its reported major is exactly25;
otherwise the command downloads the current official macOS AArch64 Temurin25 archive into
the private run, verifies the API-provided SHA-256, and never changes the shared JDK.
Tart/Apple Virtualization remains the clean-OS installation/update gate, not a prerequisite
for host functional verification. Each provision/acceptance/product phase claims its work
root once; a retry never erases an existing profile or claim receipt.
The macOS runner builds PostgreSQL 16, OpenSSL, Redis TLS and pgvector from
Homebrew-checksummed sources in private prefixes with a macOS 13.0 deployment target,
instead of repackaging newer-OS bottles or relaxing the native publication policy.
Only Redis's shipped `redis-server` target is built; upstream development module tests
are not part of the runtime closure. This avoids their raw-linker/compiler-flag mismatch
without weakening the deployment target, TLS or relocation checks.
Mach-O staging follows actual dynamic-library load commands, not LC_ID_DYLIB install
identities. A real dependency edge to different-content bytes still fails the digest
collision guard, and publication still requires a closed relocated dependency graph.
Temurin25 JNI libraries rely on the already loaded HotSpot VM rather than declaring its
server directory in every RPATH. Fresh JRE staging rewrites only their verified JVM load
edges to the contained loader-relative lib/server/libjvm.dylib and ad-hoc signs changed
images; it does not relax per-object closure or modify the source JDK. This is relocation,
not Developer ID signing or release acceptance.
Source URLs/hashes and relocated native closure hashes are retained in `provisioning.json`.
Staging failures export bounded compiler/policy IDs and validated public source locations.
Before an unsuccessful transaction removes its incoming stage, verified Mach-O closure
failures retain only staged-relative objects, token-relative load edges and contained RPATH
directories. Windows test failures retain fixed error/phase enums and public source locations,
not assertion values or messages. Raw build/runtime logs and credentials remain private.
Source copying excludes build outputs only at package roots, preserving real source packages
such as analysis/coverage.
Each loopback service has a distinct ephemeral CA and a CA-signed `127.0.0.1` server
certificate. CA private keys remain in the main process; clients receive only that service’s
public trust anchor. HTTPS additionally pins the exact server leaf. This trust chain is
checked with real Electron, not inferred from the system Node/OpenSSL implementation.
Current local transport proof covers real PostgreSQL 16 and Redis TLS/authentication,
wrong-peer/plaintext rejection, HTTPS pinning, token rotation and callback refusal.
A disposable macOS VM also displayed the actual project-list window, app version and
normal process exit. Host-local functional proof now covers real Keychain encryption and
restart decryption, project import/analysis/source navigation, native 980×700/1280×800/
1440×900 windows, encrypted backup and recovery-checkpoint restore, stale API-token
refusal over pinned TLS, restart persistence, project deletion and clean shutdown.
The original run and successful restore/restart continuation retain separate reports;
previously passed builds and checks were not repeated. Restore confirmation targets its
button rather than Monaco's global alerts. Token revocation is probed outside Chromium,
whose main-process request hook deliberately replaces renderer-supplied API tokens.
Hosted whole-app results, signed installation/update, real OAuth and provider approval
remain separate acceptance gates.

The real native backup fixture now covers pinned Spring HTTPS, authenticated Redis,
PostgreSQL verify-full TLS, encrypted backup/restore, and an injected post-health failure
that rolls back product data while preserving the OFF credentials and unresolved safety seal.
All three cases passed; its OS key wrapper remains explicitly synthetic.
Archive failures preserve the original integrity/source-change rejection while attempting
every owned-resource close. A cleanup-only failure still prevents success acknowledgement;
cleanup errors do not turn a failed operation into success or replace its primary cause.
A separate cold clone of the real V20 database migrated through actual Flyway to V26;
existing-table row counts were preserved, and a cold V20 restore reproduced all data digests.
All 1,602 original DB files retained their bytes, sizes and permissions. This is not a signed-app upgrade.

The explicit macOS integration fixture below compiles private copies of the actual
Java client and Nest analyzer using existing dependencies, generates short-lived
self-signed test certificates and a test token in a new private run, and checks
their connection using synthetic source only. It starts no Electron, PostgreSQL or
Redis and does not register certificates with system trust. Run it only when that
test credential generation is authorized; it retains its private artifacts and
failure evidence and never reuses an earlier run.

```bash
node validation/analyzer-transport-integration/run.cjs \
  --build-parent "$PRIVATE_FRESH_PARENT" --java-home "$JDK25_HOME" \
  --gradle-modules-cache "$GRADLE_MODULES_CACHE"
```

On macOS, Electron's default app-data directory is
`~/Library/Application Support/code-intelligence-desktop` (the desktop package
name is `code-intelligence-desktop`). Based on `desktop/src/main.cjs`, the
bundled PostgreSQL database is stored below `postgres/`, Redis state below
`redis/`, backend data and repositories below `data/`, and restore recovery
checkpoints below `recovery/<transaction-UUID>/` within that app-data directory. Runtime
child logs use Electron's `app.getPath('logs')`, so they are written to
`~/Library/Logs/code-intelligence-desktop/runtime` on macOS, outside the app-data
directory. Main-owned safety state is outside the restorable data roots under `safety/`,
with a separate enrollment marker. Encrypted maintenance records live under `backup-maintenance/`.
Newly staged protocol3 runtimes connect the encrypted backup/restore buttons; older bundles keep
them disabled. These are internal validation paths, not release acceptance. Legacy format1/2 and
different-installation archives are rejected. Interrupted transactions block normal startup.
On Windows, product state is below `private/` inside Electron's user-data profile, with
protected inheritable DACLs on product workspaces and private child logs. TLS files,
source state and short private IPC directories are main-owned; cleanup is authorized
by retained identity and occurs only after proven service/source termination.

To create and directly run the local unsigned production-name directory package:

```bash
(cd desktop && npm run pack:mac)
open "desktop/dist/mac-arm64/Code Intelligence.app"
```

For local installation checks without sharing the production bundle, profile or Keychain
identity, build the separately branded validation target:

```bash
(cd desktop && npm run pack:mac:validation)
open "desktop/dist-validation/mac-arm64/Code Intelligence Validation.app"
```

`pack:mac` and `pack:mac:validation` each stage once and create an arm64
ad-hoc-signed directory package without publishing or notarization. The validation target
uses bundle ID `dev.codeintelligence.desktop.validation`.
Stable `electron-builder` 26.15.3 uses the owned
`desktop/scripts/builder-downloader` adapter for `@electron/get` 5.1 and Undici 7.30.0;
keep the file dependency installed as a copy (`npm ci --install-links`). This removes the
legacy vulnerable downloader while retaining real download/cache/proxy/TLS behavior.
The copied runtime’s native Mach-O files are signed first, their manifest hashes refreshed,
and the outer app signed last. Non-native hashes stay unchanged; the source stage is not
modified. The directory-package smoke verified its 5,120-file runtime manifest and
`codesign --verify --deep --strict`; this is not Developer ID/notarization acceptance.
Release DMG/ZIP builds require a real Developer ID Application identity, hardened runtime
and notarization credentials before packaging; an ad-hoc release or skipped signing hook
fails closed. No installation into `/Applications` or publishing was performed.

## GitHub sign-in, AI and analyzer configuration

AI is optional. Native GitHub OAuth requires a public client ID and device flow enabled
on the registered application. This is an application identifier, not a GitHub username.
For desktop builds, set electron-builder `extraMetadata.githubNativeClientId` to the
registered public ID so Finder launches work without shell configuration. Development
can override it with `GITHUB_NATIVE_CLIENT_ID`. Missing or malformed configuration
disables GitHub login while leaving local analysis available; never put secrets in build metadata.
The app displays a device code and opens GitHub’s verification page only on explicit user
action. Polling is attempt/owner-bound, obeys GitHub’s interval and `slow_down`, and stops
on cancellation or expiry. No client secret is bundled and no local HTTP OAuth callback
server is used. Settings provides connection, account switching and disconnection while
preserving local analysis. PAT login remains a secondary path. Production GitHub App
installation selection and read-only permissions remain subject to real-account validation.
Device-origin access/refresh pairs are encrypted with owner binding; refresh first
commits a token-free claim and publishes only the same revision/generation after
provider identity verification. An ambiguous interrupted refresh requires login
again instead of replaying stored refresh material. This implemented contract and
its isolated tests do not establish a real GitHub refresh/revocation/SSO pass.
Real-account consent and live AI
provider calls are separate, explicitly approved checks; device-flow regressions do not
prove either. `TOKEN_ENC_KEY` is always required by the backend. Set
`TS_ANALYZER_BASE_URL=http://127.0.0.1:3040` and
`TREE_ANALYZER_BASE_URL=http://127.0.0.1:3041` to enable the sidecars.

## Focused desktop regression

The desktop backup-state lifecycle regression can be run independently with
`node --test desktop/test/backup-product-state.test.cjs`. It uses fresh private
filesystem fixtures and synthetic child processes, not a real database. Tests wait
for explicit SQL-write phases rather than counting event-loop turns; shutdown
checks hold the child open until they have verified that work and close remain
pending. This focused check does not enable native guardian or product acceptance.
