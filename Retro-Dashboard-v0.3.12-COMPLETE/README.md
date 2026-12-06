# Retro Dashboard

Retro Dashboard is a local-first desktop game library with a green, console-inspired interface. It is built with Electron and is configured for Windows, macOS, and Linux.

## What is implemented in v0.3.12

- Scan a user-selected folder recursively for supported game files. The scanner is bounded by entry/depth limits, skips symbolic links, and routes results through the normal import and duplicate checks.

- Custom `retro://` application protocol instead of loading the privileged dashboard with `file://`.
- Sandboxed Electron windows with context isolation, no Node integration, denied permission requests and permission checks, and navigation restrictions.
- IPC sender validation: privileged handlers accept calls only from the main dashboard frame.
- Local game-library persistence in the operating system's application data folder.
- ROM import through the native file picker, bounded Scan Folder action, or drag-and-drop; original game files are not copied or uploaded.
- Search, system-family filtering, sorting, recently played, favorites, and library statistics.
- Persistent per-game favorites with a dedicated Favorites navigation view and one-click star controls.
- Exportable and restorable JSON library backups containing titles, original file paths, system assignments, favorites, and play history. Restore merges with the existing library, detects duplicates, validates the backup schema, and never overwrites existing titles. ROM, BIOS, artwork, and emulator-save contents are intentionally excluded.
- Game details editor with rename, console override, custom local cover art, cover removal, and missing-file relinking.
- A separate player window with no preload bridge or Node access.
- EmulatorJS runtime integration for NES, SNES, Game Boy, Game Boy Color, GBA, N64, Nintendo DS, Genesis / Mega Drive, PlayStation, and experimental PSP.
- PSP thread mode and the COOP / COEP response headers required for `SharedArrayBuffer`.
- PlayStation CUE validation and multi-track streaming. CUE sheets can reference sibling track files only; unsafe paths are rejected.
- Byte-range streaming for large ROM and BIOS files.
- User-selected PS1 BIOS path with a clear/reset option; no BIOS files are bundled.
- Stable player-server origin across restarts (port saved locally) and a stable per-game numeric EmulatorJS ID to keep each game's browser save data separate.
- EmulatorJS save-state, load-state, screenshot, fullscreen, settings, and gamepad toolbar controls enabled; these rely on EmulatorJS' own storage and need runtime testing with a real game.
- Dedicated Back to Library control in the game window, with a session-token-protected, same-origin exit request.
- Single-instance startup: opening the app again focuses the running dashboard or active game window.
- Accessible import report showing exactly which files were skipped and why, without a blocking browser alert.
- Responsive dashboard layout with a smaller minimum window size.
- Automated tests for console mapping, malformed-library recovery, favorite migration, CUE traversal and symlink protection, byte ranges, secure player setup, and live download-link selection.
- More accurate missing-file reporting (folders are not treated as valid game files) and lighter artwork HEAD requests.
- A native-runner GitHub Actions workflow for Windows, macOS, and Linux packages. Version-tag builds publish a GitHub Release.
- Exact loopback Host-header validation on the local player and ROM servers, plus player-origin checks for browser ROM requests.
- GitHub download-site URL allow-listing: installer and release-note links must point to HTTPS release paths in the configured repository.
- Cross-platform source CI on Ubuntu, Windows, and macOS; the Node-only test job does not need to install the desktop dependencies.
- First-run launchers stop with a clear error if npm dependency installation fails or the Electron binary is missing.
- Electron 45.6.1 and electron-builder 26.18.1 are pinned as exact direct dependencies.
- Static download-site source in `website/`.

## Honest compatibility notes

