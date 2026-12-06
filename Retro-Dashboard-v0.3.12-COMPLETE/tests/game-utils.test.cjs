'use strict';
const test = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const {
  SYSTEMS, detectSystem, isSystemCompatible, resolveSystemKey, makeDisplayName, parseCueFiles, validateCueSheet, rewriteCueSheet,
  isSafeCueTrackName, parseByteRange, normalizeLibraryEntries, normalizeBackupEntries, scriptJson, stableGameNumericId, isValidTcpPort, isExpectedLoopbackHost, normalizeSettings, isAllowedPlayerExitRequest, scanGameFolder
} = require('../src/game-utils.cjs');

test('all requested systems are documented with explicit status', () => {
  const keys = SYSTEMS.map(x => x.key);
  for (const key of ['nes','snes','gb','gbc','gba','n64','nds','genesis','ps1','psp','dreamcast']) assert.ok(keys.includes(key));
  assert.equal(SYSTEMS.find(x => x.key === 'dreamcast').status, 'coming-soon');
  assert.equal(SYSTEMS.find(x => x.key === 'psp').status, 'experimental');
});


test('Game Boy and Game Boy Color use the documented shared gb core', () => {
  const gb = SYSTEMS.find(system => system.key === 'gb');
  const gbc = SYSTEMS.find(system => system.key === 'gbc');
  assert.equal(gb.core, 'gb');
  assert.equal(gbc.core, 'gb');
  assert.equal(detectSystem('pokemon-crystal.gbc'), 'gbc');
});

test('file extension detection handles supported cartridge and disc types', () => {
  assert.equal(detectSystem('/games/Metroid.NES'), 'nes');
  assert.equal(detectSystem('/games/something.z64'), 'n64');
  assert.equal(detectSystem('/games/game.cso'), 'psp');
  assert.equal(detectSystem('/games/disc.cue'), 'ps1');
  assert.equal(detectSystem('/games/disc.bin'), null);
});

test('ISO defaults to PS1 but remains editable because it is ambiguous', () => {
  assert.equal(detectSystem('image.iso'), 'ps1');
  assert.equal(isSystemCompatible('image.iso', 'ps1'), true);
  assert.equal(isSystemCompatible('image.iso', 'psp'), true);
  assert.equal(isSystemCompatible('image.iso', 'nes'), false);
  assert.equal(isSystemCompatible('game.nes', 'ps1'), false);
});

test('v0.2 library system labels migrate to stable system keys', () => {
  assert.equal(resolveSystemKey('unknown.rom', 'Nintendo 64'), 'n64');
  assert.equal(resolveSystemKey('unknown.rom', 'Game Boy Advance'), 'gba');
  assert.equal(resolveSystemKey('unknown.rom', 'Dreamcast (not supported yet)'), 'dreamcast');
  assert.equal(resolveSystemKey('game.gba', 'Nintendo', 'gba'), 'gba');
});

test('display names remove separators without losing readable words', () => {
  assert.equal(makeDisplayName('/roms/Super_Mario.World.sfc'), 'Super Mario World');
});

test('CUE parser extracts unique companion tracks', () => {
  const cue = 'FILE "disc track 01.bin" BINARY\n  TRACK 01 MODE1/2352\nFILE disc02.bin BINARY\n';
  assert.deepEqual(parseCueFiles(cue), ['disc track 01.bin', 'disc02.bin']);
});

test('CUE parser rejects traversal and nested path references', () => {
  assert.equal(isSafeCueTrackName('../secret.bin'), false);
  assert.equal(isSafeCueTrackName('subdir/track.bin'), false);
  assert.throws(() => parseCueFiles('FILE "../secret.bin" BINARY'), /Unsafe/);
});

test('CUE rewriting gives every companion an explicit authorized URL', () => {
  const result = rewriteCueSheet('FILE "track one.bin" BINARY\nTRACK 01 MODE1/2352', name => `http://127.0.0.1/track/${encodeURIComponent(name)}?token=x`);
  assert.match(result, /http:\/\/127\.0\.0\.1\/track\/track%20one\.bin\?token=x/);
  assert.match(result, /TRACK 01 MODE1/);
});

