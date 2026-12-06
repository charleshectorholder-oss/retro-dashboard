# Publish the Retro Dashboard website

This guide explains how to put the Retro Dashboard download website on the public internet using **GitHub Pages**. The project already includes the website files and a GitHub Actions workflow, so you do not need to write a website or rent a web server.

> **What this publishes:** the static download website in `website/`.
>
> **What this does not publish:** your personal ROMs, BIOS files, saves, or local game library. Do not add those files to the repository. The website looks up installer files from the project's GitHub Releases page; it does not host game files.

## What you need

- A GitHub account: <https://github.com/signup>
- The Retro Dashboard complete-project ZIP, extracted into a normal folder.
- **GitHub Desktop** (recommended for uploading the project without Git commands): <https://desktop.github.com/>
- **Visual Studio Code** (recommended for editing the repository setting): <https://code.visualstudio.com/>

You do **not** need Node.js just to publish the static website. Node.js 22 or newer is needed to run or build the desktop app locally. GitHub Actions installs Node.js itself when it builds desktop installers.

## Part 1 — Create a public GitHub repository

1. Sign in at <https://github.com/>.
2. Select **New repository**.
3. Name it exactly `retro-dashboard` (or choose a different name, but remember it because it changes the website address).
4. Add a short description, such as `Retro Dashboard desktop emulator and download site`.
5. Choose **Public**. A public repository is required for GitHub Pages on GitHub Free.
6. Leave **Add a README**, **Add .gitignore**, and **Choose a license** turned off. The project ZIP already contains these files.
7. Select **Create repository**.

A public repository means the project source and files you upload can be viewed by anyone. Check the folder before publishing. Never include passwords, access tokens, private keys, personal documents, ROMs, or BIOS files.

## Part 2 — Clone the empty repository with GitHub Desktop

1. Install and open GitHub Desktop: <https://desktop.github.com/>.
2. Sign in to the same GitHub account.
3. Choose **File → Clone Repository**.
4. Select the `retro-dashboard` repository you just created.
5. Choose a folder on your computer where you want to keep the project, then click **Clone**.

You now have an empty local copy of your public repository.

## Part 3 — Copy the project files into the repository

1. Extract `Retro-Dashboard-v0.3.12-COMPLETE-PROJECT.zip`.
2. Open the extracted `Retro-Dashboard-v0.3.12-COMPLETE` folder.
3. Copy **everything inside that folder** into the `retro-dashboard` folder that GitHub Desktop cloned. Copy the contents, not an extra outer folder.
4. Make sure the hidden `.github` folder is copied too. It contains the automatic website deployment and desktop-build workflows.
   - **Windows:** in File Explorer, select **View → Show → Hidden items** if needed.
   - **macOS:** in Finder, press **Command + Shift + Period** to show hidden items.
5. Open the cloned `retro-dashboard` folder in Visual Studio Code.

Do not copy `node_modules/`, `release/`, or your personal game files into the repository.

## Part 4 — Connect the website to your GitHub repository

1. In Visual Studio Code, open `website/config.js`.
2. Find the `repository` setting. It starts empty.
3. Replace it with your GitHub username and repository name, in `OWNER/REPO` format. For example, if your username is `sample-user` and the repository is `retro-dashboard`, use:

```js
window.RETRO_SITE_CONFIG = Object.freeze({
  repository: "sample-user/retro-dashboard",
  appName: "Retro Dashboard",
  version: "0.3.12"
});
```

4. Replace `sample-user` with **your actual GitHub username**. Do not put `https://`, `github.com/`, or a trailing slash in this setting.
5. Save the file.

## Part 5 — Commit and upload the project

1. Return to GitHub Desktop. It should list the new project files under **Changes**.
2. In the summary box, enter `Publish Retro Dashboard website and app source`.
3. Select **Commit to main**.
4. Click **Push origin** at the top of GitHub Desktop. If the repository is new and the button says **Publish repository**, follow that button and make sure **Keep this code private** is unchecked.

After the upload, open the repository on GitHub.com and make sure you can see both `website/` and `.github/workflows/`.

## Part 6 — Turn on GitHub Pages

1. Open your repository on GitHub.com.
2. Select **Settings**.
3. In the left sidebar, under **Code and automation**, select **Pages**.
4. Under **Build and deployment**, set **Source** to **GitHub Actions**.
5. You do not need to create another Pages workflow. The project already includes `.github/workflows/pages.yml`.

The workflow has the required Pages deployment permissions. If GitHub asks you to approve or enable Actions, allow the repository workflows to run.

## Part 7 — Check that the site is live

