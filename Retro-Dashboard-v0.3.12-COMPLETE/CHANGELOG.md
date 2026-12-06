# Changelog

## 0.3.12 — 2026-12-06

- Updated Electron from 45.4.1 to 45.6.1, the latest stable Electron release available for the project’s current major line on December 6, 2026. The release includes Chromium 156.0.8078.129 and Node.js 24.23.0.
- Added a beginner-friendly `FIRST-PUBLISH-GUIDE.md` covering the first public repository upload, GitHub Pages activation, and the first desktop installer release.
- Updated the website version label, desktop dashboard version label, repository release-tag examples, package contents, and all current release documentation to v0.3.12.
- Added regression coverage to ensure first-publish instructions include repository configuration, Pages activation, version-matched tags, public-content safety, and unsigned-installer caveats.
- The npm registry was not available in the prior maintenance environment; no lockfile is fabricated. Native installer builds and real gameplay still require successful platform CI and manual testing.

## 0.3.11 — 2026-11-20

- Added bounded, recursive folder scanning for supported game files, with symlink skipping and selected-folder containment checks.
- Added Scan Folder UI, sandboxed preload API, main-process IPC handler, and folder-scan import report.
- Fixed nested game-card keyboard activation and modal-safe global keyboard shortcuts.
- Optimized batch import duplicate detection with a Set of canonical file identities.
- Added regression tests for scanning, path safety, entry caps, keyboard interactions, and controller focus navigation.

## 0.3.10 — 2026-11-20

- Fixed nested game-card keyboard activation so activating Play, Favorite, or Details buttons does not also open the card details dialog.
- Prevented global keyboard shortcuts from stealing focus from open dialogs or text-entry controls.
- Optimized batch ROM importing with a canonical file-identity Set, avoiding repeated full-library scans while preserving real-path duplicate detection.
- Added regression tests for keyboard event boundaries and batch import complexity.

## 0.3.9 — 2026-11-20

- Updated Electron from 45.3.0 to 45.4.1, the latest stable Electron 45 patch release available on November 20, 2026; the release includes updated Chromium and Node.js components.
- Completed Electron permission handling by explicitly denying both permission requests and permission checks on the default session. The app and isolated emulator player do not require camera, microphone, geolocation, notifications, USB, or other browser/device permissions.
- Added a regression test proving both permission handlers are installed before desktop windows are created.
- Kept electron-builder pinned to 26.18.1, the stable v26 release; v27 remains prerelease and is not adopted without a migration/test plan.
- Updated app, website, release, installation, and monthly maintenance documentation to v0.3.9.
- Source validation: 59 automated tests pass; JavaScript syntax checks pass. Native runtime/gameplay testing and native installers remain unverified in this workspace.

## 0.3.8 — 2026-11-11

- Added monthly Dependabot checks for npm dependencies and GitHub Actions, with reviewable pull requests and grouped compatible desktop build-toolchain updates.
- Added a dependency-maintenance guide explaining the update/review process, CI expectations, and why a lockfile must be generated from real npm registry metadata.
- Updated current project metadata, website version labels, publishing instructions, release checklist, and package contents to v0.3.8.
- Kept Electron 45.3.0 and electron-builder 26.18.1 pinned: official current release listings show Electron 45.3.0 as stable and electron-builder 26.18.1 as the current v26 stable release; no unverified upgrade was made.
- Added regression coverage for the monthly Dependabot configuration.
- Source validation: 58 automated tests pass. The npm registry remains unavailable in this workspace, so no lockfile, Electron runtime launch, gameplay test, or native installers were produced.

## 0.3.7 — 2026-11-11

