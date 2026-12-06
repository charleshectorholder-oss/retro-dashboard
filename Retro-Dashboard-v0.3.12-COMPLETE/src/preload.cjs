'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('retroAPI', Object.freeze({
  getLibrary: () => ipcRenderer.invoke('library:get'),
  exportLibraryBackup: () => ipcRenderer.invoke('library:export-backup'),
  importLibraryBackup: () => ipcRenderer.invoke('library:import-backup'),
  importPaths: paths => ipcRenderer.invoke('library:import', paths),
  removeGame: id => ipcRenderer.invoke('library:remove', id),
  updateGame: (id, changes) => ipcRenderer.invoke('library:update', id, changes),
  relinkGame: id => ipcRenderer.invoke('library:relink', id),
  setArtwork: id => ipcRenderer.invoke('library:artwork', id),
  clearArtwork: id => ipcRenderer.invoke('library:clear-artwork', id),
  pickGames: () => ipcRenderer.invoke('files:pick-games'),
  scanGameFolder: () => ipcRenderer.invoke('files:scan-game-folder'),
  pickBios: system => ipcRenderer.invoke('files:pick-bios', system),
  clearBios: () => ipcRenderer.invoke('files:clear-bios'),
  getSettings: () => ipcRenderer.invoke('files:get-settings'),
  launchGame: id => ipcRenderer.invoke('emulator:launch', id),
  closeGame: () => ipcRenderer.invoke('emulator:close'),
  pathForDroppedFile: file => webUtils.getPathForFile(file),
  onPlayerClosed: callback => {
    if (typeof callback !== 'function') return () => {};
    const listener = () => callback();
    ipcRenderer.on('player:closed', listener);
    return () => ipcRenderer.removeListener('player:closed', listener);
  }
}));
