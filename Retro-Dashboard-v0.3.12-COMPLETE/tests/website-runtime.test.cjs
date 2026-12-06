'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class Element {
  constructor() {
    this.children = [];
    this.attrs = {};
    this.textContent = '';
    this.href = '';
    this.rel = '';
    this.classNames = new Set();
    this.classList = {
      add: name => this.classNames.add(name),
      remove: name => this.classNames.delete(name)
    };
    this.parts = {
      a: new ElementPart(),
      '.download-note': new ElementPart(),
      '.download-variants': new ElementPart()
    };
  }
  querySelector(selector) { return this.parts[selector]; }
  setAttribute(name, value) { this.attrs[name] = value; }
  removeAttribute(name) { delete this.attrs[name]; }
  append(element) { this.children.push(element); }
  replaceChildren() { this.children = []; }
}
class ElementPart {
  constructor() { this.children = []; this.attrs = {}; this.textContent = ''; this.href = ''; this.rel = ''; this.classNames = new Set(); this.classList = { add: name => this.classNames.add(name), remove: name => this.classNames.delete(name) }; }
  setAttribute(name, value) { this.attrs[name] = value; }
  removeAttribute(name) { delete this.attrs[name]; }
  append(element) { this.children.push(element); }
  replaceChildren() { this.children = []; }
}

function makeSiteContext(release, repository = 'owner/retro-dashboard') {
  const nodes = {
    releaseStatus: new ElementPart(),
    version: new ElementPart(),
    releaseNotes: new ElementPart(),
    windowsDownload: new Element(),
    macDownload: new Element(),
    linuxDownload: new Element()
  };
  const document = {
    getElementById: id => nodes[id],
    createElement: () => new ElementPart()
  };
  const window = { RETRO_SITE_CONFIG: { repository, version: '0.3.9' } };
  const fetch = async () => ({ ok: true, status: 200, json: async () => release });
  return { context: { window, document, fetch, URL }, nodes };
}

test('download page selects correct primary packages and exposes alternate architectures', async () => {
  const site = fs.readFileSync(path.join(__dirname, '..', 'website', 'site.js'), 'utf8');
  const assets = [
    'Retro-Dashboard-0.3.9-x64.exe',
    'Retro-Dashboard-0.3.9-arm64.exe',
    'Retro-Dashboard-0.3.9-x64.dmg',
    'Retro-Dashboard-0.3.9-arm64.dmg',
    'Retro-Dashboard-0.3.9-x64.AppImage',
    'Retro-Dashboard-0.3.9-x64.deb'
  ].map(name => ({ name, browser_download_url: `https://github.com/owner/retro-dashboard/releases/download/v0.3.9/${name}`, size: 1024 }));
  const { context, nodes } = makeSiteContext({
    tag_name: 'v0.3.9', name: 'Retro Dashboard 0.3.9',
    html_url: 'https://github.com/owner/retro-dashboard/releases/tag/v0.3.9',
    published_at: '2026-11-09T10:00:00Z', assets
  });
  vm.runInNewContext(site, context, { timeout: 1000 });
  await new Promise(resolve => setImmediate(resolve));

  const windows = nodes.windowsDownload;
  const mac = nodes.macDownload;
  const linux = nodes.linuxDownload;
  assert.equal(windows.parts.a.href, 'https://github.com/owner/retro-dashboard/releases/download/v0.3.9/Retro-Dashboard-0.3.9-x64.exe');
  assert.equal(mac.parts.a.href, 'https://github.com/owner/retro-dashboard/releases/download/v0.3.9/Retro-Dashboard-0.3.9-arm64.dmg');
  assert.equal(linux.parts.a.href, 'https://github.com/owner/retro-dashboard/releases/download/v0.3.9/Retro-Dashboard-0.3.9-x64.AppImage');
  assert.match(linux.parts.a.textContent, /AppImage · x64/);
  assert.equal(windows.parts['.download-variants'].children.length, 2);
  assert.equal(mac.parts['.download-variants'].children.length, 2);
  assert.equal(linux.parts['.download-variants'].children.length, 2);
  assert.equal(nodes.releaseNotes.href, 'https://github.com/owner/retro-dashboard/releases/tag/v0.3.9');
  assert.match(nodes.releaseStatus.textContent, /published/);
});


test('download page leaves all installer links disabled until a repository is configured', async () => {
  const site = fs.readFileSync(path.join(__dirname, '..', 'website', 'site.js'), 'utf8');
  const { context, nodes } = makeSiteContext(null, '');
  vm.runInNewContext(site, context, { timeout: 1000 });
  await new Promise(resolve => setImmediate(resolve));
  for (const key of ['windowsDownload', 'macDownload', 'linuxDownload']) {
    assert.equal(nodes[key].parts.a.attrs['aria-disabled'], 'true');
    assert.equal(nodes[key].classNames.has('unavailable'), true);
    assert.equal(nodes[key].parts['.download-variants'].children.length, 0);
  }
  assert.match(nodes.releaseStatus.textContent, /has not connected/i);
});


test('download page refuses installer and release-note URLs outside the configured GitHub repository', async () => {
  const site = fs.readFileSync(path.join(__dirname, '..', 'website', 'site.js'), 'utf8');
  const names = ['Retro-Dashboard-0.3.9-x64.exe', 'Retro-Dashboard-0.3.9-arm64.dmg', 'Retro-Dashboard-0.3.9-x64.AppImage'];
  const assets = names.map(name => ({ name, browser_download_url: `https://evil.example/${name}`, size: 2048 }));
  const { context, nodes } = makeSiteContext({
    tag_name: 'v0.3.9', name: 'Retro Dashboard 0.3.9',
    html_url: 'https://evil.example/fake-release', published_at: '2026-11-11T10:00:00Z', assets
  });
  vm.runInNewContext(site, context, { timeout: 1000 });
  await new Promise(resolve => setImmediate(resolve));
  for (const key of ['windowsDownload', 'macDownload', 'linuxDownload']) {
    assert.equal(nodes[key].parts.a.attrs['aria-disabled'], 'true');
    assert.equal(nodes[key].classNames.has('unavailable'), true);
  }
  assert.equal(nodes.releaseNotes.href, '');
  assert.equal(nodes.releaseNotes.classNames.has('hidden'), true);
});
