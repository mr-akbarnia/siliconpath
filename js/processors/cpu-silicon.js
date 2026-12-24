/**
 * Interactive Actual Silicon Die Visualizer with Branching Lightning Pathways.
 * Maps live CPU micro-cycles onto the generated macro die shot (`assets/cpu-die.jpg`),
 * firing multi-pass additive electric arcs, transistor dendrite cascades,
 * PLL clock rings, SRAM wordline/bitline sweeps, and active-lane ALU avalanches
 * synchronized to every clock cycle.
 */

import { SIGNAL_COLORS } from './cpu-die.js';

// Normalized [0..1] floorplan regions aligned precisely to assets/cpu-die.jpg
const DIE_REGIONS = {
  CLK:   { x: 0.168, y: 0.128, w: 0.074, h: 0.160, label: 'PLL / CLK' },
  PC:    { x: 0.245, y: 0.128, w: 0.065, h: 0.156, label: 'PC' },
  MAR:   { x: 0.168, y: 0.298, w: 0.142, h: 0.132, label: 'MAR' },
  IR:    { x: 0.320, y: 0.128, w: 0.118, h: 0.248, label: 'IR' },
  DEC:   { x: 0.438, y: 0.128, w: 0.086, h: 0.248, label: 'DECODER' },
  SEQ:   { x: 0.524, y: 0.128, w: 0.082, h: 0.248, label: 'SEQUENCER' },
  OUT:   { x: 0.618, y: 0.126, w: 0.210, h: 0.104, label: 'I/O OUTPUT' },
  MDR:   { x: 0.618, y: 0.234, w: 0.210, h: 0.056, label: 'MDR BUFFER' },
  R0:    { x: 0.168, y: 0.460, w: 0.224, h: 0.095, label: 'R0 · ACC' },
  R1:    { x: 0.168, y: 0.568, w: 0.224, h: 0.095, label: 'R1 · OPB' },
  R2:    { x: 0.168, y: 0.676, w: 0.224, h: 0.095, label: 'R2 · TMP' },
  R3:    { x: 0.168, y: 0.784, w: 0.224, h: 0.094, label: 'R3 · OUT' },
  ALU:   { x: 0.402, y: 0.462, w: 0.208, h: 0.356, label: 'ALU CORE' },
  FLAGS: { x: 0.402, y: 0.822, w: 0.208, h: 0.058, label: 'FLAGS' },
  RAM:   { x: 0.630, y: 0.302, w: 0.198, h: 0.576, label: 'L1 SRAM' },
};

// Literal horizontal sub-lanes inside the generated ALU silicon photo
const ALU_LANES = {
  adder:      { y: 0.462, h: 0.086, name: 'ADD' },
  subtractor: { y: 0.554, h: 0.086, name: 'SUB' },
  multiplier: { y: 0.646, h: 0.086, name: 'MUL' },
  divider:    { y: 0.738, h: 0.080, name: 'DIV' },
  modulo:     { y: 0.738, h: 0.080, name: 'MOD' },
};

