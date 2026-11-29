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

  const USAGI_LINES = ['una!!', 'yaha~', 'ura!', 'puri!!', 'haa?!', 'una~ ♪'];
  const FX_ICONS = ['💛', '✨', '🌸', '💫', '🤍'];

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
    varying vec2 v_uv;
    void main() {
      vec4 c = texture2D(u_tex, v_uv);
      gl_FragColor = vec4(c.rgb * c.a, c.a);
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

  const tex = gl.createTexture();
  let texReady = false;

  const usagiImg = new Image();
  usagiImg.onload = () => {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, usagiImg);
    texReady = true;
    stage.dataset.ready = 'true';
  };
  usagiImg.src = 'assets/usagi.png';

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

  // --- Interaction & Mesh Physics ---
  const state = {
    overStage: false,
    pressed: false,
    handX: 0,
    handY: 0,
    targetHandX: 0,
    targetHandY: 0,
    velX: 0,
    velY: 0,
    // Normalized pointer inside Usagi's box (0..1, 0..1)
    u: 0.5,
    v: 0.4,
    // Global spring physics
    squish: 0,
    squishVel: 0,
    earWiggle: 0,
    earWiggleVel: 0,
    dragX: 0,
    dragY: 0,
    petAccum: 0,
    petCount: 0,
    lastFxTime: 0,
    lastBoopTime: 0,
    eggTimeout: 0,
    sizeFactor: 1,
    chonkFactor: 1,
  };

  // Usagi placement on the cozy sofa cushion (normalized stage coords)
  const USAGI_CENTER_X = 0.60;
  const USAGI_BOTTOM_Y = 0.80;
  const USAGI_BASE_HEIGHT = 0.62;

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

  function isOverUsagi(x, y) {
    const rect = stage.getBoundingClientRect();
    const b = getUsagiBounds(rect.width, rect.height);
    const u = (x - b.left) / b.width;
    const v = (y - b.top) / b.height;
    return u >= 0.14 && u <= 0.86 && v >= 0.04 && v <= 0.96;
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
    if (now - state.lastBoopTime > 170) {
      state.lastBoopTime = now;
      playSoftBoop(480 + Math.random() * 140);
    }
    if (state.petAccum >= 16) {
      state.petAccum = 0;
      state.petCount += 1;
      petCountEl.textContent = String(state.petCount);
      if (state.petCount % 5 === 0) {
        showEgg(USAGI_LINES[Math.floor(Math.random() * USAGI_LINES.length)]);
        maybePlayUsagiVoice(false);
      }
    }
  }

  function updatePointer(e) {
    const rect = stage.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    state.targetHandX = x;
    state.targetHandY = y;
    const b = getUsagiBounds(rect.width, rect.height);
    state.u = Math.max(0, Math.min(1, (x - b.left) / b.width));
    state.v = Math.max(0, Math.min(1, (y - b.top) / b.height));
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
    stage.dataset.over = 'false';
    stage.dataset.pressed = 'false';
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
    if (isOverUsagi(x, y)) {
      state.squishVel += 2.6;
      if (state.v < 0.36) state.earWiggleVel += (Math.random() - 0.5) * 3.2;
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

    if (state.pressed && isOverUsagi(x, y) && speed > 1.0) {
      state.squishVel += Math.min(speed * 0.08, 1.3);
      state.dragX = Math.max(-0.045, Math.min(0.045, state.dragX + dx * 0.0014));
      state.dragY = Math.max(-0.03, Math.min(0.045, state.dragY + dy * 0.0014));
      if (state.v < 0.38) {
        state.earWiggleVel += Math.max(-2.2, Math.min(2.2, dx * 0.09));
      }
      registerPet(x, y, Math.min(speed * 0.24, 4));
    }
  });

  function releasePointer() {
    if (!state.pressed) return;
    state.pressed = false;
    stage.dataset.pressed = 'false';
  }
  stage.addEventListener('pointerup', releasePointer);
  stage.addEventListener('pointercancel', releasePointer);

  // Keyboard accessibility
  stage.addEventListener('keydown', (e) => {
    const rect = stage.getBoundingClientRect();
    const b = getUsagiBounds(rect.width, rect.height);
    const cx = b.left + b.width * 0.5;
    const cy = b.top + b.height * 0.38;
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      state.targetHandX = cx + Math.sin(performance.now() * 0.015) * 28;
      state.targetHandY = cy;
      state.u = 0.5 + Math.sin(performance.now() * 0.015) * 0.1;
      state.v = 0.36;
      state.pressed = true;
      handSprite.classList.add('visible');
      state.squishVel += 2.6;
      state.earWiggleVel += (Math.random() - 0.5) * 2.5;
      registerPet(cx, cy, 8);
    } else if (e.key === 'b' || e.key === 'B') {
      e.preventDefault();
      state.squishVel += 4.5;
      state.earWiggleVel += 3.8;
      showEgg(USAGI_LINES[Math.floor(Math.random() * USAGI_LINES.length)]);
      maybePlayUsagiVoice(true);
      spawnHeart(cx, cy);
    }
  });

  stage.addEventListener('keyup', (e) => {
    if (e.code === 'Space' || e.code === 'Enter') {
      state.pressed = false;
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

  // --- Animation Loop ---
  let lastTime = performance.now();

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    // Spring-damper physics
    const k = 160;
    const d = 14;
    state.squishVel += (-k * state.squish - d * state.squishVel) * dt;
    state.squish = Math.max(-0.18, Math.min(0.28, state.squish + state.squishVel * dt));

    state.earWiggleVel += (-120 * state.earWiggle - 10 * state.earWiggleVel) * dt;
    state.earWiggle = Math.max(-0.28, Math.min(0.28, state.earWiggle + state.earWiggleVel * dt));

    const dragDecay = Math.exp(-dt * 12);
    state.dragX *= dragDecay;
    state.dragY *= dragDecay;

    // Smooth hand tracking
    const follow = Math.min(1, dt * 24);
    const nextX = state.handX + (state.targetHandX - state.handX) * follow;
    const nextY = state.handY + (state.targetHandY - state.handY) * follow;
    state.velX = nextX - state.handX;
    state.velY = nextY - state.handY;
    state.handX = nextX;
    state.handY = nextY;

    const tiltDeg = Math.max(-14, Math.min(14, state.velX * 0.75)) + (state.pressed ? -7 : 0);
    const pressScale = state.pressed ? 0.94 : 1;
    const pressDrop = state.pressed ? 10 : 0;
    handSprite.style.transform = `translate3d(${state.handX}px, ${state.handY + pressDrop}px, 0) translate(-26%, -36%) rotate(${tiltDeg}deg) scale(${pressScale})`;

    // Render 2D deformable mesh
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (texReady) {
      const rect = stage.getBoundingClientRect();
      const b = getUsagiBounds(rect.width, rect.height);
      const t = now * 0.001;
      const breathe = Math.sin(t * 2.4) * 0.014;

      const sy = 1 - state.squish * 0.24 + breathe;
      const sx = 1 + state.squish * 0.16 - breathe * 0.5;

      for (let gy = 0; gy <= GRID; gy++) {
        const v = gy / GRID; // 0 = top (ears), 1 = bottom (feet)
        const fromBottom = 1 - v;
        // Ear flexibility (top 36% of Usagi)
        const earFactor = Math.max(0, (0.36 - v) / 0.36);
        const earBend = state.earWiggle * earFactor * earFactor * 0.14;

        for (let gx = 0; gx <= GRID; gx++) {
          const u = gx / GRID;

          // Local squash & drag under the petting hand
          const du = u - state.u;
          const dv = v - state.v;
          const dist2 = du * du + dv * dv;
          const localInf = Math.exp(-dist2 * 14) * fromBottom;

          let lx = (u - 0.5) * sx + 0.5;
          let ly = 1 - fromBottom * sy;

          // Local stroke drag & squish depression
          lx += state.dragX * localInf * 1.4 + earBend;
          ly += state.dragY * localInf * 1.2 + (state.pressed ? 0.025 * localInf : 0);

          // Convert to pixel coordinates inside stage, then NDC (-1..1)
          const px = b.left + lx * b.width;
          const py = b.top + ly * b.height;
          const ndcX = (px / rect.width) * 2 - 1;
          const ndcY = 1 - (py / rect.height) * 2;

          const i = (gy * (GRID + 1) + gx) * 2;
          positions[i] = ndcX;
          positions[i + 1] = ndcY;
        }
      }

      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, positions, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    }
  }

  requestAnimationFrame(animate);
})();
