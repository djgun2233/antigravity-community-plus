'use strict';

(function initPetRenderer() {
  const bridge = window.hakimiPetBridge;
  if (!bridge) {
    return;
  }

  const BASE_WIDTH = 168;
  const BASE_HEIGHT = 196;
  const BODY_BOX = { x: 32, y: 24, width: 104, height: 152 };
  const DESK_BOX = { x: 18, y: 112, width: 132, height: 64 };

  const petCanvas = document.getElementById('pet-3d-canvas');
  const svg = document.getElementById('placeholder-svg');
  const stateBadgeText = document.getElementById('state-badge-text');
  const actionNotice = document.getElementById('action-notice');
  const actionNoticeText = document.getElementById('action-notice-text') || actionNotice;
  const hud = document.getElementById('hud');
  const audioEl = document.getElementById('pet-audio');

  let currentSnapshot = null;
  let dragging = false;
  let lastOpaqueHit = false;
  let engine = null;
  let loadPromise = null;
  let loadFailed = false;
  let lastEngineState = null;

  function publishDebugStatus() {
    const st = engine ? engine.getStatus() : null;
    window.__HAKIMI_3D_STATUS__ = {
      available: Boolean(window.Hakimi3DEngine),
      loaded: Boolean(st && st.loaded),
      loadFailed: loadFailed || Boolean(st && st.loadFailed),
      lastError: st ? st.lastError : null,
      running: Boolean(st && st.running),
      presented: Boolean(st && st.presented),
      frameCount: st ? st.frameCount : 0,
      engineState: st ? st.state : lastEngineState,
      pose: st ? st.pose : null,
      phase: currentSnapshot ? currentSnapshot.phase : null,
      hostState: currentSnapshot ? currentSnapshot.state : null,
    };
  }

  if (audioEl) {
    audioEl.addEventListener('playing', () => {
      if (engine) engine.setSpeaking(true);
    });
    audioEl.addEventListener('pause', () => {
      if (engine) engine.setSpeaking(false);
    });
    audioEl.addEventListener('ended', () => {
      if (engine) engine.setSpeaking(false);
    });
    audioEl.addEventListener('error', () => {
      if (engine) engine.setSpeaking(false);
    });
  }

  function ensureEngineLoaded() {
    if (engine && engine.getStatus().loaded) {
      return true;
    }
    if (loadFailed || loadPromise) {
      return false;
    }
    loadPromise = (async () => {
      try {
        if (!petCanvas || !window.Hakimi3DEngine || typeof bridge.getGlbModelBase64 !== 'function') {
          throw new Error('Hakimi3DEngine or bridge.getGlbModelBase64 unavailable');
        }
        const b64 = await bridge.getGlbModelBase64();
        if (!b64) {
          throw new Error('Hakimi.glb model data unavailable');
        }
        engine = window.Hakimi3DEngine.createPet3DController(petCanvas);
        const ok = await engine.loadFromBase64(b64);
        if (!ok) {
          throw new Error(engine.getStatus().lastError || 'GLB load failed');
        }
        loadFailed = false;
      } catch (err) {
        loadFailed = true;
        if (engine) {
          engine.destroy();
          engine = null;
        }
        window.__HAKIMI_3D_ERROR__ = err && err.message ? err.message : String(err);
      } finally {
        loadPromise = null;
        publishDebugStatus();
        if (currentSnapshot) {
          applySnapshot(currentSnapshot);
        }
      }
    })();
    return false;
  }

  function mapToFourState(phase, state) {
    if (phase === 'press' || phase === 'air' || phase === 'return') {
      return 'lift';
    }
    if (state === 'think') {
      return 'think';
    }
    if (state === 'type') {
      return 'type';
    }
    return 'idle';
  }

  function playSingleChannelAudio(payload) {
    if (!audioEl || !payload || !payload.url) {
      return;
    }
    try {
      audioEl.pause();
      audioEl.currentTime = 0;
      audioEl.volume = typeof payload.volume === 'number'
        ? Math.max(0, Math.min(1, payload.volume))
        : 0.14;
      audioEl.src = payload.url;
      const playPromise = audioEl.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {});
      }
    } catch (_err) {
      // Ignore audio playback errors.
    }
  }

  function pointInBox(x, y, box) {
    return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
  }

  function isOpaquePoint(x, y) {
    if (!currentSnapshot || currentSnapshot.phase === 'dock') {
      return false;
    }
    const w = window.innerWidth || BASE_WIDTH;
    const h = window.innerHeight || BASE_HEIGHT;
    const bx = (x / w) * BASE_WIDTH;
    const by = (y / h) * BASE_HEIGHT;
    if (pointInBox(bx, by, BODY_BOX)) {
      return true;
    }
    if (currentSnapshot.phase === 'desktop' && pointInBox(bx, by, DESK_BOX)) {
      return true;
    }
    return false;
  }

  let lastNoticeKey = '';

  function renderActionNotice(notice) {
    if (!notice || !notice.text) {
      lastNoticeKey = '';
      actionNotice.classList.add('hidden');
      actionNoticeText.textContent = '';
      return;
    }
    const tone = String(notice.status || 'info');
    const nextKey = tone + '|' + notice.text;
    actionNotice.setAttribute('data-tone', tone);
    actionNoticeText.textContent = notice.text;
    if (nextKey !== lastNoticeKey) {
      lastNoticeKey = nextKey;
      actionNotice.classList.add('hidden');
      void actionNotice.offsetWidth;
    }
    actionNotice.classList.remove('hidden');
  }

  function applySnapshot(snapshot) {
    if (!snapshot) return;
    currentSnapshot = snapshot;
    const { phase, state, dockSnapCandidate, reaction, notice } = snapshot;

    if (phase === 'dock') {
      dragging = false;
      if (lastOpaqueHit) {
        lastOpaqueHit = false;
        bridge.reportHoverHit(false);
      }
      if (engine) {
        engine.stop();
        engine.setReaction(null);
        engine.setCheer(false);
      }
      petCanvas.classList.add('hidden');
      svg.classList.add('hidden');
      renderActionNotice(null);
      if (audioEl) {
        try {
          audioEl.pause();
          audioEl.currentTime = 0;
        } catch (_err) {}
      }
      hud.textContent = `dock / ${state || 'idle'}`;
      publishDebugStatus();
      return;
    }

    const activeReaction = reaction && reaction.active ? reaction.currentKey : null;
    const targetKey = mapToFourState(phase, state);
    const hudParts = [`${phase} / ${activeReaction || state} -> ${targetKey}`];
    if (dockSnapCandidate) {
      hudParts.push('[SNAP]');
    }
    hud.textContent = hudParts.join(' ');
    stateBadgeText.textContent = String(activeReaction || state || 'idle').toUpperCase();

    renderActionNotice(notice);

    if (ensureEngineLoaded()) {
      svg.classList.add('hidden');
      petCanvas.classList.remove('hidden');
      const wasStopped = !engine.getStatus().running;
      engine.setReaction(phase === 'desktop' ? activeReaction : null);
      engine.setCheer(phase === 'desktop' && state === 'done' && !activeReaction);
      if (wasStopped) {
        engine.setState(targetKey, { immediate: true });
        engine.start();
      } else {
        engine.setState(targetKey, { immediate: false });
      }
      lastEngineState = targetKey;
      publishDebugStatus();
      return;
    }

    if (loadFailed) {
      petCanvas.classList.add('hidden');
      svg.classList.remove('hidden');
    }
    publishDebugStatus();
  }

  bridge.onSnapshot(applySnapshot);
  if (typeof bridge.onPlayAudio === 'function') {
    bridge.onPlayAudio(playSingleChannelAudio);
  }
  if (typeof bridge.onGaze === 'function') {
    bridge.onGaze((payload) => {
      if (engine) {
        engine.setGaze(payload);
      }
    });
  }

  window.addEventListener('resize', () => {
    if (engine) {
      engine.resize();
    }
  });

  window.addEventListener('pointermove', (event) => {
    const hit = isOpaquePoint(event.clientX, event.clientY);
    if (hit !== lastOpaqueHit) {
      lastOpaqueHit = hit;
      bridge.reportHoverHit(hit);
      if (engine && typeof engine.setHover === 'function') {
        engine.setHover(hit);
      }
    }
  });

  window.addEventListener('pointerleave', () => {
    if (!dragging && lastOpaqueHit) {
      lastOpaqueHit = false;
      bridge.reportHoverHit(false);
      if (engine && typeof engine.setHover === 'function') {
        engine.setHover(false);
      }
    }
  });

  window.addEventListener('pointerdown', (event) => {
    if (event.button === 1) {
      if (isOpaquePoint(event.clientX, event.clientY)) {
        event.preventDefault();
        if (typeof bridge.focusHost === 'function') {
          bridge.focusHost({ mode: 'toggle', reason: 'middle-click' });
        }
      }
      return;
    }
    if (event.button !== 0) {
      if (dragging) {
        dragging = false;
        bridge.cancel('secondary-click');
      }
      return;
    }
    if (!isOpaquePoint(event.clientX, event.clientY)) {
      return;
    }
    dragging = true;
    if (engine && typeof engine.triggerPoke === 'function') {
      const w = window.innerWidth || BASE_WIDTH;
      const h = window.innerHeight || BASE_HEIGHT;
      const nx = Math.max(-1, Math.min(1, ((event.clientX / w) - 0.5) * 2));
      const ny = Math.max(-1, Math.min(1, (0.5 - (event.clientY / h)) * 2));
      engine.triggerPoke(nx, ny);
    }
    try {
      document.body.setPointerCapture(event.pointerId);
    } catch (_err) {}
    bridge.pointerDown({ x: event.screenX, y: event.screenY }, null);
  });

  window.addEventListener('pointerup', (event) => {
    if (event.button !== 0 || !dragging) {
      return;
    }
    dragging = false;
    bridge.pointerUp({ x: event.screenX, y: event.screenY }, currentSnapshot?.activeGestureId || null);
  });

  window.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    if (dragging) {
      return;
    }
    if (isOpaquePoint(event.clientX, event.clientY) && typeof bridge.openContextMenu === 'function') {
      bridge.openContextMenu();
    }
  });

  window.addEventListener('pointercancel', () => {
    if (dragging) {
      dragging = false;
      bridge.cancel('pointercancel');
    }
  });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      dragging = false;
      bridge.cancel('escape');
      return;
    }
    if (
      (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) &&
      currentSnapshot &&
      currentSnapshot.phase === 'desktop' &&
      !dragging &&
      typeof bridge.openContextMenu === 'function'
    ) {
      event.preventDefault();
      bridge.openContextMenu();
    }
  });

  publishDebugStatus();
})();