// Exact physical routing pathways following the die's actual metal corridors
const SILICON_TRACES = {
  clk_pc:            [[0.205, 0.206], [0.245, 0.206], [0.278, 0.206]],
  clk_ir:            [[0.205, 0.166], [0.205, 0.142], [0.378, 0.142], [0.378, 0.166]],
  clk_alu:           [[0.180, 0.280], [0.154, 0.280], [0.154, 0.448], [0.506, 0.448], [0.506, 0.468]],
  pc_to_mar:         [[0.278, 0.284], [0.278, 0.312], [0.238, 0.340]],
  mar_to_ram:        [[0.310, 0.402], [0.618, 0.402], [0.630, 0.402], [0.729, 0.402]],
  ram_to_mdr:        [[0.729, 0.340], [0.729, 0.262]],
  mdr_to_ir:         [[0.618, 0.262], [0.585, 0.262], [0.585, 0.415], [0.378, 0.415], [0.378, 0.355]],
  ir_to_dec:         [[0.422, 0.250], [0.460, 0.250]],
  dec_to_seq:        [[0.512, 0.250], [0.545, 0.250]],
  ctrl_mem_rd:       [[0.565, 0.376], [0.565, 0.420], [0.695, 0.420]],
  ctrl_mem_wr:       [[0.580, 0.376], [0.580, 0.426], [0.770, 0.426]],
  ctrl_reg_we:       [[0.545, 0.376], [0.545, 0.436], [0.280, 0.436], [0.280, 0.466]],
  ctrl_reg_rd:       [[0.552, 0.376], [0.552, 0.440], [0.345, 0.440], [0.345, 0.466]],
  ctrl_alu_op:       [[0.560, 0.376], [0.560, 0.432], [0.506, 0.432], [0.506, 0.468]],
  ir_to_bus:         [[0.388, 0.376], [0.388, 0.444]],
  bus_to_r0:         [[0.388, 0.444], [0.398, 0.444], [0.398, 0.507], [0.330, 0.507]],
  bus_to_r1:         [[0.388, 0.444], [0.398, 0.444], [0.398, 0.615], [0.330, 0.615]],
  bus_to_r2:         [[0.506, 0.444], [0.398, 0.444], [0.398, 0.723], [0.330, 0.723]],
  bus_to_r3:         [[0.506, 0.444], [0.398, 0.444], [0.398, 0.831], [0.330, 0.831]],
  r0_to_alu_a:       [[0.392, 0.507], [0.430, 0.507]],
  r1_to_alu_b:       [[0.392, 0.615], [0.430, 0.615]],
  alu_internal_loop: [[0.415, 0.640], [0.505, 0.640], [0.598, 0.640]],
  alu_to_flags:      [[0.506, 0.818], [0.506, 0.852]],
  alu_to_bus:        [[0.610, 0.640], [0.620, 0.640], [0.620, 0.442], [0.398, 0.442]],
  r2_to_bus:         [[0.392, 0.723], [0.618, 0.723], [0.618, 0.270]],
  bus_to_mdr:        [[0.618, 0.270], [0.715, 0.270]],
  mdr_to_ram:        [[0.729, 0.290], [0.729, 0.780]],
  ctrl_halt:         [[0.606, 0.178], [0.648, 0.178]],
  r3_to_output:      [[0.392, 0.831], [0.618, 0.831], [0.618, 0.178], [0.790, 0.178]],
};

// Simple deterministic-friendly jitter for organic electric lightning
function generateBoltPoints(pts, w, h, offsetX, offsetY, jitterAmp = 7, subdivisions = 3) {
  const world = pts.map(([nx, ny]) => [offsetX + nx * w, offsetY + ny * h]);
  let result = [world[0]];

  for (let i = 0; i < world.length - 1; i++) {
    let seg = [world[i], world[i + 1]];
    for (let s = 0; s < subdivisions; s++) {
      const next = [seg[0]];
      const amp = jitterAmp / Math.pow(1.65, s);
      for (let j = 0; j < seg.length - 1; j++) {
        const [x1, y1] = seg[j];
        const [x2, y2] = seg[j + 1];
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.hypot(dx, dy);
        if (len < 12) {
          next.push([x2, y2]);
          continue;
        }
        const nx = -dy / len;
        const ny = dx / len;
        const disp = (Math.random() - 0.5) * 2 * Math.min(amp, len * 0.22);
        next.push([(x1 + x2) * 0.5 + nx * disp, (y1 + y2) * 0.5 + ny * disp]);
        next.push([x2, y2]);
      }
      seg = next;
    }
    for (let k = 1; k < seg.length; k++) {
      result.push(seg[k]);
    }
  }
  return result;
}

