# First Publish — Retro Dashboard v0.3.12

This guide gets the **website** online first, then explains how the three desktop installer builds become downloadable. The website and desktop installers are separate publishing steps.

## Before you publish

You need:

- A GitHub account you are allowed to use for publishing.
- This complete project ZIP extracted into a normal folder.
- A computer that can run GitHub Desktop, or a Git-capable workflow. GitHub Desktop is optional.
- For local desktop testing/builds: Node.js 22 or newer. Node.js is **not** required just to deploy the static website; GitHub Actions installs Node.js for release builds.

**Public repository warning:** a public repository makes the uploaded source and files visible to anyone. Review the project folder first. Do not upload ROMs, BIOS files, save states, passwords, access tokens, private keys, personal documents, or private information. Retro Dashboard does not need any game files in its repository.

## Part A — Create the public source repository

1. Sign in to GitHub at <https://github.com/>.
2. Choose **New repository**.
3. Enter the repository name `retro-dashboard`.
4. Choose **Public** if you are using GitHub Free. GitHub Pages is available for public repositories on GitHub Free.
5. Do not add another README, `.gitignore`, or license; this project already includes them.
6. Select **Create repository**.

The source code is public when you choose Public. If you do not want the source to be public, pause here and review available hosting plans before continuing.

## Part B — Upload the project files

### Recommended: GitHub Desktop on Windows or macOS

1. Install GitHub Desktop from <https://desktop.github.com/> and sign in.
2. Choose **File → Clone Repository**. Select the empty `retro-dashboard` repository created in Part A and clone it to a folder you can find easily.
3. Extract this ZIP. Open the extracted `Retro-Dashboard-v0.3.12-COMPLETE` folder.
4. Copy **everything inside** the extracted folder into the cloned `retro-dashboard` folder. Copy the contents, not the outer folder itself. If asked whether to replace the empty repository's README, choose the project README.
5. Confirm that the hidden `.github` directory was copied. It contains the Pages, CI, build and Dependabot workflows.
6. In GitHub Desktop, review the **Changes** list. Confirm no ROM, BIOS, save-state, secret, or personal files are listed.
7. Enter the commit summary `Prepare first public release` and choose **Commit to main**, then click **Push origin**.

GitHub’s own guide shows the Publish Repository flow and the Keep this code private option: <https://docs.github.com/en/desktop/adding-and-cloning-repositories/adding-an-existing-project-to-github-using-github-desktop>.

### If using another Git-capable workflow

Create a repository, initialize the local project folder as a Git repository, add the GitHub repository as `origin`, commit the project, and push the `main` branch. Keep `.github/workflows/` in the commit. Do not upload generated `node_modules/` or `release/` folders.

## Part C — Connect the website to the repository

1. Open `website/config.js`.
2. Replace the empty `repository` value with your GitHub owner and repo in `OWNER/REPO` form. For example, if the account is `sample-user`, use `sample-user/retro-dashboard`. Do not include `https://`, `github.com/`, or a trailing slash.
3. Save the file. The version should already read `0.3.12`.
4. Commit and push this change to `main`.

## Part D — Enable GitHub Pages

1. Open the repository on GitHub.com.
2. Choose **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **GitHub Actions**.
4. Open the **Actions** tab and find **Deploy download website**. The first push affecting `website/` or the Pages workflow starts deployment.
5. Wait for the deploy job to finish successfully. In **Settings → Pages**, use **Visit site**.

The normal project-site address is:

```text
https://YOUR-GITHUB-USERNAME.github.io/retro-dashboard/
```

The website can be public before desktop installers exist. Until a GitHub Release is created, the download cards intentionally remain unavailable. This is not a website deployment failure.

GitHub’s current Pages documentation confirms that GitHub Free supports Pages on public repositories and that custom workflows are selected by setting Pages Source to GitHub Actions: <https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site>.

## Part E — Build and publish the desktop installers

Only do this after the website source is uploaded and you are ready to let the build workflow publish the first installer release.

1. Confirm the root `package.json` version is `0.3.12`.
2. Confirm `website/config.js` contains the correct `OWNER/REPO`.
3. Commit and push these files to `main`.
4. Create and push the matching tag:

```bash
git tag v0.3.12
git push origin v0.3.12
```

5. Open **Actions → Build Retro Dashboard** and watch the Windows, macOS, and Linux jobs.
6. The release job runs only after all three platform builds succeed. It then publishes the installer artifacts as a GitHub Release.
7. Open **Releases** and verify that all expected assets are attached. Refresh the website; it reads the latest release and activates only valid installer links.

Do not manually create a release with fake or placeholder installer assets. Do not rename an installer for a different operating system or architecture.

## Important before sharing downloads publicly

- The first build is not the same as a completed product test. Install each package on a clean device/VM for its platform.
- Test importing a game file you are legally entitled to use, actual gameplay, sound, keyboard input, controller input, fullscreen, and returning to the dashboard.
- The current installer configuration is unsigned. Windows SmartScreen or macOS Gatekeeper may warn users. Do not tell people to bypass warnings; configure proper code signing/notarization before broad distribution.
- PSP is experimental and Dreamcast is not playable in this version. Do not advertise them as fully supported.
- Never include or redistribute ROMs, BIOS files, commercial game artwork, or save-state files in the source repository or releases.
- Keep personal account details out of public commit messages and source files. Never paste account passwords or access tokens into chat or code.

## Common first-publish problems

| Problem | What to check |
|---|---|
| Pages shows 404 | Confirm Pages Source is **GitHub Actions** and the **Deploy download website** workflow succeeded. |
| Site says repository is not connected | Check that `website/config.js` is exactly `OWNER/REPO`; commit and push the change. |
| Website works but download buttons are disabled | No GitHub Release assets have been published yet. Run the matching `v0.3.12` build workflow and verify the assets. |
| Pages workflow does not appear | Ensure `.github/workflows/pages.yml` was uploaded. Hidden `.github` files must be included. |
| Build tag mismatch | The tag must be exactly `v0.3.12`, matching `package.json`. |
| Only some installers appear | Inspect each platform build job and the assets on the GitHub Release. The site only shows packages that actually exist. |

## Official help

- <https://docs.github.com/en/desktop/adding-and-cloning-repositories/adding-an-existing-project-to-github-using-github-desktop>
- <https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site>
- <https://docs.github.com/en/actions/monitoring-and-troubleshooting-workflows/viewing-workflow-run-history>
