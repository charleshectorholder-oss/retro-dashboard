'use strict';

const $ = id => document.getElementById(id);
const SYSTEMS = [
  {key:'nes',name:'Nintendo Entertainment System',short:'NES',family:'Nintendo',status:'ready'},
  {key:'snes',name:'Super Nintendo',short:'SNES',family:'Nintendo',status:'ready'},
  {key:'gb',name:'Game Boy',short:'GB',family:'Nintendo',status:'ready'},
  {key:'gbc',name:'Game Boy Color',short:'GBC',family:'Nintendo',status:'ready'},
  {key:'gba',name:'Game Boy Advance',short:'GBA',family:'Nintendo',status:'ready'},
  {key:'n64',name:'Nintendo 64',short:'N64',family:'Nintendo',status:'ready'},
  {key:'nds',name:'Nintendo DS',short:'NDS',family:'Nintendo',status:'ready'},
  {key:'genesis',name:'Sega Genesis / Mega Drive',short:'GENESIS',family:'Sega',status:'ready'},
  {key:'ps1',name:'PlayStation',short:'PS1',family:'PlayStation',status:'ready'},
  {key:'psp',name:'PlayStation Portable',short:'PSP',family:'PlayStation',status:'experimental'},
  {key:'dreamcast',name:'Dreamcast',short:'DC',family:'Sega',status:'coming-soon'}
];
const COLORS = ['#34794a','#486a91','#83613b','#6f4d86','#397b7a','#8a4d4d'];
let library = [];
let activeView = 'library';
let selectedSystemKey = null;
let selectedGameId = null;
let toastTimer = null;
let lastGamepad = {up:false,down:false,left:false,right:false,accept:false,back:false};
let modalReturnFocus = null;

