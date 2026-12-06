'use strict';

const path = require('node:path');

const SYSTEMS = Object.freeze([
  { key: 'nes', name: 'Nintendo Entertainment System', short: 'NES', family: 'Nintendo', core: 'nes', extensions: ['nes'], status: 'ready' },
  { key: 'snes', name: 'Super Nintendo', short: 'SNES', family: 'Nintendo', core: 'snes', extensions: ['sfc', 'smc'], status: 'ready' },
  { key: 'gb', name: 'Game Boy', short: 'GB', family: 'Nintendo', core: 'gb', extensions: ['gb'], status: 'ready' },
  { key: 'gbc', name: 'Game Boy Color', short: 'GBC', family: 'Nintendo', core: 'gb', extensions: ['gbc'], status: 'ready' },
  { key: 'gba', name: 'Game Boy Advance', short: 'GBA', family: 'Nintendo', core: 'gba', extensions: ['gba'], status: 'ready' },
  { key: 'n64', name: 'Nintendo 64', short: 'N64', family: 'Nintendo', core: 'n64', extensions: ['n64', 'z64', 'v64'], status: 'ready' },
  { key: 'nds', name: 'Nintendo DS', short: 'NDS', family: 'Nintendo', core: 'nds', extensions: ['nds'], status: 'ready' },
  { key: 'genesis', name: 'Sega Genesis / Mega Drive', short: 'GENESIS', family: 'Sega', core: 'segaMD', extensions: ['gen', 'md'], status: 'ready' },
  { key: 'ps1', name: 'PlayStation', short: 'PS1', family: 'PlayStation', core: 'psx', extensions: ['cue', 'chd', 'iso'], status: 'ready' },
  { key: 'psp', name: 'PlayStation Portable', short: 'PSP', family: 'PlayStation', core: 'psp', extensions: ['cso', 'pbp'], status: 'experimental' },
  { key: 'dreamcast', name: 'Dreamcast', short: 'DC', family: 'Sega', core: null, extensions: ['cdi', 'gdi'], status: 'coming-soon' }
]);

const EXTENSION_TO_SYSTEM = new Map();
for (const system of SYSTEMS) {
  for (const extension of system.extensions) EXTENSION_TO_SYSTEM.set(extension, system.key);
}

function extensionOf(filePath) {
  return path.extname(String(filePath || '')).slice(1).toLowerCase();
}

function detectSystem(filePath) {
  const extension = extensionOf(filePath);
  if (extension === 'iso') return 'ps1'; // ISO is ambiguous; users can change this in game details.
  if (extension === 'bin') return null; // Usually a PlayStation track; import the matching CUE instead.
  return EXTENSION_TO_SYSTEM.get(extension) || null;
}

function isSystemCompatible(filePath, systemKey) {
  const extension = extensionOf(filePath);
  if (extension === 'iso') return systemKey === 'ps1' || systemKey === 'psp';
  if (extension === 'bin') return systemKey === 'ps1';
  return detectSystem(filePath) === systemKey;
}


function resolveSystemKey(filePath, legacySystemName = '', currentKey = '') {
  if (SYSTEMS.some(system => system.key === currentKey)) return currentKey;
  const detected = detectSystem(filePath);
  if (detected) return detected;
  const legacyName = String(legacySystemName || '').toLowerCase();
  const legacyMap = [
    ['nintendo 64', 'n64'], ['game boy advance', 'gba'], ['game boy color', 'gbc'],
    ['game boy', 'gb'], ['nintendo ds', 'nds'], ['super nintendo', 'snes'],
    ['genesis', 'genesis'], ['mega drive', 'genesis'], ['playstation', 'ps1'],
    ['dreamcast', 'dreamcast'], ['nes', 'nes']
  ];
  return legacyMap.find(([label]) => legacyName.includes(label))?.[1] || null;
}

function makeDisplayName(filePath) {
  const raw = path.basename(String(filePath || ''), path.extname(String(filePath || '')));
  return raw.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'Untitled game';
}