test('byte ranges support standard, open-ended, and suffix ranges', () => {
  assert.deepEqual(parseByteRange('bytes=10-19', 100), { start: 10, end: 19 });
  assert.deepEqual(parseByteRange('bytes=90-', 100), { start: 90, end: 99 });
  assert.deepEqual(parseByteRange('bytes=-10', 100), { start: 90, end: 99 });
  assert.deepEqual(parseByteRange('bytes=100-110', 100), { invalid: true });
});

test('per-game emulator IDs are stable, numeric, and safe integers', () => {
  const id = '123e4567-e89b-42d3-a456-426614174000';
  const first = stableGameNumericId(id);
  assert.equal(first, stableGameNumericId(id));
  assert.equal(Number.isSafeInteger(first), true);
  assert.ok(first > 0);
  assert.notEqual(first, stableGameNumericId('223e4567-e89b-42d3-a456-426614174000'));
});

test('settings normalization preserves valid BIOS paths and removes malformed settings', () => {
  const valid = normalizeSettings({ theme: 'dark', bios: { psx: '/bios/scph.bin' } });
  assert.equal(valid.changed, false);
  assert.deepEqual(valid.settings, { theme: 'dark', bios: { psx: '/bios/scph.bin' } });

  const invalid = normalizeSettings({ theme: 'dark', bios: ['not', 'an object'] });
  assert.equal(invalid.changed, true);
  assert.deepEqual(invalid.settings, { theme: 'dark' });

  const badPath = normalizeSettings({ bios: { psx: '../bios.bin' } });
  assert.equal(badPath.changed, true);
  assert.deepEqual(badPath.settings, {});
  assert.equal(normalizeSettings(null).changed, true);
});

test('saved player-server ports are validated before reuse', () => {
  for (const port of [1024, 3000, 65535]) assert.equal(isValidTcpPort(port), true);
  for (const port of [0, 80, 65536, -1, '3000', null, 3.14]) assert.equal(isValidTcpPort(port), false);
});

test('script JSON cannot terminate its containing script element', () => {
  const encoded = scriptJson({ name: '</script><script>alert(1)</script>' });
  assert.ok(!encoded.includes('</script>'));
  assert.match(encoded, /\\u003c/);
});


test('saved library normalization drops malformed rows and repairs invalid metadata', () => {
  const ids = [
    '123e4567-e89b-42d3-a456-426614174000',
    '223e4567-e89b-42d3-a456-426614174000',
    '323e4567-e89b-42d3-a456-426614174000'
  ];
  let index = 0;
  const result = normalizeLibraryEntries([
    null,
    ['not', 'a game'],
    {
      id: 'bad-id', path: '/roms/Crystal.gbc', fileName: '../Crystal.gbc', name: '  Crystal  ',
      extension: 'exe', systemKey: 'gbc', size: -9, addedAt: '', artworkPath: 7
    },
    {
      id: '123e4567-e89b-42d3-a456-426614174000', path: '/roms/other.gba',
      name: 'Other', systemName: 'Game Boy Advance', addedAt: '2026-01-01T00:00:00.000Z'
    },
    { id: '123e4567-e89b-42d3-a456-426614174000', path: '/roms/duplicate.nes', name: 'Duplicate' }
  ], {
    createId: () => ids[index++],
    now: '2026-11-09T10:00:00.000Z'
  });
  assert.equal(result.changed, true);
  assert.equal(result.dropped, 2);
  assert.equal(result.games.length, 3);
  assert.equal(result.games[0].name, 'Crystal');
  assert.equal(result.games[0].fileName, 'Crystal.gbc');
  assert.equal(result.games[0].extension, 'gbc');
  assert.equal(result.games[0].systemKey, 'gbc');
  assert.equal(result.games[0].size, 0);
  assert.equal(result.games[0].artworkPath, null);
  assert.equal(result.games[0].addedAt, '2026-11-09T10:00:00.000Z');
  assert.notEqual(result.games[2].id, result.games[1].id);
});

test('saved library normalization rejects non-list data', () => {
  assert.throws(() => normalizeLibraryEntries({ games: [] }), /must be a list/);
});


