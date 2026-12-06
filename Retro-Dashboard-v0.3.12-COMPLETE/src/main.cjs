'use strict';

const { app, BrowserWindow, ipcMain, dialog, protocol, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const http = require('node:http');
const crypto = require('node:crypto');
const {
  SYSTEMS, detectSystem, isSystemCompatible, resolveSystemKey, extensionOf, makeDisplayName,
  validateCueSheet, rewriteCueSheet, parseByteRange, normalizeLibraryEntries, normalizeBackupEntries, scriptJson, stableGameNumericId, isValidTcpPort, normalizeSettings, isAllowedPlayerExitRequest, isExpectedLoopbackHost, scanGameFolder
} = require('./game-utils.cjs');

protocol.registerSchemesAsPrivileged([
  { scheme: 'retro', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }
]);

const SYSTEM_BY_KEY = new Map(SYSTEMS.map(system => [system.key, system]));
const ALLOWED_EXTENSIONS = new Set(SYSTEMS.flatMap(system => system.extensions));
const ART_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let activeRomToken = '';
let activeRomGameId = null;
let activePlayerToken = '';

let mainWindow = null;
let playerWindow = null;
let romServer = null;
let playerServer = null;
let romPort = null;
let playerPort = null;


const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) app.quit();
app.on('second-instance', () => {
  const target = playerWindow && !playerWindow.isDestroyed() ? playerWindow : mainWindow;
  if (!target || target.isDestroyed()) return;
  if (target.isMinimized()) target.restore();
  target.show();
  target.focus();
});

const userDataPath = () => app.getPath('userData');
const dataPath = name => path.join(userDataPath(), name);
const artworkPath = () => path.join(userDataPath(), 'artwork');

function hasValidToken(supplied, expected) {
  if (typeof supplied !== 'string') return false;
  const candidate = Buffer.from(supplied, 'utf8');
  const reference = Buffer.from(expected, 'utf8');
  return reference.length > 0 && candidate.length === reference.length && crypto.timingSafeEqual(candidate, reference);
}

async function fileIdentity(filePath) {
  let resolved;
  try { resolved = await fsp.realpath(filePath); }
  catch { resolved = path.resolve(filePath); }
  return process.platform === 'win32' ? resolved.toLocaleLowerCase('en-US') : resolved;
}

async function ensureDataFolders() {
  await fsp.mkdir(userDataPath(), { recursive: true });
  await fsp.mkdir(artworkPath(), { recursive: true });
  const info = await fsp.lstat(artworkPath());
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('The artwork storage folder must be a real directory, not a symbolic link.');
}

async function getArtworkRoot() {
  const info = await fsp.lstat(artworkPath());
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('Artwork storage is not a safe directory.');
  return fsp.realpath(artworkPath());
}

async function deleteStoredArtwork(candidate) {
  if (typeof candidate !== 'string' || !candidate) return;
  try {
    const root = await getArtworkRoot();
    const parent = await fsp.realpath(path.dirname(candidate));
    if (parent !== root) return;
    const target = path.join(root, path.basename(candidate));
    const info = await fsp.lstat(target);
    if (info.isFile() || info.isSymbolicLink()) await fsp.rm(target, { force: true });
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Could not remove a stored artwork file:', error.message);
  }
}