function isSafeCueTrackName(name) {
  if (typeof name !== 'string' || !name.trim()) return false;
  const normalized = name.trim().replace(/\\/g, '/');
  return !normalized.startsWith('/') && !normalized.includes('/') && !normalized.includes('..') && !normalized.includes(':');
}

function parseCueFiles(cueText) {
  if (typeof cueText !== 'string') throw new TypeError('CUE sheet must be text');
  if (cueText.length > 1024 * 1024) throw new Error('CUE sheet is too large');
  const files = [];
  const pattern = /^\s*FILE\s+(?:"([^"]+)"|([^\s]+))\s+(?:BINARY|MOTOROLA|WAVE|MP3|AIFF|FLAC)\s*$/gim;
  let match;
  while ((match = pattern.exec(cueText)) !== null) {
    const name = (match[1] || match[2] || '').trim();
    if (!isSafeCueTrackName(name)) throw new Error(`Unsafe CUE track path: ${name}`);
    files.push(name);
  }
  if (!files.length) throw new Error('No supported FILE entries were found in this CUE sheet');
  return [...new Set(files)];
}

async function validateCueSheet(filePath) {
  const fs = require('node:fs/promises');
  const cuePath = await fs.realpath(filePath);
  const cueDirectory = path.dirname(cuePath);
  const cueInfo = await fs.stat(cuePath);
  if (!cueInfo.isFile() || cueInfo.size > 1024 * 1024) throw new Error('CUE sheet must be a file smaller than 1 MB');
  const cueText = await fs.readFile(cuePath, 'utf8');
  const tracks = parseCueFiles(cueText);
  for (const track of tracks) {
    const resolved = await fs.realpath(path.join(cueDirectory, track));
    const stat = await fs.stat(resolved);
    if (path.dirname(resolved) !== cueDirectory || !stat.isFile()) {
      throw new Error(`Missing or unsafe CUE track: ${track}`);
    }
  }
  return { cuePath, cueDirectory, cueText, tracks };
}

function rewriteCueSheet(cueText, makeUrl) {
  parseCueFiles(cueText);
  return cueText.replace(/^(\s*FILE\s+)(?:"([^"]+)"|([^\s]+))(\s+(?:BINARY|MOTOROLA|WAVE|MP3|AIFF|FLAC)\s*)$/gim,
    (_line, prefix, quotedName, bareName, suffix) => {
      const name = (quotedName || bareName).trim();
      return `${prefix}"${makeUrl(name)}"${suffix}`;
    });
}

function parseByteRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(String(header).trim());
  if (!match || (!match[1] && !match[2])) return { invalid: true };
  let start, end;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return { invalid: true };
    start = Math.max(0, size - suffix); end = size - 1;
  } else {
    start = Number(match[1]); end = match[2] ? Number(match[2]) : size - 1;
  }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= size) return { invalid: true };
  return { start, end: Math.min(end, size - 1) };
}


