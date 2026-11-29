import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const stage = document.getElementById('stage');
const canvas = document.getElementById('scene');
const handSprite = document.getElementById('hand-sprite');
const fxLayer = document.getElementById('fx-layer');
const loadingBadge = document.getElementById('loading-badge');
const eggEl = document.getElementById('usagi-egg');
const petCountEl = document.getElementById('pet-count');

const themeBtn = document.getElementById('theme');
const soundBtn = document.getElementById('sound');
const expandBtn = document.getElementById('expand');
const propToggle = document.getElementById('proportions-toggle');
const propPanel = document.getElementById('proportions-panel');
const sizeSlider = document.getElementById('usagi-size');
const chonkSlider = document.getElementById('usagi-chonk');
const viewer = document.getElementById('viewer');

const HAND_OPEN_SRC = 'assets/hand-slim.avif';
const HAND_GRIP_SRC = 'assets/grip-slim.avif';
const USAGI_LINES = ['una!!', 'yaha~', 'ura!', 'puri!!', 'haa?!', 'una~ ♪'];
const FX_ICONS = ['💛', '✨', '🌸', '💫', '🤍'];

// Preload grip sprite
const preloadGrip = new Image();
preloadGrip.src = HAND_GRIP_SRC;

// --- Three.js Scene ---
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, 1517 / 935, 0.1, 100);
camera.position.set(0, 0.45, 4.4);
camera.lookAt(0, 0.05, 0);

const ambientLight = new THREE.AmbientLight(0xfff4e4, 1.35);
scene.add(ambientLight);

const keyLight = new THREE.DirectionalLight(0xfff8ee, 1.65);
keyLight.position.set(2.4, 3.8, 3.2);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xffe4cc, 0.65);
fillLight.position.set(-2.8, 1.4, 2.2);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xffffff, 0.45);
rimLight.position.set(0, 2.5, -3.0);
scene.add(rimLight);

// Soft contact shadow under Usagi
function createShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 120);
  g.addColorStop(0, 'rgba(38, 24, 14, 0.34)');
  g.addColorStop(0.55, 'rgba(38, 24, 14, 0.14)');
  g.addColorStop(1, 'rgba(38, 24, 14, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

const shadowMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(1.9, 1.25),
  new THREE.MeshBasicMaterial({ map: createShadowTexture(), transparent: true, depthWrite: false })
);
shadowMesh.rotation.x = -Math.PI / 2;
shadowMesh.position.set(0, -0.82, 0);
scene.add(shadowMesh);

// Usagi container (pivots at feet so squash-and-stretch compresses downward onto the floor)
const usagiPivot = new THREE.Group();
usagiPivot.position.set(0, -0.82, 0);
scene.add(usagiPivot);

let usagiModel = null;
let baseScale = 1;
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2(99, 99);

// --- Audio ---
let soundEnabled = false;
let audioCtx = null;
let voiceAudio = null;
let lastVoiceTime = 0;

function ensureAudio() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  if (!voiceAudio) {
    voiceAudio = new Audio('assets/usagi-voice.mp3');
    voiceAudio.volume = 0.5;
  }
}

function playSoftBoop(pitch = 520) {
  if (!soundEnabled) return;
  ensureAudio();
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(pitch, now);
  osc.frequency.exponentialRampToValueAtTime(pitch * 1.35, now + 0.08);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(0.06, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.12);
}

function maybePlayUsagiVoice(force = false) {
  if (!soundEnabled) return;
  const now = performance.now();
  if (!force && now - lastVoiceTime < 2600) return;
  lastVoiceTime = now;
  ensureAudio();
  if (voiceAudio) {
    voiceAudio.currentTime = 0;
    voiceAudio.play().catch(() => {});
  }
}

// --- Load Usagi GLB ---
const loader = new GLTFLoader();
loader.load(
  'assets/usagi.glb',
  (gltf) => {
    usagiModel = gltf.scene;

    // Normalize bounding box so bottom sits at y=0 inside usagiPivot
    const box = new THREE.Box3().setFromObject(usagiModel);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    baseScale = 1.85 / maxDim;
    usagiModel.scale.setScalar(baseScale);

    // Recompute after scaling
    usagiModel.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(usagiModel);
    const scaledCenter = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);

    usagiModel.position.set(
      -scaledCenter.x,
      -scaledBox.min.y,
      -scaledCenter.z
    );

    usagiPivot.add(usagiModel);
    loadingBadge.hidden = true;
    stage.dataset.ready = 'true';
  },
  undefined,
  (err) => {
    console.error('Failed to load usagi.glb:', err);
    loadingBadge.textContent = 'usagi is hiding (failed to load model)';
  }
);