test('CUE validator requires real sibling track files and rejects symlinks outside the disc folder', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'retro-cue-test-'));
  const discFolder = path.join(root, 'disc');
  const outsideFolder = path.join(root, 'outside');
  await fs.mkdir(discFolder);
  await fs.mkdir(outsideFolder);
  await fs.writeFile(path.join(discFolder, 'track.bin'), Buffer.from([1, 2, 3]));
  await fs.writeFile(path.join(discFolder, 'disc.cue'), 'FILE "track.bin" BINARY\nTRACK 01 MODE1/2352');
  await fs.writeFile(path.join(outsideFolder, 'secret.bin'), Buffer.from([9, 9, 9]));
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const valid = await validateCueSheet(path.join(discFolder, 'disc.cue'));
  assert.deepEqual(valid.tracks, ['track.bin']);

  await fs.writeFile(path.join(discFolder, 'bad.cue'), 'FILE "missing.bin" BINARY');
  await assert.rejects(validateCueSheet(path.join(discFolder, 'bad.cue')));

  await fs.symlink(path.join(outsideFolder, 'secret.bin'), path.join(discFolder, 'linked.bin'));
  await fs.writeFile(path.join(discFolder, 'linked.cue'), 'FILE "linked.bin" BINARY');
  await assert.rejects(validateCueSheet(path.join(discFolder, 'linked.cue')), /unsafe/i);
});


test('player exit requests require POST, exact same-origin, and the active token', () => {
  const origin = 'http://127.0.0.1:31234';
  assert.equal(isAllowedPlayerExitRequest('POST', origin, origin, true), true);
  assert.equal(isAllowedPlayerExitRequest('POST', origin, origin, true, false), false);
  assert.equal(isAllowedPlayerExitRequest('GET', origin, origin, true), false);
  assert.equal(isAllowedPlayerExitRequest('POST', 'http://localhost:31234', origin, true), false);
  assert.equal(isAllowedPlayerExitRequest('POST', origin, origin, false), false);
  assert.equal(isAllowedPlayerExitRequest('POST', undefined, origin, true), false);
});


test('favorite state survives library normalization and defaults safely for older records', () => {
  const id = '123e4567-e89b-42d3-a456-426614174000';
  const migrated = normalizeLibraryEntries([
    { id, path: '/roms/favorite.nes', fileName: 'favorite.nes', name: 'Favorite', systemKey: 'nes', favorite: true },
    { id: '223e4567-e89b-42d3-a456-426614174000', path: '/roms/old.sfc', fileName: 'old.sfc', name: 'Old', systemKey: 'snes' }
  ]);
  assert.equal(migrated.games[0].favorite, true);
  assert.equal(migrated.games[1].favorite, false);
  assert.equal(migrated.changed, true);
  const stable = normalizeLibraryEntries(migrated.games);
  assert.equal(stable.changed, false);
  assert.deepEqual(stable.games.map(game => game.favorite), [true, false]);
});


test('backup restore accepts valid metadata and preserves portable game paths and favorites', () => {
  const { games, skipped } = normalizeBackupEntries([
    { id: '123e4567-e89b-42d3-a456-426614174000', name: 'My GBA Game', path: '/home/user/roms/game.gba', systemKey: 'gba', size: 42, favorite: true, addedAt: '2026-01-01T00:00:00.000Z' },
    { id: '123e4567-e89b-42d3-a456-426614174001', name: 'PSP Disc', path: 'C:\\\\Games\\\\game.iso', systemKey: 'psp', size: 10, favorite: false },
    { id: '123e4567-e89b-42d3-a456-426614174002', name: 'Unsafe BIN', path: '/tmp/track.bin', systemKey: 'ps1' }
  ], { now: '2026-11-10T00:00:00.000Z', createId: () => '123e4567-e89b-42d3-a456-426614174099' });
  assert.equal(games.length, 2);
  assert.equal(games[0].favorite, true);
  assert.equal(games[0].systemKey, 'gba');
  assert.equal(games[0].artworkPath, null);
  assert.equal(games[1].path, 'C:\\\\Games\\\\game.iso');
  assert.equal(games[1].systemKey, 'psp');
  assert.match(skipped[0], /Unsafe BIN/);
});

test('backup restore rejects incompatible system assignments and unsafe paths', () => {
  const { games, skipped } = normalizeBackupEntries([
    { name: 'Wrong console', path: '/roms/game.gba', systemKey: 'ps1' },
    { name: 'Relative path', path: 'roms/game.nes', systemKey: 'nes' },
    { name: 'Unknown system', path: '/roms/game.nes', systemKey: 'fake' }
  ]);
  assert.equal(games.length, 0);
  assert.equal(skipped.length, 3);
});