async function readJson(name, fallback) {
  try {
    return JSON.parse(await fsp.readFile(dataPath(name), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

async function writeJson(name, value) {
  const destination = dataPath(name);
  const temporary = `${destination}.${crypto.randomUUID()}.tmp`;
  try {
    await fsp.writeFile(temporary, JSON.stringify(value, null, 2), { encoding: 'utf8', mode: 0o600 });
    await fsp.rename(temporary, destination);
  } catch (error) {
    await fsp.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}

async function loadLibrary() {
  let stored;
  let recovered = false;
  try {
    stored = await readJson('library.json', []);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    const source = dataPath('library.json');
    const backup = dataPath(`library.corrupt-${Date.now()}.json`);
    await fsp.rename(source, backup);
    console.error(`The saved game library was invalid JSON. A copy was preserved at ${backup}; starting with an empty library.`, error);
    stored = [];
    recovered = true;
  }
  if (!Array.isArray(stored)) {
    const source = dataPath('library.json');
    const backup = dataPath(`library.invalid-${Date.now()}.json`);
    await fsp.rename(source, backup);
    console.error(`The saved game library was not a list. A copy was preserved at ${backup}; starting with an empty library.`);
    stored = [];
    recovered = true;
  }
  const normalized = normalizeLibraryEntries(stored, { createId: () => crypto.randomUUID() });
  if (recovered || normalized.changed) await writeJson('library.json', normalized.games);
  if (normalized.dropped) console.warn(`Skipped ${normalized.dropped} invalid game library entr${normalized.dropped === 1 ? 'y' : 'ies'}.`);
  return normalized.games;
}

async function loadSettings() {
  let stored;
  let recovered = false;
  try {
    stored = await readJson('settings.json', {});
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    const source = dataPath('settings.json');
    const backup = dataPath(`settings.corrupt-${Date.now()}.json`);
    await fsp.rename(source, backup);
    console.error(`Saved settings were invalid JSON. A copy was preserved at ${backup}; defaults will be used.`, error);
    stored = {};
    recovered = true;
  }
  const normalized = normalizeSettings(stored);
  if (recovered || normalized.changed) await writeJson('settings.json', normalized.settings);
  return normalized.settings;
}

function assertDashboardSender(event) {
  const frame = event.senderFrame;
  if (!mainWindow || event.sender !== mainWindow.webContents || !frame || frame !== event.sender.mainFrame || !frame.url.startsWith('retro://dashboard/')) {
    throw new Error('Blocked request from an untrusted renderer');
  }
}

function handle(channel, callback) {
  ipcMain.handle(channel, async (event, ...args) => {
    assertDashboardSender(event);
    return callback(...args);
  });
}

function jsonResponse(status, body, extraHeaders = {}) {
  return new Response(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extraHeaders } });
}

function contentTypeFor(file) {
  const ext = extensionOf(file);
  return ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', html: 'text/html; charset=utf-8' })[ext] || 'application/octet-stream';
}

async function handleAppProtocol(request) {
  try {
    const url = new URL(request.url);
    if (url.hostname !== 'dashboard' || !['GET', 'HEAD'].includes(request.method)) return jsonResponse(404, 'Not found');
    if (url.pathname.startsWith('/user-artwork/')) {
      const id = url.pathname.slice('/user-artwork/'.length);
      if (!UUID_RE.test(id)) return jsonResponse(404, 'Not found');
      const games = await loadLibrary();
      const game = games.find(item => item.id === id);
      if (!game?.artworkPath) return jsonResponse(404, 'Artwork not found');
      const root = await getArtworkRoot();
      const image = await fsp.realpath(game.artworkPath);
      if (path.dirname(image) !== root) return jsonResponse(404, 'Artwork not found');
      const info = await fsp.stat(image);
      if (!info.isFile() || info.size > 12 * 1024 * 1024) return jsonResponse(404, 'Artwork not found');
      const headers = { 'Content-Type': contentTypeFor(image), 'Content-Length': String(info.size), 'Cache-Control': 'no-cache' };
      if (request.method === 'HEAD') return jsonResponse(200, null, headers);
      const bytes = await fsp.readFile(image);
      return jsonResponse(200, bytes, headers);
    }
    const asset = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (!['index.html', 'renderer.js', 'styles.css'].includes(asset)) return jsonResponse(404, 'Not found');
    const file = path.join(__dirname, asset);
    const bytes = await fsp.readFile(file);
    return jsonResponse(200, request.method === 'HEAD' ? null : bytes, {
      'Content-Type': contentTypeFor(file),
      'Content-Length': String(bytes.length),
      'Content-Security-Policy': "default-src 'self'; base-uri 'none'; object-src 'none'; frame-src 'none'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; connect-src 'self'; form-action 'none'",
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY'
    });
  } catch (error) {
    console.error('App protocol error:', error);
    return jsonResponse(500, 'Unable to load application resource');
  }
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': playerPort ? `http://127.0.0.1:${playerPort}` : 'null',
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Range, Content-Type',
    'Access-Control-Expose-Headers': 'Accept-Ranges, Content-Length, Content-Range',
    'Cross-Origin-Resource-Policy': 'same-site',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store'
  };
}

async function findCueTrack(game, requestedName) {
  if (game.extension !== 'cue') return null;
  try {
    const cue = await validateCueSheet(game.path);
    if (!cue.tracks.includes(requestedName)) return null;
    const realCandidate = await fsp.realpath(path.join(cue.cueDirectory, requestedName));
    return path.dirname(realCandidate) === cue.cueDirectory && (await fsp.stat(realCandidate)).isFile() ? realCandidate : null;
  } catch { return null; }
}

async function serveRomRequest(request, response) {
  const headers = corsHeaders();
  if (!isExpectedLoopbackHost(request.headers.host, romPort)) { response.writeHead(403, headers).end('Unexpected host'); return; }
  const requestOrigin = request.headers.origin;
  const expectedPlayerOrigin = playerPort ? `http://127.0.0.1:${playerPort}` : '';
  if (requestOrigin && requestOrigin !== expectedPlayerOrigin) { response.writeHead(403, headers).end('Unexpected origin'); return; }
  if (request.method === 'OPTIONS' && requestOrigin !== expectedPlayerOrigin) { response.writeHead(403, headers).end('Unexpected origin'); return; }
  if (request.method === 'OPTIONS') { response.writeHead(204, headers).end(); return; }
  if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405, { ...headers, Allow: 'GET, HEAD, OPTIONS' }).end(); return; }
  let url;
  try { url = new URL(request.url, 'http://127.0.0.1'); }
  catch { response.writeHead(400, headers).end('Bad request'); return; }
  const suppliedToken = url.searchParams.get('token') || '';
  if (!hasValidToken(suppliedToken, activeRomToken)) { response.writeHead(403, headers).end('Forbidden'); return; }
  const biosMatch = url.pathname.match(/^\/bios\/([a-z0-9-]+)$/i);
  if (biosMatch) {
    try {
      if (!activeRomGameId) { response.writeHead(404, headers).end('No active game session'); return; }
      const activeGames = await loadLibrary();
      const activeGame = activeGames.find(item => item.id === activeRomGameId);
      if (!activeGame || activeGame.systemKey !== 'ps1' || biosMatch[1] !== 'psx') { response.writeHead(404, headers).end('BIOS is not authorized for this session'); return; }
      const settings = await loadSettings();
      const biosFile = settings.bios?.[biosMatch[1]];
      if (!biosFile) { response.writeHead(404, headers).end('BIOS not configured'); return; }
      const stat = await fsp.stat(biosFile);
      if (!stat.isFile()) { response.writeHead(404, headers).end('BIOS file unavailable'); return; }
      const range = parseByteRange(request.headers.range, stat.size);
      if (range?.invalid) { response.writeHead(416, { ...headers, 'Content-Range': `bytes */${stat.size}` }).end(); return; }
      const start = range?.start ?? 0;
      const end = range?.end ?? Math.max(0, stat.size - 1);
      const partial = Boolean(range);
      const contentLength = stat.size === 0 ? 0 : end - start + 1;
      response.writeHead(partial ? 206 : 200, { ...headers, 'Content-Type': 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Length': contentLength, ...(partial ? { 'Content-Range': `bytes ${start}-${end}/${stat.size}` } : {}) });
      if (request.method === 'HEAD' || stat.size === 0) { response.end(); return; }
      const stream = fs.createReadStream(biosFile, { start, end });
      stream.on('error', () => { if (!response.headersSent) response.writeHead(500, headers); response.end(); });
      stream.pipe(response);
      return;
    } catch { response.writeHead(404, headers).end('Unable to read BIOS file'); return; }
  }
  const match = url.pathname.match(/^\/rom\/([0-9a-f-]{36})\/([^/]+)$/i);
  if (!match || !UUID_RE.test(match[1])) { response.writeHead(404, headers).end('Not found'); return; }
  if (!activeRomGameId || match[1] !== activeRomGameId) { response.writeHead(404, headers).end('Game is not part of the active session'); return; }
  let requestedName;
  try { requestedName = decodeURIComponent(match[2]); } catch { response.writeHead(400, headers).end('Bad file name'); return; }
  if (!requestedName || requestedName !== path.basename(requestedName) || requestedName.includes('..')) { response.writeHead(400, headers).end('Bad file name'); return; }

  try {
    const games = await loadLibrary();
    const game = games.find(item => item.id === match[1]);
    if (!game) { response.writeHead(404, headers).end('Game not found'); return; }
    let file = null;
    const primaryName = path.basename(game.path);
    if (requestedName === primaryName) file = game.path;
    else file = await findCueTrack(game, requestedName);
    if (!file) { response.writeHead(404, headers).end('Track not authorized by this game CUE sheet'); return; }

    let stat = await fsp.stat(file);
    if (!stat.isFile()) { response.writeHead(404, headers).end('Not a file'); return; }
    if (file === game.path && game.extension === 'cue') {
      const cue = await fsp.readFile(file, 'utf8');
      const rewritten = rewriteCueSheet(cue, trackName => `http://127.0.0.1:${romPort}/rom/${game.id}/${encodeURIComponent(trackName)}?token=${activeRomToken}`);
      const bytes = Buffer.from(rewritten, 'utf8');
      response.writeHead(200, { ...headers, 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': bytes.length });
      response.end(request.method === 'HEAD' ? undefined : bytes);
      return;
    }

    const range = parseByteRange(request.headers.range, stat.size);
    if (range?.invalid) {
      response.writeHead(416, { ...headers, 'Content-Range': `bytes */${stat.size}` }).end();
      return;
    }
    const start = range?.start ?? 0;
    const end = range?.end ?? Math.max(0, stat.size - 1);
    const partial = Boolean(range);
    const status = partial ? 206 : 200;
    const contentLength = stat.size === 0 ? 0 : end - start + 1;
    response.writeHead(status, {
      ...headers,
      'Content-Type': 'application/octet-stream',
      'Accept-Ranges': 'bytes',
      'Content-Length': contentLength,
      ...(partial ? { 'Content-Range': `bytes ${start}-${end}/${stat.size}` } : {})
    });
    if (request.method === 'HEAD' || stat.size === 0) { response.end(); return; }
    const stream = fs.createReadStream(file, { start, end });
    stream.on('error', () => { if (!response.headersSent) response.writeHead(500, headers); response.end(); });
    stream.pipe(response);
  } catch (error) {
    console.error('ROM stream failed:', error);
    if (!response.headersSent) response.writeHead(404, headers);
    response.end('Unable to read game file');
  }
}

function startRomServer() {
  return new Promise((resolve, reject) => {
    romServer = http.createServer((req, res) => { void serveRomRequest(req, res); });
    romServer.once('error', reject);
    romServer.listen(0, '127.0.0.1', () => { romPort = romServer.address().port; resolve(); });
  });
}

function playerContentSecurityPolicy(nonce, port) {
  return `default-src 'none'; script-src 'nonce-${nonce}' 'wasm-unsafe-eval' https://cdn.emulatorjs.org; connect-src https://cdn.emulatorjs.org http://127.0.0.1:${port} blob: data:; img-src https://cdn.emulatorjs.org http://127.0.0.1:${port} blob: data:; style-src 'unsafe-inline' https://cdn.emulatorjs.org; font-src https://cdn.emulatorjs.org data:; media-src https://cdn.emulatorjs.org http://127.0.0.1:${port} blob: data:; worker-src blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`;
}

function buildPlayerHtml(game, biosUrl) {
  const system = SYSTEM_BY_KEY.get(game.systemKey);
  const romUrl = `http://127.0.0.1:${romPort}/rom/${game.id}/${encodeURIComponent(path.basename(game.path))}?token=${activeRomToken}`;
  const core = system.core;
  const threads = game.systemKey === 'psp';
  const nonce = crypto.randomBytes(18).toString('base64');
  const csp = playerContentSecurityPolicy(nonce, romPort);
  const title = scriptJson(game.name);
  const safeTitle = String(game.name).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${safeTitle} — Retro Dashboard</title>
<meta http-equiv="Content-Security-Policy" content="${csp}">
<style>html,body,#game{margin:0;width:100%;height:100%;overflow:hidden;background:#020503;color:#d8ffe0;font-family:system-ui,sans-serif}#loading{position:absolute;inset:0;display:grid;place-content:center;text-align:center;gap:12px;color:#a5c7ad;font-size:13px;letter-spacing:.08em}#loading strong{color:#fff;font-size:18px;letter-spacing:.02em}.orb{width:35px;height:35px;margin:auto;border:3px solid #274a31;border-top-color:#82f59d;border-radius:50%;animation:spin .8s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}#return-dashboard{position:fixed;z-index:10000;top:12px;right:12px;padding:10px 13px;border:1px solid #6bb47b;background:#06130ee8;color:#dfffe5;border-radius:6px;font:800 10px system-ui,sans-serif;letter-spacing:.08em;cursor:pointer;opacity:.72;transition:opacity .16s,background .16s}#return-dashboard:hover,#return-dashboard:focus-visible{opacity:1;background:#174324;outline:2px solid #82f59d;outline-offset:2px}#return-dashboard:disabled{opacity:.9;cursor:wait}</style></head>
<body><div id="game"></div><button id="return-dashboard" type="button">← BACK TO LIBRARY</button><div id="loading"><div class="orb"></div><strong>Starting ${safeTitle}</strong><span>Loading emulator core…</span></div>
<script nonce="${nonce}">
window.EJS_player = '#game';
window.EJS_core = ${scriptJson(core)};
window.EJS_gameUrl = ${scriptJson(romUrl)};
window.EJS_gameName = ${title};
window.EJS_gameID = ${stableGameNumericId(game.id)};
window.EJS_pathtodata = 'https://cdn.emulatorjs.org/stable/data/';
window.EJS_biosUrl = ${scriptJson(biosUrl || '')};
window.EJS_startOnLoaded = false;
window.EJS_startButtonName = 'Start Game';
window.EJS_color = '#7cf99d';
window.EJS_language = 'en-US';
window.EJS_backgroundColor = '#020503';
window.EJS_threads = ${threads ? 'true' : 'false'};
window.EJS_askBeforeExit = false;
window.EJS_volume = 0.7;
window.EJS_Buttons = {
  saveState: { visible: true },
  loadState: { visible: true },
  screenshot: { visible: true },
  fullscreen: { visible: true },
  settings: { visible: true },
  gamepad: { visible: true },
  exitEmulation: { visible: true }
};
window.EJS_ready = function(){ const l=document.getElementById('loading'); if(l) l.remove(); };
window.EJS_onGameStart = function(){ const l=document.getElementById('loading'); if(l) l.remove(); };
async function returnToDashboard() {
  const button = document.getElementById('return-dashboard');
  if (button.disabled) return;
  button.disabled = true;
  button.textContent = 'RETURNING…';
  try {
    const response = await fetch('/exit?key=' + encodeURIComponent(${scriptJson(activePlayerToken)}), {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'text/plain' }, body: ''
    });
    if (!response.ok && response.status !== 204) throw new Error('The player could not close.');
  } catch {
    button.disabled = false;
    button.textContent = '← TRY AGAIN';
  }
}
document.getElementById('return-dashboard').addEventListener('click', returnToDashboard);
window.EJS_onExit = returnToDashboard;
function showRuntimeError(title, message) {
  const loading = document.getElementById('loading');
  if (!loading) return;
  loading.replaceChildren();
  const heading = document.createElement('strong'); heading.textContent = title;
  const detail = document.createElement('span'); detail.textContent = message;
  const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = 'TRY AGAIN';
  retry.style.cssText = 'margin:12px auto 0;padding:10px 18px;border:1px solid #477454;border-radius:8px;background:#14351f;color:#e8ffed;font-weight:700;cursor:pointer';
  retry.addEventListener('click', () => window.location.reload());
  loading.append(heading, detail, retry);
}
const emulatorLoader = document.createElement('script');
emulatorLoader.src = 'https://cdn.emulatorjs.org/stable/data/loader.js';
emulatorLoader.crossOrigin = 'anonymous';
emulatorLoader.onerror = () => showRuntimeError('Emulator runtime could not load', 'Check your internet connection and try again. Your game file has not been changed.');
document.body.appendChild(emulatorLoader);
window.setTimeout(() => showRuntimeError('Emulator is taking too long to start', 'The runtime or game core may be unavailable. Check your connection and retry.'), 60000);
</script></body></html>`;
  return { html, csp };
}

function createPlayerHttpServer() {
  return http.createServer(async (req, res) => {
    try {
      if (!isExpectedLoopbackHost(req.headers.host, playerPort)) {
        res.writeHead(403, { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end('Unexpected host');
        return;
      }
      const url = new URL(req.url, 'http://127.0.0.1');
      const suppliedKey = url.searchParams.get('key') || '';
      const tokenValid = hasValidToken(suppliedKey, activePlayerToken);
      if (url.pathname === '/exit') {
        const expectedOrigin = `http://127.0.0.1:${playerPort}`;
        const emptyBody = !req.headers['transfer-encoding'] && (req.headers['content-length'] === undefined || req.headers['content-length'] === '0');
        if (!isAllowedPlayerExitRequest(req.method, req.headers.origin, expectedOrigin, tokenValid, emptyBody)) {
          res.writeHead(403, { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end('Forbidden');
          return;
        }
        res.writeHead(204, { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end();
        const closingWindow = playerWindow;
        setTimeout(() => {
          if (tokenValid && activePlayerToken === suppliedKey && closingWindow && !closingWindow.isDestroyed()) closingWindow.close();
        }, 35);
        return;
      }
      if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405, { Allow: 'GET, HEAD, POST' }).end(); return; }
      if (!tokenValid) { res.writeHead(403).end('Forbidden'); return; }
      const match = url.pathname.match(/^\/play\/([0-9a-f-]{36})$/i);
      if (!match || !UUID_RE.test(match[1])) { res.writeHead(404).end('Not found'); return; }
      const games = await loadLibrary();
      const game = games.find(item => item.id === match[1]);
      if (!game || match[1] !== activeRomGameId || !SYSTEM_BY_KEY.get(game.systemKey)?.core) { res.writeHead(404).end('Game unavailable'); return; }
      const stat = await fsp.stat(game.path);
      if (!stat.isFile()) { res.writeHead(404).end('Game file missing'); return; }
      const bios = await loadSettings();
      const biosUrl = game.systemKey === 'ps1' && bios.bios?.psx ? `http://127.0.0.1:${romPort}/bios/psx?token=${activeRomToken}` : '';
      const playerDocument = buildPlayerHtml(game, biosUrl);
      const bytes = Buffer.from(playerDocument.html, 'utf8');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8', 'Content-Length': bytes.length,
        'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': playerDocument.csp,
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Referrer-Policy': 'no-referrer',
        'Cross-Origin-Embedder-Policy': 'require-corp',
        'Origin-Agent-Cluster': '?1'
      });
      res.end(req.method === 'HEAD' ? undefined : bytes);
    } catch (error) {
      console.error('Player server error:', error);
      if (!res.headersSent) res.writeHead(500);
      res.end('Unable to load player');
    }
  });
}