// --- Interaction & Physics State ---
const state = {
  overStage: false,
  pressed: false,
  overUsagi: false,
  handX: 0,
  handY: 0,
  targetHandX: 0,
  targetHandY: 0,
  velX: 0,
  velY: 0,
  squish: 0,
  squishVel: 0,
  tiltX: 0,
  tiltXVel: 0,
  tiltZ: 0,
  tiltZVel: 0,
  happySpin: 0,
  happySpinVel: 0,
  petAccum: 0,
  petCount: 0,
  lastFxTime: 0,
  lastBoopTime: 0,
  eggTimeout: 0,
  sizeFactor: 1,
  chonkFactor: 1,
};

function updateProportions() {
  const s = Number(sizeSlider.value); // 0..10, default 5
  const c = Number(chonkSlider.value); // 0..10, default 5
  state.sizeFactor = 0.72 + (s / 10) * 0.56;
  state.chonkFactor = 0.76 + (c / 10) * 0.52;
}
sizeSlider.addEventListener('input', updateProportions);
chonkSlider.addEventListener('input', updateProportions);

function showEgg(text) {
  eggEl.textContent = text;
  eggEl.classList.add('show');
  clearTimeout(state.eggTimeout);
  state.eggTimeout = setTimeout(() => eggEl.classList.remove('show'), 1400);
}

function spawnHeart(x, y) {
  const now = performance.now();
  if (now - state.lastFxTime < 140) return;
  state.lastFxTime = now;
  const el = document.createElement('span');
  el.className = 'fx-heart';
  el.textContent = FX_ICONS[Math.floor(Math.random() * FX_ICONS.length)];
  el.style.left = `${x + (Math.random() - 0.5) * 34}px`;
  el.style.top = `${y - 12 + (Math.random() - 0.5) * 18}px`;
  fxLayer.appendChild(el);
  setTimeout(() => el.remove(), 1100);
}

function registerPet(x, y, intensity = 1) {
  state.petAccum += intensity;
  spawnHeart(x, y);
  const now = performance.now();
  if (now - state.lastBoopTime > 170) {
    state.lastBoopTime = now;
    playSoftBoop(460 + Math.random() * 140);
  }
  if (state.petAccum >= 18) {
    state.petAccum = 0;
    state.petCount += 1;
    petCountEl.textContent = String(state.petCount);
    if (state.petCount % 5 === 0) {
      showEgg(USAGI_LINES[Math.floor(Math.random() * USAGI_LINES.length)]);
      maybePlayUsagiVoice(false);
    }
  }
}

function setHandImage(gripping) {
  const target = gripping ? HAND_GRIP_SRC : HAND_OPEN_SRC;
  if (!handSprite.src.endsWith(target)) {
    handSprite.src = target;
  }
}

function updatePointerFromEvent(e) {
  const rect = stage.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  state.targetHandX = x;
  state.targetHandY = y;
  pointerNDC.x = (x / rect.width) * 2 - 1;
  pointerNDC.y = -(y / rect.height) * 2 + 1;
  return { x, y, rect };
}

stage.addEventListener('pointerenter', (e) => {
  state.overStage = true;
  stage.dataset.over = 'true';
  const { x, y } = updatePointerFromEvent(e);
  state.handX = x;
  state.handY = y;
  handSprite.classList.add('visible');
});

stage.addEventListener('pointerleave', () => {
  state.overStage = false;
  state.pressed = false;
  state.overUsagi = false;
  stage.dataset.over = 'false';
  stage.dataset.pressed = 'false';
  setHandImage(false);
  handSprite.classList.remove('visible');
  pointerNDC.set(99, 99);
});