const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeLibraryEntries(input, options = {}) {
  if (!Array.isArray(input)) throw new TypeError('The saved library must be a list');
  const createId = typeof options.createId === 'function' ? options.createId : () => require('node:crypto').randomUUID();
  const now = typeof options.now === 'string' ? options.now : new Date().toISOString();
  const seenIds = new Set();
  const reservedIds = new Set(input.filter(row => row && typeof row === 'object' && !Array.isArray(row) && typeof row.id === 'string' && UUID_PATTERN.test(row.id)).map(row => row.id));
  const nextUniqueId = () => {
    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = createId();
      if (typeof candidate === 'string' && UUID_PATTERN.test(candidate) && !seenIds.has(candidate) && !reservedIds.has(candidate)) return candidate;
    }
    throw new Error('Could not create a unique game identifier');
  };
  let changed = false;
  let dropped = 0;
  const games = [];

  for (const source of input) {
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
      changed = true;
      dropped++;
      continue;
    }

    const game = {};
    const storedId = typeof source.id === 'string' && UUID_PATTERN.test(source.id) ? source.id : '';
    game.id = storedId && !seenIds.has(storedId) ? storedId : nextUniqueId();
    if (game.id !== source.id) changed = true;
    seenIds.add(game.id);

    const originalPath = typeof source.path === 'string' && path.isAbsolute(source.path) ? source.path : '';
    game.path = originalPath;
    if (game.path !== source.path) changed = true;

    const originalFileName = typeof source.fileName === 'string' && source.fileName.trim()
      ? path.basename(source.fileName.trim().replace(/\\/g, '/'))
      : path.basename(originalPath || 'missing-game');
    game.fileName = originalFileName;
    if (game.fileName !== source.fileName) changed = true;

    const detectedExtension = extensionOf(originalPath || game.fileName);
    game.extension = detectedExtension;
    if (game.extension !== source.extension) changed = true;

    const legacySystemName = typeof source.systemName === 'string' ? source.systemName : '';
    const preferredSystemKey = typeof source.systemKey === 'string' ? source.systemKey : '';
    game.systemKey = resolveSystemKey(originalPath || game.fileName, legacySystemName, preferredSystemKey) || 'nes';
    const system = SYSTEMS.find(item => item.key === game.systemKey) || SYSTEMS[0];
    game.system = system.family;
    game.systemName = system.name;
    if (game.systemKey !== source.systemKey || game.system !== source.system || game.systemName !== source.systemName) changed = true;

    const originalName = typeof source.name === 'string' ? source.name.trim().slice(0, 90) : '';
    game.name = originalName || makeDisplayName(originalPath || game.fileName || 'Untitled game');
    if (game.name !== source.name) changed = true;

    game.size = Number.isSafeInteger(source.size) && source.size >= 0 ? source.size : 0;
    if (game.size !== source.size) changed = true;
    game.addedAt = typeof source.addedAt === 'string' && source.addedAt ? source.addedAt : now;
    if (game.addedAt !== source.addedAt) changed = true;
    game.lastPlayedAt = typeof source.lastPlayedAt === 'string' ? source.lastPlayedAt : null;
    if (game.lastPlayedAt !== source.lastPlayedAt) changed = true;
    game.favorite = source.favorite === true;
    if (game.favorite !== source.favorite) changed = true;
    game.artworkPath = typeof source.artworkPath === 'string' ? source.artworkPath : null;
    if (game.artworkPath !== source.artworkPath) changed = true;
    game.artworkUpdatedAt = typeof source.artworkUpdatedAt === 'string' ? source.artworkUpdatedAt : null;
    if (game.artworkUpdatedAt !== source.artworkUpdatedAt) changed = true;

    games.push(game);
  }
  if (games.length !== input.length) changed = true;
  return { games, changed, dropped };
}


