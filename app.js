(() => {
  'use strict';

  const stage = document.getElementById('stage');
  const canvas = document.getElementById('scene');
  const handSprite = document.getElementById('hand-sprite');
  const fxLayer = document.getElementById('fx-layer');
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

  // Preload grip hand
  const preloadGrip = new Image();
  preloadGrip.src = HAND_GRIP_SRC;

  // --- WebGL 2D Mesh Renderer ---
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true });
  const GRID = 28;

  const vsSource = `
    attribute vec2 a_pos;
    attribute vec2 a_uv;
    varying vec2 v_uv;
    void main() {
      gl_Position = vec4(a_pos, 0.0, 1.0);
      v_uv = a_uv;
    }
  `;

  const fsSource = `
    precision mediump float;
    uniform sampler2D u_tex;
    uniform float u_shadow;
    varying vec2 v_uv;
    void main() {
      if (u_shadow > 0.5) {
        vec2 d = (v_uv - 0.5) * 2.0;
        float r = dot(d, d);
        float a = smoothstep(1.0, 0.05, r) * 0.32;
        gl_FragColor = vec4(0.14 * a, 0.09 * a, 0.05 * a, a);
      } else {
        vec4 c = texture2D(u_tex, v_uv);
        gl_FragColor = vec4(c.rgb * c.a, c.a);
      }
    }
  `;

  function compileShader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  }

  const prog = gl.createProgram();
  gl.attachShader(prog, compileShader(gl.VERTEX_SHADER, vsSource));
  gl.attachShader(prog, compileShader(gl.FRAGMENT_SHADER, fsSource));
  gl.linkProgram(prog);
  gl.useProgram(prog);

  const posLoc = gl.getAttribLocation(prog, 'a_pos');
  const uvLoc = gl.getAttribLocation(prog, 'a_uv');
  const shadowLoc = gl.getUniformLocation(prog, 'u_shadow');

  const vertCount = (GRID + 1) * (GRID + 1);
  const positions = new Float32Array(vertCount * 2);
  const uvs = new Float32Array(vertCount * 2);
  const indices = new Uint16Array(GRID * GRID * 6);

  let idx = 0;
  for (let y = 0; y <= GRID; y++) {
    for (let x = 0; x <= GRID; x++) {
      const i = (y * (GRID + 1) + x) * 2;
      uvs[i] = x / GRID;
      uvs[i + 1] = y / GRID;
      if (x < GRID && y < GRID) {
        const a = y * (GRID + 1) + x;
        const b = a + 1;
        const c = a + GRID + 1;
        const d = c + 1;
        indices[idx++] = a; indices[idx++] = b; indices[idx++] = c;
        indices[idx++] = b; indices[idx++] = d; indices[idx++] = c;
      }
    }
  }

  const posBuf = gl.createBuffer();
  const uvBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
  gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(uvLoc);
  gl.vertexAttribPointer(uvLoc, 2, gl.FLOAT, false, 0, 0);

  const idxBuf = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  function loadTexture(src, onReady) {
    const tex = gl.createTexture();
    const img = new Image();
    img.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      onReady(tex);
    };
    img.src = src;
  }

  const textures = { earL: null, earR: null, body: null };
  let loadedCount = 0;
  function checkReady() {
    loadedCount += 1;
    if (loadedCount === 3) stage.dataset.ready = 'true';
  }
  loadTexture('assets/usagi-ear-l.png', (t) => { textures.earL = t; checkReady(); });
  loadTexture('assets/usagi-ear-r.png', (t) => { textures.earR = t; checkReady(); });
  loadTexture('assets/usagi-body.png', (t) => { textures.body = t; checkReady(); });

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
    gain.gain.exponentialRampToValueAtTime(0.055, now + 0.015);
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

  // --- Interaction & Physics State ---
  const state = {
    overStage: false,
    pressed: false,
    grabbedEar: null, // 'L' | 'R' | null
    grabStartU: 0,
    grabStartV: 0,
    handX: 0,
    handY: 0,
    targetHandX: 0,
    targetHandY: 0,
    velX: 0,
    velY: 0,
    u: 0.5,
    v: 0.4,
    prevZone: 'none',
    // Body springs
    squish: 0,
    squishVel: 0,
    bodyTilt: 0,
    bodyTiltVel: 0,
    dragX: 0,
    dragY: 0,
    // Ear springs (independent left & right!)
    earLBend: 0,
    earLBendVel: 0,
    earLStretch: 0,
    earLStretchVel: 0,
    earRBend: 0,
    earRBendVel: 0,
    earRStretch: 0,
    earRStretchVel: 0,
    // Counters & timers
    petAccum: 0,
    petCount: 0,
    lastFxTime: 0,
    lastBoopTime: 0,
    eggTimeout: 0,
    earEggShown: false,
    sizeFactor: 1,
    chonkFactor: 1,
  };

  // Placement on the sunlit cushion (centered, sitting naturally on the bed/cushion)
  const USAGI_CENTER_X = 0.50;
  const USAGI_BOTTOM_Y = 0.89;
  const USAGI_BASE_HEIGHT = 0.82;

  function getUsagiBounds(w, h) {
    const boxH = h * USAGI_BASE_HEIGHT * state.sizeFactor;
    const boxW = boxH * state.chonkFactor;
    const cx = w * USAGI_CENTER_X;
    const bottom = h * USAGI_BOTTOM_Y;
    return {
      left: cx - boxW * 0.5,
      top: bottom - boxH,
      width: boxW,
      height: boxH,
    };
  }

  function getZone(u, v) {
    if (u >= 0.34 && u <= 0.50 && v >= 0.03 && v <= 0.34) return 'earL';
    if (u > 0.50 && u <= 0.66 && v >= 0.03 && v <= 0.34) return 'earR';
    if (u >= 0.20 && u <= 0.80 && v >= 0.31 && v <= 0.94) return 'body';
    return 'none';
  }

  function updateProportions() {
    const s = Number(sizeSlider.value);
    const c = Number(chonkSlider.value);
    state.sizeFactor = 0.74 + (s / 10) * 0.52;
    state.chonkFactor = 0.80 + (c / 10) * 0.44;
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
    if (now - state.lastFxTime < 130) return;
    state.lastFxTime = now;
    const el = document.createElement('span');
    el.className = 'fx-heart';
    el.textContent = FX_ICONS[Math.floor(Math.random() * FX_ICONS.length)];
    el.style.left = `${x + (Math.random() - 0.5) * 36}px`;
    el.style.top = `${y - 16 + (Math.random() - 0.5) * 20}px`;
    fxLayer.appendChild(el);
    setTimeout(() => el.remove(), 1100);
  }

  function registerPet(x, y, intensity = 1) {
    state.petAccum += intensity;
    spawnHeart(x, y);
    const now = performance.now();
    if (now - state.lastBoopTime > 165) {
      state.lastBoopTime = now;
      playSoftBoop(480 + Math.random() * 140);
    }
    if (state.petAccum >= 15) {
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

  function updatePointer(e) {
    const rect = stage.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    state.targetHandX = x;
    state.targetHandY = y;
    const b = getUsagiBounds(rect.width, rect.height);
    state.u = Math.max(-0.2, Math.min(1.2, (x - b.left) / b.width));
    state.v = Math.max(-0.2, Math.min(1.2, (y - b.top) / b.height));
    return { x, y, rect };
  }

  stage.addEventListener('pointerenter', (e) => {
    state.overStage = true;
    stage.dataset.over = 'true';
    const { x, y } = updatePointer(e);
    state.handX = x;
    state.handY = y;
    handSprite.classList.add('visible');
  });

  stage.addEventListener('pointerleave', () => {
    state.overStage = false;
    state.pressed = false;
    state.grabbedEar = null;
    stage.dataset.over = 'false';
    stage.dataset.pressed = 'false';
    setHandImage(false);
    handSprite.classList.remove('visible');
  });

  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    stage.setPointerCapture?.(e.pointerId);
    state.overStage = true;
    state.pressed = true;
    stage.dataset.pressed = 'true';
    handSprite.classList.add('visible');
    const { x, y } = updatePointer(e);
    if (e.pointerType !== 'mouse') {
      state.handX = x;
      state.handY = y;
    }

    const zone = getZone(state.u, state.v);
    if (zone === 'earL' || zone === 'earR') {
      state.grabbedEar = zone === 'earL' ? 'L' : 'R';
      state.grabStartU = state.u;
      state.grabStartV = state.v;
      state.earEggShown = false;
      setHandImage(true); // Grip hand!
      if (state.grabbedEar === 'L') state.earLBendVel += -2.5;
      else state.earRBendVel += 2.5;
      registerPet(x, y, 5);
    } else if (zone === 'body') {
      state.grabbedEar = null;
      setHandImage(false); // Open hand strokes head/cheeks
      state.squishVel += 3.2;
      state.earLBendVel -= 1.4;
      state.earRBendVel += 1.4;
      registerPet(x, y, 6);
    }
  });

  stage.addEventListener('pointermove', (e) => {
    const prevX = state.targetHandX;
    const prevY = state.targetHandY;
    const { x, y } = updatePointer(e);
    const dx = x - prevX;
    const dy = y - prevY;
    const speed = Math.hypot(dx, dy);
    const zone = getZone(state.u, state.v);

    // Hovering over ears triggers a cute ear twitch!
    if (!state.pressed && zone !== state.prevZone) {
      if (zone === 'earL') state.earLBendVel += (dx >= 0 ? 3.2 : -3.2);
      if (zone === 'earR') state.earRBendVel += (dx >= 0 ? 3.2 : -3.2);
    }
    state.prevZone = zone;

    if (!state.pressed) return;

    if (state.grabbedEar === 'L') {
      const pullU = state.u - state.grabStartU;
      const pullV = state.grabStartV - state.v; // positive = pulling up
      state.earLBend = Math.max(-0.45, Math.min(0.45, pullU * 2.2));
      state.earLStretch = Math.max(-0.08, Math.min(0.38, pullV * 1.5));
      state.bodyTilt = state.earLBend * 0.18;
      if (Math.hypot(pullU, pullV) > 0.14 && !state.earEggShown) {
        state.earEggShown = true;
        showEgg('haa?!');
        maybePlayUsagiVoice(true);
      }
      if (speed > 2) registerPet(x, y, 1.5);
    } else if (state.grabbedEar === 'R') {
      const pullU = state.u - state.grabStartU;
      const pullV = state.grabStartV - state.v;
      state.earRBend = Math.max(-0.45, Math.min(0.45, pullU * 2.2));
      state.earRStretch = Math.max(-0.08, Math.min(0.38, pullV * 1.5));
      state.bodyTilt = state.earRBend * 0.18;
      if (Math.hypot(pullU, pullV) > 0.14 && !state.earEggShown) {
        state.earEggShown = true;
        showEgg('una!!');
        maybePlayUsagiVoice(true);
      }
      if (speed > 2) registerPet(x, y, 1.5);
    } else if (zone === 'body' && speed > 1.0) {
      state.squishVel += Math.min(speed * 0.11, 1.8);
      state.bodyTiltVel += Math.max(-1.2, Math.min(1.2, dx * 0.04));
      state.dragX = Math.max(-0.06, Math.min(0.06, state.dragX + dx * 0.002));
      state.dragY = Math.max(-0.04, Math.min(0.06, state.dragY + dy * 0.002));
      state.earLBendVel += dx * 0.06;
      state.earRBendVel += dx * 0.06;
      registerPet(x, y, Math.min(speed * 0.25, 4));
    }
  });

  function releasePointer() {
    if (!state.pressed) return;
    state.pressed = false;
    state.grabbedEar = null;
    stage.dataset.pressed = 'false';
    setHandImage(false);
  }
  stage.addEventListener('pointerup', releasePointer);
  stage.addEventListener('pointercancel', releasePointer);

  // Keyboard shortcuts
  stage.addEventListener('keydown', (e) => {
    const rect = stage.getBoundingClientRect();
    const b = getUsagiBounds(rect.width, rect.height);
    const cx = b.left + b.width * 0.5;
    const cy = b.top + b.height * 0.44;
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      state.targetHandX = cx + Math.sin(performance.now() * 0.015) * 32;
      state.targetHandY = cy;
      state.u = 0.5 + Math.sin(performance.now() * 0.015) * 0.12;
      state.v = 0.44;
      state.pressed = true;
      handSprite.classList.add('visible');
      setHandImage(false);
      state.squishVel += 3.2;
      state.earLBendVel -= 2.2;
      state.earRBendVel += 2.2;
      registerPet(cx, cy, 8);
    } else if (e.key === 't' || e.key === 'T') {
      e.preventDefault();
      state.earLBendVel -= 6.5;
      state.earRBendVel += 6.5;
      state.earLStretchVel += 2.2;
      state.earRStretchVel += 2.2;
      showEgg('yaha~');
      maybePlayUsagiVoice(true);
      spawnHeart(cx, b.top + b.height * 0.18);
    } else if (e.key === 'b' || e.key === 'B') {
      e.preventDefault();
      state.squishVel += 5.5;
      state.earLBendVel -= 4.0;
      state.earRBendVel += 4.0;
      showEgg(USAGI_LINES[Math.floor(Math.random() * USAGI_LINES.length)]);
      maybePlayUsagiVoice(true);
      spawnHeart(cx, cy);
    }
  });

  stage.addEventListener('keyup', (e) => {
    if (e.code === 'Space' || e.code === 'Enter') {
      state.pressed = false;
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
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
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
    resizeCanvas();
  });

  function resizeCanvas() {
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  new ResizeObserver(resizeCanvas).observe(stage);
  resizeCanvas();

  // --- Mesh Draw Helpers ---
  function drawDeformedLayer(tex, rect, b, deformFn) {
    if (!tex) return;
    gl.uniform1f(shadowLoc, 0.0);
    gl.bindTexture(gl.TEXTURE_2D, tex);

    for (let gy = 0; gy <= GRID; gy++) {
      const v = gy / GRID;
      for (let gx = 0; gx <= GRID; gx++) {
        const u = gx / GRID;
        const [lx, ly] = deformFn(u, v);
        const px = b.left + lx * b.width;
        const py = b.top + ly * b.height;
        const i = (gy * (GRID + 1) + gx) * 2;
        positions[i] = (px / rect.width) * 2 - 1;
        positions[i + 1] = 1 - (py / rect.height) * 2;
      }
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
    gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
  }

  function drawShadow(rect, b, sx) {
    gl.uniform1f(shadowLoc, 1.0);
    const sw = b.width * 0.56 * sx;
    const sh = b.height * 0.12;
    const cx = b.left + b.width * 0.5;
    const cy = b.top + b.height * 0.91;

    for (let gy = 0; gy <= GRID; gy++) {
      const v = gy / GRID;
      for (let gx = 0; gx <= GRID; gx++) {
        const u = gx / GRID;
        const px = cx + (u - 0.5) * sw;
        const py = cy + (v - 0.5) * sh;
        const i = (gy * (GRID + 1) + gx) * 2;
        positions[i] = (px / rect.width) * 2 - 1;
        positions[i + 1] = 1 - (py / rect.height) * 2;
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
    gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
  }

  // --- Animation Loop ---
  let lastTime = performance.now();

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    // Body springs
    state.squishVel += (-155 * state.squish - 13 * state.squishVel) * dt;
    state.squish = Math.max(-0.2, Math.min(0.32, state.squish + state.squishVel * dt));

    state.bodyTiltVel += (-140 * state.bodyTilt - 12 * state.bodyTiltVel) * dt;
    state.bodyTilt = Math.max(-0.18, Math.min(0.18, state.bodyTilt + state.bodyTiltVel * dt));

    const dragDecay = Math.exp(-dt * 10);
    state.dragX *= dragDecay;
    state.dragY *= dragDecay;

    // Ear springs (when not actively grabbed, spring back!)
    if (state.grabbedEar !== 'L') {
      state.earLBendVel += (-170 * state.earLBend - 9 * state.earLBendVel) * dt;
      state.earLBend += state.earLBendVel * dt;
      state.earLStretchVel += (-180 * state.earLStretch - 11 * state.earLStretchVel) * dt;
      state.earLStretch += state.earLStretchVel * dt;
    }
    if (state.grabbedEar !== 'R') {
      state.earRBendVel += (-170 * state.earRBend - 9 * state.earRBendVel) * dt;
      state.earRBend += state.earRBendVel * dt;
      state.earRStretchVel += (-180 * state.earRStretch - 11 * state.earRStretchVel) * dt;
      state.earRStretch += state.earRStretchVel * dt;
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
    const pressDrop = state.pressed && !state.grabbedEar ? 10 : 0;
    handSprite.style.transform = `translate3d(${state.handX}px, ${state.handY + pressDrop}px, 0) translate(-42%, -34%) rotate(${tiltDeg}deg) scale(${pressScale})`;

    // Render WebGL layers
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (textures.body) {
      const rect = stage.getBoundingClientRect();
      const b = getUsagiBounds(rect.width, rect.height);
      const t = now * 0.001;
      const breathe = Math.sin(t * 2.4) * 0.015;

      const sy = 1 - state.squish * 0.28 + breathe;
      const sx = 1 + state.squish * 0.18 - breathe * 0.5;
      const headDrop = (1 - sy) * 0.65;

      drawShadow(rect, b, sx);

      // Left Ear (pivots at y=0.33, x=0.43)
      drawDeformedLayer(textures.earL, rect, b, (u, v) => {
        const pivotY = 0.33;
        const tEar = Math.max(0, (pivotY - v) / pivotY);
        const bend = state.earLBend * tEar * tEar * 0.28;
        const stretch = state.earLStretch * tEar * 0.34;
        const lx = (u - 0.5) * sx + 0.5 + bend + state.bodyTilt * (1 - v) * 0.45;
        const ly = 1 - (1 - v) * sy - stretch + headDrop * 0.25;
        return [lx, ly];
      });

      // Right Ear (pivots at y=0.33, x=0.57)
      drawDeformedLayer(textures.earR, rect, b, (u, v) => {
        const pivotY = 0.33;
        const tEar = Math.max(0, (pivotY - v) / pivotY);
        const bend = state.earRBend * tEar * tEar * 0.28;
        const stretch = state.earRStretch * tEar * 0.34;
        const lx = (u - 0.5) * sx + 0.5 + bend + state.bodyTilt * (1 - v) * 0.45;
        const ly = 1 - (1 - v) * sy - stretch + headDrop * 0.25;
        return [lx, ly];
      });

      // Body & Head (local squish + drag under petting hand)
      drawDeformedLayer(textures.body, rect, b, (u, v) => {
        const fromBottom = 1 - v;
        const du = u - state.u;
        const dv = v - state.v;
        const localInf = Math.exp(-(du * du + dv * dv) * 14) * fromBottom;

        let lx = (u - 0.5) * sx + 0.5 + state.bodyTilt * fromBottom * 0.45;
        let ly = 1 - fromBottom * sy;

        lx += state.dragX * localInf * 1.5;
        ly += state.dragY * localInf * 1.2 + (state.pressed && !state.grabbedEar ? 0.032 * localInf : 0);
        return [lx, ly];
      });
    }
  }

  requestAnimationFrame(animate);
})();