stage.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  stage.setPointerCapture?.(e.pointerId);
  state.overStage = true;
  state.pressed = true;
  stage.dataset.pressed = 'true';
  handSprite.classList.add('visible');
  setHandImage(true);
  const { x, y } = updatePointerFromEvent(e);
  if (e.pointerType !== 'mouse') {
    state.handX = x;
    state.handY = y;
  }
  if (state.overUsagi) {
    state.squishVel += 3.2;
    registerPet(x, y, 6);
  }
});

stage.addEventListener('pointermove', (e) => {
  const prevX = state.targetHandX;
  const prevY = state.targetHandY;
  const { x, y } = updatePointerFromEvent(e);
  const dx = x - prevX;
  const dy = y - prevY;
  const speed = Math.hypot(dx, dy);

  if (state.pressed && state.overUsagi && speed > 1.2) {
    state.squishVel += Math.min(speed * 0.09, 1.4);
    state.tiltZVel -= Math.max(-0.8, Math.min(0.8, dx * 0.035));
    state.tiltXVel += Math.max(-0.6, Math.min(0.6, dy * 0.028));
    registerPet(x, y, Math.min(speed * 0.25, 4));
  }
});

function releasePointer() {
  if (!state.pressed) return;
  state.pressed = false;
  stage.dataset.pressed = 'false';
  setHandImage(false);
}
stage.addEventListener('pointerup', releasePointer);
stage.addEventListener('pointercancel', releasePointer);

// Keyboard accessibility: Space to pet, B to boop
stage.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'Enter') {
    e.preventDefault();
    const rect = stage.getBoundingClientRect();
    const cx = rect.width * 0.5;
    const cy = rect.height * 0.42;
    state.targetHandX = cx + Math.sin(performance.now() * 0.015) * 34;
    state.targetHandY = cy;
    handSprite.classList.add('visible');
    setHandImage(true);
    state.squishVel += 3.0;
    state.tiltZVel += (Math.random() - 0.5) * 1.4;
    registerPet(cx, cy, 8);
  } else if (e.key === 'b' || e.key === 'B') {
    e.preventDefault();
    const rect = stage.getBoundingClientRect();
    state.squishVel += 5.2;
    state.happySpinVel += 4.5;
    showEgg(USAGI_LINES[Math.floor(Math.random() * USAGI_LINES.length)]);
    maybePlayUsagiVoice(true);
    spawnHeart(rect.width * 0.5, rect.height * 0.36);
  }
});

stage.addEventListener('keyup', (e) => {
  if (e.code === 'Space' || e.code === 'Enter') {
    setHandImage(false);
  }
});

// --- Theme, Sound, Fullscreen, Proportions ---
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const isDark = theme === 'dark';
  themeBtn.setAttribute('aria-checked', String(isDark));
  document.querySelector('meta[name="theme-color"]').content = isDark ? '#101722' : '#fbf5ec';
  try { localStorage.setItem('pet-the-usagi-theme', theme); } catch {}

  if (isDark) {
    ambientLight.color.setHex(0x88a8d8);
    ambientLight.intensity = 0.85;
    keyLight.color.setHex(0xcbe0ff);
    keyLight.intensity = 1.1;
    fillLight.color.setHex(0x6b88b8);
    fillLight.intensity = 0.55;
  } else {
    ambientLight.color.setHex(0xfff4e4);
    ambientLight.intensity = 1.35;
    keyLight.color.setHex(0xfff8ee);
    keyLight.intensity = 1.65;
    fillLight.color.setHex(0xffe4cc);
    fillLight.intensity = 0.65;
  }
}
applyTheme(document.documentElement.dataset.theme || 'light');

themeBtn.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
});

soundBtn.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  soundBtn.setAttribute('aria-checked', String(soundEnabled));
  if (soundEnabled) {
    ensureAudio();
    playSoftBoop(580);
  }
});

propToggle.addEventListener('click', () => {
  const open = propToggle.getAttribute('aria-expanded') === 'true';
  propToggle.setAttribute('aria-expanded', String(!open));
  propPanel.hidden = open;
});

document.addEventListener('pointerdown', (e) => {
  if (!propPanel.hidden && !propPanel.contains(e.target) && !propToggle.contains(e.target)) {
    propPanel.hidden = true;
    propToggle.setAttribute('aria-expanded', 'false');
  }
});