1. Open the repository's **Actions** tab.
2. Find the workflow named **Deploy download website**.
3. Open the newest run. Wait for the deploy job to finish with a green checkmark.
4. Return to **Settings → Pages**. GitHub shows the published website address there.

For a repository named `retro-dashboard`, the address is:

```text
https://YOUR-GITHUB-USERNAME.github.io/retro-dashboard/
```

Replace `YOUR-GITHUB-USERNAME` with your GitHub username. The first deployment may take a little while. If it fails, open the failed Actions run and read the first red error step.

## Part 8 — Publish actual desktop installers

The website can go live before installers exist. Until a GitHub Release contains installer files, the website will say that downloads are not available yet. That is expected; it does not mean Pages failed.

To build and publish the installers for this source version:

1. First make sure the source is committed and pushed to the `main` branch.
2. Confirm the root `package.json` says version `0.3.12`.
3. Open a terminal in the local `retro-dashboard` repository folder.
4. Create and push the matching release tag:

```bash
git tag v0.3.12
git push origin v0.3.12
```

The tag **must match** the package version. For a future version, update `package.json` and `website/config.js`, commit and push those changes, then create the matching tag (for example, version `0.3.12` uses tag `v0.3.12`).

5. On GitHub.com, open **Actions** and select **Build Retro Dashboard**.
6. The workflow should build on Windows, macOS, and Linux runners. It runs the project's checks before packaging.
7. The release-publishing job runs only after all three platform build jobs succeed. When finished, open **Releases** on GitHub and confirm the installer assets are attached.
8. Refresh the website. It reads the latest published GitHub Release and enables only download buttons for installer files it finds.

You can also create a release tag from GitHub's **Releases → Draft a new release** page. Use the exact matching tag, such as `v0.3.12`, and target the `main` branch. The tag push starts the same build workflow.

### Installer limitations to know about

- Windows packages are configured for x64 and ARM64.
- macOS packages are configured for Intel (x64) and Apple silicon (ARM64). The first download may show an operating-system warning because code signing and notarization are not configured.
- Linux packages are configured as x64 AppImage and DEB files.
- A green workflow run means the automated checks and packaging jobs completed. It does not replace manually installing and testing the app on real computers.

## Updating the website later

1. Edit files inside `website/` (for example, `website/index.html`, `website/site.css`, or `website/config.js`).
2. Save the changes.
3. In GitHub Desktop, write a short commit summary, select **Commit to main**, and click **Push origin**.
4. Because `.github/workflows/pages.yml` watches `website/**`, the site automatically redeploys after website changes are pushed to `main`.

Changes elsewhere in the desktop app do not automatically need a website redeploy. To publish new installers, update the version and push a matching `vX.Y.Z` tag as described above.

## Troubleshooting

| Problem | What to check |
|---|---|
| The website says the repository is not connected | Check `website/config.js`. It must contain your exact `OWNER/REPO` value. Commit and push the change. |
| The website URL returns 404 | Check **Settings → Pages** is set to **GitHub Actions**, and confirm **Deploy download website** completed successfully. |
| The Pages workflow is missing | Make sure the `.github/workflows/pages.yml` hidden folder/file was copied and pushed. |
| The site loads but there are no downloads | The site may be live before a GitHub Release exists. Finish the `v0.3.12` build workflow and verify that installer assets appear under **Releases**. |
| The release workflow says the tag version is wrong | The Git tag must be identical to `v` plus the version in the root `package.json`. |
| Only some download buttons appear | The site only displays platform packages that actually exist in the latest release. Check the Release assets and the build jobs for the missing platform. |
| A workflow fails | Open **Actions**, select the failed run, and expand the first failed step. Read its error before retrying. |

## Official GitHub help

- [Create a GitHub repository](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-new-repository)
- [Add an existing project with GitHub Desktop](https://docs.github.com/en/desktop/adding-and-cloning-repositories/adding-an-existing-project-to-github-using-github-desktop)
- [Configure GitHub Pages with GitHub Actions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
- [View workflow run history](https://docs.github.com/en/actions/monitoring-and-troubleshooting-workflows/viewing-workflow-run-history)

---

**Reminder:** Retro Dashboard is an independent project. Do not use Microsoft/Xbox logos or proprietary artwork, and do not upload or redistribute ROMs or BIOS files. Only distribute files you have the right to share.

## Keeping project dependencies current

The repository includes `.github/dependabot.yml`, which checks npm packages and GitHub Actions monthly. Dependabot opens pull requests; review the release notes and wait for source CI before merging. See `DEPENDENCY-MAINTENANCE.md` for details.
