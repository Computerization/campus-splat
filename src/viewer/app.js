import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GALLERY_SCENES, DEFAULT_SCENE_ID } from 'virtual:gallery-scenes';

const byId = (id) => document.getElementById(id);

const LIGHT_PRESETS = {
  combined: { daylight: 1, ceiling: 1 },
  daylight: { daylight: 1, ceiling: 0 },
  ceiling: { daylight: 0, ceiling: 1 },
};

function start() {
  const stage = byId('stage');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch {
    byId('error').hidden = false;
    return;
  }

  stage.append(renderer.domElement);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.65));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const camera = new THREE.PerspectiveCamera(57, 1, 0.065, 950);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = false;
  controls.addEventListener('change', () => {
    redraw = true;
  });

  // UI elements
  const sceneBar = byId('scene-bar');
  const sceneSelect = byId('scene-select');
  const titleEl = byId('scene-title');
  const subtitleEl = byId('scene-subtitle');
  const refsBtn = byId('refs');
  const panelEl = byId('panel');
  const lightingBtn = byId('lighting-toggle');
  const lightingPanel = byId('lighting-panel');
  const lightingShadows = byId('lighting-shadows');
  const lightingReflections = byId('lighting-reflections');
  const lightPresetBtns = [...document.querySelectorAll('button[data-light-preset]')];
  const landmarkLayer = byId('landmarks');
  const dockShortcuts = byId('dock-shortcuts');
  const viewsSelect = byId('views');
  const sourceSelect = byId('source');
  const walkToggleBtn = byId('walk-toggle');
  const routeBtn = byId('route');
  const guideEl = byId('guide');
  const notesBody = byId('notes-body');
  const loadingBadge = byId('loading-badge');

  // Populate gallery scene switcher when multiple scenes are bundled
  if (GALLERY_SCENES.length > 1) {
    sceneBar.hidden = false;
    for (const meta of GALLERY_SCENES) {
      sceneSelect.append(new Option(meta.title || meta.id, meta.id));
    }
  }

  // Runtime state
  let active = null;
  let activeId = null;
  let activeViews = [];
  let activeRefs = [];
  let activeLandmarks = [];
  let mode = 'orbit';
  let chosenViewId = '';
  let chosenViewIndex = 0;
  let sourceIndex = 0;
  let routeState = null;
  let sweepState = null;
  let pointer = null;
  let redraw = true;
  let loadSerial = 0;
  let ready = false;
  const keys = new Set();

  let resolveInitialReady;
  let rejectInitialReady;
  const whenReady = new Promise((res, rej) => {
    resolveInitialReady = res;
    rejectInitialReady = rej;
  });
  whenReady.catch(() => {});

  const point = (x, y, z) => new THREE.Vector3(x, y, z);

  function lightingController() {
    const l = active?.lighting;
    return l && typeof l.getState === 'function' && typeof l.setState === 'function' ? l : null;
  }

  function getLightingState() {
    const l = lightingController();
    if (!l) return null;
    const st = l.getState();
    return st
      ? {
          daylight: st.daylight,
          ceiling: st.ceiling,
          shadows: Boolean(st.shadows),
          reflections: Boolean(st.reflections),
        }
      : null;
  }

  function setLighting(partial) {
    const l = lightingController();
    if (!l || !partial || typeof partial !== 'object') return false;
    l.setState(partial);
    renderer.shadowMap.needsUpdate = true;
    refreshLightingUI();
    redraw = true;
    return true;
  }

  function setLightingPanelOpen(open) {
    const canOpen = Boolean(open) && !lightingBtn.hidden;
    lightingPanel.hidden = !canOpen;
    lightingBtn.setAttribute('aria-expanded', String(canOpen));
    if (canOpen) setRefPanelOpen(false);
    placeLabels();
  }

  function refreshLightingUI() {
    const st = getLightingState();
    lightingBtn.hidden = !st;
    if (!st) {
      lightingPanel.hidden = true;
      lightingBtn.setAttribute('aria-expanded', 'false');
      return;
    }
    for (const btn of lightPresetBtns) {
      const pair = LIGHT_PRESETS[btn.dataset.lightPreset];
      const match = pair && st.daylight === pair.daylight && st.ceiling === pair.ceiling;
      btn.setAttribute('aria-pressed', String(Boolean(match)));
    }
    lightingShadows.checked = st.shadows;
    lightingReflections.checked = st.reflections;
  }

  function guideDefault() {
    if (mode === 'orbit') return 'Drag to orbit · Scroll or pinch to zoom';
    return innerWidth <= 700 ? 'Touch arrows to walk · Drag to look' : 'W/A/S/D to move · Space / Shift for height · Drag to look';
  }

  function stopMotion() {
    routeState = null;
    sweepState = null;
    if (active?.route) {
      routeBtn.textContent = active.route.label || 'Walk the route';
      routeBtn.setAttribute('aria-pressed', 'false');
    } else if (active?.sweep) {
      routeBtn.textContent = active.sweep.label || 'Sweep view';
      routeBtn.setAttribute('aria-pressed', 'false');
    }
    guideEl.textContent = guideDefault();
  }

  function setPose(eye, at) {
    camera.position.copy(eye);
    controls.target.copy(at);
    camera.lookAt(at);
    redraw = true;
  }

  function placeLabels() {
    const show =
      mode === 'orbit' &&
      activeLandmarks.length > 0 &&
      panelEl.hidden &&
      lightingPanel.hidden;
    landmarkLayer.hidden = !show;
    if (!show) return;
    for (const { button, position } of activeLandmarks) {
      const p = position.clone().project(camera);
      button.hidden = Math.abs(p.x) > 0.94 || Math.abs(p.y) > 0.89 || Math.abs(p.z) > 1;
      button.style.left = ((p.x + 1) * stage.clientWidth) / 2 + 'px';
      button.style.top = ((1 - p.y) * stage.clientHeight) / 2 - 10 + 'px';
    }
  }

  function setMode(nextMode) {
    if (nextMode !== 'orbit' && nextMode !== 'walk') return;
    mode = nextMode;
    controls.enabled = mode === 'orbit';
    document.body.classList.toggle('walking', mode === 'walk');
    walkToggleBtn.setAttribute('aria-pressed', String(mode === 'walk'));
    walkToggleBtn.textContent = mode === 'walk' ? 'Orbit' : 'Walk';
    if (mode === 'walk' && Number.isFinite(active?.walkEyeY)) {
      const dy = active.walkEyeY - camera.position.y;
      camera.position.y = active.walkEyeY;
      controls.target.y += dy;
      if (typeof active.nearestWalkPoint === 'function') {
        const safe = active.nearestWalkPoint(camera.position.x, camera.position.z);
        if (safe) {
          const dx = safe[0] - camera.position.x;
          const dz = safe[1] - camera.position.z;
          camera.position.x = safe[0];
          camera.position.z = safe[1];
          controls.target.x += dx;
          controls.target.z += dz;
        }
      }
      camera.lookAt(controls.target);
    } else if (mode === 'orbit') {
      controls.update();
    }
    guideEl.textContent = guideDefault();
    placeLabels();
    redraw = true;
  }

  function findViewIndex(idOrIndex) {
    if (typeof idOrIndex === 'number' && Number.isInteger(idOrIndex)) {
      return idOrIndex >= 0 && idOrIndex < activeViews.length ? idOrIndex : -1;
    }
    const key = String(idOrIndex);
    let idx = activeViews.findIndex((v) => v.id === key);
    if (idx < 0) idx = activeViews.findIndex((v) => v.label === key);
    if (idx < 0 && /^[0-9]+$/.test(key)) {
      const n = Number(key);
      if (n >= 0 && n < activeViews.length) idx = n;
    }
    return idx;
  }

  function chooseView(idOrIndex, focus = false) {
    const idx = findViewIndex(idOrIndex);
    if (idx < 0) return false;
    const v = activeViews[idx];
    chosenViewIndex = idx;
    chosenViewId = v.id;
    keys.clear();
    pointer = null;
    stopMotion();

    mode = v.mode === 'walk' ? 'walk' : 'orbit';
    controls.enabled = mode === 'orbit';
    camera.up.fromArray(v.up || [0, 1, 0]).normalize();

    const eye = point(...v.position);
    const at = point(...v.target);
    camera.fov = v.fov || 57;
    camera.near = v.near ?? (mode === 'orbit' ? 0.09 : 0.065);
    camera.far = v.far ?? 950;

    if (mode === 'orbit' && v.portraitDirection && camera.aspect < 0.8) {
      eye.copy(at).addScaledVector(point(...v.portraitDirection), 76);
    }
    if (mode === 'orbit' && v.fitBounds) {
      const dir = eye.clone().sub(at).normalize();
      const right = point(0, 1, 0).cross(dir).normalize();
      const up = dir.clone().cross(right);
      const tan = Math.tan((camera.fov * Math.PI) / 360);
      let distance = 0;
      const [lo, hi] = v.fitBounds;
      for (const x of [lo[0], hi[0]]) {
        for (const y of [lo[1], hi[1]]) {
          for (const z of [lo[2], hi[2]]) {
            const delta = point(x, y, z).sub(at);
            distance = Math.max(
              distance,
              delta.dot(dir) +
                Math.max(
                  Math.abs(delta.dot(right)) / (tan * camera.aspect * 0.92),
                  Math.abs(delta.dot(up)) / (tan * 0.89)
                )
            );
          }
        }
      }
      eye.copy(at).addScaledVector(dir, distance);
    }

    camera.updateProjectionMatrix();
    setPose(eye, at);
    if (controls.enabled) controls.update();
    // Preserve exact authored pose even if OrbitControls clamps poles/radii
    setPose(eye, at);

    active?.onViewChange?.(v, idx);

    document.body.classList.toggle('walking', mode === 'walk');
    walkToggleBtn.setAttribute('aria-pressed', String(mode === 'walk'));
    walkToggleBtn.textContent = mode === 'walk' ? 'Orbit' : 'Walk';

    viewsSelect.value = v.menu !== false ? v.id : '__matched__';
    guideEl.textContent = v.note || guideDefault();

    for (const btn of dockShortcuts.querySelectorAll('button[data-view]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.view === v.id));
    }
    if (focus) stage.focus({ preventScroll: true });
    placeLabels();
    redraw = true;
    return true;
  }

  function showRef() {
    if (!activeRefs.length) return;
    const r = activeRefs[sourceIndex];
    sourceSelect.value = String(sourceIndex);
    const photo = byId('photo');
    photo.src = r.image;
    photo.alt = `${r.title}. ${r.detail || ''}`;
    byId('credit').textContent = r.credit || '';
    byId('caption').textContent = r.title || '';
    byId('detail').textContent = r.detail || '';
    byId('match').hidden = !r.viewId;
  }

  function setRefPanelOpen(open) {
    const canOpen = Boolean(open) && activeRefs.length > 0;
    panelEl.hidden = !canOpen;
    refsBtn.setAttribute('aria-expanded', String(canOpen));
    document.body.classList.toggle('viewing', canOpen);
    if (canOpen) {
      setLightingPanelOpen(false);
      stopMotion();
      const idx = activeRefs.findIndex((r) => r.viewId === chosenViewId);
      if (idx >= 0) sourceIndex = idx;
      showRef();
    }
    placeLabels();
  }

  function normalizeViews(rawViews) {
    return (rawViews || []).map((v, idx) => ({
      id: String(v.id ?? v.label ?? `view-${idx}`),
      label: String(v.label ?? v.id ?? `View ${idx + 1}`),
      group: v.group || 'Views',
      position: v.position,
      target: v.target,
      fov: v.fov || 57,
      near: v.near,
      far: v.far,
      up: v.up || null,
      mode: v.mode || 'orbit',
      menu: v.menu !== false,
      fitBounds: v.fitBounds || null,
      portraitDirection: v.portraitDirection || null,
      section: Boolean(v.section),
      note: v.note || '',
      stamp: v.stamp || '',
      reference: v.reference || null,
    }));
  }

  function normalizeReferences(loaded, normalizedViews) {
    if (Array.isArray(loaded.references) && loaded.references.length > 0) {
      return loaded.references.map((r) => ({
        title: r.title || '',
        detail: r.detail || '',
        viewId: r.viewId || r.view || null,
        group: r.group || 'References',
        credit: r.credit || '',
        image: r.image,
      }));
    }
    return normalizedViews
      .filter((v) => typeof v.reference === 'string' && v.reference.length > 0)
      .map((v) => ({
        title: v.label,
        detail: v.note || '',
        viewId: v.id,
        group: v.group || 'References',
        credit: v.stamp || '',
        image: v.reference,
      }));
  }

  function renderFrame() {
    if (!active?.scene) return false;
    camera.updateWorldMatrix(true, false);
    active.beforeRender?.(camera, controls.target, mode);
    active.lighting?.beforeRender?.(camera, 'original');
    renderer.render(active.scene, camera);
    placeLabels();
    redraw = false;
    return true;
  }

  async function switchScene(sceneId) {
    const entry = GALLERY_SCENES.find((s) => s.id === sceneId) || GALLERY_SCENES[0];
    if (!entry) throw new Error('No gallery scenes registered');
    const serial = ++loadSerial;

    loadingBadge.hidden = false;
    stopMotion();
    setRefPanelOpen(false);
    setLightingPanelOpen(false);
    keys.clear();
    pointer = null;

    // Cleanly dispose previous scene resources
    if (active) {
      try {
        active.lighting?.dispose?.();
      } catch {
        // ignore disposal cleanup error
      }
      try {
        active.dispose?.();
      } catch {
        // ignore disposal cleanup error
      }
      active = null;
    }

    renderer.clippingPlanes = [];
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;

    const factory = await entry.load();
    const loaded = await factory(THREE, renderer, {
      requestRender: () => {
        redraw = true;
      },
    });
    if (serial !== loadSerial) {
      loaded?.lighting?.dispose?.();
      loaded?.dispose?.();
      return false;
    }

    active = loaded;
    document.body.dataset.scene = entry.id;
    activeId = entry.id;
    activeViews = normalizeViews(loaded.views);
    activeRefs = normalizeReferences(loaded, activeViews);
    sourceIndex = 0;

    // Configure OrbitControls bounds for this scene
    const orbitCfg = loaded.orbit || {};
    controls.minDistance = orbitCfg.minDistance ?? 0.2;
    controls.maxDistance = orbitCfg.maxDistance ?? 200;
    controls.minPolarAngle = orbitCfg.minPolarAngle ?? 0;
    controls.maxPolarAngle = orbitCfg.maxPolarAngle ?? Math.PI * 0.98;

    // Header & title
    const sceneTitle = loaded.title || entry.title || entry.id;
    const sceneSubtitle = loaded.subtitle || entry.subtitle || '';
    titleEl.textContent = sceneTitle;
    subtitleEl.textContent = sceneSubtitle;
    document.title = `${sceneTitle} · WFLA Campus`;
    if (GALLERY_SCENES.length > 1) {
      sceneSelect.value = entry.id;
      try {
        if (location.protocol === 'http:' || location.protocol === 'https:') {
          const nextUrl = new URL(location.href);
          nextUrl.searchParams.set('scene', entry.id);
          history.replaceState(null, '', nextUrl);
        }
      } catch {
        // ignore history errors on restricted origins
      }
    }

    // Populate model notes
    notesBody.replaceChildren();
    const notes = Array.isArray(loaded.notes)
      ? loaded.notes
      : loaded.notes
        ? [String(loaded.notes)]
        : ['Drag to orbit, scroll to zoom. Use W/A/S/D to move, Space to rise and Shift to descend.'];
    for (const para of notes) {
      const p = document.createElement('p');
      p.textContent = para;
      notesBody.append(p);
    }

    // Populate dock shortcuts
    dockShortcuts.replaceChildren();
    const shortcuts = Array.isArray(loaded.shortcuts) && loaded.shortcuts.length
      ? loaded.shortcuts
      : activeViews.slice(0, 1).map((v) => ({ label: v.label, viewId: v.id, alwaysVisible: true }));
    for (const sc of shortcuts) {
      const btn = document.createElement('button');
      btn.type = 'button';
      if (!sc.alwaysVisible) btn.className = 'shortcut';
      btn.dataset.view = sc.viewId;
      btn.textContent = sc.label;
      btn.onclick = () => chooseView(sc.viewId, true);
      dockShortcuts.append(btn);
    }

    // Populate views dropdown
    viewsSelect.replaceChildren();
    let hasHiddenMatchView = false;
    for (const v of activeViews) {
      if (v.menu === false) {
        hasHiddenMatchView = true;
        continue;
      }
      let grp = [...viewsSelect.children].find((g) => g.tagName === 'OPTGROUP' && g.label === v.group);
      if (!grp) {
        grp = document.createElement('optgroup');
        grp.label = v.group;
        viewsSelect.append(grp);
      }
      grp.append(new Option(v.label, v.id));
    }
    if (hasHiddenMatchView) {
      const matchedOpt = new Option('Matched reference', '__matched__');
      matchedOpt.hidden = true;
      viewsSelect.append(matchedOpt);
    }

    // Populate references panel
    sourceSelect.replaceChildren();
    refsBtn.hidden = activeRefs.length === 0;
    for (const [i, r] of activeRefs.entries()) {
      let grp = [...sourceSelect.children].find((g) => g.tagName === 'OPTGROUP' && g.label === r.group);
      if (!grp) {
        grp = document.createElement('optgroup');
        grp.label = r.group;
        sourceSelect.append(grp);
      }
      grp.append(new Option(r.title, String(i)));
    }

    // Populate landmarks
    landmarkLayer.replaceChildren();
    activeLandmarks = (loaded.landmarks || []).map((lm) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'landmark';
      button.textContent = lm.label;
      button.onclick = () => chooseView(lm.viewId, true);
      landmarkLayer.append(button);
      return { button, position: new THREE.Vector3(...lm.position) };
    });

    // Configure Walk toggle & Route / Sweep action button
    const hasNativeWalkViews = activeViews.some((v) => v.mode === 'walk');
    walkToggleBtn.hidden = hasNativeWalkViews;
    if (loaded.route) {
      routeBtn.hidden = false;
      routeBtn.textContent = loaded.route.label || 'Walk the route';
      routeBtn.setAttribute('aria-pressed', 'false');
    } else if (loaded.sweep) {
      routeBtn.hidden = false;
      routeBtn.textContent = loaded.sweep.label || 'Sweep view';
      routeBtn.setAttribute('aria-pressed', 'false');
    } else {
      routeBtn.hidden = true;
    }

    // Configure dynamic Tier-2 Lighting controls (visible ONLY when lighting controller exists)
    refreshLightingUI();

    const defaultTarget = loaded.defaultViewId ?? entry.defaultView ?? 0;
    if (!chooseView(defaultTarget)) {
      if (activeViews.length) chooseView(0);
    }

    renderer.shadowMap.needsUpdate = true;
    renderFrame();
    loadingBadge.hidden = true;
    ready = true;
    return true;
  }

  // Event wiring
  sceneSelect.onchange = () => {
    switchScene(sceneSelect.value).catch((err) => console.error('Failed to switch scene:', err));
  };

  refsBtn.onclick = () => setRefPanelOpen(panelEl.hidden);
  byId('close').onclick = () => {
    setRefPanelOpen(false);
    refsBtn.focus();
  };
  byId('match').onclick = () => {
    const r = activeRefs[sourceIndex];
    if (r?.viewId) chooseView(r.viewId, true);
    if (innerWidth <= 700) setRefPanelOpen(false);
  };
  sourceSelect.onchange = () => {
    sourceIndex = Number(sourceSelect.value);
    showRef();
  };
  for (const [id, step] of [['prev', -1], ['next', 1]]) {
    byId(id).onclick = () => {
      if (!activeRefs.length) return;
      sourceIndex = (sourceIndex + step + activeRefs.length) % activeRefs.length;
      showRef();
    };
  }

  lightingBtn.onclick = () => setLightingPanelOpen(lightingPanel.hidden);
  byId('close-lighting').onclick = () => {
    setLightingPanelOpen(false);
    lightingBtn.focus();
  };
  for (const btn of lightPresetBtns) {
    btn.onclick = () => {
      const pair = LIGHT_PRESETS[btn.dataset.lightPreset];
      if (pair) setLighting(pair);
    };
  }
  lightingShadows.onchange = () => setLighting({ shadows: lightingShadows.checked });
  lightingReflections.onchange = () => setLighting({ reflections: lightingReflections.checked });

  viewsSelect.onchange = () => {
    if (viewsSelect.value !== '__matched__') chooseView(viewsSelect.value, true);
  };

  walkToggleBtn.onclick = () => {
    setMode(mode === 'walk' ? 'orbit' : 'walk');
    stage.focus({ preventScroll: true });
  };

  routeBtn.onclick = () => {
    if (routeState || sweepState) {
      stopMotion();
      return;
    }
    setRefPanelOpen(false);
    setLightingPanelOpen(false);
    byId('notes').open = false;

    if (active?.route) {
      const r = active.route;
      if (r.startViewId) chooseView(r.startViewId, true);
      const first = r.legs[0];
      setPose(point(first[0][0], 1.67, first[0][1]), point(first[1][0], 1.67, first[1][1]));
      routeState = {
        leg: 0,
        along: 0,
        heading: Math.atan2(first[1][0] - first[0][0], first[1][1] - first[0][1]),
      };
      routeBtn.textContent = r.stopLabel || 'Stop walk';
      routeBtn.setAttribute('aria-pressed', 'true');
      guideEl.textContent = first[2] || '';
      redraw = true;
    } else if (active?.sweep) {
      const sw = active.sweep;
      if (sw.viewId) chooseView(sw.viewId, true);
      sweepState = {
        elapsed: 0,
        duration: sw.durationMs || 7400,
        from: point(...sw.from),
        to: point(...sw.to),
        target: point(...sw.target),
      };
      routeBtn.textContent = sw.stopLabel || 'Stop sweep';
      routeBtn.setAttribute('aria-pressed', 'true');
      redraw = true;
    }
  };

  function autoWalk(dt) {
    const legs = active?.route?.legs;
    if (!routeState || !legs) return;
    const l = legs[routeState.leg];
    const dx = l[1][0] - l[0][0];
    const dz = l[1][1] - l[0][1];
    const length = Math.hypot(dx, dz);
    const a = Math.atan2(dx, dz);
    const diff = Math.atan2(Math.sin(a - routeState.heading), Math.cos(a - routeState.heading));
    routeState.heading += Math.sign(diff) * Math.min(Math.abs(diff), dt * 1.8);
    if (Math.abs(diff) < 0.18) routeState.along = Math.min(length, routeState.along + dt * 3.95);
    const t = routeState.along / length;
    const eye = point(l[0][0] + dx * t, 1.68, l[0][1] + dz * t);
    const at = eye.clone().add(point(Math.sin(routeState.heading) * 4, 0.02, Math.cos(routeState.heading) * 4));
    setPose(eye, at);
    guideEl.textContent = l[2] || '';
    if (routeState.along === length) {
      routeState.leg++;
      routeState.along = 0;
      if (routeState.leg === legs.length) {
        const endId = active.route.endViewId;
        const endMsg = active.route.endMessage || guideDefault();
        stopMotion();
        if (endId) {
          chosenViewId = endId;
          viewsSelect.value = endId;
        }
        for (const b of dockShortcuts.querySelectorAll('button[data-view]')) {
          b.setAttribute('aria-pressed', 'false');
        }
        guideEl.textContent = endMsg;
      }
    }
  }

  function autoSweep(dt) {
    if (!sweepState) return;
    sweepState.elapsed += dt * 1000;
    const raw = Math.min(1, sweepState.elapsed / sweepState.duration);
    const smooth = 0.5 - 0.5 * Math.cos(raw * Math.PI);
    const eye = sweepState.from.clone().lerp(sweepState.to, smooth);
    setPose(eye, sweepState.target);
    if (raw >= 1) stopMotion();
  }

  const editable = (el) =>
    el instanceof Element &&
    Boolean(el.closest('input,textarea,select,button,summary,[contenteditable]:not([contenteditable=false])'));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      setRefPanelOpen(false);
      setLightingPanelOpen(false);
      stopMotion();
      return;
    }
    if (
      editable(e.target) ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      !['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight'].includes(e.code)
    ) {
      return;
    }
    if (routeState || sweepState) stopMotion();
    keys.add(e.code);
    e.preventDefault();
  });
  document.addEventListener('keyup', (e) => keys.delete(e.code));

  function halt() {
    keys.clear();
    pointer = null;
    if (routeState || sweepState) stopMotion();
  }
  window.addEventListener('blur', halt);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) halt();
  });
  document.addEventListener('focusin', (e) => {
    if (editable(e.target)) keys.clear();
  });

  for (const btn of document.querySelectorAll('[data-key]')) {
    btn.onpointerdown = (e) => {
      e.preventDefault();
      if (routeState || sweepState) stopMotion();
      btn.setPointerCapture(e.pointerId);
      keys.add(btn.dataset.key);
    };
    btn.onlostpointercapture = btn.onpointerup = btn.onpointercancel = () => keys.delete(btn.dataset.key);
  }

  stage.addEventListener('pointerdown', (e) => {
    stage.focus({ preventScroll: true });
    if (mode === 'orbit' || e.button !== 0) return;
    if (routeState || sweepState) stopMotion();
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!pointer || pointer.id !== e.pointerId) return;
    const d = controls.target.clone().sub(camera.position);
    const s = new THREE.Spherical().setFromVector3(d);
    s.theta -= (e.clientX - pointer.x) * 0.004;
    s.phi = THREE.MathUtils.clamp(s.phi + (e.clientY - pointer.y) * 0.004, 0.09, Math.PI - 0.09);
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    controls.target.copy(camera.position).add(new THREE.Vector3().setFromSpherical(s));
    camera.lookAt(controls.target);
    redraw = true;
  });
  for (const ev of ['pointerup', 'lostpointercapture', 'pointercancel']) {
    stage.addEventListener(ev, (e) => {
      if (pointer?.id === e.pointerId) pointer = null;
    });
  }
  stage.addEventListener(
    'wheel',
    (e) => {
      if (mode === 'orbit') return;
      e.preventDefault();
      camera.fov = THREE.MathUtils.clamp(camera.fov + Math.sign(e.deltaY) * 3, 34, 82);
      camera.updateProjectionMatrix();
      redraw = true;
    },
    { passive: false }
  );

  const forward = new THREE.Vector3();
  const side = new THREE.Vector3();
  const move = new THREE.Vector3();

  function walk(dt) {
    if (!keys.size) return;
    forward.copy(controls.target).sub(camera.position).setY(0).normalize();
    side.copy(forward).cross(camera.up);
    move
      .set(0, 0, 0)
      .addScaledVector(forward, Number(keys.has('KeyW')) - Number(keys.has('KeyS')))
      .addScaledVector(side, Number(keys.has('KeyD')) - Number(keys.has('KeyA')));
    move.y = Number(keys.has('Space')) - Number(keys.has('ShiftLeft') || keys.has('ShiftRight'));
    if (!move.lengthSq()) return;
    const baseSpeed = active?.walkBounds ? 1.8 : mode === 'orbit' ? 12 : 3.1;
    move.normalize().multiplyScalar(dt * baseSpeed);

    // Sample short intervals on floor plans with stairs and thin door jambs,
    // including when a slow render produces a long frame.
    const ground = mode === 'walk' ? active?.walkFloorAt : null;
    const steps = ground ? Math.max(1, Math.ceil(Math.hypot(move.x, move.z) / .06)) : 1;
    let nx = camera.position.x, nz = camera.position.z;
    const constrain = mode === 'walk' || !active?.walkFloorAt;
    for (let i = 0; i < steps; i++) {
      let x = nx + move.x / steps, z = nz + move.z / steps;
      if (constrain && active?.walkBounds) {
        x = THREE.MathUtils.clamp(x, active.walkBounds.min[0], active.walkBounds.max[0]);
        z = THREE.MathUtils.clamp(z, active.walkBounds.min[2], active.walkBounds.max[2]);
      }
      if (constrain && active?.canWalkAt && !active.canWalkAt(x,z)) {
        if (active.canWalkAt(x,nz)) z = nz;
        else if (active.canWalkAt(nx,z)) x = nx;
        else break;
      }
      nx = x; nz = z;
    }
    const dx = nx - camera.position.x;
    const dz = nz - camera.position.z;
    const floorY = ground ? ground(nx,nz) : 0;
    const change = ground ? floorY - ground(camera.position.x,camera.position.z) : 0;
    camera.position.x = nx;
    camera.position.z = nz;
    const dy = Math.max(move.y + change, floorY + 0.48 - camera.position.y);
    camera.position.y += dy;
    controls.target.x += dx;
    controls.target.z += dz;
    controls.target.y += dy;
    redraw = true;
  }

  function resize() {
    const w = Math.max(1, stage.clientWidth);
    const h = Math.max(1, stage.clientHeight);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (mode === 'orbit' && chosenViewId) chooseView(chosenViewId);
    redraw = true;
  }
  window.addEventListener('resize', resize);
  resize();

  THREE.DefaultLoadingManager.onLoad = () => {
    renderer.shadowMap.needsUpdate = true;
    redraw = true;
  };

  // Automation / CLI inspection API (used by tools/contact-sheet.mjs & Headless Chrome checks)
  window.__gallery = Object.freeze({
    whenReady,
    listScenes: () =>
      GALLERY_SCENES.map(({ id, title, subtitle, lightingTier }) => ({ id, title, subtitle, lightingTier })),
    getActiveSceneId: () => activeId,
    switchScene: async (id) => {
      await switchScene(id);
      return activeId;
    },
    getViews: () =>
      activeViews.map((v, index) => ({ index, id: v.id, label: v.label, group: v.group, mode: v.mode, menu: v.menu })),
    setView: (idOrIndex) => {
      const ok = chooseView(idOrIndex, false);
      if (ok) renderFrame();
      return ok;
    },
    getLightingState,
    setLighting: (partial) => {
      const ok = setLighting(partial);
      if (ok) renderFrame();
      return ok;
    },
    render: renderFrame,
    getState: () => ({
      ready,
      sceneId: activeId,
      title: active?.title ?? null,
      lightingTier: active?.lightingTier ?? null,
      viewId: chosenViewId,
      viewIndex: chosenViewIndex,
      viewCount: activeViews.length,
      referenceCount: activeRefs.length,
      landmarkCount: activeLandmarks.length,
      cameraPosition: camera.position.toArray(),
      hasLighting: Boolean(lightingController()),
      lighting: getLightingState(),
      mode,
    }),
  });

  // Determine initial scene from `?scene=<id>` query parameter or build default
  let initialSceneId = DEFAULT_SCENE_ID;
  try {
    const requested = new URLSearchParams(location.search).get('scene');
    if (requested && GALLERY_SCENES.some((s) => s.id === requested)) {
      initialSceneId = requested;
    }
  } catch {
    // ignore URLSearchParams error on unusual schemes
  }

  switchScene(initialSceneId)
    .then(() => resolveInitialReady(window.__gallery))
    .catch((err) => {
      loadingBadge.hidden = true;
      console.error('Failed to initialize gallery scene:', err);
      byId('error').textContent = `Scene load error: ${err?.message || err}`;
      byId('error').hidden = false;
      rejectInitialReady(err);
    });

  let last = performance.now();
  function draw(now) {
    requestAnimationFrame(draw);
    const dt = Math.min(0.35, Math.max(0, (now - last) / 1000));
    last = now;
    if (routeState) autoWalk(dt);
    else if (sweepState) autoSweep(dt);
    else walk(dt);
    active?.update?.(dt, camera);
    if (redraw) renderFrame();
  }
  requestAnimationFrame(draw);
}

start();