expandBtn.addEventListener('click', () => {
  const isFull = document.fullscreenElement === viewer || viewer.classList.contains('is-full');
  if (!isFull) {
    if (viewer.requestFullscreen) {
      viewer.requestFullscreen().catch(() => {
        viewer.classList.add('is-full');
        document.body.classList.add('is-full-page');
      });
    } else {
      viewer.classList.add('is-full');
      document.body.classList.add('is-full-page');
    }
    expandBtn.setAttribute('aria-pressed', 'true');
    expandBtn.querySelector('use').setAttribute('href', '#exit');
  } else {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    viewer.classList.remove('is-full');
    document.body.classList.remove('is-full-page');
    expandBtn.setAttribute('aria-pressed', 'false');
    expandBtn.querySelector('use').setAttribute('href', '#full');
  }
});

document.addEventListener('fullscreenchange', () => {
  const full = document.fullscreenElement === viewer;
  expandBtn.setAttribute('aria-pressed', String(full));
  expandBtn.querySelector('use').setAttribute('href', full ? '#exit' : '#full');
  resizeRenderer();
});

// --- Resize ---
function resizeRenderer() {
  const rect = stage.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  renderer.setSize(rect.width, rect.height, false);
  camera.aspect = rect.width / rect.height;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resizeRenderer).observe(stage);
resizeRenderer();

// --- Animation Loop ---
let lastTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  // Raycast check
  if (usagiModel && state.overStage) {
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObject(usagiModel, true);
    state.overUsagi = hits.length > 0;
  } else {
    state.overUsagi = false;
  }

  // Spring-damper physics for squish & tilt
  const k = 150;
  const d = 14;
  state.squishVel += (-k * state.squish - d * state.squishVel) * dt;
  state.squish = Math.max(-0.22, Math.min(0.32, state.squish + state.squishVel * dt));

  state.tiltXVel += (-k * state.tiltX - d * state.tiltXVel) * dt;
  state.tiltX += state.tiltXVel * dt;

  state.tiltZVel += (-k * state.tiltZ - d * state.tiltZVel) * dt;
  state.tiltZ += state.tiltZVel * dt;

  state.happySpinVel += (-60 * state.happySpin - 9 * state.happySpinVel) * dt;
  state.happySpin += state.happySpinVel * dt;

  // Idle breathing + gentle gaze toward pointer
  const t = now * 0.001;
  const breathe = Math.sin(t * 2.4) * 0.018;
  const idleSway = Math.sin(t * 1.3) * 0.03;

  const targetLookY = state.overStage ? pointerNDC.x * 0.32 : idleSway;
  const targetLookX = state.overStage ? -pointerNDC.y * 0.14 : 0;

  if (usagiModel) {
    const sy = state.sizeFactor * (1 - state.squish * 0.72 + breathe);
    const sxz = state.sizeFactor * state.chonkFactor * (1 + state.squish * 0.42 - breathe * 0.4);
    usagiPivot.scale.set(sxz, sy, sxz);

    usagiPivot.rotation.x += (targetLookX + state.tiltX - usagiPivot.rotation.x) * Math.min(1, dt * 8);
    usagiPivot.rotation.y += (targetLookY + state.happySpin - usagiPivot.rotation.y) * Math.min(1, dt * 8);
    usagiPivot.rotation.z += (state.tiltZ - usagiPivot.rotation.z) * Math.min(1, dt * 10);

    shadowMesh.scale.set(sxz * 1.05, sxz * 1.05, 1);
  }

  // Smooth hand tracking
  const follow = Math.min(1, dt * 24);
  const nextX = state.handX + (state.targetHandX - state.handX) * follow;
  const nextY = state.handY + (state.targetHandY - state.handY) * follow;
  state.velX = nextX - state.handX;
  state.velY = nextY - state.handY;
  state.handX = nextX;
  state.handY = nextY;

  const tiltDeg = Math.max(-18, Math.min(18, state.velX * 0.9));
  const pressScale = state.pressed ? 0.93 : 1;
  const pressDrop = state.pressed ? 10 : 0;
  handSprite.style.transform = `translate3d(${state.handX}px, ${state.handY + pressDrop}px, 0) translate(-42%, -34%) rotate(${tiltDeg}deg) scale(${pressScale})`;

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