function generateMicroForks(region, w, h, offsetX, offsetY, count = 8, segLen = 28) {
  const forks = [];
  const rx = offsetX + region.x * w;
  const ry = offsetY + region.y * h;
  const rw = region.w * w;
  const rh = region.h * h;

  for (let i = 0; i < count; i++) {
    let cx = rx + Math.random() * rw;
    let cy = ry + Math.random() * rh;
    const pts = [[cx, cy]];
    const steps = 2 + Math.floor(Math.random() * 3);
    // Favor horizontal/vertical transistor routing with slight lightning jog
    let horiz = Math.random() > 0.5;
    for (let s = 0; s < steps; s++) {
      const d = (0.5 + Math.random() * 0.9) * segLen * (Math.random() > 0.5 ? 1 : -1);
      if (horiz) {
        cx += d;
        cy += (Math.random() - 0.5) * 8;
      } else {
        cy += d;
        cx += (Math.random() - 0.5) * 8;
      }
      cx = Math.max(rx + 2, Math.min(rx + rw - 2, cx));
      cy = Math.max(ry + 2, Math.min(ry + rh - 2, cy));
      pts.push([cx, cy]);
      horiz = !horiz;
    }
    forks.push(pts);
  }
  return forks;
}

function drawLightningChain(ctx, pts, col, intensity = 1, widthScale = 1) {
  if (!pts || pts.length < 2) return;
  const stroke = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  };

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Pass 1: wide plasma bloom
  ctx.strokeStyle = col.core;
  ctx.lineWidth = 14 * widthScale;
  ctx.globalAlpha = 0.14 * intensity;
  stroke();

  // Pass 2: vibrant electric aura
  ctx.lineWidth = 5.5 * widthScale;
  ctx.globalAlpha = 0.36 * intensity;
  stroke();

  // Pass 3: crisp bolt body
  ctx.lineWidth = 2.0 * widthScale;
  ctx.globalAlpha = 0.85 * intensity;
  stroke();

  // Pass 4: ionized white-hot center filament
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 0.9 * widthScale;
  ctx.globalAlpha = 0.92 * intensity;
  stroke();

  ctx.restore();
}

export class CpuSiliconVisualizer {
  constructor(canvas, { onSelectUnit, onHoverUnit } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onSelectUnit = onSelectUnit || (() => {});
    this.onHoverUnit = onHoverUnit || (() => {});

    this.snapshot = null;
    this.selectedUnit = null;
    this.hoveredUnit = null;
    this.signalFilter = null;
    this.showLabels = true;
    this.isActive = false;

    this.stepDurationMs = 960;
    this.cycleStart = performance.now();
    this.lastCycleKey = null;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Live bolts & decaying phosphor afterglow trails
    this.activeBolts = [];
    this.activeForks = [];
    this.afterglows = [];
    this.clockRings = [];
    this.lastJitterTime = 0;

    // Die image geometry
    this.img = new Image();
    this.imgReady = false;
    this.img.onload = () => {
      this.imgReady = true;
      this.resize();
    };
    this.img.src = './assets/cpu-die.jpg';

    this.imgX = 0;
    this.imgY = 0;
    this.imgW = 1000;
    this.imgH = 562;
    this.viewW = 1000;
    this.viewH = 562;
    this.dpr = 1;

    this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.motionQuery.addEventListener?.('change', (e) => {
      this.reducedMotion = e.matches;
    });

    this.bindEvents();
    this.resize();
    this.rafId = null;
    this.lastFrame = performance.now();
    this.startLoop();
  }

  setActive(flag) {
    this.isActive = Boolean(flag);
    if (this.isActive) {
      this.resize();
      if (this.snapshot) this.spawnCycleLightning(this.snapshot);
    }
  }

  setShowLabels(flag) {
    this.showLabels = Boolean(flag);
    this.render(performance.now());
  }

  setSignalFilter(filter) {
    this.signalFilter = filter;
    if (this.snapshot) this.spawnCycleLightning(this.snapshot);
  }

  setSelectedUnit(unitId) {
    this.selectedUnit = unitId;
  }