- Updated Electron from 45.2.3 to 45.3.0, a current stable patch release with Chromium updates and fixes for several crashes and hangs.
- Added exact loopback Host-header validation to the local player and ROM HTTP services to reject unexpected hostnames and rebinding-style requests.
- Restricted ROM service cross-origin requests to the active local player origin, including CORS preflight requests.
- Hardened the public download page so installer and release-note links are accepted only from the configured GitHub repository's HTTPS release paths.
- Removed a duplicate `Vary: Origin` response-header entry.
- Changed source CI to run built-in Node checks on Ubuntu, Windows, and macOS without installing Electron packages unnecessarily.
- Reduced GitHub Actions write permissions to the release-publishing job and restricted release tags to stable `vX.Y.Z` versions matching `package.json`.
- Improved first-run launchers to stop with a clear error if dependency installation fails or Electron is still missing.
- Corrected the documented test baseline from 52 to 53 before this release; added host-header and website URL validation coverage. The v0.3.7 suite contains 57 tests.
- The workspace could not resolve `registry.npmjs.org`, so a new npm lockfile and native installers could not be generated here. Build jobs still install the exact pinned direct dependencies on native runners.

## 0.3.6 — 2026-11-10

- Added library backup restore from Settings, using a native JSON file picker.
- Restore validates backup format/version, limits file size and entry count, validates file extensions and system assignments, repairs duplicate IDs, and merges without overwriting the current library.
- Restore keeps portable absolute paths from Windows/macOS/Linux backups; unavailable paths appear as missing and can be relinked.
- Backups still exclude ROM contents, BIOS contents, artwork files, and emulator save data.
- Added tests for valid restore, cross-platform paths, invalid/unsafe paths, incompatible system assignments, duplicate IDs, and oversized backups.
- Added a pre-read 1 MB size limit to PlayStation CUE validation.
- Removed a duplicate focus operation in gamepad navigation.
- Updated app, website, and release metadata to v0.3.6.

## 0.3.5 — 2026-11-10

- Add a persistent Favorites feature with a dedicated navigation view, game-card star controls, and a toggle in the game details panel.
- Add user-triggered JSON library backup export for game metadata, favorite flags, play history, and original file locations (no ROM/BIOS/artwork/save contents).
- Migrate existing library entries safely: older games default to not-favorited, while existing favorite flags are preserved.
- Treat paths that point to folders as missing game files, rather than incorrectly reporting them as playable files.
- Make artwork HEAD requests return metadata without reading image bytes into memory, and reject oversized or non-file artwork during serving.
- Expand automated coverage to 46 tests, including favorites migration and file/artwork response checks.
- Refresh the pinned electron-builder dependency to 26.18.1 and keep Electron pinned to 45.2.3.
- Update the download site, documentation, and release metadata to version 0.3.5.


## 0.3.4 — 2026-11-10

- Add a reliable Back to Library action in the player window; the exit route requires the active session token and an exact same-origin POST.
- Make app launch single-instance so opening it again restores the already running dashboard or player.
- Replace the blocking import alert with an accessible in-app import report that lists skipped files safely.
- Improve compact-window responsiveness and lower the minimum dashboard window size.
- Add automated checks for player-exit authorization, import-report behavior, responsive sizing, and single-instance handling.


## 0.3.3 — 2026-11-10

- Persist the local emulator player origin so EmulatorJS browser-backed save storage can remain available across app restarts.
- Assign a stable numeric game ID per library item so EmulatorJS can keep save files and save states separate by game.
- Expose the EmulatorJS save-state, load-state, screenshot, fullscreen, settings, and gamepad toolbar actions.
- Show a retryable error screen when the EmulatorJS CDN fails to load or the player startup stalls.
- Normalize malformed settings and preserve a backup of invalid settings JSON instead of making the app unusable.
- Update the download website and release instructions to version 0.3.3.
- Add Windows and macOS/Linux first-run launch scripts that install required npm packages and start the desktop app.
- Add regression tests for persistent player origin, stable game IDs, settings recovery, and runtime startup handling.

## 0.3.2

- See the v0.3.2 project archive for previous changes.

## v0.3.6 bundle handoff update

- Added `MONTHLY-MAINTENANCE.md` documenting the persistent ChatGPT Library source archive and monthly maintenance workflow.
- Linked the maintenance handoff from the README, package contents, and build status.
- No desktop runtime behavior or app version was changed by this documentation-only bundle update.
