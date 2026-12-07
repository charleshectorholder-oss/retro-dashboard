'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('desktop package config targets Windows, macOS, and Linux installers', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.name, 'retro-dashboard');
  assert.equal(pkg.engines.node, '>=22.0.0');
  assert.ok(pkg.scripts.start && pkg.scripts.check && pkg.scripts.dist);
  assert.ok(pkg.devDependencies.electron && pkg.devDependencies['electron-builder']);
  assert.ok(pkg.build.win.target.some(target => target.target === 'nsis'));
  assert.ok(pkg.build.mac.target.some(target => target.target === 'dmg'));
  assert.ok(pkg.build.linux.target.some(target => target.target === 'AppImage'));
  assert.ok(pkg.build.linux.target.some(target => target.target === 'deb'));
  assert.ok(pkg.build.files.includes('src/**/*'));
});

test('first-run launchers validate Node and install dependencies before starting', () => {
  const windows = read('START-ON-WINDOWS.bat');
  const unix = read('START-ON-MACOS-LINUX.sh');
  assert.match(windows, /Node\.js 22 or newer is required/);
  assert.match(windows, /npm install --no-audit --no-fund/);
  assert.match(windows, /call npm start/);
  assert.match(windows, /if errorlevel 1/);
  assert.match(windows, /Electron did not finish installing/);
  assert.match(unix, /NODE_MAJOR/);
  assert.match(unix, /Electron\.app\/Contents\/MacOS\/Electron/);
  assert.match(unix, /node_modules\/electron\/dist\/electron/);
  assert.match(unix, /npm install --no-audit --no-fund/);
  assert.match(unix, /npm start/);
  assert.match(unix, /if \[\[ ! -x \"\$ELECTRON_BIN\" \]\]/);
  assert.match(unix, /Electron did not finish installing/);
});

test('CI runs source-only checks across platforms without installing unused desktop dependencies', () => {
  const ci = read('.github/workflows/ci.yml');
  assert.match(ci, /matrix:[\s\S]*ubuntu-latest[\s\S]*windows-latest[\s\S]*macos-latest/);
  assert.match(ci, /npm run check/);
  assert.doesNotMatch(ci, /npm install/);
});

test('CI and release workflows use Node 22 and matching version tags', () => {
  const ci = read('.github/workflows/ci.yml');
  const build = read('.github/workflows/build.yml');
  assert.match(ci, /pull_request/);
  assert.match(ci, /npm run check/);
  assert.match(build, /windows-latest/);
  assert.match(build, /macos-latest/);
  assert.match(build, /ubuntu-latest/);
  assert.match(build, /refs\/tags/);
  assert.match(build, /GITHUB_REF_NAME !== expected/);
  assert.match(build, /softprops\/action-gh-release/);
  assert.match(build, /permissions:\r?\n      contents: write/);
  assert.match(build, /persist-credentials: false/);
  assert.match(ci, /persist-credentials: false/);
});


test('desktop runtime and packaging dependencies are pinned to stable versions', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.equal(pkg.devDependencies.electron, '45.6.1');
  assert.equal(pkg.devDependencies['electron-builder'], '26.18.1');
  assert.ok(!pkg.devDependencies.electron.includes('-'));
  assert.ok(!pkg.devDependencies['electron-builder'].includes('-'));
});


test('monthly maintenance handoff documents the persistent source and honest update limits', () => {
  const guide = read('MONTHLY-MAINTENANCE.md');
  const readme = read('README.md');
  assert.match(guide, /\/Retro Dashboard\/Retro-Dashboard-COMPLETE-PROJECT\.zip/);
  assert.match(guide, /10th of each month/);
  assert.match(guide, /does not automatically change the copy already downloaded/);
  assert.match(guide, /cannot guarantee that native Windows, macOS, and Linux installers can be built/);
  assert.match(readme, /MONTHLY-MAINTENANCE\.md/);
});


test('Dependabot checks npm and GitHub Actions monthly without auto-merging', () => {
  const config = read('.github/dependabot.yml');
  assert.match(config, /^version: 2/m);
  assert.match(config, /package-ecosystem: npm[\s\S]*directory: \"\/\"[\s\S]*interval: monthly/);
  assert.match(config, /package-ecosystem: github-actions[\s\S]*directory: \"\/\"[\s\S]*interval: monthly/);
  assert.match(config, /desktop-build-toolchain:[\s\S]*electron-builder[\s\S]*minor[\s\S]*patch/);
  assert.doesNotMatch(config, /auto-merge|target-branch:/i);
});


test('first-publish guide documents the complete safe website and release flow', () => {
  const guide = read('FIRST-PUBLISH-GUIDE.md');
  assert.match(guide, /Create the public source repository/);
  assert.match(guide, /website\/config\.js/);
  assert.match(guide, /Settings.*Pages/s);
  assert.match(guide, /GitHub Actions/);
  assert.match(guide, /v0\.3\.12/);
  assert.match(guide, /Do not upload ROMs, BIOS files, save states, passwords, access tokens/);
  assert.match(guide, /unsigned/);
});