test('backup restore regenerates duplicate IDs and rejects oversized lists', () => {
  const row = { id: '123e4567-e89b-42d3-a456-426614174000', name: 'Game', path: '/roms/game.nes', systemKey: 'nes' };
  const ids = ['123e4567-e89b-42d3-a456-426614174001', '123e4567-e89b-42d3-a456-426614174002'];
  const result = normalizeBackupEntries([row, row], { createId: () => ids.shift() });
  assert.equal(result.games.length, 2);
  assert.notEqual(result.games[0].id, result.games[1].id);
  assert.throws(() => normalizeBackupEntries(new Array(10001).fill(row)), /too many/);
});


test('backup restore rejects control characters and excessively long paths', () => {
  const { games, skipped } = normalizeBackupEntries([
    { name: 'Control', path: '/roms/game\u0000.nes', systemKey: 'nes' },
    { name: 'Long path', path: `/roms/${'x'.repeat(4100)}.nes`, systemKey: 'nes' }
  ]);
  assert.equal(games.length, 0);
  assert.equal(skipped.length, 2);
});


test('loopback HTTP services reject host-header rebinding and noncanonical local hosts', () => {
  const port = 43210;
  assert.equal(isExpectedLoopbackHost(`127.0.0.1:${port}`, port), true);
  for (const host of [
    `localhost:${port}`, `127.0.0.1:${port + 1}`, `attacker.example:${port}`,
    `127.0.0.1.evil:${port}`, `user@127.0.0.1:${port}`, `127.0.0.1`, '', null
  ]) assert.equal(isExpectedLoopbackHost(host, port), false, String(host));
  for (const invalidPort of [0, 80, 65536, '43210']) assert.equal(isExpectedLoopbackHost(`127.0.0.1:${port}`, invalidPort), false);
});


test('folder scan finds supported games recursively without following symlinks', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'retro-scan-'));
  const nested = path.join(root, 'nested');
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'retro-scan-outside-'));
  await fs.mkdir(nested);
  await fs.writeFile(path.join(root, 'first.nes'), Buffer.from([1]));
  await fs.writeFile(path.join(nested, 'second.gba'), Buffer.from([2]));
  await fs.writeFile(path.join(nested, 'notes.txt'), 'not a game');
  await fs.writeFile(path.join(nested, 'track.bin'), Buffer.from([3]));
  await fs.writeFile(path.join(outside, 'outside.nes'), Buffer.from([4]));
  try { await fs.symlink(outside, path.join(root, 'linked-folder'), 'dir'); }
  catch (error) { if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) { t.skip('Directory symlinks are unavailable on this platform'); return; } throw error; }
  t.after(async () => { await fs.rm(root, { recursive: true, force: true }); await fs.rm(outside, { recursive: true, force: true }); });
  const result = await scanGameFolder(root);
  assert.equal(result.files.length, 2);
  assert.deepEqual(result.files.map(file => path.basename(file)), ['first.nes', 'second.gba']);
  assert.equal(result.truncated, false);
  assert.ok(result.skipped.some(row => /symbolic links are skipped/.test(row)));
});

test('folder scan enforces entry limits and rejects a symlink scan root', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'retro-scan-limit-'));
  const alias = `${root}-alias`;
  await fs.writeFile(path.join(root, 'one.nes'), Buffer.from([1]));
  await fs.writeFile(path.join(root, 'two.sfc'), Buffer.from([2]));
  t.after(async () => { await fs.rm(root, { recursive: true, force: true }); await fs.rm(alias, { force: true }); });
  const limited = await scanGameFolder(root, { maxEntries: 1 });
  assert.equal(limited.truncated, true);
  assert.equal(limited.maxEntries, 1);
  const deep = path.join(root, 'one', 'two');
  await fs.mkdir(deep, { recursive: true });
  await fs.writeFile(path.join(deep, 'deep.nes'), Buffer.from([3]));
  const depthLimited = await scanGameFolder(root, { maxDepth: 1 });
  assert.equal(depthLimited.files.some(file => path.basename(file) === 'deep.nes'), false);
  assert.ok(depthLimited.skipped.some(row => /maximum folder depth/.test(row)));
  try { await fs.symlink(root, alias, 'dir'); }
  catch (error) { if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) { t.skip('Directory symlinks are unavailable on this platform'); return; } throw error; }
  await assert.rejects(scanGameFolder(alias), /real folder/);
});
