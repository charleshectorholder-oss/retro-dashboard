'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

test('unimplemented systems never display an active Play button', () => {
  const renderer = read('src/renderer.js');
  assert.match(renderer, /const unavailable = game\.exists && getSystem\(game\.systemKey\)\.status === 'coming-soon'/);
  assert.match(renderer, /play\.textContent = !game\.exists \? 'LOCATE FILE' : unavailable \? 'COMING SOON'/);
  assert.match(renderer, /play\.disabled = unavailable/);
});

test('renderer only references elements that exist in the dashboard document', () => {
  const html = read('src/index.html');
  const renderer = read('src/renderer.js');
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
  const references = new Set([...renderer.matchAll(/\$\('([^']+)'\)/g)].map(match => match[1]));
  const missing = [...references].filter(id => !ids.has(id));
  assert.deepEqual(missing, []);
});

test('dashboard and player windows keep Node integration disabled and sandboxing enabled', () => {
  const main = read('src/main.cjs');
  assert.equal((main.match(/nodeIntegration:\s*false/g) || []).length >= 2, true);
  assert.equal((main.match(/sandbox:\s*true/g) || []).length >= 2, true);
  assert.match(main, /contextIsolation:\s*true/);
  assert.match(main, /assertDashboardSender/);
  assert.match(main, /frame !== event\.sender\.mainFrame/);
});

test('default session denies both permission requests and permission checks', () => {
  const main = read('src/main.cjs');
  assert.match(main, /setPermissionRequestHandler\(\(_webContents, _permission, callback\) => callback\(false\)\)/);
  assert.match(main, /setPermissionCheckHandler\(\(\) => false\)/);
  assert.ok(main.indexOf('setPermissionRequestHandler') < main.indexOf('createMainWindow();'));
  assert.ok(main.indexOf('setPermissionCheckHandler') < main.indexOf('createMainWindow();'));
});

test('player window has no preload bridge and external windows are denied', () => {
  const main = read('src/main.cjs');
  const playerConfig = main.slice(main.indexOf('const nextPlayerWindow = new BrowserWindow'), main.indexOf('nextPlayerWindow.webContents.setWindowOpenHandler'));
  assert.doesNotMatch(playerConfig, /preload:/);
  assert.match(main, /setWindowOpenHandler\(\(\) => \(\{ action: 'deny' \}\)\)/);
});

test('the app renderer has a restrictive content security policy and custom protocol', () => {
  const main = read('src/main.cjs');
  assert.match(main, /registerSchemesAsPrivileged/);
  assert.match(main, /retro:\/\/dashboard\/index\.html/);
  assert.match(main, /default-src 'self'.*object-src 'none'/s);
  assert.match(main, /Cross-Origin-Embedder-Policy': 'require-corp'/);
});


test('player scripts use a per-document CSP nonce and session-scoped ROM access', () => {
  const main = read('src/main.cjs');
  assert.match(main, /script-src 'nonce-\$\{nonce\}'/);
  assert.match(main, /<script nonce="\$\{nonce\}">/);
  assert.match(main, /match\[1\] !== activeRomGameId/);
  assert.match(main, /activeRomToken = crypto\.randomBytes\(32\)/);
  assert.match(main, /function hasValidToken\(supplied, expected\)/);
  assert.doesNotMatch(main, /script-src 'unsafe-inline'/);
  assert.match(main, /window\.EJS_Buttons = \{/);
  assert.match(main, /saveState: \{ visible: true \}/);
  assert.match(main, /emulatorLoader\.onerror/);
  assert.match(main, /Emulator runtime could not load/);
});

test('artwork deletion is restricted to the app-owned artwork directory', () => {
  const main = read('src/main.cjs');
  assert.match(main, /async function getArtworkRoot\(\)/);
  assert.match(main, /async function deleteStoredArtwork\(candidate\)/);
  assert.match(main, /if \(parent !== root\) return/);
  assert.doesNotMatch(main, /fsp\.rm\(game\.artworkPath/);
});

test('download page exposes alternate architecture assets only from published releases', () => {
  const site = read('website/site.js');
  const html = read('website/index.html');
  assert.match(site, /-x64\\\.exe\$/);
  assert.match(site, /-arm64\\\.dmg\$/);
  assert.match(site, /\.appimage\$\|\\\.deb/);
  assert.match(html, /class="download-variants"/);
});


test('loopback player and ROM servers validate the exact Host header before serving local content', () => {
  const main = read('src/main.cjs');
  const utils = read('src/game-utils.cjs');
  assert.match(main, /isExpectedLoopbackHost\(request\.headers\.host, romPort\)/);
  assert.match(main, /isExpectedLoopbackHost\(req\.headers\.host, playerPort\)/);
  assert.match(utils, /function isExpectedLoopbackHost\(hostHeader, expectedPort\)/);
});

test('ROM streaming CORS is restricted to the isolated local player origin', () => {
  const main = read('src/main.cjs');
  assert.match(main, /Access-Control-Allow-Origin': playerPort \? `http:\/\/127\.0\.0\.1:\$\{playerPort\}` : 'null'/);
  assert.match(main, /Cross-Origin-Resource-Policy': 'same-site'/);
  assert.doesNotMatch(main, /Access-Control-Allow-Origin': '\*'/);
});

test('player origin is persisted across launches and each title receives its own stable save ID', () => {
  const main = read('src/main.cjs');
  const utils = read('src/game-utils.cjs');
  assert.match(main, /readJson\('player-server\.json', \{\}\)/);
  assert.match(main, /writeJson\('player-server\.json', \{ port: playerPort \}\)/);
  assert.match(main, /listenOnLoopback\(playerServer, preferredPort\)/);
  assert.match(main, /window\.EJS_gameID = \$\{stableGameNumericId\(game\.id\)\}/);
  assert.match(utils, /function stableGameNumericId\(gameId\)/);
  assert.match(utils, /function isValidTcpPort\(value\)/);
});

test('malformed settings are backed up and normalized before use', () => {
  const main = read('src/main.cjs');
  const utils = read('src/game-utils.cjs');
  assert.match(main, /async function loadSettings\(\)/);
  assert.match(main, /settings\.corrupt-\$\{Date\.now\(\)\}\.json/);
  assert.match(utils, /function normalizeSettings\(input\)/);
});

test('launch requests are serialized to prevent overlapping player windows', () => {
  const main = read('src/main.cjs');
  assert.match(main, /let launchInProgress = false/);
  assert.match(main, /A game is already starting/);
  assert.match(main, /finally \{ launchInProgress = false; \}/);
});


test('player has an explicit authenticated return-to-library action', () => {
  const main = read('src/main.cjs');
  const utils = read('src/game-utils.cjs');
  assert.match(main, /url\.pathname === '\/exit'/);
  assert.match(main, /const emptyBody = !req\.headers\['transfer-encoding'\]/);
  assert.match(main, /isAllowedPlayerExitRequest\(req\.method, req\.headers\.origin, expectedOrigin, tokenValid, emptyBody\)/);
  assert.match(main, /id=\"return-dashboard\"/);
  assert.match(main, /window\.EJS_onExit = returnToDashboard/);
  assert.match(utils, /function isAllowedPlayerExitRequest\(/);
});

test('import report is an accessible in-app dialog, not a blocking browser alert', () => {
  const html = read('src/index.html');
  const renderer = read('src/renderer.js');
  assert.match(html, /id=\"importModal\" role=\"dialog\" aria-modal=\"true"/);
  assert.match(renderer, /function showImportSummary\(result, title =/);
  assert.match(renderer, /document\.createElement\('li'\)/);
  assert.doesNotMatch(renderer, /window\.alert\(/);
});

test('desktop window can be resized into the designed compact layout', () => {
  const main = read('src/main.cjs');
  const css = read('src/styles.css');
  assert.match(main, /minWidth: 720, minHeight: 540/);
  assert.match(css, /body\{margin:0;min-width:360px/);
  assert.match(css, /@media\(max-width:560px\)/);
});

test('application enforces a single instance and focuses the running window', () => {
  const main = read('src/main.cjs');
  assert.match(main, /app\.requestSingleInstanceLock\(\)/);
  assert.match(main, /app\.on\('second-instance'/);
  assert.match(main, /target\.focus\(\)/);
});

test('dashboard HTML uses unique IDs and exposes the current project version', () => {
  const html = read('src/index.html');
  const pkg = JSON.parse(read('package.json'));
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(ids.length, new Set(ids).size, 'dashboard HTML must not contain duplicate IDs');
  assert.match(html, new RegExp(`id="versionLabel">v${pkg.version.replaceAll('.', '\\.')}`));
});

test('first-run shell launcher uses the actual macOS Electron bundle path', () => {
  const unix = read('START-ON-MACOS-LINUX.sh');
  assert.match(unix, /uname -s/);
  assert.match(unix, /Electron\.app\/Contents\/MacOS\/Electron/);
  assert.match(unix, /node_modules\/electron\/dist\/electron/);
});


test('favorites are persisted by the library model and available as a dedicated view', () => {
  const html = read('src/index.html');
  const renderer = read('src/renderer.js');
  const main = read('src/main.cjs');
  const utils = read('src/game-utils.cjs');
  assert.match(html, /data-view="favorites"/);
  assert.match(html, /id="favoriteButton"/);
  assert.match(renderer, /activeView === 'favorites'.*game\.favorite === true/);
  assert.match(renderer, /async function toggleFavorite\(game\)/);
  assert.match(main, /if \(typeof changes\.favorite === 'boolean'\) game\.favorite = changes\.favorite/);
  assert.match(main, /favorite: game\.favorite === true/);
  assert.match(utils, /game\.favorite = source\.favorite === true/);
});

test('game existence checks reject directories, and artwork HEAD requests avoid reading image bytes', () => {
  const main = read('src/main.cjs');
  assert.match(main, /exists = \(await fsp\.stat\(game\.path\)\)\.isFile\(\)/);
  assert.match(main, /if \(request\.method === 'HEAD'\) return jsonResponse\(200, null, headers\)/);
  assert.match(main, /info\.size > 12 \* 1024 \* 1024/);
});


test('library backup export is explicit and never copies game or BIOS contents', () => {
  const html = read('src/index.html');
  const main = read('src/main.cjs');
  const preload = read('src/preload.cjs');
  const renderer = read('src/renderer.js');
  assert.match(html, /id="exportBackup"/);
  assert.match(main, /async function exportLibraryBackup\(\)/);
  assert.match(main, /format: 'retro-dashboard-library-backup'/);
  assert.match(main, /ROM contents.*BIOS contents.*cover-art image files/s);
  assert.match(main, /handle\('library:export-backup', exportLibraryBackup\)/);
  assert.match(preload, /exportLibraryBackup: \(\) => ipcRenderer\.invoke\('library:export-backup'\)/);
  assert.match(renderer, /async function exportLibraryBackup\(\)/);
});


test('library backup restore is explicit, schema-checked, and merges without copying ROM files', () => {
  const html = read('src/index.html');
  const main = read('src/main.cjs');
  const preload = read('src/preload.cjs');
  const renderer = read('src/renderer.js');
  const utils = read('src/game-utils.cjs');
  assert.match(html, /id="importBackup"/);
  assert.match(main, /async function importLibraryBackup\(\)/);
  assert.match(main, /backup\.formatVersion !== 1/);
  assert.match(main, /info\.size > 5 \* 1024 \* 1024/);
  assert.match(main, /handle\('library:import-backup', importLibraryBackup\)/);
  assert.match(preload, /importLibraryBackup: \(\) => ipcRenderer\.invoke\('library:import-backup'\)/);
  assert.match(renderer, /async function importLibraryBackup\(\)/);
  assert.match(utils, /function normalizeBackupEntries\(input, options = \{\}\)/);
  assert.match(main, /already in your library/);
});

test('CUE validation checks file size before reading its contents', () => {
  const utils = read('src/game-utils.cjs');
  assert.match(utils, /const cueInfo = await fs\.stat\(cuePath\)/);
  assert.match(utils, /cueInfo\.size > 1024 \* 1024/);
  assert.ok(utils.indexOf('cueInfo.size > 1024 * 1024') < utils.indexOf("await fs.readFile(cuePath, 'utf8')"));
});


test('nested game-card actions do not also trigger card details, and global shortcuts respect dialogs', () => {
  const renderer = read('src/renderer.js');
  assert.match(renderer, /article\.addEventListener\('keydown', event => \{\s*\/\/ Only activate the card itself[\s\S]*?if \(event\.target !== article\) return;/);
  assert.match(renderer, /if\(!open&&!typing&&command&&event\.key\.toLowerCase\(\)==='o'\)/);
  assert.match(renderer, /if\(!open&&!typing&&command&&event\.key\.toLowerCase\(\)==='f'\)/);
});

test('batch ROM imports build a canonical identity index instead of rescanning the full library per file', () => {
  const main = read('src/main.cjs');
  const start = main.indexOf('async function importPaths');
  const end = main.indexOf('async function serializeGame', start);
  const source = main.slice(start, end);
  const index = source.indexOf('const knownIdentities = new Set();');
  const seed = source.indexOf('for (const game of games)');
  const inputs = source.indexOf('for (const input of filePaths)');
  assert.ok(index >= 0 && seed > index && inputs > seed);
  assert.match(source, /if \(knownIdentities\.has\(identity\)\)/);
  assert.match(source, /knownIdentities\.add\(identity\)/);
  assert.doesNotMatch(source.slice(inputs), /for \(const game of games\)/);
});


test('folder scanning is exposed through a bounded, sandboxed IPC path and dashboard control', () => {
  const html = read('src/index.html');
  const renderer = read('src/renderer.js');
  const preload = read('src/preload.cjs');
  const main = read('src/main.cjs');
  const utils = read('src/game-utils.cjs');
  assert.match(html, /id="scanFolderButton"/);
  assert.match(renderer, /async function scanFolder\(\)/);
  assert.match(renderer, /retroAPI\.scanGameFolder\(\)/);
  assert.match(preload, /scanGameFolder: \(\) => ipcRenderer\.invoke\('files:scan-game-folder'\)/);
  assert.match(main, /handle\('files:scan-game-folder'/);
  assert.match(main, /properties: \['openDirectory'\]/);
  assert.match(utils, /async function scanGameFolder\(folderPath, options = \{\}\)/);
  assert.match(utils, /entry\.isSymbolicLink\(\)/);
  assert.match(utils, /maxEntries/);
});


test('Scan Folder participates in controller focus navigation', () => {
  const renderer = read('src/renderer.js');
  assert.match(renderer, /function focusableControls\(\)[\s\S]*?#browseButton, #scanFolderButton/);
});
