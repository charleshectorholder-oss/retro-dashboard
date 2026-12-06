# Dependency maintenance

Retro Dashboard uses GitHub Dependabot to check the npm build toolchain and GitHub Actions monthly. Its configuration lives at `.github/dependabot.yml`.

## What Dependabot does

- Checks the root npm manifest for newer Electron and electron-builder versions.
- Checks the GitHub Actions referenced in `.github/workflows/` for newer action releases.
- Groups compatible minor/patch updates for the desktop build toolchain to keep review manageable.
- Opens pull requests; it does **not** silently merge updates or publish a release.

## Review process

1. Review the Dependabot pull request and its release notes.
2. Confirm the dependency is stable (not alpha, beta, or nightly) and supports the project's Node.js/Electron toolchain.
3. Let the cross-platform source CI complete on Linux, Windows, and macOS.
4. For Electron or electron-builder changes, run native packaging workflows and test installers before merging where practical.
5. Merge only after review and successful checks. Create a matching `vX.Y.Z` tag only for a release that is ready for distribution.

## Lockfile note

This archive does not contain `package-lock.json`. The previous maintenance environment could not resolve `registry.npmjs.org`, so generating a truthful lockfile with resolved transitive versions and integrity hashes was not possible. Do not invent a lockfile. On a machine with working npm registry access, run `npm install`, inspect the generated `package-lock.json`, run `npm ci` and the test/build workflows, then commit the lockfile. Once committed, the release workflow can use `npm ci` for reproducible installs.

Dependabot version checks and the manual monthly maintenance review are complementary: Dependabot proposes dependency changes, while the monthly project review checks behavior, security, emulator compatibility, documentation, and release readiness.