function listenOnLoopback(server, port) {
  return new Promise((resolve, reject) => {
    const onError = error => { server.removeListener('listening', onListening); reject(error); };
    const onListening = () => { server.removeListener('error', onError); resolve(server.address().port); };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, '127.0.0.1');
  });
}

async function startPlayerServer() {
  let preferredPort = 0;
  try {
    const saved = await readJson('player-server.json', {});
    if (isValidTcpPort(saved?.port)) preferredPort = saved.port;
  } catch (error) {
    console.warn('Could not read the saved player port; a new local port will be selected:', error.message);
  }

  playerServer = createPlayerHttpServer();
  try {
    playerPort = await listenOnLoopback(playerServer, preferredPort);
  } catch (error) {
    if (!preferredPort || error.code !== 'EADDRINUSE') throw error;
    console.warn('The saved emulator player port is in use; selecting another local port. EmulatorJS browser saves may not be available from the previous port.');
    playerServer = createPlayerHttpServer();
    playerPort = await listenOnLoopback(playerServer, 0);
  }
  try { await writeJson('player-server.json', { port: playerPort }); }
  catch (error) { console.warn('Could not persist the emulator player port:', error.message); }
}

async function importPaths(filePaths) {
  const games = await loadLibrary();
  const added = [];
  const skipped = [];
  // Resolve each existing library path once. A Set keeps batch imports linear
  // instead of re-statting every saved game for every imported file.
  const knownIdentities = new Set();
  for (const game of games) {
    if (!game.path) continue;
    knownIdentities.add(await fileIdentity(game.path));
  }
  for (const input of filePaths) {
    if (typeof input !== 'string' || !path.isAbsolute(input)) { skipped.push('Invalid file path'); continue; }
    const file = path.resolve(input);
    const extension = extensionOf(file);
    if (extension === 'bin') { skipped.push(`${path.basename(file)}: import its PlayStation CUE sheet instead of a standalone BIN track`); continue; }
    if (!ALLOWED_EXTENSIONS.has(extension)) { skipped.push(`${path.basename(file)}: unsupported file type`); continue; }
    let stat;
    try { stat = await fsp.stat(file); } catch { skipped.push(`${path.basename(file)}: file not found`); continue; }
    if (!stat.isFile()) { skipped.push(`${path.basename(file)}: not a file`); continue; }
    let systemKey = detectSystem(file);
    if (extension === 'cue') {
      try { await validateCueSheet(file); }
      catch (error) { skipped.push(`${path.basename(file)}: ${error.message}`); continue; }
    }
    const identity = await fileIdentity(file);
    if (knownIdentities.has(identity)) { skipped.push(`${path.basename(file)}: already in your library`); continue; }
    knownIdentities.add(identity);
    if (!systemKey) { skipped.push(`${path.basename(file)}: the system could not be detected`); continue; }
    const system = SYSTEM_BY_KEY.get(systemKey);
    const game = {
      id: crypto.randomUUID(), name: makeDisplayName(file), fileName: path.basename(file), path: file,
      extension, systemKey, system: system.family, systemName: system.name, size: stat.size,
      addedAt: new Date().toISOString(), lastPlayedAt: null, artworkPath: null
    };
    games.push(game); added.push(game);
  }
  await writeJson('library.json', games);
  return { added: added.map(serializeGame), skipped, count: games.length };
}

