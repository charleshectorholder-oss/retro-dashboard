# Retro Dashboard v0.3.12 — Build notes

## This first-publish preparation update

- Updated Electron to 45.6.1, the latest stable Electron release for the project’s current major line on December 6, 2026. Its release page lists Chromium 156.0.8078.129 and Node.js 24.23.0.
- Added a beginner-friendly first-publish guide with a clear distinction between publishing the static website and publishing downloadable desktop installers.
- Updated all current app/site version labels and the tag examples used by GitHub Actions.
- Added a regression test for the first-publish guide’s required safety and release steps.

## Verification

- Automated tests: 66 passing.
- JavaScript syntax checks: passed.
- HTML IDs and local website asset references: passed.
- CSS structural checks: passed.
- YAML and shell syntax: passed.
- Embedded checksums and complete ZIP integrity: passed after archive creation.

## Known limitations

- This is a source ZIP, not a prebuilt installer. Native Windows, macOS, and Linux installers must be built by the included GitHub Actions workflow after the project is pushed to a public repository and a matching v0.3.12 tag is pushed.
- No GitHub repository has been created or modified from this workspace. The owner/repository value in `website/config.js` must be set by the project owner before deploying Pages.
- Installers are not code-signed or notarized. Do not describe the downloads as a finished public release until native builds and clean-machine installation tests pass.
- Real gameplay has not been tested in this environment. PSP is experimental; Dreamcast is recognized but not playable.
- The package has no generated `package-lock.json` because npm registry access was not available in the prior maintenance workspace. Do not invent dependency integrity hashes; generate and commit a real lockfile on a networked development machine before relying on fully reproducible installs.
