'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hakimiPetBridge', {
  onSnapshot(callback) {
    const handler = (_event, snapshot) => callback(snapshot);
    ipcRenderer.on('pet:snapshot', handler);
    return () => ipcRenderer.removeListener('pet:snapshot', handler);
  },
  onPlayAudio(callback) {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('pet:play-audio', handler);
    return () => ipcRenderer.removeListener('pet:play-audio', handler);
  },
  onGaze(callback) {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('pet:gaze', handler);
    return () => ipcRenderer.removeListener('pet:gaze', handler);
  },
  getGlbModelBase64() {
    return ipcRenderer.invoke('pet:get-glb-model');
  },
  reportHoverHit(isOpaque) {
    ipcRenderer.send('pet:hover-hit', Boolean(isOpaque));
  },
  pointerDown(pointer, gestureId) {
    ipcRenderer.send('pet:pointer-down', { pointer, gestureId });
  },
  pointerMove(pointer, gestureId) {
    ipcRenderer.send('pet:pointer-move', { pointer, gestureId });
  },
  pointerUp(pointer, gestureId) {
    ipcRenderer.send('pet:pointer-up', { pointer, gestureId });
  },
  cancel(reason) {
    ipcRenderer.send('pet:cancel', reason || 'pet-cancel');
  },
  openContextMenu() {
    ipcRenderer.send('pet:open-context-menu');
  },
  focusHost(options) {
    ipcRenderer.send('pet:focus-host', options || {});
  },
  executeAction(actionId) {
    return ipcRenderer.invoke('pet:execute-action', actionId);
  },
});