async function serializeGame(game) {
  let exists = false;
  try { exists = (await fsp.stat(game.path)).isFile(); } catch { exists = false; }
  return {
    id: game.id, name: game.name, fileName: game.fileName, extension: game.extension,
    systemKey: game.systemKey, system: game.system, systemName: game.systemName,
    size: game.size || 0, addedAt: game.addedAt, lastPlayedAt: game.lastPlayedAt || null,
    exists, favorite: game.favorite === true, artworkUrl: game.artworkPath ? `retro://dashboard/user-artwork/${game.id}?v=${encodeURIComponent(game.artworkUpdatedAt || '')}` : null
  };
}

async function getLibrary() {
  const games = await loadLibrary();
  return Promise.all(games.map(serializeGame));
}

async function exportLibraryBackup() {
  const games = await loadLibrary();
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Export Retro Dashboard library backup',
    defaultPath: path.join(app.getPath('documents'), `retro-dashboard-library-${timestamp}.json`),
    buttonLabel: 'Export Backup',
    filters: [{ name: 'JSON backup', extensions: ['json'] }]
  });
  if (result.canceled || !result.filePath) return null;
  const backup = {
    format: 'retro-dashboard-library-backup',
    formatVersion: 1,
    appVersion: app.getVersion(),
    exportedAt: new Date().toISOString(),
    includes: ['game titles', 'console assignments', 'original file locations', 'favorites', 'play history'],
    excludes: ['ROM contents', 'BIOS contents', 'cover-art image files', 'emulator save data'],
    games: games.map(game => ({
      id: game.id, name: game.name, fileName: game.fileName, path: game.path,
      extension: game.extension, systemKey: game.systemKey, size: game.size,
      addedAt: game.addedAt, lastPlayedAt: game.lastPlayedAt || null,
      favorite: game.favorite === true
    }))
  };
  await fsp.writeFile(result.filePath, `${JSON.stringify(backup, null, 2)}\n`, { encoding: 'utf8', mode: 0o600, flag: 'w' });
  return path.basename(result.filePath);
}