function escapeText(value) { return String(value ?? ''); }
function formatSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Unknown size';
  const units = ['B','KB','MB','GB','TB']; let index = 0; let size = bytes;
  while (size >= 1024 && index < units.length - 1) { size /= 1024; index++; }
  return `${size.toFixed(size >= 100 || index === 0 ? 0 : 1)} ${units[index]}`;
}
function relativeDate(value) {
  if (!value) return 'Never played';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Never played';
  return `Last played ${date.toLocaleDateString(undefined,{month:'short',day:'numeric'})}`;
}
function notify(message, duration = 3000) {
  const el = $('toast'); el.textContent = message; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), duration);
}
function getSystem(key) { return SYSTEMS.find(system => system.key === key) || SYSTEMS[0]; }
function filteredGames() {
  const term = $('searchInput').value.trim().toLowerCase();
  const family = $('systemFilter').value;
  let rows = library.filter(game => game.name.toLowerCase().includes(term) && (family === 'all' || game.system === family) && (!selectedSystemKey || game.systemKey === selectedSystemKey));
  if (activeView === 'recent') rows = rows.filter(game => game.lastPlayedAt);
  if (activeView === 'favorites') rows = rows.filter(game => game.favorite === true);
  if ($('sortFilter').value === 'played' || activeView === 'recent') rows.sort((a,b) => new Date(b.lastPlayedAt || 0) - new Date(a.lastPlayedAt || 0));
  else if ($('sortFilter').value === 'name') rows.sort((a,b) => a.name.localeCompare(b.name));
  else rows.sort((a,b) => new Date(b.addedAt || 0) - new Date(a.addedAt || 0));
  return rows;
}
function makeCover(game, index, className = 'game-art') {
  const art = document.createElement('div'); art.className = className;
  art.classList.add(`art-color-${index % COLORS.length}`);
  const addGeneratedCover = () => {
    if (art.querySelector('.art-mark')) return;
    art.classList.add('cover-fallback');
    const mark = document.createElement('span'); mark.className = 'art-mark'; mark.textContent = getSystem(game.systemKey).short;
    const title = document.createElement('span'); title.className = 'art-title'; title.textContent = game.name;
    const signature = document.createElement('span'); signature.className = 'art-signature'; signature.textContent = 'RETRO DASHBOARD';
    art.append(mark,title,signature);
  };
  if (game.artworkUrl) {
    const image = document.createElement('img'); image.src = game.artworkUrl; image.alt = `${game.name} cover art`; image.loading = 'lazy';
    image.onerror = () => { image.remove(); addGeneratedCover(); };
    art.append(image);
  } else addGeneratedCover();
  return art;
}
function createGameCard(game, index) {
  const article = document.createElement('article'); article.className = `game-card${game.exists ? '' : ' is-missing'}`; article.dataset.gameId = game.id; article.tabIndex = 0; article.setAttribute('aria-label', `${game.name}, ${game.systemName || game.system}. Open details.`);
  const cover = makeCover(game,index); const overlay = document.createElement('div'); overlay.className = 'cover-overlay';
  const status = document.createElement('span'); status.className = `system-badge ${getSystem(game.systemKey).status}`; status.textContent = getSystem(game.systemKey).short;
  if (!game.exists) { const missing = document.createElement('span'); missing.className='missing-badge'; missing.textContent='FILE MISSING'; overlay.append(missing); }
  cover.append(overlay,status);
  const info = document.createElement('div'); info.className='game-info';
  const name = document.createElement('div'); name.className='game-name'; name.textContent=game.name; name.title=game.name;
  const meta = document.createElement('div'); meta.className='game-system'; meta.textContent=game.systemName || game.system || 'Unknown system';
  const played = document.createElement('div'); played.className='game-played'; played.textContent=relativeDate(game.lastPlayedAt);
  info.append(name,meta,played);
  const actions = document.createElement('div'); actions.className='game-actions';
  const play = document.createElement('button'); play.className='card-play';
  const unavailable = game.exists && getSystem(game.systemKey).status === 'coming-soon';
  play.textContent = !game.exists ? 'LOCATE FILE' : unavailable ? 'COMING SOON' : getSystem(game.systemKey).status === 'experimental' ? 'PLAY · EXPERIMENTAL' : 'PLAY  ▶';
  play.disabled = unavailable;
  if (unavailable) play.title = `${getSystem(game.systemKey).name} emulation is not available in this version.`;
  play.addEventListener('click', event => { event.stopPropagation(); if (!game.exists) relinkGame(game); else launchGame(game); });
  const favorite = document.createElement('button'); favorite.className='card-favorite'; favorite.type='button';
  favorite.textContent = game.favorite ? '★' : '☆'; favorite.title = game.favorite ? 'Remove from favorites' : 'Add to favorites';
  favorite.setAttribute('aria-label', favorite.title); favorite.setAttribute('aria-pressed', String(game.favorite === true));
  favorite.addEventListener('click', async event => { event.stopPropagation(); await toggleFavorite(game); });
  const more = document.createElement('button'); more.className='card-more'; more.textContent='···'; more.title='Game details'; more.setAttribute('aria-label',`Details for ${game.name}`);
  more.addEventListener('click', event => { event.stopPropagation(); openDetails(game); });
  actions.append(play,favorite,more); article.append(cover,info,actions);
  article.addEventListener('click', () => { article.focus(); openDetails(game); });
  article.addEventListener('keydown', event => {
    // Only activate the card itself. Nested Play, Favorite, and Details buttons
    // own their keyboard activation and must not also open the card dialog.
    if (event.target !== article) return;
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openDetails(game); }
  });
  return article;
}
function render() {
  const grid=$('gameGrid'), rows=filteredGames();
  $('totalGames').textContent=`${library.length} GAME${library.length===1?'':'S'} ADDED`;
  $('statGames').textContent=String(library.length);
  $('statSystems').textContent=String(new Set(library.map(game=>game.systemKey)).size);
  $('statPlayed').textContent=String(library.filter(game=>game.lastPlayedAt).length);
  const selectedSystem=selectedSystemKey?getSystem(selectedSystemKey):null;
  $('sectionTitle').textContent=activeView==='recent'?'Recently played':activeView==='favorites'?'Your favorites':activeView==='systems'?(selectedSystem?.name||'Browse your systems'):'Your games';
  $('sectionSubtitle').textContent=activeView==='recent'?'Pick up where you left off.':activeView==='favorites'?'Your starred games, all in one place.':activeView==='systems'?(selectedSystem?`Games in your ${selectedSystem.short} collection.`:'Explore the systems in your collection.'):'Your games, ready when you are.';
  document.querySelectorAll('.system-pills button').forEach(button=>{const active=button.dataset.system===selectedSystemKey;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
  $('clearSearch').classList.toggle('hidden',!$('searchInput').value);
  grid.replaceChildren();
  if (!rows.length) {
    const empty=document.createElement('div'); empty.className='empty-state';
    const symbol=document.createElement('div');symbol.className='empty-star';symbol.textContent='✦';
    const title=document.createElement('h3');title.textContent=activeView==='recent'?'No recent games yet':activeView==='favorites'?'No favorites yet':library.length?'No games found':'Your library is ready';
    const text=document.createElement('p');text.textContent=activeView==='recent'?'Launch a game and it will show up here.':activeView==='favorites'?'Open a game’s details or tap its star to save it here.':library.length?'Try a different search or filter.':'Add game files you own to start building your collection.';
    empty.append(symbol,title,text);
    if (!library.length) {const button=document.createElement('button');button.className='primary-button';button.textContent='ADD YOUR FIRST GAME';button.addEventListener('click',addGames);empty.append(button);}
    grid.append(empty);
  } else rows.forEach((game,index)=>grid.append(createGameCard(game,index)));
  const latest=[...library].filter(game=>game.lastPlayedAt&&game.exists).sort((a,b)=>new Date(b.lastPlayedAt)-new Date(a.lastPlayedAt))[0];
  $('continueButton').classList.toggle('hidden',!latest);
  if(latest){$('continueTitle').textContent=latest.name;$('continueButton').onclick=()=>launchGame(latest);}
}
async function refresh() {
  try { library=await window.retroAPI.getLibrary(); render(); }
  catch(error) { notify(`Could not load library: ${error.message}`,5000); }
}
async function addGames() {
  try {
    const paths=await window.retroAPI.pickGames(); if(!paths.length)return;
    const result=await window.retroAPI.importPaths(paths); await refresh();
    const skipped=result.skipped?.length||0;
    notify(`${result.added.length} game${result.added.length===1?'':'s'} added${skipped?` · ${skipped} skipped`:''}`);
    if(skipped) showImportSummary(result);
  } catch(error) { notify(`Import failed: ${error.message}`,5000); }
}
async function scanFolder() {
  try {
    notify('Scanning the selected folder…', 5000);
    const result = await window.retroAPI.scanGameFolder();
    if (!result) return;
    await refresh();
    const limitNote = result.scanTruncated ? ' · scan limit reached' : '';
    notify(`${result.added.length} game(s) added${result.skipped?.length ? ` · ${result.skipped.length} skipped` : ''}${limitNote}`, 5000);
    showImportSummary(result, 'Folder scan complete', `Checked ${result.scanned} folder entries. Only supported files inside the selected folder were considered. Original files were not moved or copied.`);
  } catch (error) {
    notify(`Could not scan folder: ${error.message}`, 5500);
  }
}

async function toggleFavorite(game) {
  if (!game?.id) return;
  try {
    await window.retroAPI.updateGame(game.id, { favorite: game.favorite !== true });
    await refresh();
    if (selectedGameId === game.id && !$('detailsModal').classList.contains('hidden')) {
      const updated = library.find(item => item.id === game.id);
      if (updated) openDetails(updated);
    }
    notify(game.favorite ? 'Removed from favorites' : 'Added to favorites');
  } catch (error) {
    notify(`Could not update favorite: ${error.message}`, 4500);
  }
}

function showImportSummary(result, title = 'Import complete', description = 'Your game files were checked. Original files remain in their existing locations.') {
  const skipped=Array.isArray(result.skipped)?result.skipped:[];
  const added=Array.isArray(result.added)?result.added:[];
  $('importTitle').textContent=title;
  $('importDescription').textContent=description;
  $('importAddedCount').textContent=String(added.length);
  $('importSkippedCount').textContent=String(skipped.length);
  const list=$('importSkippedList');list.replaceChildren();
  skipped.slice(0,10).forEach(message=>{const item=document.createElement('li');item.textContent=String(message);list.append(item);});
  $('importSkippedWrap').classList.toggle('hidden',!skipped.length);
  $('importMore').classList.toggle('hidden',skipped.length<=10);
  $('importMore').textContent=skipped.length>10?`${skipped.length-10} more file${skipped.length-10===1?'':'s'} not shown.`:'';
  if($('importModal').classList.contains('hidden'))modalReturnFocus=document.activeElement;
  $('importModal').classList.remove('hidden');
  $('importModal').querySelector('.modal-x').focus();
}

async function importDropped(fileList) {
  const paths=[];
  for(const file of fileList){try{const filePath=window.retroAPI.pathForDroppedFile(file);if(filePath)paths.push(filePath);}catch{}}
  if(!paths.length){notify('Could not read those files. Use Browse Files instead.');return;}
  try{const result=await window.retroAPI.importPaths(paths);await refresh();notify(`${result.added.length} game(s) added${result.skipped?.length?` · ${result.skipped.length} skipped`:''}`);if(result.skipped?.length)showImportSummary(result);}
  catch(error){notify(`Import failed: ${error.message}`,5000);}
}
async function launchGame(game) {
  if(!game.exists){notify('Game file not found. Use Locate File to reconnect it.');return;}
  const system=getSystem(game.systemKey);
  if(system.status==='coming-soon'){notify(`${system.name} support is coming later. This system cannot launch yet.`,4500);return;}
  if(system.status==='experimental'&&!window.confirm('PSP emulation is experimental in this build. Compatibility and performance can vary. Try launching anyway?'))return;
  try{await window.retroAPI.launchGame(game.id);await refresh();}
  catch(error){notify(`Could not launch game: ${error.message}`,5500);}
}
async function relinkGame(game) {
  try{const updated=await window.retroAPI.relinkGame(game.id);if(updated){await refresh();notify('Game file location updated');if(selectedGameId===game.id)openDetails(library.find(item=>item.id===game.id));}}
  catch(error){notify(`Could not relink game: ${error.message}`,5000);}
}
function populateSystemSelect() {
  const select=$('detailsSystem');select.replaceChildren();
  for(const system of SYSTEMS){const option=document.createElement('option');option.value=system.key;option.textContent=`${system.name}${system.status==='experimental'?' · Experimental':''}${system.status==='coming-soon'?' · Coming soon':''}`;select.append(option);}
}
function openDetails(game) {
  if(!game)return;if($('detailsModal').classList.contains('hidden'))modalReturnFocus=document.activeElement;selectedGameId=game.id;
  $('detailsName').value=game.name;$('detailsSystem').value=game.systemKey||'nes';
  $('detailsFileMeta').textContent=`${game.fileName} · ${formatSize(game.size)}`;
  $('detailsFileStatus').textContent=game.exists?'FILE FOUND ON THIS DEVICE':'FILE NOT FOUND · RECONNECT IT TO PLAY';
  $('detailsFileStatus').className=`file-status ${game.exists?'good':'bad'}`;
  const cover=$('detailsCover');cover.replaceChildren();
  if(game.artworkUrl){const image=document.createElement('img');image.src=game.artworkUrl;image.alt='Current cover art';image.onerror=()=>{image.remove();const mark=document.createElement('span');mark.textContent=getSystem(game.systemKey).short;cover.append(mark);};cover.append(image);}
  else {const mark=document.createElement('span');mark.textContent=getSystem(game.systemKey).short;cover.append(mark);}
  $('playDetails').disabled=!game.exists||getSystem(game.systemKey).status==='coming-soon';
  $('favoriteButton').textContent=game.favorite?'★ REMOVE FROM FAVORITES':'☆ ADD TO FAVORITES';
  $('favoriteButton').setAttribute('aria-pressed',String(game.favorite===true));
  $('clearCoverButton').disabled=!game.artworkUrl;
  $('detailsModal').classList.remove('hidden');$('detailsName').focus();
}
async function saveDetails(thenPlay = false) {
  const game=library.find(item=>item.id===selectedGameId);if(!game)return;
  try{const id=game.id;await window.retroAPI.updateGame(id,{name:$('detailsName').value,systemKey:$('detailsSystem').value});$('detailsModal').classList.add('hidden');selectedGameId=null;modalReturnFocus=null;await refresh();document.querySelector(`.game-card[data-game-id="${id}"]`)?.focus();notify('Game details saved');if(thenPlay){const updated=library.find(item=>item.id===id);if(updated)await launchGame(updated);}}
  catch(error){notify(error.message,4500);}
}
async function removeSelectedGame() {
  const game=library.find(item=>item.id===selectedGameId);if(!game)return;
  if(!window.confirm(`Remove “${game.name}” from Retro Dashboard?\n\nThe original game file will stay on your computer.`))return;
  try{await window.retroAPI.removeGame(game.id);selectedGameId=null;modalReturnFocus=null;$('detailsModal').classList.add('hidden');await refresh();(document.querySelector('.game-card')||$('browseButton')).focus();notify('Game removed from your library');}
  catch(error){notify(error.message,4500);}
}
async function changeCover() {
  if(!selectedGameId)return;
  try{const updated=await window.retroAPI.setArtwork(selectedGameId);if(updated){await refresh();openDetails(library.find(game=>game.id===selectedGameId));notify('Cover art updated');}}
  catch(error){notify(`Cover art could not be added: ${error.message}`,4500);}
}
async function clearCover() {
  if(!selectedGameId)return;
  try{await window.retroAPI.clearArtwork(selectedGameId);await refresh();openDetails(library.find(game=>game.id===selectedGameId));notify('Cover art removed');}
  catch(error){notify(error.message,4500);}
}
async function refreshSettings() {
  try{const settings=await window.retroAPI.getSettings();$('biosStatus').textContent=settings.bios?(settings.biosExists?`PS1 BIOS selected: ${settings.bios}`:`PS1 BIOS file is missing: ${settings.bios}`):'No PS1 BIOS selected';}
  catch(error){$('biosStatus').textContent=`Could not read settings: ${error.message}`;}
}
async function chooseBios() {
  try{const name=await window.retroAPI.pickBios('psx');if(name){await refreshSettings();notify('PS1 BIOS location saved');}}
  catch(error){notify(error.message,4500);}
}
async function clearBios() {
  try{await window.retroAPI.clearBios();await refreshSettings();notify('PS1 BIOS location cleared');}
  catch(error){notify(`Could not clear BIOS setting: ${error.message}`,4500);}
}
async function exportLibraryBackup() {
  try {
    const fileName = await window.retroAPI.exportLibraryBackup();
    if (fileName) notify(`Library backup saved: ${fileName}`, 5000);
  } catch (error) {
    notify(`Could not export library backup: ${error.message}`, 5000);
  }
}
async function importLibraryBackup() {
  try {
    const result = await window.retroAPI.importLibraryBackup();
    if (!result) return;
    await refresh();
    showImportSummary(result, 'Backup restored', 'Game metadata was merged into your current library. Missing files can be reconnected from each game’s details. ROMs, BIOS files, artwork, and emulator saves were not copied.');
  } catch (error) {
    notify(`Could not restore backup: ${error.message}`, 5500);
  }
}
function closeModal(id){
  $(id).classList.add('hidden');
  if(id==='detailsModal')selectedGameId=null;
  const target=modalReturnFocus;
  modalReturnFocus=null;
  if(target&&target.isConnected&&!target.disabled)target.focus();
  else if(id==='settingsModal')$('settingsButton').focus();
  else if(id==='infoModal')$('howButton').focus();
}
function setView(view) {
  activeView=view;
  document.querySelectorAll('.nav-button').forEach(button=>{const active=button.dataset.view===view;button.classList.toggle('active',active);if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');});
  selectedSystemKey=null;
  $('systemFilter').value='all';
  render();
}
function focusableControls() {
  return [...document.querySelectorAll('.nav-button, #addTop, #howButton, #continueButton, .game-card, #browseButton, #scanFolderButton, .system-pills button, #settingsButton')]
    .filter(el=>el&&!el.disabled&&el.offsetParent!==null);
}
function moveGamepadFocus(direction) {
  const controls=focusableControls();
  if(!controls.length)return;
  const active=document.activeElement;
  if(!controls.includes(active)) {
    (controls.find(el=>el.classList.contains('active'))||controls[0]).focus();
    return;
  }
  const rect=active.getBoundingClientRect();
  const originX=rect.left+rect.width/2, originY=rect.top+rect.height/2;
  const candidates=controls.filter(el=>el!==active).map(el=>{
    const box=el.getBoundingClientRect();
    const dx=box.left+box.width/2-originX, dy=box.top+box.height/2-originY;
    const primary=direction==='left'?-dx:direction==='right'?dx:direction==='up'?-dy:dy;
    const perpendicular=direction==='left'||direction==='right'?Math.abs(dy):Math.abs(dx);
    return {el,primary,perpendicular};
  }).filter(item=>item.primary>5);
  candidates.sort((a,b)=>{
    const scoreA=a.primary+a.perpendicular*1.65;
    const scoreB=b.primary+b.perpendicular*1.65;
    return scoreA-scoreB;
  });
  if(candidates[0]){candidates[0].el.focus();return;}
  // Wrap to the opposite edge when there is no control in the requested direction.
  const wrapped=controls.filter(el=>el!==active).map(el=>{
    const box=el.getBoundingClientRect();
    const dx=box.left+box.width/2-originX,dy=box.top+box.height/2-originY;
    const edge=direction==='left'?box.left:direction==='right'?-box.right:direction==='up'?box.top:-box.bottom;
    const perpendicular=direction==='left'||direction==='right'?Math.abs(dy):Math.abs(dx);
    return {el,edge,perpendicular};
  }).sort((a,b)=>a.edge-b.edge||a.perpendicular-b.perpendicular);
  wrapped[0]?.el.focus();
}
function pollGamepad() {
  const pads=navigator.getGamepads?.()||[];const pad=[...pads].find(Boolean);
  if(!pad){lastGamepad={up:false,down:false,left:false,right:false,accept:false,back:false};return;}
  const axisX=pad.axes?.[0]||0,axisY=pad.axes?.[1]||0;
  const current={up:!!pad.buttons[12]?.pressed||axisY<-.65,down:!!pad.buttons[13]?.pressed||axisY>.65,left:!!pad.buttons[14]?.pressed||axisX<-.65,right:!!pad.buttons[15]?.pressed||axisX>.65,accept:!!pad.buttons[0]?.pressed,back:!!pad.buttons[1]?.pressed};
  for(const direction of ['left','right','up','down'])if(current[direction]&&!lastGamepad[direction])moveGamepadFocus(direction);
  if(current.accept&&!lastGamepad.accept)document.activeElement?.click?.();
  if(current.back&&!lastGamepad.back){const open=document.querySelector('.modal-backdrop:not(.hidden)');if(open)closeModal(open.id);else window.retroAPI.closeGame();}
  lastGamepad=current;
}

$('addTop').addEventListener('click',addGames);$('browseButton').addEventListener('click',addGames);$('scanFolderButton').addEventListener('click',scanFolder);
$('searchInput').addEventListener('input',render);$('clearSearch').addEventListener('click',()=>{$('searchInput').value='';render();$('searchInput').focus();});
$('systemFilter').addEventListener('change',()=>{selectedSystemKey=null;render();});$('sortFilter').addEventListener('change',render);
$('howButton').addEventListener('click',()=>{modalReturnFocus=document.activeElement;$('infoModal').classList.remove('hidden');$('infoModal').querySelector('.modal-x').focus();});
$('settingsButton').addEventListener('click',async()=>{modalReturnFocus=document.activeElement;await refreshSettings();$('settingsModal').classList.remove('hidden');$('settingsModal').querySelector('.modal-x').focus();});
$('addPsxBios').addEventListener('click',chooseBios);$('clearPsxBios').addEventListener('click',clearBios);$('exportBackup').addEventListener('click',exportLibraryBackup);$('importBackup').addEventListener('click',importLibraryBackup);$('saveDetails').addEventListener('click',saveDetails);
$('playDetails').addEventListener('click',()=>saveDetails(true));
$('detailsSystem').addEventListener('change',()=>{$('playDetails').disabled=!library.find(item=>item.id===selectedGameId)?.exists||getSystem($('detailsSystem').value).status==='coming-soon';});
$('favoriteButton').addEventListener('click',async()=>{const game=library.find(item=>item.id===selectedGameId);if(game)await toggleFavorite(game);});
$('removeButton').addEventListener('click',removeSelectedGame);$('coverButton').addEventListener('click',changeCover);$('clearCoverButton').addEventListener('click',clearCover);
$('relinkButton').addEventListener('click',()=>{const game=library.find(item=>item.id===selectedGameId);if(game)relinkGame(game);});
document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>closeModal(button.dataset.close)));
document.querySelectorAll('.nav-button').forEach(button=>button.addEventListener('click',()=>setView(button.dataset.view)));
document.querySelectorAll('.system-pills button').forEach(button=>button.addEventListener('click',()=>{const system=button.dataset.system;selectedSystemKey=selectedSystemKey===system?null:system;$('systemFilter').value='all';activeView='systems';document.querySelectorAll('.nav-button').forEach(nav=>{const active=nav.dataset.view==='systems';nav.classList.toggle('active',active);if(active)nav.setAttribute('aria-current','page');else nav.removeAttribute('aria-current');});render();}));
const drop=$('dropPanel');drop.addEventListener('dragover',event=>{event.preventDefault();drop.classList.add('dragover');});drop.addEventListener('dragleave',event=>{if(!drop.contains(event.relatedTarget))drop.classList.remove('dragover');});drop.addEventListener('drop',event=>{event.preventDefault();drop.classList.remove('dragover');if(event.dataTransfer?.files)importDropped(event.dataTransfer.files);});
window.addEventListener('keydown',event=>{
  const open=document.querySelector('.modal-backdrop:not(.hidden)');
  const typing=event.target?.closest?.('input,textarea,select,[contenteditable="true"]');
  const command=event.ctrlKey||event.metaKey;
  // Global shortcuts should never steal focus from an open dialog or text field.
  if(!open&&!typing&&command&&event.key.toLowerCase()==='o'){event.preventDefault();addGames();return;}
  if(!open&&!typing&&command&&event.key.toLowerCase()==='f'){event.preventDefault();$('searchInput').focus();$('searchInput').select();return;}
  if(event.key==='Escape'&&open){event.preventDefault();closeModal(open.id);return;}
  if(!open&&!typing&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){
    event.preventDefault();moveGamepadFocus(({ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down'})[event.key]);return;
  }
  if(event.key==='Tab'&&open){
    const items=[...open.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href],[tabindex]:not([tabindex="-1"])')].filter(el=>el.offsetParent!==null);
    if(!items.length)return;
    const first=items[0],last=items[items.length-1];
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  }
});
window.addEventListener('gamepadconnected',event=>notify(`Controller connected · ${event.gamepad.id.slice(0,48)}`));
window.addEventListener('gamepaddisconnected',()=>notify('Controller disconnected'));

window.retroAPI.onPlayerClosed(()=>notify('Game session closed'));
populateSystemSelect();refresh();setInterval(pollGamepad,90);