  setSnapshot(snapshot, stepDurationMs = 960) {
    const key = snapshot ? `${snapshot.cycle}:${snapshot.phase}:${snapshot.stepIndex}` : null;
    this.snapshot = snapshot;
    this.stepDurationMs = Math.max(150, stepDurationMs);

    if (key !== this.lastCycleKey) {
      // Push previous bolts into soft fading phosphor afterglow
      for (const b of this.activeBolts) {
        this.afterglows.push({ pts: b.pts, col: b.col, life: 0.72, width: b.width });
      }
      if (this.afterglows.length > 36) {
        this.afterglows.splice(0, this.afterglows.length - 36);
      }
      this.lastCycleKey = key;
      this.cycleStart = performance.now();
      if (this.isActive && snapshot) {
        this.spawnCycleLightning(snapshot);
      }
    }
  }

  spawnCycleLightning(snap) {
    this.activeBolts = [];
    this.activeForks = [];
    if (!snap || !this.imgW) return;

    const jitter = this.reducedMotion ? 1.5 : 8.5;

    // 1. Primary bolts for every active trace
    for (const p of snap.pulses || []) {
      const normPts = SILICON_TRACES[p.traceId];
      if (!normPts) continue;
      if (this.signalFilter && this.signalFilter !== p.type && p.type !== 'err') continue;
      const col = SIGNAL_COLORS[p.type] || SIGNAL_COLORS.data;

      // Special case: route ALU internal lightning directly along the ACTIVE hardware lane!
      let targetPts = normPts;
      if (p.traceId === 'alu_internal_loop') {
        const lane = ALU_LANES[snap.alu?.activeOp] || ALU_LANES.adder;
        const ly = lane.y + lane.h * 0.5;
        targetPts = [[0.408, ly], [0.475, ly - 0.008], [0.545, ly + 0.008], [0.604, ly]];
      }

      const boltPts = generateBoltPoints(targetPts, this.imgW, this.imgH, this.imgX, this.imgY, jitter, 3);
      this.activeBolts.push({
        pts: boltPts,
        normPts: targetPts,
        col,
        type: p.type,
        label: p.label,
        width: p.type === 'err' ? 1.35 : p.traceId === 'alu_internal_loop' ? 1.25 : 0.95,
      });

      // Spawn a subtle crackling twin filament on high-energy paths
      if (!this.reducedMotion && (p.type === 'wb' || p.type === 'err' || p.traceId === 'alu_internal_loop')) {
        const twin = generateBoltPoints(targetPts, this.imgW, this.imgH, this.imgX, this.imgY, jitter * 1.45, 3);
        this.activeBolts.push({
          pts: twin,
          normPts: targetPts,
          col,
          type: p.type,
          label: null,
          width: 0.55,
        });
      }
    }

    // 2. Micro-transistor dendrite cascades inside active silicon blocks
    const activeBlocks = new Set(snap.activeBlocks || []);
    const isErr = Boolean(snap.isError);

    if (activeBlocks.has('CLK')) {
      this.clockRings.push({ life: 1.0 });
      if (this.clockRings.length > 4) this.clockRings.shift();
    }

    if (activeBlocks.has('ALU')) {
      const lane = ALU_LANES[snap.alu?.activeOp] || ALU_LANES.adder;
      const laneRegion = { x: DIE_REGIONS.ALU.x, y: lane.y, w: DIE_REGIONS.ALU.w, h: lane.h };
      const col = isErr ? SIGNAL_COLORS.err : SIGNAL_COLORS.data;
      const forks = generateMicroForks(laneRegion, this.imgW, this.imgH, this.imgX, this.imgY, this.reducedMotion ? 5 : 14, 34);
      this.activeForks.push({ forks, col, type: isErr ? 'err' : 'data' });
    }

    if (activeBlocks.has('DEC') || activeBlocks.has('SEQ') || activeBlocks.has('IR')) {
      const cuBox = { x: 0.326, y: 0.140, w: 0.270, h: 0.228 };
      const col = isErr ? SIGNAL_COLORS.err : SIGNAL_COLORS.ctrl;
      const forks = generateMicroForks(cuBox, this.imgW, this.imgH, this.imgX, this.imgY, this.reducedMotion ? 4 : 11, 28);
      this.activeForks.push({ forks, col, type: isErr ? 'err' : 'ctrl' });
    }

    if (activeBlocks.has('RAM') && snap.activeMemAddr !== null) {
      const col = snap.phase === 'MEMORY' ? SIGNAL_COLORS.wb : SIGNAL_COLORS.addr;
      // Add wordline/bitline lightning across exact SRAM bank row
      const rowIdx = Math.floor(snap.activeMemAddr / 2);
      const bankY = 0.312 + (rowIdx / 8) * 0.556;
      const wordline = generateBoltPoints(
        [[0.634, bankY], [0.729, bankY], [0.824, bankY]],
        this.imgW, this.imgH, this.imgX, this.imgY, jitter * 0.5, 2
      );
      const bitline = generateBoltPoints(
        [[0.729, 0.304], [0.729, bankY], [0.729, 0.874]],
        this.imgW, this.imgH, this.imgX, this.imgY, jitter * 0.4, 2
      );
      this.activeBolts.push({ pts: wordline, normPts: [[0.634, bankY], [0.824, bankY]], col, type: snap.phase === 'MEMORY' ? 'wb' : 'addr', label: null, width: 0.9 });
      this.activeBolts.push({ pts: bitline, normPts: [[0.729, 0.304], [0.729, 0.874]], col, type: snap.phase === 'MEMORY' ? 'wb' : 'addr', label: null, width: 0.65 });
    }

    if (snap.isDone && !isErr) {
      // Surging emerald arcs firing out to top-right gold bond pads!
      const pads = [0.66, 0.70, 0.74, 0.78, 0.82];
      for (const px of pads) {
        const arc = generateBoltPoints(
          [[px, 0.140], [px, 0.068]],
          this.imgW, this.imgH, this.imgX, this.imgY, jitter * 0.55, 2
        );
        this.activeBolts.push({ pts: arc, normPts: [[px, 0.140], [px, 0.068]], col: SIGNAL_COLORS.wb, type: 'wb', label: null, width: 0.7 });
      }
    }
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const w = Math.max(320, Math.floor(parent.clientWidth));
    const h = Math.max(240, Math.floor(parent.clientHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);

    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    this.dpr = dpr;
    this.viewW = w;
    this.viewH = h;

    // Fit 16:9 die photo cleanly (slight zoom to crop extra side margin so die fills frame!)
    const imgAspect = this.imgReady ? this.img.width / this.img.height : 16 / 9;
    const viewAspect = w / h;
    // Scale slightly larger so the actual silicon chip commands the viewport
    const zoom = 1.06;
    if (viewAspect > imgAspect) {
      this.imgH = h * zoom;
      this.imgW = this.imgH * imgAspect;
    } else {
      this.imgW = w * zoom;
      this.imgH = this.imgW / imgAspect;
    }
    this.imgX = (w - this.imgW) / 2;
    this.imgY = (h - this.imgH) / 2;

    // Reset pixel-space afterglows on resize so trails never drift outside the die
    this.afterglows = [];

    if (this.isActive && this.snapshot) {
      this.spawnCycleLightning(this.snapshot);
    }
    this.render(performance.now());
  }

  toNorm(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      nx: (clientX - rect.left - this.imgX) / this.imgW,
      ny: (clientY - rect.top - this.imgY) / this.imgH,
    };
  }