async function importLibraryBackup() {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Import Retro Dashboard library backup',
    properties: ['openFile'],
    filters: [{ name: 'Retro Dashboard JSON backup', extensions: ['json'] }]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const backupPath = result.filePaths[0];
  const info = await fsp.stat(backupPath);
  if (!info.isFile() || info.size > 5 * 1024 * 1024) throw new Error('The backup must be a JSON file smaller than 5 MB.');
  let backup;
  try { backup = JSON.parse(await fsp.readFile(backupPath, 'utf8')); }
  catch { throw new Error('The selected backup is not valid JSON. Your current library has not been changed.'); }
  if (!backup || typeof backup !== 'object' || backup.format !== 'retro-dashboard-library-backup' || backup.formatVersion !== 1 || !Array.isArray(backup.games)) {
    throw new Error('This file is not a supported Retro Dashboard library backup (format version 1). Your current library has not been changed.');
  }

  const prepared = normalizeBackupEntries(backup.games, { createId: () => crypto.randomUUID() });
  const current = await loadLibrary();
  const pathKey = value => {
    const normalized = String(value || '').replace(/\\/g, '/');
    return process.platform === 'win32' ? normalized.toLocaleLowerCase('en-US') : normalized;
  };
  const knownPaths = new Set();
  for (const game of current) {
    knownPaths.add(pathKey(game.path));
    try { knownPaths.add(pathKey(await fileIdentity(game.path))); } catch { /* Preserve missing paths as metadata. */ }
  }
  const knownIds = new Set(current.map(game => game.id));
  const added = [];
  const skipped = [...prepared.skipped];
  for (const restored of prepared.games) {
    const key = pathKey(restored.path);
    let identity = key;
    try { identity = pathKey(await fileIdentity(restored.path)); } catch { /* Preserve foreign-platform paths for later relinking. */ }
    const samePath = knownPaths.has(key) || knownPaths.has(identity);
    if (samePath) { skipped.push(`${restored.name}: already in your library`); continue; }
    if (knownIds.has(restored.id)) {
      do { restored.id = crypto.randomUUID(); } while (knownIds.has(restored.id));
    }
    if (restored.extension === 'cue') {
      try { await validateCueSheet(restored.path); }
      catch (error) {
        // Missing files can be restored and relinked later; an existing but unsafe CUE must not be accepted.
        try {
          const cueStat = await fsp.stat(restored.path);
          if (cueStat.isFile()) { skipped.push(`${restored.name}: ${error.message}`); continue; }
        } catch { /* A missing path is valid backup metadata and can be relinked later. */ }
      }
    }
    const system = SYSTEM_BY_KEY.get(restored.systemKey);
    restored.system = system.family;
    restored.systemName = system.name;
    restored.artworkPath = null;
    restored.artworkUpdatedAt = null;
    current.push(restored);
    knownPaths.add(key);
    knownPaths.add(identity);
    knownIds.add(restored.id);
    added.push(restored);
  }
  if (added.length) await writeJson('library.json', current);
  return { added: await Promise.all(added.map(serializeGame)), skipped, count: current.length };
}