function normalizeBackupEntries(input, options = {}) {
  if (!Array.isArray(input)) throw new TypeError('The backup does not contain a game list');
  if (input.length > 10000) throw new Error('This backup contains too many game entries (maximum 10,000)');
  const createId = typeof options.createId === 'function' ? options.createId : () => require('node:crypto').randomUUID();
  const now = typeof options.now === 'string' ? options.now : new Date().toISOString();
  const ids = new Set();
  const games = [];
  const skipped = [];
  const systems = new Map(SYSTEMS.map(system => [system.key, system]));
  const portablePathInfo = value => {
    const normalized = value.replace(/\\/g, '/');
    const base = normalized.slice(normalized.lastIndexOf('/') + 1);
    const dot = base.lastIndexOf('.');
    return { base, extension: dot > 0 ? base.slice(dot + 1).toLowerCase() : '' };
  };
  const validDate = value => typeof value === 'string' && value.length <= 64 && Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString() : null;
  const freshId = () => {
    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = createId();
      if (typeof candidate === 'string' && UUID_PATTERN.test(candidate) && !ids.has(candidate)) return candidate;
    }
    throw new Error('Could not create a unique ID while restoring the backup');
  };

  for (let index = 0; index < input.length; index++) {
    const source = input[index];
    const label = source && typeof source.name === 'string' && source.name.trim()
      ? source.name.trim().slice(0, 90) : `Entry ${index + 1}`;
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
      skipped.push(`${label}: invalid game entry`);
      continue;
    }
    const filePath = typeof source.path === 'string' ? source.path.trim() : '';
    const absolute = filePath && filePath.length <= 4096 && !/[\u0000-\u001f\u007f]/.test(filePath)
      && (path.isAbsolute(filePath) || path.win32.isAbsolute(filePath));
    if (!absolute) { skipped.push(`${label}: backup path is invalid or not absolute`); continue; }
    const { base, extension } = portablePathInfo(filePath);
    const system = systems.get(source.systemKey);
    const compatible = system && (system.extensions.includes(extension) || (extension === 'iso' && ['ps1', 'psp'].includes(system.key)));
    if (!extension || extension === 'bin' || !compatible) {
      skipped.push(`${label}: unsupported or incompatible file type / console assignment`);
      continue;
    }
    const rawId = typeof source.id === 'string' && UUID_PATTERN.test(source.id) ? source.id : '';
    const id = rawId && !ids.has(rawId) ? rawId : freshId();
    ids.add(id);
    const name = (typeof source.name === 'string' ? source.name.trim() : '').slice(0, 90) || base.slice(0, 90) || 'Untitled game';
    games.push({
      id, name, fileName: base || 'missing-game', path: filePath,
      extension, systemKey: system.key, system: system.family, systemName: system.name,
      size: Number.isSafeInteger(source.size) && source.size >= 0 ? source.size : 0,
      addedAt: validDate(source.addedAt) || now,
      lastPlayedAt: validDate(source.lastPlayedAt),
      favorite: source.favorite === true,
      artworkPath: null,
      artworkUpdatedAt: null
    });
  }
  return { games, skipped };
}


async function scanGameFolder(folderPath, options = {}) {
  const fs = require('node:fs/promises');
  if (typeof folderPath !== 'string' || !path.isAbsolute(folderPath)) {
    throw new TypeError('Choose an absolute folder path to scan');
  }
  const rootInfo = await fs.lstat(folderPath);
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) {
    throw new Error('The selected scan location must be a real folder, not a symbolic link');
  }
  const root = await fs.realpath(folderPath);
  const allowed = new Set(SYSTEMS.flatMap(system => system.extensions));
  const maxEntries = Number.isSafeInteger(options.maxEntries) && options.maxEntries > 0
    ? Math.min(options.maxEntries, 50000) : 20000;
  const maxDepth = Number.isSafeInteger(options.maxDepth) && options.maxDepth >= 0
    ? Math.min(options.maxDepth, 32) : 12;
  const queue = [{ directory: root, depth: 0 }];
  const files = [];
  const skipped = [];
  let queueIndex = 0;
  let examined = 0;
  let truncated = false;

  while (queueIndex < queue.length) {
    const current = queue[queueIndex++];
    let entries;
    try {
      const directoryInfo = await fs.lstat(current.directory);
      if (!directoryInfo.isDirectory() || directoryInfo.isSymbolicLink()) {
        skipped.push(`${path.relative(root, current.directory) || path.basename(root)}: symbolic or non-directory paths are skipped`);
        continue;
      }
      const realDirectory = await fs.realpath(current.directory);
      const directoryRelative = path.relative(root, realDirectory);
      if (directoryRelative === '..' || directoryRelative.startsWith(`..${path.sep}`) || path.isAbsolute(directoryRelative)) {
        skipped.push(`${path.relative(root, current.directory)}: resolved outside the selected folder`);
        continue;
      }
      entries = await fs.readdir(realDirectory, { withFileTypes: true });
      entries.sort((a, b) => a.name.localeCompare(b.name));
    } catch (error) {
      skipped.push(`${path.relative(root, current.directory) || path.basename(root)}: could not read folder (${error.code || 'error'})`);
      continue;
    }

    for (const entry of entries) {
      if (examined >= maxEntries) { truncated = true; break; }
      examined++;
      const candidate = path.join(current.directory, entry.name);
      const label = path.relative(root, candidate) || entry.name;
      if (entry.isSymbolicLink()) {
        skipped.push(`${label}: symbolic links are skipped`);
        continue;
      }
      if (entry.isDirectory()) {
        if (current.depth >= maxDepth) {
          skipped.push(`${label}: maximum folder depth reached`);
          continue;
        }
        queue.push({ directory: candidate, depth: current.depth + 1 });
        continue;
      }
      if (!entry.isFile()) continue;
      const extension = extensionOf(candidate);
      if (!allowed.has(extension) || extension === 'bin') continue;

      try {
        const info = await fs.lstat(candidate);
        if (!info.isFile() || info.isSymbolicLink()) {
          skipped.push(`${label}: not a regular file`);
          continue;
        }
        const real = await fs.realpath(candidate);
        const relative = path.relative(root, real);
        if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
          skipped.push(`${label}: resolved outside the selected folder`);
          continue;
        }
        files.push(real);
      } catch (error) {
        skipped.push(`${label}: could not inspect file (${error.code || 'error'})`);
      }
    }
    if (truncated) break;
  }

  files.sort((a, b) => a.localeCompare(b));
  return { files, skipped, examined, truncated, maxEntries, maxDepth };
}

