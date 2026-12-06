# Monthly maintenance and update handoff

## How the monthly updates are handled

A ChatGPT task named **Monthly Retro Dashboard update** is enabled. It is scheduled for the **10th of each month at approximately 10:30 a.m. Central Time**. Its purpose is to review the actual project source, make careful improvements, run available tests, and prepare one complete replacement ZIP.

The canonical project archive is stored in the ChatGPT Library at:

`/Retro Dashboard/Retro-Dashboard-COMPLETE-PROJECT.zip`

The monthly task is instructed to read that saved project archive first, rather than relying on an old attachment or a ZIP left on a particular computer. After a new package passes its checks, the task updates that Library copy and reports whether the update succeeded.

## What the monthly task can and cannot do

- It can inspect and modify the saved source archive, add regression tests, update documentation, run the checks available in its execution environment, and prepare a new complete project ZIP.
- It can replace the canonical project file in the ChatGPT Library after verifying the new ZIP.
- It can inspect current official documentation for Electron, packaging, and emulator compatibility when needed.
- It cannot guarantee that native Windows, macOS, and Linux installers can be built every month. Those builds require successful native runners and available dependencies.
- It cannot verify actual game performance without testing on real computers with user-owned game files and controllers.
- It does not automatically change the copy already downloaded to your PC, publish your GitHub repository, or deploy the public website. Those steps require a successful release workflow or your action.
- It must never upload ROMs, BIOS files, game dumps, private save data, or proprietary cover art.

## Getting the latest project on another computer

After a monthly update is delivered:

1. Download the newest **complete project ZIP** from that month's ChatGPT update.
2. Keep the previous ZIP as a backup until the new one passes your own checks.
3. Extract the new ZIP into a new folder instead of extracting over an old folder.
4. Install Node.js 22 or newer if it is not already installed.
5. Run `npm install`, then `npm run check`, then `npm start` from the extracted project folder.
6. When you are ready to publish, follow `WEBSITE-PUBLISHING-GUIDE.md` and run the included GitHub Actions workflows.

The monthly Library copy is the handoff source for ChatGPT's future maintenance work. Your own downloaded/computer copy does not update itself; replace it with the newest ZIP when you want the newer version.

## Requesting an update early

You can ask ChatGPT: **"Run the Retro Dashboard monthly maintenance now."** The task instructions say to use the latest saved Library archive, verify changes, update the canonical Library file only after a successful package check, and report any limitations.

## Current baseline

- Project version: **0.3.12**
- Canonical Library archive: `/Retro Dashboard/Retro-Dashboard-COMPLETE-PROJECT.zip`
- Automated test baseline at packaging time: **66 passing tests**
- Native desktop installers: not included in the source archive; build them with the included native-runner workflow.
- Emulator caveats: PSP is experimental; Dreamcast is not playable in this version; EmulatorJS requires internet access when launching a game.

## Dependency updates

The repository also includes `.github/dependabot.yml` for monthly npm and GitHub Actions update pull requests. Review those PRs separately; they are not auto-merged or auto-published. See `DEPENDENCY-MAINTENANCE.md`.
