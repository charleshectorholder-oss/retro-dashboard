
'use strict';

const config = window.RETRO_SITE_CONFIG || {};
const repo = String(config.repository || '').trim();
const releaseStatus = document.getElementById('releaseStatus');
const version = document.getElementById('version');
const cards = {
  windows: document.getElementById('windowsDownload'),
  mac: document.getElementById('macDownload'),
  linux: document.getElementById('linuxDownload')
};

version.textContent = `VERSION ${config.version || '0.3.12'}`;

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Installer';
  const units = ['B', 'KB', 'MB', 'GB'];
  let index = 0, size = bytes;
  while (size >= 1024 && index < units.length - 1) { size /= 1024; index++; }
  return `${size.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function architectureLabel(asset) {
  const name = asset.name.toLowerCase();
  const arch = name.includes('arm64') || name.includes('aarch64') ? 'ARM64'
    : name.includes('x64') || name.includes('x86_64') ? 'x64'
      : name.includes('ia32') || name.includes('x86') ? '32-bit' : 'architecture unspecified';
  if (/\.deb$/i.test(name)) return `DEB · ${arch}`;
  if (/\.appimage$/i.test(name)) return `AppImage · ${arch}`;
  if (/\.dmg$/i.test(name)) return `DMG · ${arch}`;
  if (/\.exe$/i.test(name)) return `${arch} installer`;
  return `Download · ${arch}`;
}

function setCard(platform, primary, alternatives, releaseUrl) {
  const card = cards[platform];
  const button = card.querySelector('a');
  const note = card.querySelector('.download-note');
  const variants = card.querySelector('.download-variants');
  variants.replaceChildren();
  if (!primary) {
    button.removeAttribute('href');
    button.setAttribute('aria-disabled', 'true');
    button.textContent = 'NOT AVAILABLE YET';
    note.textContent = 'No installer for this platform is attached to the latest release.';
    card.classList.add('unavailable');
    return;
  }
  button.href = primary.browser_download_url;
  button.removeAttribute('aria-disabled');
  button.textContent = `DOWNLOAD ${architectureLabel(primary)}`;
  note.textContent = `${primary.name} · ${formatBytes(primary.size)}`;
  card.classList.remove('unavailable');
  for (const asset of alternatives) {
    const link = document.createElement('a');
    link.href = asset.browser_download_url;
    link.textContent = `${architectureLabel(asset)} · ${asset.name}`;
    link.rel = 'noreferrer';
    variants.append(link);
  }
  if (releaseUrl && alternatives.length) {
    const all = document.createElement('a');
    all.href = releaseUrl;
    all.textContent = 'All files and release notes ↗';
    all.rel = 'noreferrer';
    variants.append(all);
  }
}

function repositoryReleasePath(kind) {
  const [owner, name] = repo.split('/');
  return `/${owner}/${name}/releases/${kind}/`;
}

function isTrustedReleasePage(rawUrl) {
  try {
    const url = new URL(rawUrl);
    const prefix = repositoryReleasePath('tag');
    return url.protocol === 'https:' && url.hostname === 'github.com' && !url.port
      && !url.username && !url.password && url.pathname.startsWith(prefix)
      && url.pathname.length > prefix.length && !url.search && !url.hash;
  } catch { return false; }
}

function isTrustedReleaseAsset(asset) {
  if (!asset || typeof asset.name !== 'string' || !asset.name || typeof asset.browser_download_url !== 'string') return false;
  try {
    const url = new URL(asset.browser_download_url);
    const prefix = repositoryReleasePath('download');
    const lastPart = decodeURIComponent(url.pathname.split('/').pop() || '');
    return url.protocol === 'https:' && url.hostname === 'github.com' && !url.port
      && !url.username && !url.password && url.pathname.startsWith(prefix)
      && lastPart === asset.name && !url.search && !url.hash;
  } catch { return false; }
}

function choose(assets, preferred, fallback) {
  return assets.find(preferred) || assets.find(fallback) || null;
}

async function loadLatestRelease() {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    releaseStatus.textContent = 'The download owner has not connected a GitHub repository yet. See website/config.js.';
    Object.keys(cards).forEach(key => setCard(key, null, [], null));
    return;
  }
  try {
    releaseStatus.textContent = 'Checking the latest published release…';
    const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' }
    });
    if (response.status === 404) throw new Error('No public release was found yet. Installers will appear here after a tagged build is published.');
    if (!response.ok) throw new Error(`Release lookup failed (${response.status}).`);
    const release = await response.json();
    version.textContent = `VERSION ${release.tag_name || config.version || 'latest'}`;
    const releaseUrl = isTrustedReleasePage(release.html_url) ? release.html_url : '';
    const assets = Array.isArray(release.assets) ? release.assets.filter(isTrustedReleaseAsset) : [];

    const windows = assets.filter(asset => /\.exe$/i.test(asset.name));
    const mac = assets.filter(asset => /\.dmg$/i.test(asset.name));
    const linux = assets.filter(asset => /\.appimage$|\.deb$/i.test(asset.name));

    const winPrimary = choose(windows, asset => /-x64\.exe$/i.test(asset.name), asset => /\.exe$/i.test(asset.name));
    const macPrimary = choose(mac, asset => /-arm64\.dmg$/i.test(asset.name), asset => /\.dmg$/i.test(asset.name));
    const linuxPrimary = choose(linux, asset => /\.appimage$/i.test(asset.name), asset => /\.deb$/i.test(asset.name));

    setCard('windows', winPrimary, windows.filter(asset => asset !== winPrimary), releaseUrl);
    setCard('mac', macPrimary, mac.filter(asset => asset !== macPrimary), releaseUrl);
    setCard('linux', linuxPrimary, linux.filter(asset => asset !== linuxPrimary), releaseUrl);
    const date = release.published_at ? new Date(release.published_at).toLocaleDateString() : 'Release date unavailable';
    releaseStatus.textContent = `${release.name || release.tag_name} · published ${date}`;
    const notes = document.getElementById('releaseNotes');
    if (releaseUrl) { notes.href = releaseUrl; notes.classList.remove('hidden'); }
    else notes.classList.add('hidden');
  } catch (error) {
    releaseStatus.textContent = error.message;
    Object.keys(cards).forEach(key => setCard(key, null, [], null));
  }
}

loadLatestRelease();