function normalizeSettings(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { settings: {}, changed: true };
  const settings = { ...input };
  let changed = false;
  if (Object.prototype.hasOwnProperty.call(settings, 'bios')) {
    const sourceBios = settings.bios;
    if (!sourceBios || typeof sourceBios !== 'object' || Array.isArray(sourceBios)) {
      delete settings.bios;
      changed = true;
    } else {
      const bios = { ...sourceBios };
      if (typeof bios.psx !== 'string' || !path.isAbsolute(bios.psx)) {
        if (Object.prototype.hasOwnProperty.call(bios, 'psx')) changed = true;
        delete bios.psx;
      }
      if (Object.keys(bios).length) settings.bios = bios;
      else { delete settings.bios; changed = true; }
    }
  }
  return { settings, changed };
}

function stableGameNumericId(gameId) {
  const digest = require('node:crypto').createHash('sha256').update(String(gameId)).digest();
  // 52 bits stay inside JavaScript's safe-integer range while making collisions
  // vanishingly unlikely for a normal desktop game library.
  const value = digest.readUIntBE(0, 6);
  return value || 1;
}

function isValidTcpPort(value) {
  return Number.isInteger(value) && value >= 1024 && value <= 65535;
}

function isExpectedLoopbackHost(hostHeader, expectedPort) {
  if (typeof hostHeader !== 'string' || !isValidTcpPort(expectedPort)) return false;
  try {
    const parsed = new URL(`http://${hostHeader}`);
    return parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1'
      && parsed.port === String(expectedPort) && parsed.username === '' && parsed.password === ''
      && parsed.pathname === '/' && parsed.search === '' && parsed.hash === '';
  } catch { return false; }
}

function isAllowedPlayerExitRequest(method, origin, expectedOrigin, tokenIsValid, bodyIsEmpty = true) {
  return method === 'POST' && typeof origin === 'string' && origin === expectedOrigin && tokenIsValid === true && bodyIsEmpty === true;
}

function scriptJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

module.exports = { SYSTEMS, EXTENSION_TO_SYSTEM, extensionOf, detectSystem, isSystemCompatible, resolveSystemKey, makeDisplayName, isSafeCueTrackName, parseCueFiles, validateCueSheet, rewriteCueSheet, parseByteRange, normalizeLibraryEntries, normalizeBackupEntries, scriptJson, stableGameNumericId, isValidTcpPort, isExpectedLoopbackHost, normalizeSettings, isAllowedPlayerExitRequest, scanGameFolder };