async function updateGame(id, changes) {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new Error('Invalid game details');
  const games = await loadLibrary();
  const game = games.find(item => item.id === id);
  if (!game) throw new Error('Game not found');
  if (typeof changes.name === 'string') game.name = changes.name.trim().slice(0, 90) || game.name;
  if (typeof changes.favorite === 'boolean') game.favorite = changes.favorite;
  if (typeof changes.systemKey === 'string') {
    const system = SYSTEM_BY_KEY.get(changes.systemKey);
    if (!system) throw new Error('Unknown console system');
    if (!isSystemCompatible(game.path, system.key)) throw new Error(`${game.fileName} is not a supported file type for ${system.name}. ISO images can be assigned to PlayStation or PSP.`);
    game.systemKey = system.key; game.system = system.family; game.systemName = system.name;
  }
  await writeJson('library.json', games);
  return serializeGame(game);
}

async function removeGame(id) {
  const games = await loadLibrary();
  const game = games.find(item => item.id === id);
  const next = games.filter(item => item.id !== id);
  await writeJson('library.json', next);
  if (game?.artworkPath) await deleteStoredArtwork(game.artworkPath);
  return Promise.all(next.map(serializeGame));
}

async function relinkGame(id) {
  const games = await loadLibrary();
  const game = games.find(item => item.id === id);
  if (!game) throw new Error('Game not found');
  const result = await dialog.showOpenDialog(mainWindow, {
    title: `Locate ${game.name}`,
    properties: ['openFile'],
    filters: [{ name: 'Supported game files', extensions: [...ALLOWED_EXTENSIONS] }, { name: 'All files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const file = result.filePaths[0], extension = extensionOf(file);
  if (!ALLOWED_EXTENSIONS.has(extension) || extension === 'bin') throw new Error('Choose a supported game file (for PlayStation multi-track games, choose the CUE sheet).');
  const stat = await fsp.stat(file);
  if (!stat.isFile()) throw new Error('Selected path is not a file');
  const detected = extension === 'iso' && game.systemKey === 'psp' ? 'psp' : detectSystem(file);
  if (extension === 'cue') await validateCueSheet(file);
  const identity = await fileIdentity(file);
  let duplicate = null;
  for (const item of games) {
    if (item.id !== id && item.path && await fileIdentity(item.path) === identity) { duplicate = item; break; }
  }
  if (duplicate) throw new Error(`That file is already in your library as “${duplicate.name}”.`);
  game.path = file; game.fileName = path.basename(file); game.extension = extension; game.size = stat.size;
  if (detected) { const system = SYSTEM_BY_KEY.get(detected); game.systemKey = detected; game.system = system.family; game.systemName = system.name; }
  await writeJson('library.json', games);
  return serializeGame(game);
}

async function setArtwork(id) {
  const games = await loadLibrary();
  const game = games.find(item => item.id === id);
  if (!game) throw new Error('Game not found');
  const result = await dialog.showOpenDialog(mainWindow, {
    title: `Choose cover art for ${game.name}`,
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: [...ART_EXTENSIONS] }]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const source = result.filePaths[0], extension = extensionOf(source);
  if (!ART_EXTENSIONS.has(extension)) throw new Error('Choose a PNG, JPG, WEBP, or GIF image');
  const stat = await fsp.stat(source);
  if (!stat.isFile() || stat.size > 12 * 1024 * 1024) throw new Error('Cover art must be a file smaller than 12 MB');
  const previousArtwork = game.artworkPath;
  const destination = path.join(await getArtworkRoot(), `${game.id}-${crypto.randomUUID()}.${extension}`);
  await fsp.copyFile(source, destination);
  game.artworkPath = destination;
  game.artworkUpdatedAt = new Date().toISOString();
  try { await writeJson('library.json', games); }
  catch (error) {
    game.artworkPath = previousArtwork;
    await fsp.rm(destination, { force: true }).catch(() => {});
    throw error;
  }
  if (previousArtwork && previousArtwork !== destination) await deleteStoredArtwork(previousArtwork);
  return serializeGame(game);
}

async function clearArtwork(id) {
  const games = await loadLibrary();
  const game = games.find(item => item.id === id);
  if (!game) throw new Error('Game not found');
  const previousArtwork = game.artworkPath;
  game.artworkPath = null; game.artworkUpdatedAt = null;
  await writeJson('library.json', games);
  if (previousArtwork) await deleteStoredArtwork(previousArtwork);
  return serializeGame(game);
}

async function chooseBios(systemKey) {
  if (systemKey !== 'psx') throw new Error('Unsupported BIOS slot');
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose your PlayStation BIOS', properties: ['openFile'],
    filters: [{ name: 'BIOS files', extensions: ['bin', 'rom', 'bios'] }, { name: 'All files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const stat = await fsp.stat(result.filePaths[0]);
  if (!stat.isFile()) throw new Error('Selected BIOS is not a file');
  const settings = await loadSettings();
  if (!settings.bios) settings.bios = {};
  settings.bios.psx = result.filePaths[0];
  await writeJson('settings.json', settings);
  return path.basename(result.filePaths[0]);
}

async function clearBios() {
  const settings = await loadSettings();
  if (settings.bios && typeof settings.bios === 'object') delete settings.bios.psx;
  if (settings.bios && !Object.keys(settings.bios).length) delete settings.bios;
  await writeJson('settings.json', settings);
  return true;
}

async function getSettings() {
  const stored = await loadSettings();
  const biosPath = typeof stored?.bios?.psx === 'string' ? stored.bios.psx : '';
  if (!biosPath) return { bios: null, biosExists: false };
  try { const stat = await fsp.stat(biosPath); return { bios: path.basename(biosPath), biosExists: stat.isFile() }; }
  catch { return { bios: path.basename(biosPath), biosExists: false }; }
}

async function launchGameInternal(id) {
  const games = await loadLibrary();
  const game = games.find(item => item.id === id);
  if (!game) throw new Error('Game not found in library');
  const system = SYSTEM_BY_KEY.get(game.systemKey);
  if (!system?.core) throw new Error(`${system?.name || 'This system'} is recognized but its emulator is not implemented yet.`);
  if (game.extension === 'bin') throw new Error('Import the matching PlayStation CUE sheet instead of a standalone BIN track.');
  const gameStat = await fsp.stat(game.path);
  if (!gameStat.isFile()) throw new Error('The selected game path is not a file. Relink the game to a valid file.');
  if (game.extension === 'cue') await validateCueSheet(game.path);
  game.lastPlayedAt = new Date().toISOString();
  await writeJson('library.json', games);
  if (playerWindow && !playerWindow.isDestroyed()) {
    const previousPlayer = playerWindow;
    await new Promise(resolve => { previousPlayer.once('closed', resolve); previousPlayer.close(); });
  }
  activeRomGameId = game.id;
  activeRomToken = crypto.randomBytes(32).toString('hex');
  activePlayerToken = crypto.randomBytes(32).toString('hex');
  const playerUrl = `http://127.0.0.1:${playerPort}/play/${game.id}?key=${activePlayerToken}`;
  const nextPlayerWindow = new BrowserWindow({
    width: 1280, height: 800, minWidth: 720, minHeight: 480,
    backgroundColor: '#020503', title: `${game.name} — Retro Dashboard`, autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true }
  });
  playerWindow = nextPlayerWindow;
  nextPlayerWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  nextPlayerWindow.webContents.on('will-navigate', (event, target) => { if (target !== playerUrl) event.preventDefault(); });
  nextPlayerWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11' || (input.key === 'Enter' && input.alt)) { event.preventDefault(); nextPlayerWindow.setFullScreen(!nextPlayerWindow.isFullScreen()); }
    else if (input.key === 'Escape' && nextPlayerWindow.isFullScreen()) { event.preventDefault(); nextPlayerWindow.setFullScreen(false); }
  });
  nextPlayerWindow.on('closed', () => {
    if (playerWindow === nextPlayerWindow) playerWindow = null;
    if (activeRomGameId === game.id) { activeRomGameId = null; activeRomToken = ''; activePlayerToken = ''; }
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('player:closed');
  });
  try {
    await nextPlayerWindow.loadURL(playerUrl);
    return true;
  } catch (error) {
    if (!nextPlayerWindow.isDestroyed()) nextPlayerWindow.destroy();
    if (playerWindow === nextPlayerWindow) playerWindow = null;
    throw new Error(`The emulator player could not open: ${error.message}`);
  }
}

let launchInProgress = false;
async function launchGame(id) {
  if (launchInProgress) throw new Error('A game is already starting. Please wait for it to finish loading.');
  launchInProgress = true;
  try { return await launchGameInternal(id); }
  finally { launchInProgress = false; }
}

async function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1360, height: 860, minWidth: 720, minHeight: 540,
    backgroundColor: '#06110b', title: 'Retro Dashboard', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true }
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, target) => { if (!target.startsWith('retro://dashboard/')) event.preventDefault(); });
  mainWindow.on('closed', () => { mainWindow = null; });
  await mainWindow.loadURL('retro://dashboard/index.html');
}

