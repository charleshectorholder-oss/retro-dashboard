# Retro Dashboard download website

This is a static download website. It calls the GitHub Releases API to find the latest published build and enables only the installer links that actually exist.

## Publish this site

For the first publication, start with [`../FIRST-PUBLISH-GUIDE.md`](../FIRST-PUBLISH-GUIDE.md). For full troubleshooting and later updates, see [`../WEBSITE-PUBLISHING-GUIDE.md`](../WEBSITE-PUBLISHING-GUIDE.md) in the project root.

Quick setup:

1. Publish the complete project as a public GitHub repository. Keep the `.github/` folder so the deployment workflow is included.
2. Edit `config.js` and set `repository` to your public repository in `OWNER/REPO` format (for example, `sample-user/retro-dashboard`).
3. In GitHub repository **Settings → Pages**, set **Source** to **GitHub Actions**.
4. Commit and push the project to `main`. The included `Deploy download website` workflow publishes the contents of this `website/` folder.
5. Check the **Actions** tab for a successful deployment. The published address is normally `https://OWNER.github.io/REPO/`.

## Publish desktop installers

The desktop build workflow runs on tags such as `v0.3.12`, and the tag must match the root `package.json` version. After pushing the matching tag, GitHub Actions checks and builds on Windows, macOS, and Linux runners. After every platform build succeeds, it publishes the installer files as a GitHub Release. The download page discovers those assets from the latest published release.

The website can be online before installers are available; in that case its download buttons remain disabled and it explains that no published release was found.

This website never hosts game files, ROMs, or BIOS files.

Dependency updates are proposed monthly by the repository-level Dependabot configuration. Review them and run the platform CI before merging.

The desktop app also includes a bounded Scan Folder feature. It only scans the folder the user selects, skips symbolic links, and does not move or upload game files.