- **PSP is experimental.** EmulatorJS documents that its PSP core requires `EJS_threads = true`, which needs COOP and COEP headers, and warns that game compatibility and graphical bugs are not supported. Performance depends on the computer and game. See the [EmulatorJS PSP documentation](https://emulatorjs.org/docs/systems/psp/) and [options documentation](https://emulatorjs.org/docs/options/).
- **Dreamcast is not playable in this build.** `.cdi` and `.gdi` files can be recognized, but the current runtime does not include a Dreamcast core. The app reports this instead of showing a fake Play button.
- **ISO is ambiguous.** It defaults to PlayStation, but you can change the console assignment to PSP in the game details panel. PSP `.cso` and `.pbp` files are detected as PSP.
- **The EmulatorJS runtime is online.** The first launch of a game requires internet access to load EmulatorJS and its core files from the official CDN. ROM and BIOS contents stay on the local computer and are streamed over a loopback-only server.
- **Cover art is user supplied.** The app stores custom images in its local application data directory. It does not scrape or redistribute commercial artwork.
- **Installer signing is not configured.** macOS packages are not notarized and Windows packages are not code-signed unless signing secrets are added to the build workflow. The first-run OS warning may therefore appear.
- **Native installers have not been built in this Linux workspace.** The GitHub Actions workflow is provided to build each package on its native operating-system runner.

## Supported file types

| System | Extensions | Runtime status |
|---|---|---|
| NES | `.nes` | Supported by configured core |
| SNES | `.sfc`, `.smc` | Supported by configured core |
| Game Boy | `.gb` | Supported by configured core |
| Game Boy Color | `.gbc` | Supported by configured core |
| Game Boy Advance | `.gba` | Supported by configured core |
| Nintendo 64 | `.n64`, `.z64`, `.v64` | Supported by configured core |
| Nintendo DS | `.nds` | Supported by configured core |
| Genesis / Mega Drive | `.gen`, `.md` | Supported by configured core |
| PlayStation | `.cue`, `.chd`, `.iso` | Supported; BIOS may be required |
| PSP | `.cso`, `.pbp` | Experimental; `.iso` can be assigned manually |
| Dreamcast | `.cdi`, `.gdi` | Recognized only; not playable yet |

For multi-track PlayStation discs, import the `.cue` file and keep every referenced track beside it in the same folder. Importing a standalone `.bin` track is intentionally rejected; import its CUE sheet instead.

## Run from source

Requirements: Node.js 22+ and npm. The project pins Electron 45.6.1 and electron-builder 26.18.1. The first run needs internet access to download the Electron and electron-builder packages. There is no generated lockfile in this package because the npm registry could not be resolved in the maintenance workspace; transitive package versions are therefore resolved by npm during installation.

**Windows:** extract the project and double-click `START-ON-WINDOWS.bat`.

**macOS / Linux:** open a terminal in the extracted project folder and run:

```bash
./START-ON-MACOS-LINUX.sh
```

You can also start it manually:

```bash
npm install
npm start
```

Run syntax checks and tests (the source checks use Node built-ins and do not require Electron to be installed):

```bash
npm run check
```

Build the current operating system:

```bash
npm run dist
```

Build a specific platform on its native runner:

```bash
npm run dist:win
npm run dist:mac
npm run dist:linux
```

Output packages are written to `release/`.

## Build all platforms and publish a release

1. Create a GitHub repository and push this project.
2. Push a version tag that matches `package.json`, for example `v0.3.12`.
3. The **Build Retro Dashboard** GitHub Actions workflow checks the source and builds Windows, macOS, and Linux packages on matching runners.
4. After all builds succeed, the release job publishes the package files as a GitHub Release.

You can also run the workflow manually to create downloadable build artifacts without publishing a release. For public distribution, configure code-signing secrets for Windows and Apple Developer signing/notarization for macOS.

## Monthly maintenance and saved project updates

See [`MONTHLY-MAINTENANCE.md`](MONTHLY-MAINTENANCE.md) for the ChatGPT monthly maintenance handoff and [`MONTHLY-UPDATE-REPORT.md`](MONTHLY-UPDATE-REPORT.md) for this release's changes and checks, where the canonical project ZIP is stored, what is and is not automated, and how to install the newest ZIP on another computer. The monthly task updates the saved Library copy only after verification; it does not silently update a ZIP already downloaded to your computer or publish a GitHub release.

## Release readiness

See [`RELEASE-CHECKLIST.md`](RELEASE-CHECKLIST.md) for the manual runtime, native-installer, signing, and public-download checks that remain before calling a release fully verified.

## Dashboard keyboard shortcuts

- `Ctrl+O` / `⌘O`: open the game picker.
- `Ctrl+F` / `⌘F`: focus the library search.
- Arrow keys: move dashboard focus between visible controls and game cards.
- `Enter` / `Space`: activate the focused item.
- `Escape`: close the open dialog.

The game window also supports `F11` for fullscreen and `Escape` to leave fullscreen.

## First public publish

Start with [`FIRST-PUBLISH-GUIDE.md`](FIRST-PUBLISH-GUIDE.md), which separates first website deployment from the first installer release.

## Publish the public website

For a beginner-friendly walkthrough covering GitHub Desktop, repository setup, GitHub Pages, release tags, installer publishing, and troubleshooting, see [`WEBSITE-PUBLISHING-GUIDE.md`](WEBSITE-PUBLISHING-GUIDE.md).

## Download website

The `website/` directory is a static site. Edit `website/config.js` and set `repository` to your GitHub repository in `OWNER/REPO` format. In GitHub repository Settings → Pages, choose GitHub Actions as the source. The included `pages.yml` workflow publishes the site when the `main` branch changes under `website/`. The page reads the latest GitHub Release and activates platform buttons only when matching installer assets exist. It does not host ROMs or BIOS files.

## Local data

Damaged library JSON is preserved under a timestamped backup name before the app creates a repaired library. You can export or restore a portable JSON library-list backup from Settings. Restore merges entries into the current library, skips duplicates and invalid records, and preserves cross-platform absolute file paths for later relinking if the backup came from another operating system. Backups store file locations and metadata, not the actual game, BIOS, artwork, or emulator-save files. The library and settings are saved under Electron's `app.getPath('userData')` folder. Imported ROMs are referenced by their existing paths. Cover artwork is copied to the app's private `artwork/` subfolder. Removing a game from the library never deletes its ROM file.

## Legal and third-party notes

Retro Dashboard does not include or distribute copyrighted game files, BIOS files, or proprietary artwork. Add only game and BIOS files you are legally entitled to use. Emulation and backup laws vary by location. EmulatorJS and its cores are third-party software; review their current licenses before redistributing runtime files. Retro Dashboard is an independent project and is not affiliated with Microsoft, Nintendo, Sony, or Sega.

## Dependency maintenance

See [`DEPENDENCY-MAINTENANCE.md`](DEPENDENCY-MAINTENANCE.md) for monthly Dependabot checks, safe review steps, and the current npm lockfile limitation.