app.whenReady().then(async () => {
  if (!hasSingleInstanceLock) return;
  await ensureDataFolders();
  await protocol.handle('retro', handleAppProtocol);
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  // Deny permission checks as well as requests; the app and emulator do not need device/browser permissions.
  session.defaultSession.setPermissionCheckHandler(() => false);
  await Promise.all([startRomServer(), startPlayerServer()]);
  await createMainWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) void createMainWindow(); });
}).catch(error => { console.error(error); dialog.showErrorBox('Retro Dashboard could not start', `${error.message}\n\nYour local game files have not been changed.`); app.quit(); });

app.on('before-quit', () => {
  if (romServer) romServer.close();
  if (playerServer) playerServer.close();
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

handle('library:get', getLibrary);
handle('library:export-backup', exportLibraryBackup);
handle('library:import-backup', importLibraryBackup);
handle('library:import', paths => importPaths(Array.isArray(paths) ? paths : []));
handle('library:remove', removeGame);
handle('library:update', updateGame);
handle('library:relink', relinkGame);
handle('library:artwork', setArtwork);
handle('library:clear-artwork', clearArtwork);
handle('files:pick-games', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Add games', properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Supported game files', extensions: [...ALLOWED_EXTENSIONS] }, { name: 'All files', extensions: ['*'] }]
  });
  return result.canceled ? [] : result.filePaths;
});
handle('files:scan-game-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Scan a folder for games', properties: ['openDirectory']
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const scan = await scanGameFolder(result.filePaths[0]);
  const imported = await importPaths(scan.files);
  return {
    ...imported,
    skipped: [...scan.skipped, ...imported.skipped],
    scanned: scan.examined,
    scanTruncated: scan.truncated
  };
});
handle('files:pick-bios', chooseBios);
handle('files:clear-bios', clearBios);
handle('files:get-settings', getSettings);
handle('emulator:launch', launchGame);
handle('emulator:close', () => { if (playerWindow && !playerWindow.isDestroyed()) playerWindow.close(); return true; });
