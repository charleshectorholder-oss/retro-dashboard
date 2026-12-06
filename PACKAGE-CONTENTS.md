# Retro Dashboard v0.3.12 — Complete Project Bundle

This ZIP contains the Electron desktop app source, local game-library logic, sandboxed emulator player, website, beginner website-publishing guide, first-publish quickstart, source tests, dependency maintenance, and cross-platform CI/release workflows.

New in v0.3.12: Scan Folder recursively finds supported game files inside a folder you explicitly select. The scanner does not follow symbolic links, checks that real paths remain inside the selected folder, enforces entry/depth limits, and then uses the existing import and duplicate-validation pipeline.

Extract the archive, install Node.js 22 or newer, open a terminal in `Retro-Dashboard-v0.3.12-COMPLETE`, and run `npm install` followed by `npm start`.

This is a source bundle, not prebuilt installers. Native Windows, macOS, and Linux packages must be produced by the included native GitHub Actions runners after the project is uploaded to a repository and a matching `v0.3.12` tag is created.

The archive contains no ROMs, BIOS files, game dumps, commercial artwork, or emulator save states. The app imports user-provided files from their existing locations.