  hitTest(nx, ny) {
    for (const [id, r] of Object.entries(DIE_REGIONS)) {
      if (nx >= r.x && nx <= r.x + r.w && ny >= r.y && ny <= r.y + r.h) {
        return id;
      }
    }
    return null;
  }

  bindEvents() {
    this.resizeObserver = new ResizeObserver(() => this.resize());
    if (this.canvas.parentElement) {
      this.resizeObserver.observe(this.canvas.parentElement);
    }

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.isActive) return;
      const { nx, ny } = this.toNorm(e.clientX, e.clientY);
      const hit = this.hitTest(nx, ny);
      if (hit !== this.hoveredUnit) {
        this.hoveredUnit = hit;
        this.canvas.style.cursor = hit ? 'pointer' : 'default';
        this.onHoverUnit(hit);
      }
    });

    this.canvas.addEventListener('pointerleave', () => {
      this.hoveredUnit = null;
      this.canvas.style.cursor = 'default';
      this.onHoverUnit(null);
    });

    this.canvas.addEventListener('click', (e) => {
      if (!this.isActive) return;
      const { nx, ny } = this.toNorm(e.clientX, e.clientY);
      const hit = this.hitTest(nx, ny);
      this.selectedUnit = hit === this.selectedUnit ? null : hit;
      this.onSelectUnit(this.selectedUnit);
    });
  }

  destroy() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
  }

  startLoop() {
    const tick = (now) => {
      const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
      this.lastFrame = now;

      if (this.isActive) {
        // Decay phosphor afterglow trails gently
        for (let i = this.afterglows.length - 1; i >= 0; i--) {
          this.afterglows[i].life -= dt * 0.65;
          if (this.afterglows[i].life <= 0) this.afterglows.splice(i, 1);
        }
        // Expand clock rings
        for (let i = this.clockRings.length - 1; i >= 0; i--) {
          this.clockRings[i].life -= dt * 1.15;
          if (this.clockRings[i].life <= 0) this.clockRings.splice(i, 1);
        }
        // Gently re-crackle lightning filaments every ~95ms so electricity shimmers alive!
        if (!this.reducedMotion && now - this.lastJitterTime > 95) {
          this.lastJitterTime = now;
          for (const b of this.activeBolts) {
            if (b.normPts) {
              b.pts = generateBoltPoints(b.normPts, this.imgW, this.imgH, this.imgX, this.imgY, 7.2, 3);
            }
          }
        }
        this.render(now);
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  render(now) {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#080b0f';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // 1. Real macro silicon die photograph
    if (this.imgReady) {
      ctx.drawImage(this.img, this.imgX, this.imgY, this.imgW, this.imgH);
    }

    // Subtle moody exposure scrim so lightning filaments blaze with crisp contrast
    ctx.fillStyle = 'rgba(5, 9, 15, 0.36)';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    const snap = this.snapshot;
    const elapsed = now - this.cycleStart;
    const flashEnv = this.reducedMotion ? 0.92 : 0.72 + 0.28 * Math.exp(-elapsed / 190);

    // 2. Soft thermal bloom inside active silicon blocks
    this.drawThermalRegions(ctx, snap, flashEnv);

    // 3. Expanding PLL clock pulse ring from actual spiral inductor coil
    this.drawClockRings(ctx);

    // 4. Register file literal bit-cell illumination inside the 4 stacked silicon strips
    this.drawRegisterStripGlow(ctx, snap);

    // 5. Decaying phosphor afterglow trails from previous cycles
    for (const g of this.afterglows) {
      drawLightningChain(ctx, g.pts, g.col, g.life * 0.48, g.width * 0.8);
    }

    // 6. Transistor micro-dendrite forks crackling inside active silicon arrays
    for (const group of this.activeForks) {
      if (this.signalFilter && this.signalFilter !== group.type && group.type !== 'err') continue;
      for (const pts of group.forks) {
        drawLightningChain(ctx, pts, group.col, 0.58 * flashEnv, 0.58);
      }
    }

    // 7. Primary high-voltage lightning bolts along active bus corridors
    for (const b of this.activeBolts) {
      drawLightningChain(ctx, b.pts, b.col, flashEnv, b.width);
    }

    // 8. Crisp glowing traveling spark heads at bolt midpoints/ends
    if (!this.reducedMotion) {
      const prog = Math.max(0, Math.min(1, elapsed / Math.max(220, this.stepDurationMs * 0.8)));
      for (const b of this.activeBolts) {
        if (!b.pts || b.pts.length < 2 || b.width < 0.8) continue;
        const idx = Math.max(0, Math.min(b.pts.length - 1, Math.floor(prog * (b.pts.length - 1))));
        const pt = b.pts[idx];
        if (!pt) continue;
        const [sx, sy] = pt;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const r = 16;
        const grad = ctx.createRadialGradient(sx, sy, 1, sx, sy, r);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.3, b.col.core);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 9. Minimal etched region reticles + active labels (and hover/selected highlight)
    this.drawRegionOverlays(ctx, snap);

    ctx.restore();
  }

  drawThermalRegions(ctx, snap, flashEnv) {
    if (!snap) return;
    const active = new Set(snap.activeBlocks || []);
    const isErr = Boolean(snap.isError);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const [id, r] of Object.entries(DIE_REGIONS)) {
      const isLit = active.has(id) || (id === 'OUT' && snap.isDone);
      if (!isLit) continue;

      let col = SIGNAL_COLORS.data;
      if (id === 'PC' || id === 'MAR' || (id === 'RAM' && snap.phase === 'FETCH')) col = SIGNAL_COLORS.addr;
      else if (id === 'DEC' || id === 'SEQ' || id === 'IR') col = SIGNAL_COLORS.ctrl;
      else if (id === 'CLK') col = SIGNAL_COLORS.clk;
      else if (id === 'OUT' || id === 'R2' || id === 'R3' || id === 'FLAGS') col = SIGNAL_COLORS.wb;
      if (isErr && (id === 'ALU' || id === 'FLAGS' || id === 'SEQ')) col = SIGNAL_COLORS.err;

      let rx = this.imgX + r.x * this.imgW;
      let ry = this.imgY + r.y * this.imgH;
      let rw = r.w * this.imgW;
      let rh = r.h * this.imgH;

      // Focus ALU glow right onto its active literal horizontal lane!
      if (id === 'ALU' && snap.alu?.activeOp && ALU_LANES[snap.alu.activeOp]) {
        const lane = ALU_LANES[snap.alu.activeOp];
        ry = this.imgY + lane.y * this.imgH;
        rh = lane.h * this.imgH;
      }

      const cx = rx + rw / 2;
      const cy = ry + rh / 2;
      const rad = Math.max(rw, rh) * 0.72;
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
      grad.addColorStop(0, col.glow);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.28 * flashEnv;
      ctx.fillStyle = grad;
      ctx.fillRect(rx - 20, ry - 20, rw + 40, rh + 40);
    }

    ctx.restore();
  }

  drawClockRings(ctx) {
    const cx = this.imgX + 0.205 * this.imgW;
    const cy = this.imgY + 0.206 * this.imgH;
    for (const ring of this.clockRings) {
      const progress = 1 - ring.life;
      const radius = 12 + progress * Math.min(this.imgW, this.imgH) * 0.42;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2.2 * ring.life;
      ctx.globalAlpha = 0.45 * ring.life;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawRegisterStripGlow(ctx, snap) {
    if (!snap) return;
    const active = new Set(snap.activeBlocks || []);
    const regs = snap.regs || [0, 0, 0, 0];
    const width = 8;

    ['R0', 'R1', 'R2', 'R3'].forEach((id, idx) => {
      const r = DIE_REGIONS[id];
      const val = Math.trunc(regs[idx] ?? 0);
      const on = active.has(id);
      const rx = this.imgX + (r.x + 0.012) * this.imgW;
      const ry = this.imgY + (r.y + 0.032) * this.imgH;
      const totalW = (r.w - 0.024) * this.imgW;
      const cellGap = 4;
      const cellW = (totalW - cellGap * (width - 1)) / width;
      const cellH = Math.max(4, (r.h - 0.062) * this.imgH);
      const col = (id === 'R2' || id === 'R3') ? SIGNAL_COLORS.wb : SIGNAL_COLORS.data;

      for (let b = 0; b < width; b++) {
        const bit = (val >> (width - 1 - b)) & 1;
        if (!bit) continue;
        const bx = rx + b * (cellW + cellGap);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = col.core;
        ctx.globalAlpha = on ? 0.55 : 0.22;
        ctx.fillRect(bx, ry, cellW, cellH);
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = on ? 0.4 : 0.08;
        ctx.fillRect(bx + 2, ry + cellH * 0.35, Math.max(2, cellW - 4), Math.max(1.5, cellH * 0.3));
        ctx.restore();
      }
    });
  }

  drawRegionOverlays(ctx, snap) {
    const active = new Set(snap?.activeBlocks || []);
    const isErr = Boolean(snap?.isError);

    for (const [id, r] of Object.entries(DIE_REGIONS)) {
      const isLit = active.has(id) || (id === 'OUT' && snap?.isDone);
      const isHover = this.hoveredUnit === id;
      const isSel = this.selectedUnit === id;
      if (!isLit && !isHover && !isSel && !this.showLabels) continue;

      const rx = this.imgX + r.x * this.imgW;
      const ry = this.imgY + r.y * this.imgH;
      const rw = r.w * this.imgW;
      const rh = r.h * this.imgH;

      let col = SIGNAL_COLORS.data.core;
      if (id === 'PC' || id === 'MAR' || (id === 'RAM' && snap?.phase === 'FETCH')) col = SIGNAL_COLORS.addr.core;
      else if (id === 'DEC' || id === 'SEQ' || id === 'IR') col = SIGNAL_COLORS.ctrl.core;
      else if (id === 'CLK') col = SIGNAL_COLORS.clk.core;
      else if (id === 'OUT' || id === 'R2' || id === 'R3' || id === 'FLAGS') col = SIGNAL_COLORS.wb.core;
      if (isErr && (id === 'ALU' || id === 'FLAGS' || id === 'SEQ')) col = SIGNAL_COLORS.err.core;

      if (isLit || isHover || isSel) {
        ctx.save();
        ctx.strokeStyle = isSel ? '#ffffff' : col;
        ctx.lineWidth = isLit || isSel ? 1.5 : 1;
        ctx.globalAlpha = isLit ? 0.72 : 0.65;
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.restore();
      }

      if (this.showLabels || isLit || isHover || isSel) {
        let tag = r.label;
        if (id === 'ALU' && snap?.alu?.activeOp && ALU_LANES[snap.alu.activeOp]) {
          tag = `ALU · ${ALU_LANES[snap.alu.activeOp].name}`;
        } else if (id === 'OUT' && snap?.isDone) {
          tag = snap.isError ? 'OUT · FAULT' : `OUT · ${snap.result}`;
        } else if (id === 'FLAGS' && isLit) {
          const f = snap.flags || { Z: 0, C: 0, N: 0, V: 0 };
          tag = `Z${f.Z} C${f.C} N${f.N} V${f.V}`;
        }

        ctx.save();
        ctx.font = '600 9.5px "IBM Plex Mono", monospace';
        const tw = ctx.measureText(tag).width;
        const px = rx + 6;
        const py = ry + 6;
        ctx.fillStyle = isLit ? 'rgba(6, 11, 18, 0.88)' : 'rgba(6, 11, 18, 0.64)';
        ctx.fillRect(px, py, tw + 10, 16);
        ctx.strokeStyle = isLit ? col : 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(px, py, tw + 10, 16);
        ctx.fillStyle = isLit ? col : 'rgba(226, 232, 240, 0.72)';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, px + 5, py + 8.5);
        ctx.restore();
      }
    }
  }
}
