// Indefinite macro CRT terminal animation with genuine bitmap raster rendering,
// phosphor decay/afterglow, bloom halation, and dynamic close-up camera choreography.

(function () {
  'use strict';

  const FONT = window.CRT_FONT;
  const COLS = 80;
  const VISIBLE_ROWS = 24;
  const CELL_W = FONT.cellW; // 7 dot units
  const CELL_H = FONT.cellH; // 11 dot units

  const PHOSPHORS = [
    {
      id: 'amber',
      label: 'P3 AMBER',
      bg: '#080502',
      glassTint: 'rgba(42, 22, 4, 0.22)',
      core: [255, 242, 200],
      main: [255, 162, 34],
      dim: [148, 78, 12],
      halo: [255, 118, 10],
      vignette: 'rgba(6, 3, 1, 0.88)',
      bloomAlpha: 0.42
    },
    {
      id: 'green',
      label: 'P31 GREEN',
      bg: '#020804',
      glassTint: 'rgba(8, 42, 18, 0.22)',
      core: [215, 255, 225],
      main: [58, 255, 108],
      dim: [20, 124, 48],
      halo: [24, 210, 74],
      vignette: 'rgba(1, 6, 3, 0.88)',
      bloomAlpha: 0.40
    },
    {
      id: 'white',
      label: 'B&W MONO',
      bg: '#030303',
      glassTint: 'rgba(28, 28, 28, 0.20)',
      core: [255, 255, 255],
      main: [224, 224, 224],
      dim: [108, 108, 108],
      halo: [185, 185, 185],
      vignette: 'rgba(0, 0, 0, 0.90)',
      bloomAlpha: 0.34
    },
    {
      id: 'cyan',
      label: 'P11 CYAN',
      bg: '#020709',
      glassTint: 'rgba(6, 34, 46, 0.22)',
      core: [220, 252, 255],
      main: [64, 228, 255],
      dim: [20, 110, 138],
      halo: [20, 178, 232],
      vignette: 'rgba(1, 4, 7, 0.90)',
      bloomAlpha: 0.40
    }
  ];

  // Zoom mode presets (units: CSS pixels per virtual phosphor dot)
  const ZOOM_MODES = [
    { id: 'auto', label: 'AUTO SHOTS' },
    { id: 'macro', label: 'MACRO' },
    { id: 'close', label: 'CLOSE' },
    { id: 'medium', label: 'MEDIUM' }
  ];

  const canvas = document.getElementById('crt');
  const ctx = canvas.getContext('2d', { alpha: false });

  // Low-res offscreen buffer for phosphor bloom / halation
  const bloomCanvas = document.createElement('canvas');
  const bloomCtx = bloomCanvas.getContext('2d');

  // Subtle glass grain texture tile
  const grainCanvas = document.createElement('canvas');
  grainCanvas.width = 128;
  grainCanvas.height = 128;
  const gCtx = grainCanvas.getContext('2d');
  (function buildGrain() {
    const img = gCtx.createImageData(128, 128);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.floor(Math.random() * 255);
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 10;
    }
    gCtx.putImageData(img, 0, 0);
  })();
  let grainPattern = null;

  // Optional subtle Web Audio mechanical key click synthesizer
  class KeyAudio {
    constructor() {
      this.ctx = null;
      this.enabled = false;
      this.humGain = null;
    }
    toggle() {
      this.enabled = !this.enabled;
      if (this.enabled) {
        if (!this.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) {
            this.enabled = false;
            return false;
          }
          this.ctx = new AC();
          this.startHum();
        }
        if (this.ctx.state === 'suspended') this.ctx.resume();
        if (this.humGain) this.humGain.gain.setTargetAtTime(0.012, this.ctx.currentTime, 0.15);
      } else if (this.humGain && this.ctx) {
        this.humGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
      }
      return this.enabled;
    }
    startHum() {
      try {
        const osc = this.ctx.createOscillator();
        const osc2 = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 60;
        osc2.type = 'triangle';
        osc2.frequency.value = 120;
        gain.gain.value = 0;
        osc.connect(gain);
        osc2.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start();
        osc2.start();
        this.humGain = gain;
      } catch (_) {}
    }
    click(kind) {
      if (!this.enabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      // Short filtered noise click simulating an old Model M / VT220 key switch
      const len = kind === 'enter' ? 0.045 : 0.022;
      const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * len), this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        const env = Math.exp(-i / (data.length * 0.22));
        data[i] = (Math.random() * 2 - 1) * env;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = kind === 'enter' ? 900 : (kind === 'bs' ? 1400 : 1800 + Math.random() * 900);
      filter.Q.value = 2.2;

      const gain = this.ctx.createGain();
      gain.gain.value = kind === 'enter' ? 0.18 : 0.09 + Math.random() * 0.05;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);
    }
  }

  const audio = new KeyAudio();

  // State
  let phosphorIdx = 0;
  let zoomModeIdx = 0;
  let paused = false;
  let width = 0;
  let height = 0;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  // Terminal buffer: array of rows; each row has { chars: [{ch, heat, level}] }
  // level: 0 = dim, 1 = normal, 2 = bright
  const lines = [];
  // Afterglow ghosts (fading characters left behind on backspace / clear / scroll)
  const ghosts = [];

  function pushLine(text, level = 1, heat = 1.0) {
    const row = [];
    for (let i = 0; i < text.length && i < COLS; i++) {
      row.push({ ch: text[i], heat, level });
    }
    lines.push(row);
    if (lines.length > VISIBLE_ROWS) {
      lines.shift();
      // Keep ghosts aligned vertically
      for (let g = ghosts.length - 1; g >= 0; g--) {
        ghosts[g].row -= 1;
        if (ghosts[g].row < -1) ghosts.splice(g, 1);
      }
    }
  }

  function appendCharToLastLine(ch, level = 1, heat = 1.0) {
    if (lines.length === 0) lines.push([]);
    const row = lines[lines.length - 1];
    if (row.length < COLS) {
      row.push({ ch, heat, level });
    }
  }

  function popCharFromLastLine() {
    if (lines.length === 0) return;
    const row = lines[lines.length - 1];
    if (row.length > 0) {
      const removed = row.pop();
      if (removed.ch !== ' ') {
        ghosts.push({
          row: lines.length - 1,
          col: row.length,
          ch: removed.ch,
          alpha: 0.72,
          level: removed.level
        });
      }
    }
  }

  function clearScreenWithGhost() {
    for (let r = 0; r < lines.length; r++) {
      const row = lines[r];
      for (let c = 0; c < row.length; c++) {
        const cell = row[c];
        if (cell.ch !== ' ') {
          ghosts.push({
            row: r,
            col: c,
            ch: cell.ch,
            alpha: 0.52 * (0.6 + 0.4 * Math.random()),
            level: cell.level
          });
        }
      }
    }
    lines.length = 0;
  }

  // Command session & human typing simulator
  const engine = new window.CommandEngine();
  let phase = 'idle'; // 'prompt' | 'typing' | 'bs' | 'pauseAfterCmd' | 'output' | 'clearWait'
  let timer = 0;
  let scenario = null;
  let typedTarget = '';
  let typedIdx = 0;
  let typoState = null;
  let bsRemaining = 0;
  let outputIdx = 0;
  let promptShown = false;

  // Seed initial screen so first frame is immediately rich and alive
  (function seedInitialScreen() {
    const banner = engine.initialBanner();
    for (const l of banner) {
      pushLine(l.text, l.bright ? 2 : (l.dim ? 0 : 1), 0.15);
    }
    // Pre-populate a tiny completed command so there's rich raster density immediately
    pushLine(engine.getPrompt() + 'uptime', 2, 0.08);
    pushLine('16:53:42 up 48 days, 11:09, 1 user, load: 0.18, 0.24', 1, 0.05);
    pushLine('', 1, 0);
    // Start typing right away
    scenario = engine.next();
    pushLine(scenario.prompt, 2, 0.25);
    promptShown = true;
    phase = 'typing';
    typedTarget = scenario.cmd;
    typedIdx = 0;
    typoState = scenario.typo ? { ...scenario.typo, triggered: false } : null;
    timer = 0.25;
  })();

  function stepTerminal(dt) {
    // Decay character heat (fresh phosphor cooling into steady glow)
    for (let r = 0; r < lines.length; r++) {
      const row = lines[r];
      for (let c = 0; c < row.length; c++) {
        if (row[c].heat > 0) {
          row[c].heat = Math.max(0, row[c].heat - dt * 2.2);
        }
      }
    }
    // Decay ghosts (afterglow fading out)
    for (let i = ghosts.length - 1; i >= 0; i--) {
      ghosts[i].alpha -= dt * 1.45;
      if (ghosts[i].alpha <= 0.01) {
        ghosts.splice(i, 1);
      }
    }

    timer -= dt;
    if (timer > 0) return;

    if (phase === 'idle') {
      scenario = engine.next();
      pushLine(scenario.prompt, 2, 0.75);
      promptShown = true;
      typedTarget = scenario.cmd;
      typedIdx = 0;
      typoState = scenario.typo ? { ...scenario.typo, triggered: false } : null;
      phase = 'typing';
      timer = 0.32 + Math.random() * 0.45;
      return;
    }

    if (phase === 'typing') {
      // Trigger realistic typo mid-command?
      if (typoState && !typoState.triggered) {
        const promptLen = scenario.prompt.length;
        const currentCmdLen = Math.max(0, lines[lines.length - 1].length - promptLen);
        if (currentCmdLen < typoState.wrong.length) {
          const ch = typoState.wrong[currentCmdLen];
          appendCharToLastLine(ch, 2, 1.0);
          audio.click('key');
          timer = keyDelay(ch);
          return;
        } else {
          // Realize the typo after a tiny human pause
          typoState.triggered = true;
          bsRemaining = typoState.backspaces;
          phase = 'bs';
          timer = 0.28 + Math.random() * 0.22;
          return;
        }
      }

      if (typedIdx < typedTarget.length) {
        const ch = typedTarget[typedIdx++];
        appendCharToLastLine(ch, 2, 1.0);
        audio.click('key');
        timer = keyDelay(ch);
        return;
      }

      // Finished typing command -> hit Enter
      audio.click('enter');
      phase = 'pauseAfterCmd';
      timer = (scenario.preDelay || 140) / 1000;
      return;
    }

    if (phase === 'bs') {
      if (bsRemaining > 0) {
        popCharFromLastLine();
        bsRemaining--;
        audio.click('bs');
        timer = 0.085 + Math.random() * 0.055;
        return;
      }
      // Resume typing the correct suffix
      const promptLen = scenario.prompt.length;
      typedIdx = Math.max(0, lines[lines.length - 1].length - promptLen);
      phase = 'typing';
      timer = 0.14 + Math.random() * 0.1;
      return;
    }

    if (phase === 'pauseAfterCmd') {
      if (scenario.clearAfter) {
        clearScreenWithGhost();
        phase = 'clearWait';
        timer = 0.42;
        return;
      }
      outputIdx = 0;
      phase = 'output';
      timer = 0.04;
      return;
    }

    if (phase === 'clearWait') {
      outputIdx = 0;
      phase = 'output';
      timer = 0.06;
      return;
    }

    if (phase === 'output') {
      if (outputIdx < scenario.lines.length) {
        const item = scenario.lines[outputIdx++];
        const level = item.bright ? 2 : (item.dim ? 0 : 1);
        if (item.replace && lines.length > 0) {
          lines[lines.length - 1] = [];
          for (let i = 0; i < item.text.length && i < COLS; i++) {
            lines[lines.length - 1].push({ ch: item.text[i], heat: 1.0, level });
          }
        } else {
          pushLine(item.text, level, 1.0);
        }
        timer = (item.delay || 45) / 1000;
        return;
      }
      // Done outputting command results -> breathe before next prompt
      phase = 'idle';
      timer = 0.55 + Math.random() * 0.85;
    }
  }

  function keyDelay(ch) {
    // Organic human typing cadence
    if (ch === ' ' || ch === '-') return 0.075 + Math.random() * 0.095;
    if (ch === '|' || ch === '/' || ch === '&' || ch === '>') return 0.11 + Math.random() * 0.14;
    if (Math.random() < 0.08) return 0.18 + Math.random() * 0.16; // micro-hesitation
    return 0.042 + Math.random() * 0.072; // crisp burst
  }

  // Camera choreography: locked, tripod-steady close-up shots with clean cuts
  // between zoom regimes so the viewer never gets dizzy from constant panning/breathing.
  const cam = {
    x: 160,
    y: 90,
    zoom: 3.4, // CSS pixels per virtual phosphor dot
    rot: 0,
    shotT: 0,
    shotDur: 8.5,
    regime: 1, // 0: macro, 1: close, 2: medium
    userZoomOffset: 0,
    pendingCut: false
  };

  function computeShotTarget(regime, snap) {
    const minSide = Math.min(width, height);
    const scaleFactor = Math.max(0.72, Math.min(1.38, minSide / 800));

    let z;
    if (regime === 0) {
      // Static Macro: crisp phosphor dots & scanlines
      z = (4.5 + Math.random() * 1.1) * scaleFactor;
    } else if (regime === 1) {
      // Static Close: comfortable reading of active command line
      z = (2.85 + Math.random() * 0.65) * scaleFactor;
    } else {
      // Static Medium: output listings, hex dumps, waveforms
      z = (1.72 + Math.random() * 0.42) * scaleFactor;
    }
    z = Math.max(1.25, Math.min(8.5, z + cam.userZoomOffset));

    const activeRow = Math.max(0, lines.length - 1);
    const activeRowLen = lines[activeRow] ? lines[activeRow].length : 0;

    const visibleCols = width / (CELL_W * z);
    const visibleRows = height / (CELL_H * z);

    let focusCol;
    let focusRow;

    if (regime === 0) {
      // Frame slightly right of current cursor so upcoming typed chars enter cleanly
      focusCol = Math.max(visibleCols * 0.42, activeRowLen + Math.min(3, visibleCols * 0.16));
      focusRow = Math.max(visibleRows * 0.42, activeRow - visibleRows * 0.08);
    } else if (regime === 1) {
      // Show plenty of the command line and several lines above it
      focusCol = Math.max(visibleCols * 0.46, activeRowLen - visibleCols * 0.08);
      focusRow = Math.max(visibleRows * 0.46, activeRow - visibleRows * 0.18);
    } else {
      // Anchor calmly over the left/middle of the terminal window
      focusCol = Math.max(visibleCols * 0.48, 22);
      focusRow = Math.max(visibleRows * 0.46, activeRow - visibleRows * 0.24);
    }

    // Clamp cleanly inside screen bounds with slight breathing room
    const maxCol = Math.max(focusCol, COLS - visibleCols * 0.45);
    focusCol = Math.min(focusCol, maxCol);

    const tx = focusCol * CELL_W;
    const ty = focusRow * CELL_H;

    if (snap) {
      cam.zoom = z;
      cam.x = tx;
      cam.y = ty;
    } else {
      cam.zoom = z;
      cam.x = tx;
      cam.y = ty;
    }
    cam.rot = 0;
  }

  function pickNextShot(snap = true) {
    // Weighted toward steady close & medium shots with occasional macro cuts
    const seq = [1, 2, 1, 0, 2, 1];
    let nextRegime = seq[Math.floor(Math.random() * seq.length)];
    if (nextRegime === cam.regime) {
      nextRegime = (cam.regime + 1) % 3;
    }
    cam.regime = nextRegime;
    // Long, calm static holds (7.5–12.5 seconds)
    cam.shotDur = (cam.regime === 0 ? 5.5 : 8.0) + Math.random() * 4.5;
    cam.shotT = 0;
    cam.pendingCut = false;
    computeShotTarget(cam.regime, snap);
  }

  function recenterIfOffscreen() {
    const z = cam.zoom;
    const halfW = (width * 0.5) / z;
    const halfH = (height * 0.5) / z;
    const activeRow = Math.max(0, lines.length - 1);
    const activeRowLen = lines[activeRow] ? lines[activeRow].length : 0;

    const cursorX = (activeRowLen + 1) * CELL_W;
    const cursorY = (activeRow + 0.5) * CELL_H;

    const marginX = Math.min(halfW * 0.18, CELL_W * 4);
    const marginY = Math.min(halfH * 0.22, CELL_H * 2);

    const outRight = cursorX > cam.x + halfW - marginX;
    const outLeft = cursorX < cam.x - halfW + marginX;
    const outBottom = cursorY > cam.y + halfH - marginY;
    const outTop = cursorY < cam.y - halfH + marginY;

    // Only reframe with a clean static cut if the active cursor actually leaves the frame
    if (outRight || outLeft || outBottom || outTop) {
      const visibleCols = width / (CELL_W * z);
      const visibleRows = height / (CELL_H * z);
      if (outRight || outLeft) {
        cam.x = Math.max(visibleCols * 0.45 * CELL_W, (activeRowLen + visibleCols * 0.22) * CELL_W);
      }
      if (outBottom || outTop) {
        cam.y = Math.max(visibleRows * 0.45 * CELL_H, (activeRow - visibleRows * 0.14) * CELL_H);
      }
    }
  }

  function updateCamera(dt) {
    cam.shotT += dt;
    const mode = ZOOM_MODES[zoomModeIdx].id;
    const minSide = Math.min(width, height);
    const scaleFactor = Math.max(0.72, Math.min(1.38, minSide / 800));

    if (mode === 'auto') {
      if (cam.shotT >= cam.shotDur) {
        // Prefer cutting cleanly during brief pauses between typing/output
        if (phase === 'idle' || phase === 'pauseAfterCmd' || cam.shotT >= cam.shotDur + 3.0) {
          pickNextShot(true);
        }
      } else {
        recenterIfOffscreen();
      }
    } else {
      // Fixed static zoom mode — rock solid, zero drift or breathing
      const baseZ = mode === 'macro' ? 5.1 : (mode === 'close' ? 3.1 : 1.9);
      cam.zoom = Math.max(1.25, Math.min(8.5, baseZ * scaleFactor + cam.userZoomOffset));
      cam.rot = 0;
      recenterIfOffscreen();
    }
  }

  // Rendering helpers
  function rgbStr(c, a) {
    return `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`;
  }
  function mixRgb(a, b, t) {
    return [
      Math.round(a[0] + (b[0] - a[0]) * t),
      Math.round(a[1] + (b[1] - a[1]) * t),
      Math.round(a[2] + (b[2] - a[2]) * t)
    ];
  }

  function renderGlyphDots(targetCtx, ch, cellX, cellY, level, heat, alphaScale, pal, zoom, isCursorBlock) {
    // Dot geometry tuned so horizontal scanline raster gaps are ALWAYS crisp & unmistakable
    const dotW = zoom * 0.88;
    const dotH = zoom * 0.62; // Clear dark raster scanline gap between dot rows!
    const haloW = zoom * 1.38; // Horizontal analog beam smear
    const haloH = zoom * 0.78;
    const rad = Math.min(dotH * 0.42, zoom * 0.24);

    let baseColor;
    let baseAlpha;
    if (level === 2) {
      baseColor = mixRgb(pal.main, pal.core, Math.min(1, 0.36 + heat * 0.58));
      baseAlpha = 0.98 * alphaScale;
    } else if (level === 1) {
      baseColor = mixRgb(pal.main, pal.core, heat * 0.52);
      baseAlpha = (0.78 + heat * 0.2) * alphaScale;
    } else {
      baseColor = mixRgb(pal.dim, pal.main, heat * 0.65);
      baseAlpha = (0.58 + heat * 0.28) * alphaScale;
    }

    const glyph = isCursorBlock ? FONT.get('█') : FONT.get(ch);
    const yOff = isCursorBlock ? 0 : glyph.yOffset;
    const rows = glyph.rows;

    // 1) Faint horizontal phosphor halo pass
    if (zoom >= 1.5 && alphaScale > 0.12) {
      const haloAlpha = (level === 2 ? 0.24 : 0.15) * alphaScale * (1 + heat * 0.5);
      targetCtx.fillStyle = rgbStr(pal.halo, Math.min(0.45, haloAlpha));
      for (let r = 0; r < 7; r++) {
        const mask = rows[r];
        if (mask === 0) continue;
        const py = cellY + (r + yOff) * zoom + (zoom - haloH) * 0.5;
        for (let c = 0; c < 5; c++) {
          if ((mask & (1 << (4 - c))) === 0) continue;
          const px = cellX + c * zoom + (zoom - haloW) * 0.5;
          targetCtx.fillRect(px, py, haloW, haloH);
        }
      }
    }

    // 2) Crisp primary phosphor raster dot pass
    targetCtx.fillStyle = rgbStr(baseColor, baseAlpha);
    const useRound = zoom >= 2.6;
    for (let r = 0; r < 7; r++) {
      const mask = rows[r];
      if (mask === 0) continue;
      const py = cellY + (r + yOff) * zoom + (zoom - dotH) * 0.5;
      for (let c = 0; c < 5; c++) {
        if ((mask & (1 << (4 - c))) === 0) continue;
        const px = cellX + c * zoom + (zoom - dotW) * 0.5;
        if (useRound) {
          targetCtx.beginPath();
          targetCtx.roundRect(px, py, dotW, dotH, rad);
          targetCtx.fill();
        } else {
          targetCtx.fillRect(px, py, dotW, dotH);
        }
      }
    }

    // 3) Hot electron-beam center core for bright / freshly struck / macro dots
    if ((level >= 1 && (heat > 0.2 || level === 2 || isCursorBlock)) && zoom >= 2.2) {
      const coreAlpha = Math.min(0.95, (0.28 + heat * 0.55 + (isCursorBlock ? 0.35 : 0)) * alphaScale);
      const cw = zoom * 0.52;
      const chH = zoom * 0.30;
      targetCtx.fillStyle = rgbStr(pal.core, coreAlpha);
      for (let r = 0; r < 7; r++) {
        const mask = rows[r];
        if (mask === 0) continue;
        const py = cellY + (r + yOff) * zoom + (zoom - chH) * 0.5;
        for (let c = 0; c < 5; c++) {
          if ((mask & (1 << (4 - c))) === 0) continue;
          const px = cellX + c * zoom + (zoom - cw) * 0.5;
          targetCtx.fillRect(px, py, cw, chH);
        }
      }
    }
  }

  function renderFrame(timeSec) {
    const pal = PHOSPHORS[phosphorIdx];
    const z = cam.zoom;

    // Micro 60Hz CRT brightness breath
    const flicker = 0.985 + Math.sin(timeSec * 52.0) * 0.008 + Math.cos(timeSec * 19.0) * 0.007;

    // Base dark phosphor glass fill
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle deep inner glass tint
    const bgGrad = ctx.createRadialGradient(
      width * 0.5, height * 0.48, Math.min(width, height) * 0.05,
      width * 0.5, height * 0.5, Math.max(width, height) * 0.72
    );
    bgGrad.addColorStop(0, pal.glassTint);
    bgGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Determine visible terminal row/col range so rendering stays blazing fast at every zoom
    const halfW = (width * 0.65) / z;
    const halfH = (height * 0.65) / z;
    const minCol = Math.max(0, Math.floor((cam.x - halfW) / CELL_W) - 1);
    const maxCol = Math.min(COLS - 1, Math.ceil((cam.x + halfW) / CELL_W) + 1);
    const minRow = Math.max(0, Math.floor((cam.y - halfH) / CELL_H) - 1);
    const maxRow = Math.min(VISIBLE_ROWS - 1, Math.ceil((cam.y + halfH) / CELL_H) + 1);

    // Draw into screen space with camera transform
    ctx.save();
    ctx.translate(width * 0.5, height * 0.5);
    ctx.rotate(cam.rot);

    // Subtle dark unlit raster grid dots (visible especially in macro close-up!)
    if (z >= 2.2) {
      const slotAlpha = Math.min(0.11, (z - 2.2) * 0.028);
      ctx.fillStyle = rgbStr(pal.dim, slotAlpha);
      const ryStart = Math.floor((cam.y - halfH) / 1) * 1;
      const ryEnd = Math.ceil((cam.y + halfH) / 1) * 1;
      const rxLeft = (minCol * CELL_W - cam.x) * z;
      const rxWidth = ((maxCol - minCol + 1) * CELL_W) * z;
      // Subtle unlit horizontal scanline grooves across the entire glass
      for (let ry = ryStart; ry <= ryEnd; ry++) {
        const sy = (ry - cam.y) * z + z * 0.18;
        ctx.fillRect(rxLeft, sy, rxWidth, Math.max(1, z * 0.56));
      }
    }

    // Subtle horizontal terminal frame border rules (very faint)
    const screenLeft = (0 - cam.x) * z - z * 4;
    const screenTop = (0 - cam.y) * z - z * 4;
    const screenW = COLS * CELL_W * z + z * 8;
    const screenH = VISIBLE_ROWS * CELL_H * z + z * 8;
    ctx.strokeStyle = rgbStr(pal.dim, 0.16);
    ctx.lineWidth = Math.max(1, z * 0.35);
    ctx.strokeRect(screenLeft, screenTop, screenW, screenH);

    // Draw fading afterglow ghosts first
    for (let i = 0; i < ghosts.length; i++) {
      const g = ghosts[i];
      if (g.row < minRow || g.row > maxRow || g.col < minCol || g.col > maxCol) continue;
      const gx = (g.col * CELL_W - cam.x) * z;
      const gy = (g.row * CELL_H - cam.y) * z;
      renderGlyphDots(ctx, g.ch, gx, gy, g.level, 0.1, g.alpha * 0.65 * flicker, pal, z, false);
    }

    // Draw visible live terminal characters
    for (let r = minRow; r <= maxRow && r < lines.length; r++) {
      const row = lines[r];
      const py = (r * CELL_H - cam.y) * z;
      for (let c = minCol; c <= maxCol && c < row.length; c++) {
        const cell = row[c];
        if (cell.ch === ' ') continue;
        const px = (c * CELL_W - cam.x) * z;
        renderGlyphDots(ctx, cell.ch, px, py, cell.level, cell.heat, flicker, pal, z, false);
      }
    }

    // Draw active blinking raster block cursor
    const cursorRow = Math.max(0, lines.length - 1);
    const cursorCol = Math.min(COLS - 1, lines[cursorRow] ? lines[cursorRow].length : 0);
    const blinkOn = (phase === 'typing' || phase === 'bs')
      ? true
      : (Math.floor(timeSec * 2.4) % 2 === 0);

    if (blinkOn && cursorRow >= minRow && cursorRow <= maxRow) {
      const cx = (cursorCol * CELL_W - cam.x) * z;
      const cy = (cursorRow * CELL_H - cam.y) * z;
      renderGlyphDots(ctx, '█', cx, cy, 2, 0.95, 0.95 * flicker, pal, z, true);
    }

    ctx.restore();

    // Bloom / halation pass via downsampled canvas blur
    if (bloomCanvas.width > 0 && bloomCanvas.height > 0) {
      bloomCtx.clearRect(0, 0, bloomCanvas.width, bloomCanvas.height);
      bloomCtx.drawImage(canvas, 0, 0, bloomCanvas.width, bloomCanvas.height);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = pal.bloomAlpha * flicker;
      ctx.filter = 'blur(8px)';
      ctx.drawImage(bloomCanvas, 0, 0, width, height);
      ctx.filter = 'none';
      ctx.globalAlpha = pal.bloomAlpha * 0.45 * flicker;
      ctx.drawImage(bloomCanvas, 0, 0, width, height);
      ctx.restore();
    }

    // Subtle analog rolling hum bar (gentle warm band drifting slowly downward)
    const humY = ((timeSec * 44) % (height + 240)) - 120;
    const humGrad = ctx.createLinearGradient(0, humY - 90, 0, humY + 90);
    humGrad.addColorStop(0, 'rgba(255,255,255,0)');
    humGrad.addColorStop(0.5, rgbStr(pal.main, 0.032));
    humGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = humGrad;
    ctx.fillRect(0, humY - 90, width, 180);

    // Subtle physical glass grain
    if (!grainPattern) grainPattern = ctx.createPattern(grainCanvas, 'repeat');
    if (grainPattern) {
      ctx.save();
      ctx.fillStyle = grainPattern;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    // Subtle diagonal glass specular reflection sheen
    ctx.save();
    const sheen = ctx.createLinearGradient(0, 0, width * 0.85, height * 0.85);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.038)');
    sheen.addColorStop(0.28, 'rgba(255, 255, 255, 0.008)');
    sheen.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
    sheen.addColorStop(1, 'rgba(0, 0, 0, 0.08)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    // Macro lens vignette framing
    const vig = ctx.createRadialGradient(
      width * 0.5, height * 0.5, Math.min(width, height) * 0.28,
      width * 0.5, height * 0.5, Math.hypot(width, height) * 0.58
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, pal.vignette);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  }

  // Resize handling
  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1/5 resolution bloom buffer for silky smooth 60fps halation
    bloomCanvas.width = Math.max(64, Math.floor(width / 5));
    bloomCanvas.height = Math.max(64, Math.floor(height / 5));

    if (cam.shotT === 0) pickNextShot(true);
  }
  window.addEventListener('resize', resize);
  resize();

  // HUD Controls wiring
  const btnPhosphor = document.getElementById('btn-phosphor');
  const btnZoom = document.getElementById('btn-zoom');
  const btnSound = document.getElementById('btn-sound');
  const btnPause = document.getElementById('btn-pause');
  const swatches = Array.from(document.querySelectorAll('.swatch'));

  function syncLabels() {
    const pal = PHOSPHORS[phosphorIdx];
    btnPhosphor.textContent = pal.label;
    btnZoom.textContent = ZOOM_MODES[zoomModeIdx].label;
    btnSound.textContent = audio.enabled ? 'AUDIO ON' : 'AUDIO OFF';
    btnPause.textContent = paused ? 'RESUME' : 'PAUSE';
    document.documentElement.style.setProperty('--accent-rgb', pal.main.join(', '));
    document.documentElement.style.setProperty('--accent-text', pal.core.join(', '));
    swatches.forEach((s, idx) => s.classList.toggle('active', idx === phosphorIdx));
  }

  swatches.forEach((s) => {
    s.addEventListener('click', () => {
      const idx = Number(s.dataset.phosphor);
      if (!Number.isNaN(idx) && idx >= 0 && idx < PHOSPHORS.length) {
        phosphorIdx = idx;
        syncLabels();
      }
    });
  });

  btnPhosphor.addEventListener('click', () => {
    phosphorIdx = (phosphorIdx + 1) % PHOSPHORS.length;
    syncLabels();
  });
  btnZoom.addEventListener('click', () => {
    zoomModeIdx = (zoomModeIdx + 1) % ZOOM_MODES.length;
    cam.userZoomOffset = 0;
    const mode = ZOOM_MODES[zoomModeIdx].id;
    if (mode === 'auto') pickNextShot(true);
    else computeShotTarget(mode === 'macro' ? 0 : (mode === 'close' ? 1 : 2), true);
    syncLabels();
  });
  btnSound.addEventListener('click', () => {
    audio.toggle();
    syncLabels();
  });
  btnPause.addEventListener('click', () => {
    paused = !paused;
    syncLabels();
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      paused = !paused;
      syncLabels();
    } else if (e.key === 'c' || e.key === 'C') {
      phosphorIdx = (phosphorIdx + 1) % PHOSPHORS.length;
      syncLabels();
    } else if (e.key === 'z' || e.key === 'Z') {
      zoomModeIdx = (zoomModeIdx + 1) % ZOOM_MODES.length;
      cam.userZoomOffset = 0;
      syncLabels();
    } else if (e.key === 'm' || e.key === 'M') {
      audio.toggle();
      syncLabels();
    }
  });

  window.addEventListener('wheel', (e) => {
    cam.userZoomOffset = Math.max(-1.6, Math.min(3.0, cam.userZoomOffset - e.deltaY * 0.0025));
  }, { passive: true });

  syncLabels();

  // Main indefinite animation loop
  let lastTime = performance.now();
  let simTime = 0;

  function frame(now) {
    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = Math.min(rawDt, 0.08);

    if (!paused) {
      simTime += dt;
      stepTerminal(dt);
      updateCamera(dt);
    }

    renderFrame(simTime);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
})();
