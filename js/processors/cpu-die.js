/**
 * Interactive High-DPI HTML5 Canvas CPU Die Visualizer (SP-8/16).
 * Renders a realistic ceramic IC package, etched silicon die blocks,
 * dual-layer Manhattan bus traces, traveling electron packets with binary/hex
 * labels, internal ALU sub-circuit animations, live register LED bit-strips,
 * and click/hover unit inspection.
 */

import { toBin, toHex, REG_ROLES } from '../core/isa.js';

export const LOGICAL_W = 1060;
export const LOGICAL_H = 668;

export const SIGNAL_COLORS = {
  addr: { core: '#60a5fa', glow: 'rgba(96, 165, 250, 0.55)', soft: 'rgba(96, 165, 250, 0.14)', label: 'Address' },
  data: { core: '#2ee6d6', glow: 'rgba(46, 230, 214, 0.58)', soft: 'rgba(46, 230, 214, 0.14)', label: 'Data' },
  ctrl: { core: '#f5a623', glow: 'rgba(245, 166, 35, 0.58)', soft: 'rgba(245, 166, 35, 0.14)', label: 'Control' },
  clk:  { core: '#e2e8f0', glow: 'rgba(226, 232, 240, 0.45)', soft: 'rgba(226, 232, 240, 0.10)', label: 'Clock' },
  wb:   { core: '#34d399', glow: 'rgba(52, 211, 153, 0.58)', soft: 'rgba(52, 211, 153, 0.15)', label: 'Result' },
  err:  { core: '#fb7185', glow: 'rgba(251, 113, 133, 0.65)', soft: 'rgba(251, 113, 133, 0.18)', label: 'Fault' },
};

export const UNIT_INFO = {
  CLK: {
    name: 'Clock Generator',
    role: 'Timing source',
    desc: 'Emits steady square-wave pulses so every register and pipeline stage steps together in lockstep.',
  },
  PC: {
    name: 'Program Counter (PC)',
    role: 'Next instruction address',
    desc: 'Holds the RAM address of the next instruction to fetch, then increments by 1 after each fetch.',
  },
  MAR: {
    name: 'Memory Address Register',
    role: 'Address bus latch',
    desc: 'Stabilizes the target memory address while driving the cobalt Address Bus toward L1 Memory.',
  },
  MDR: {
    name: 'Memory Data Register',
    role: 'Data bus buffer',
    desc: 'Temporarily buffers incoming instructions or outgoing results between RAM and the internal Data Bus.',
  },
  IR: {
    name: 'Instruction Register (IR)',
    role: 'Active machine word',
    desc: 'Stores the 16-bit instruction fetched from memory so the decoder can read its opcode and operands.',
  },
  DEC: {
    name: 'Opcode Decoder',
    role: 'Pattern translator',
    desc: 'Decodes the top 4 opcode bits into discrete hardware enable signals for registers and the ALU.',
  },
  SEQ: {
    name: 'Control Sequencer',
    role: 'Traffic conductor',
    desc: 'Coordinates Fetch, Decode, Execute, Memory, and Writeback by pulsing copper Control Bus lines.',
  },
  REGS: {
    name: 'Register File',
    role: 'Ultra-fast local storage',
    desc: 'Four flip-flop registers sitting right beside the ALU so operands arrive in a single clock edge.',
  },
  R0: {
    name: 'R0 (Accumulator)',
    role: 'Operand A register',
    desc: 'Holds the first operand fetched for arithmetic operations, shown in decimal, hex, and binary LEDs.',
  },
  R1: {
    name: 'R1 (Operand B)',
    role: 'Operand B register',
    desc: 'Holds the second operand fed directly into the lower input port of the ALU.',
  },
  R2: {
    name: 'R2 (Temporary)',
    role: 'ALU result latch',
    desc: 'Captures the computed result flowing back from the ALU output before committing it to memory.',
  },
  R3: {
    name: 'R3 (Output Latch)',
    role: 'Display buffer',
    desc: 'Holds the final answer routed out to the calculator display and output pins.',
  },
  ALU: {
    name: 'Arithmetic Logic Unit',
    role: 'Compute core',
    desc: 'Combinational silicon gates that perform addition, subtraction, shift-add multiplication, and division.',
  },
  FLAGS: {
    name: 'Status Flags (Z C N V)',
    role: 'Condition indicators',
    desc: 'Micro-latches capturing Zero (Z), Carry (C), Negative (N), and Overflow (V) results from the ALU.',
  },
  RAM: {
    name: 'L1 Memory (16 × 16-bit)',
    role: 'Instructions & data',
    desc: 'Stores the compiled program at 0x00–0x04, operand slots at 0x0C–0x0D, and output at 0x0E.',
  },
  OUT: {
    name: 'Output Port',
    role: 'External interface',
    desc: 'Drives the finalized binary value across the package pins back into the left-side calculator display.',
  },
};

// Exact layout rectangles inside LOGICAL_W × LOGICAL_H
const BLOCKS = {
  CLK:   { x: 96,  y: 86,  w: 120, h: 86,  title: 'CLK',   sub: 'CLOCK GEN' },
  PC:    { x: 240, y: 86,  w: 126, h: 86,  title: 'PC',    sub: 'PROG CTR' },
  MAR:   { x: 240, y: 186, w: 126, h: 46,  title: 'MAR',   sub: 'ADDR REG' },
  IR:    { x: 410, y: 108, w: 126, h: 92,  title: 'IR',    sub: 'INSTR REG' },
  DEC:   { x: 548, y: 108, w: 74,  h: 92,  title: 'DEC',   sub: 'DECODE' },
  SEQ:   { x: 632, y: 108, w: 68,  h: 92,  title: 'SEQ',   sub: 'CTRL' },
  OUT:   { x: 744, y: 86,  w: 220, h: 86,  title: 'OUTPUT PORT', sub: 'DISPLAY LATCH' },
  MDR:   { x: 744, y: 186, w: 220, h: 46,  title: 'MDR',   sub: 'DATA REG' },
  R0:    { x: 112, y: 344, w: 238, h: 52,  title: 'R0',    sub: 'ACC' },
  R1:    { x: 112, y: 404, w: 238, h: 52,  title: 'R1',    sub: 'OPB' },
  R2:    { x: 112, y: 464, w: 238, h: 52,  title: 'R2',    sub: 'TMP' },
  R3:    { x: 112, y: 524, w: 238, h: 52,  title: 'R3',    sub: 'OUT' },
  ALU:   { x: 416, y: 318, w: 254, h: 194, title: 'ALU',   sub: 'ARITHMETIC LOGIC' },
  FLAGS: { x: 416, y: 526, w: 254, h: 62,  title: 'FLAGS', sub: 'STATUS REGISTER' },
  RAM:   { x: 744, y: 314, w: 220, h: 274, title: 'L1 MEMORY', sub: '16 × 16-BIT RAM' },
};

const CONTAINERS = {
  CU:   { x: 396, y: 82,  w: 318, h: 132, label: 'CONTROL UNIT' },
  REGS: { x: 96,  y: 314, w: 270, h: 274, label: 'REGISTER FILE' },
};

// Manhattan-routed etched traces matching our CPU engine traceIds
const TRACES = {
  clk_pc:            { type: 'clk',  pts: [[216, 129], [240, 129]] },
  clk_ir:            { type: 'clk',  pts: [[156, 86], [156, 68], [473, 68], [473, 108]] },
  clk_alu:           { type: 'clk',  pts: [[120, 172], [120, 298], [392, 298], [392, 486], [416, 486]] },
  pc_to_mar:         { type: 'addr', pts: [[303, 172], [303, 186]] },
  mar_to_ram:        { type: 'addr', pts: [[303, 232], [303, 292], [776, 292], [776, 314]] },
  ram_to_mdr:        { type: 'data', pts: [[922, 314], [922, 232]] },
  mdr_to_ir:         { type: 'data', pts: [[854, 232], [854, 270], [454, 270], [454, 200]] },
  ir_to_dec:         { type: 'data', pts: [[536, 154], [548, 154]] },
  dec_to_seq:        { type: 'ctrl', pts: [[622, 154], [632, 154]] },
  ctrl_mem_rd:       { type: 'ctrl', pts: [[676, 200], [676, 248], [820, 248], [820, 314]] },
  ctrl_mem_wr:       { type: 'ctrl', pts: [[686, 200], [686, 248], [888, 248], [888, 314]] },
  ctrl_reg_we:       { type: 'ctrl', pts: [[648, 200], [648, 248], [202, 248], [202, 314]] },
  ctrl_reg_rd:       { type: 'ctrl', pts: [[656, 200], [656, 248], [250, 248], [250, 314]] },
  ctrl_alu_op:       { type: 'ctrl', pts: [[664, 200], [664, 248], [543, 248], [543, 318]] },
  ir_to_bus:         { type: 'data', pts: [[488, 200], [488, 270]] },
  bus_to_r0:         { type: 'wb',   pts: [[488, 270], [380, 270], [380, 360], [350, 360]] },
  bus_to_r1:         { type: 'wb',   pts: [[488, 270], [380, 270], [380, 420], [350, 420]] },
  bus_to_r2:         { type: 'wb',   pts: [[706, 270], [380, 270], [380, 490], [350, 490]] },
  bus_to_r3:         { type: 'wb',   pts: [[706, 270], [380, 270], [380, 550], [350, 550]] },
  r0_to_alu_a:       { type: 'data', pts: [[350, 370], [416, 370]] },
  r1_to_alu_b:       { type: 'data', pts: [[350, 434], [398, 434], [398, 462], [416, 462]] },
  alu_internal_loop: { type: 'data', pts: [[454, 415], [510, 382], [584, 382], [628, 415], [584, 448], [510, 448], [454, 415]] },
  alu_to_flags:      { type: 'wb',   pts: [[543, 512], [543, 526]] },
  alu_to_bus:        { type: 'wb',   pts: [[670, 415], [706, 415], [706, 270]] },
  r2_to_bus:         { type: 'wb',   pts: [[350, 490], [380, 490], [380, 270], [798, 270]] },
  bus_to_mdr:        { type: 'data', pts: [[798, 270], [798, 232]] },
  mdr_to_ram:        { type: 'wb',   pts: [[922, 232], [922, 314]] },
  ctrl_halt:         { type: 'ctrl', pts: [[700, 146], [744, 146]] },
  r3_to_output:      { type: 'wb',   pts: [[350, 560], [378, 560], [378, 598], [728, 598], [728, 114], [744, 114]] },
};

// Precompute cumulative lengths for smooth pulse travel
const TRACE_METRICS = {};
for (const [id, t] of Object.entries(TRACES)) {
  const segs = [];
  let total = 0;
  for (let i = 0; i < t.pts.length - 1; i++) {
    const [x1, y1] = t.pts[i];
    const [x2, y2] = t.pts[i + 1];
    const len = Math.hypot(x2 - x1, y2 - y1);
    segs.push({ x1, y1, x2, y2, len, start: total });
    total += len;
  }
  TRACE_METRICS[id] = { segs, total };
}

function pointOnTrace(traceId, frac) {
  const m = TRACE_METRICS[traceId];
  if (!m || m.total === 0) return { x: 0, y: 0 };
  const clamped = Math.max(0, Math.min(1, frac));
  const dist = clamped * m.total;
  for (const s of m.segs) {
    if (dist <= s.start + s.len) {
      const t = s.len === 0 ? 0 : (dist - s.start) / s.len;
      return { x: s.x1 + (s.x2 - s.x1) * t, y: s.y1 + (s.y2 - s.y1) * t };
    }
  }
  const last = m.segs[m.segs.length - 1];
  return { x: last.x2, y: last.y2 };
}

function tracePolyline(ctx, pts) {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function fmtShort(val) {
  if (val === null || val === undefined) return '0';
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return 'ERR';
    if (Number.isInteger(val)) return String(val);
    return String(Number(val.toFixed(4)));
  }
  return String(val);
}

export class CpuDieVisualizer {
  constructor(canvas, { onSelectUnit, onHoverUnit } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onSelectUnit = onSelectUnit || (() => {});
    this.onHoverUnit = onHoverUnit || (() => {});

    this.snapshot = null;
    this.selectedUnit = null;
    this.hoveredUnit = null;
    this.signalFilter = null; // 'addr' | 'data' | 'ctrl' | 'clk' | 'wb' | null
    this.phaseStartTime = performance.now();
    this.stepDurationMs = 950;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;
    this.rafId = null;
    this.lastTime = performance.now();
    this.globalTime = 0;

    // Optional generated substrate texture
    this.substrateImg = new Image();
    this.substrateReady = false;
    this.substrateImg.onload = () => {
      this.substrateReady = true;
    };
    this.substrateImg.src = './assets/substrate.jpg';

    this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.motionQuery.addEventListener?.('change', (e) => {
      this.reducedMotion = e.matches;
    });

    this.bindEvents();
    this.resize();
    this.startLoop();
  }

  setSnapshot(snapshot, stepDurationMs = 950) {
    this.snapshot = snapshot;
    this.stepDurationMs = Math.max(120, stepDurationMs);
    this.phaseStartTime = performance.now();
  }

  setSignalFilter(filter) {
    this.signalFilter = filter;
  }

  setSelectedUnit(unitId) {
    this.selectedUnit = unitId;
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(320, Math.floor(parent.clientWidth));
    const h = Math.max(240, Math.floor(parent.clientHeight));
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);

    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    const padX = 12;
    const padY = 10;
    this.scale = Math.min((w - padX * 2) / LOGICAL_W, (h - padY * 2) / LOGICAL_H);
    this.offsetX = (w - LOGICAL_W * this.scale) / 2;
    this.offsetY = (h - LOGICAL_H * this.scale) / 2;
    this.dpr = dpr;
    this.viewW = w;
    this.viewH = h;
    this.render(performance.now());
  }

  toLogical(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const x = (clientX - rect.left - this.offsetX) / this.scale;
    const y = (clientY - rect.top - this.offsetY) / this.scale;
    return { x, y };
  }

  hitTest(lx, ly) {
    // Test individual blocks first
    for (const [id, b] of Object.entries(BLOCKS)) {
      if (lx >= b.x && lx <= b.x + b.w && ly >= b.y && ly <= b.y + b.h) {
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
      const { x, y } = this.toLogical(e.clientX, e.clientY);
      const hit = this.hitTest(x, y);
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
      const { x, y } = this.toLogical(e.clientX, e.clientY);
      const hit = this.hitTest(x, y);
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
      const dt = Math.min(50, now - this.lastTime);
      this.lastTime = now;
      this.globalTime += dt;
      this.render(now);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  render(now) {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.viewW, this.viewH);

    // Subtle dark motherboard canvas fill
    ctx.fillStyle = '#090c10';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Draw subtle generated IC substrate image tiled/covered
    if (this.substrateReady) {
      ctx.save();
      ctx.globalAlpha = 0.24;
      const imgAspect = this.substrateImg.width / this.substrateImg.height;
      const viewAspect = this.viewW / this.viewH;
      let dw = this.viewW;
      let dh = this.viewH;
      let dx = 0;
      let dy = 0;
      if (viewAspect > imgAspect) {
        dh = dw / imgAspect;
        dy = (this.viewH - dh) / 2;
      } else {
        dw = dh * imgAspect;
        dx = (this.viewW - dw) / 2;
      }
      ctx.drawImage(this.substrateImg, dx, dy, dw, dh);
      ctx.restore();
    }

    // Soft radial vignette so chip sits in crisp studio focus
    const vig = ctx.createRadialGradient(
      this.viewW / 2, this.viewH / 2, this.viewW * 0.14,
      this.viewW / 2, this.viewH / 2, Math.max(this.viewW, this.viewH) * 0.72
    );
    vig.addColorStop(0, 'rgba(18, 24, 34, 0.08)');
    vig.addColorStop(1, 'rgba(5, 7, 10, 0.76)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Enter logical chip coordinates
    ctx.translate(this.offsetX, this.offsetY);
    ctx.scale(this.scale, this.scale);

    const snap = this.snapshot;
    const elapsed = now - this.phaseStartTime;
    const prog = Math.min(1, elapsed / Math.max(220, this.stepDurationMs * 0.85));

    this.drawCeramicPackage(ctx);
    this.drawSiliconDie(ctx);
    this.drawContainers(ctx, snap);
    this.drawBusBackbones(ctx, snap);
    this.drawInactiveTraces(ctx);
    this.drawActiveTracesAndPulses(ctx, snap, prog, now);
    this.drawBlocks(ctx, snap, now);
    this.drawAlu(ctx, snap, now);
    this.drawFlags(ctx, snap, now);
    this.drawRam(ctx, snap, now);
    this.drawDieMarkings(ctx, snap);

    ctx.restore();
  }

  drawCeramicPackage(ctx) {
    // Contact shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 10;
    roundRectPath(ctx, 32, 24, 996, 620, 18);
    ctx.fillStyle = '#141920';
    ctx.fill();
    ctx.restore();

    // Brushed ceramic substrate body
    const pkgGrad = ctx.createLinearGradient(32, 24, 1028, 644);
    pkgGrad.addColorStop(0, '#1b222c');
    pkgGrad.addColorStop(0.5, '#131820');
    pkgGrad.addColorStop(1, '#0f141a');
    roundRectPath(ctx, 32, 24, 996, 620, 18);
    ctx.fillStyle = pkgGrad;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.stroke();

    // Gold perimeter bond pins on all 4 sides
    ctx.fillStyle = '#9c7b3b';
    const pinW = 14;
    const pinH = 5;
    // Top & bottom pins
    for (let x = 92; x <= 968; x += 28) {
      ctx.fillRect(x, 15, 10, 11);
      ctx.fillRect(x, 642, 10, 11);
      ctx.fillStyle = '#d4af63';
      ctx.fillRect(x + 1, 16, 8, 3);
      ctx.fillRect(x + 1, 648, 8, 3);
      ctx.fillStyle = '#9c7b3b';
    }
    // Left & right pins
    for (let y = 78; y <= 586; y += 28) {
      ctx.fillRect(20, y, pinW - 2, pinH + 5);
      ctx.fillRect(1028, y, pinW - 2, pinH + 5);
      ctx.fillStyle = '#d4af63';
      ctx.fillRect(21, y + 1, 3, pinH + 3);
      ctx.fillRect(1036, y + 1, 3, pinH + 3);
      ctx.fillStyle = '#9c7b3b';
    }

    // Corner mounting fiducials & Pin-1 marker
    const corners = [[52, 44], [1008, 44], [52, 624], [1008, 624]];
    for (const [cx, cy] of corners) {
      ctx.beginPath();
      ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#0c1015';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(212, 175, 99, 0.45)';
      ctx.stroke();
    }
    // Pin-1 triangle chamfer
    ctx.beginPath();
    ctx.moveTo(46, 56);
    ctx.lineTo(64, 56);
    ctx.lineTo(46, 74);
    ctx.closePath();
    ctx.fillStyle = '#d4af63';
    ctx.globalAlpha = 0.72;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  drawSiliconDie(ctx) {
    // Machined die cavity
    roundRectPath(ctx, 68, 56, 924, 566, 10);
    const dieGrad = ctx.createLinearGradient(68, 56, 992, 622);
    dieGrad.addColorStop(0, '#0d1218');
    dieGrad.addColorStop(0.5, '#0b1015');
    dieGrad.addColorStop(1, '#090d12');
    ctx.fillStyle = dieGrad;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.25)';
    ctx.stroke();

    // Subtle etched lithography grid
    ctx.save();
    roundRectPath(ctx, 68, 56, 924, 566, 10);
    ctx.clip();

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.038)';
    ctx.lineWidth = 1;
    for (let x = 80; x < 992; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 56);
      ctx.lineTo(x + 0.5, 622);
      ctx.stroke();
    }
    for (let y = 68; y < 622; y += 24) {
      ctx.beginPath();
      ctx.moveTo(68, y + 0.5);
      ctx.lineTo(992, y + 0.5);
      ctx.stroke();
    }

    // Subtle thermal activity bloom on recently active silicon blocks
    const heat = this.snapshot?.heatMap || {};
    for (const [id, intensity] of Object.entries(heat)) {
      const b = BLOCKS[id];
      if (!b || intensity < 0.05) continue;
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      const r = Math.max(b.w, b.h) * 0.85;
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
      const isAlu = id === 'ALU';
      g.addColorStop(0, isAlu
        ? `rgba(46, 230, 214, ${intensity * 0.14})`
        : `rgba(245, 166, 35, ${intensity * 0.08})`);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }

    ctx.restore();
  }

  drawContainers(ctx, snap) {
    const active = new Set(snap?.activeBlocks || []);

    for (const [id, c] of Object.entries(CONTAINERS)) {
      const isLit = (id === 'CU' && (active.has('IR') || active.has('DEC') || active.has('SEQ')))
        || (id === 'REGS' && active.has('REGS'));
      roundRectPath(ctx, c.x, c.y, c.w, c.h, 8);
      ctx.fillStyle = isLit ? 'rgba(30, 41, 59, 0.36)' : 'rgba(15, 22, 30, 0.42)';
      ctx.fill();
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = isLit ? 'rgba(245, 166, 35, 0.42)' : 'rgba(148, 163, 184, 0.18)';
      ctx.stroke();
      ctx.restore();

      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.fillStyle = isLit ? 'rgba(245, 189, 85, 0.9)' : 'rgba(148, 163, 184, 0.56)';
      ctx.textAlign = 'left';
      ctx.fillText(c.label, c.x + 12, c.y + 18);
    }
  }

  drawBusBackbones(ctx, snap) {
    const buses = [
      { y: 248, x1: 112, x2: 960, type: 'ctrl', name: 'CONTROL BUS', active: (snap?.busActivity?.ctrl || 0) > 0 },
      { y: 270, x1: 112, x2: 960, type: 'data', name: 'DATA BUS', active: (snap?.busActivity?.data || 0) > 0 || (snap?.busActivity?.wb || 0) > 0 },
      { y: 292, x1: 112, x2: 960, type: 'addr', name: 'ADDRESS BUS', active: (snap?.busActivity?.addr || 0) > 0 },
    ];

    for (const bus of buses) {
      const col = SIGNAL_COLORS[bus.type];
      const dim = this.signalFilter && this.signalFilter !== bus.type;
      ctx.save();
      ctx.globalAlpha = dim ? 0.18 : 1;

      // Double-rail metallic bus channel
      ctx.strokeStyle = bus.active ? col.soft : 'rgba(51, 65, 85, 0.42)';
      ctx.lineWidth = bus.active ? 7 : 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bus.x1, bus.y);
      ctx.lineTo(bus.x2, bus.y);
      ctx.stroke();

      ctx.strokeStyle = bus.active ? col.core : 'rgba(71, 85, 105, 0.38)';
      ctx.lineWidth = bus.active ? 1.8 : 1;
      ctx.beginPath();
      ctx.moveTo(bus.x1, bus.y - 1.5);
      ctx.lineTo(bus.x2, bus.y - 1.5);
      ctx.moveTo(bus.x1, bus.y + 1.5);
      ctx.lineTo(bus.x2, bus.y + 1.5);
      ctx.stroke();

      // Tiny crisp bus label etched on far left
      ctx.font = '600 8.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = bus.active ? col.core : 'rgba(148, 163, 184, 0.45)';
      ctx.textAlign = 'left';
      ctx.fillText(bus.name, 114, bus.y - 6);
      ctx.restore();
    }
  }

  drawInactiveTraces(ctx) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const [id, t] of Object.entries(TRACES)) {
      if (id === 'alu_internal_loop') continue;
      const dim = this.signalFilter && this.signalFilter !== t.type;
      ctx.globalAlpha = dim ? 0.16 : 1;
      tracePolyline(ctx, t.pts);
      ctx.strokeStyle = '#1b2430';
      ctx.lineWidth = 2.6;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(100, 116, 139, 0.18)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Tiny via pads at endpoints
      const start = t.pts[0];
      const end = t.pts[t.pts.length - 1];
      ctx.fillStyle = '#24303e';
      for (const [px, py] of [start, end]) {
        ctx.beginPath();
        ctx.arc(px, py, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawActiveTracesAndPulses(ctx, snap, prog, now) {
    if (!snap || !snap.pulses || snap.pulses.length === 0) return;

    // Highlight any traces connected to selected unit subtly even when idle
    const pulses = snap.pulses;
    const pulsePackets = [];

    for (const p of pulses) {
      const trace = TRACES[p.traceId];
      if (!trace) continue;
      const col = SIGNAL_COLORS[p.type] || SIGNAL_COLORS.data;
      if (this.signalFilter && this.signalFilter !== p.type && p.type !== 'err') continue;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Soft ambient glow halo
      tracePolyline(ctx, trace.pts);
      ctx.strokeStyle = col.glow;
      ctx.lineWidth = 8.5;
      ctx.globalAlpha = this.reducedMotion ? 0.48 : 0.34 + 0.16 * Math.sin(now * 0.008);
      ctx.stroke();

      // Crisp bright inner core
      tracePolyline(ctx, trace.pts);
      ctx.strokeStyle = col.core;
      ctx.lineWidth = 2.4;
      ctx.globalAlpha = 0.96;
      ctx.stroke();

      // Animated traveling current wave
      if (!this.reducedMotion) {
        tracePolyline(ctx, trace.pts);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([8, 18]);
        ctx.lineDashOffset = -(now * 0.065);
        ctx.globalAlpha = 0.72;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Glowing terminal contact vias
      const [sx, sy] = trace.pts[0];
      const [ex, ey] = trace.pts[trace.pts.length - 1];
      ctx.fillStyle = col.core;
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
      ctx.arc(ex, ey, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Collect traveling packet for foreground draw
      const packetFrac = this.reducedMotion ? 0.52 : (0.1 + 0.85 * easeOutCubic(prog));
      const pos = pointOnTrace(p.traceId, packetFrac);
      const trailPos = pointOnTrace(p.traceId, Math.max(0, packetFrac - 0.14));
      pulsePackets.push({ pos, trailPos, col, label: p.label, bits: p.bits, traceId: p.traceId });
    }

    // Draw electron spark heads + crisp value pills above traces
    for (const pkt of pulsePackets) {
      if (pkt.traceId === 'alu_internal_loop') continue;
      ctx.save();

      // Electron comet head
      const g = ctx.createRadialGradient(pkt.pos.x, pkt.pos.y, 1, pkt.pos.x, pkt.pos.y, 13);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.28, pkt.col.core);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pkt.pos.x, pkt.pos.y, 13, 0, Math.PI * 2);
      ctx.fill();

      // Compact signal label pill
      if (pkt.label) {
        ctx.font = '600 9.5px "IBM Plex Mono", monospace';
        const tw = ctx.measureText(pkt.label).width;
        const pw = tw + 10;
        const ph = 16;
        let px = pkt.pos.x - pw / 2;
        let py = pkt.pos.y - 23;
        if (pkt.traceId === 'alu_to_flags') {
          px = pkt.pos.x + 12;
          py = pkt.pos.y - ph / 2;
        } else if (pkt.traceId === 'ctrl_halt') {
          px = pkt.pos.x - pw / 2 - 12;
          py = pkt.pos.y + 9;
        }
        px = Math.max(74, Math.min(978 - pw, px));
        py = Math.max(60, Math.min(606 - ph, py));

        roundRectPath(ctx, px, py, pw, ph, 4);
        ctx.fillStyle = 'rgba(10, 14, 20, 0.92)';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = pkt.col.core;
        ctx.stroke();

        ctx.fillStyle = pkt.col.core;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pkt.label, px + pw / 2, py + ph / 2 + 0.5);
      }

      ctx.restore();
    }
  }

  drawBlockShell(ctx, id, b, { active = false, accent = '#2ee6d6', selected = false, hovered = false } = {}) {
    ctx.save();

    if (active || selected) {
      ctx.shadowColor = active ? accent : '#94a3b8';
      ctx.shadowBlur = active ? 18 : 10;
    }

    roundRectPath(ctx, b.x, b.y, b.w, b.h, 7);
    const bg = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    if (active) {
      bg.addColorStop(0, '#182330');
      bg.addColorStop(1, '#101822');
    } else {
      bg.addColorStop(0, '#121821');
      bg.addColorStop(1, '#0d1219');
    }
    ctx.fillStyle = bg;
    ctx.fill();

    ctx.lineWidth = active || selected ? 1.8 : hovered ? 1.4 : 1;
    ctx.strokeStyle = active
      ? accent
      : selected
        ? '#e2e8f0'
        : hovered
          ? 'rgba(148, 163, 184, 0.65)'
          : 'rgba(100, 116, 139, 0.28)';
    ctx.stroke();
    ctx.restore();
  }

  drawBitStrip(ctx, x, y, bits, color = '#2ee6d6', active = false, cellW = 10, gap = 2.5) {
    const startX = x;
    for (let i = 0; i < bits.length; i++) {
      const on = bits[i] === '1';
      ctx.fillStyle = on
        ? (active ? color : 'rgba(46, 230, 214, 0.72)')
        : 'rgba(30, 41, 59, 0.85)';
      roundRectPath(ctx, startX + i * (cellW + gap), y, cellW, 6.5, 1.5);
      ctx.fill();
      if (on && active) {
        ctx.save();
        ctx.shadowColor = color;
        ctx.shadowBlur = 5;
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.55;
        ctx.fillRect(startX + i * (cellW + gap) + 2, y + 1.5, cellW - 4, 2);
        ctx.restore();
      }
    }
  }

  drawBlocks(ctx, snap, now) {
    const active = new Set(snap?.activeBlocks || []);
    const bitWidth = snap?.bitWidth || 8;
    const isErr = Boolean(snap?.isError);

    // 1. CLK
    {
      const b = BLOCKS.CLK;
      const on = active.has('CLK');
      this.drawBlockShell(ctx, 'CLK', b, {
        active: on,
        accent: SIGNAL_COLORS.clk.core,
        selected: this.selectedUnit === 'CLK',
        hovered: this.hoveredUnit === 'CLK',
      });
      this.drawBlockHeader(ctx, b, on ? '#f1f5f9' : '#cbd5e1');

      // Live square-wave graphic
      const wx = b.x + 16;
      const wy = b.y + 52;
      const waveOffset = this.reducedMotion ? 0 : (now * 0.04) % 24;
      ctx.save();
      ctx.beginPath();
      ctx.rect(wx, wy - 16, b.w - 32, 32);
      ctx.clip();
      ctx.strokeStyle = on ? '#e2e8f0' : 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = on ? 2 : 1.4;
      ctx.beginPath();
      for (let i = -24; i < b.w; i += 24) {
        const px = wx + i + waveOffset;
        ctx.moveTo(px, wy + 7);
        ctx.lineTo(px, wy - 7);
        ctx.lineTo(px + 12, wy - 7);
        ctx.lineTo(px + 12, wy + 7);
        ctx.lineTo(px + 24, wy + 7);
      }
      ctx.stroke();
      ctx.restore();

      ctx.font = '500 9.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = on ? '#e2e8f0' : '#64748b';
      ctx.textAlign = 'center';
      ctx.fillText(`CYC ${String(snap?.cycle || 0).padStart(2, '0')}`, b.x + b.w / 2, b.y + 75);
    }

    // 2. PC
    {
      const b = BLOCKS.PC;
      const on = active.has('PC');
      this.drawBlockShell(ctx, 'PC', b, {
        active: on,
        accent: SIGNAL_COLORS.addr.core,
        selected: this.selectedUnit === 'PC',
        hovered: this.hoveredUnit === 'PC',
      });
      this.drawBlockHeader(ctx, b, on ? SIGNAL_COLORS.addr.core : '#cbd5e1');

      const pcVal = snap?.pc ?? 0;
      ctx.font = '600 18px "IBM Plex Mono", monospace';
      ctx.fillStyle = on ? '#dbeafe' : '#e2e8f0';
      ctx.textAlign = 'center';
      ctx.fillText(toHex(pcVal, 2), b.x + b.w / 2, b.y + 56);

      this.drawBitStrip(ctx, b.x + 28, b.y + 66, toBin(pcVal, 4), SIGNAL_COLORS.addr.core, on, 14, 4);
    }

    // 3. MAR
    {
      const b = BLOCKS.MAR;
      const on = active.has('MAR');
      this.drawBlockShell(ctx, 'MAR', b, {
        active: on,
        accent: SIGNAL_COLORS.addr.core,
        selected: this.selectedUnit === 'MAR',
        hovered: this.hoveredUnit === 'MAR',
      });
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.fillStyle = on ? SIGNAL_COLORS.addr.core : '#94a3b8';
      ctx.textAlign = 'left';
      ctx.fillText('MAR', b.x + 12, b.y + 20);
      ctx.font = '600 14px "IBM Plex Mono", monospace';
      ctx.fillStyle = on ? '#dbeafe' : '#e2e8f0';
      ctx.textAlign = 'right';
      ctx.fillText(toHex(snap?.mar ?? 0, 2), b.x + b.w - 12, b.y + 29);
      ctx.font = '500 8.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#64748b';
      ctx.textAlign = 'left';
      ctx.fillText('ADDR LATCH', b.x + 12, b.y + 34);
    }

    // 4. IR
    {
      const b = BLOCKS.IR;
      const on = active.has('IR');
      this.drawBlockShell(ctx, 'IR', b, {
        active: on,
        accent: SIGNAL_COLORS.data.core,
        selected: this.selectedUnit === 'IR',
        hovered: this.hoveredUnit === 'IR',
      });
      this.drawBlockHeader(ctx, b, on ? SIGNAL_COLORS.data.core : '#cbd5e1');

      ctx.font = '600 13.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = on ? '#ccfbf1' : '#e2e8f0';
      ctx.textAlign = 'center';
      ctx.fillText(snap?.ir || '0x0000', b.x + b.w / 2, b.y + 54);

      ctx.font = '500 10px "IBM Plex Mono", monospace';
      ctx.fillStyle = on ? SIGNAL_COLORS.data.core : '#94a3b8';
      const asmShort = (snap?.irAsm || 'IDLE').slice(0, 14);
      ctx.fillText(asmShort, b.x + b.w / 2, b.y + 74);
    }

    // 5. DEC
    {
      const b = BLOCKS.DEC;
      const on = active.has('DEC');
      this.drawBlockShell(ctx, 'DEC', b, {
        active: on,
        accent: SIGNAL_COLORS.ctrl.core,
        selected: this.selectedUnit === 'DEC',
        hovered: this.hoveredUnit === 'DEC',
      });
      this.drawBlockHeader(ctx, b, on ? SIGNAL_COLORS.ctrl.core : '#cbd5e1');

      // Mini logic gate icon matrix
      const gx = b.x + 15;
      const gy = b.y + 42;
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
          const lit = on && ((Math.floor(now / 140) + row + col) % 2 === 0);
          ctx.fillStyle = lit ? SIGNAL_COLORS.ctrl.core : 'rgba(51, 65, 85, 0.65)';
          roundRectPath(ctx, gx + col * 16, gy + row * 12, 11, 7, 2);
          ctx.fill();
        }
      }
    }

    // 6. SEQ
    {
      const b = BLOCKS.SEQ;
      const on = active.has('SEQ');
      this.drawBlockShell(ctx, 'SEQ', b, {
        active: on,
        accent: isErr ? SIGNAL_COLORS.err.core : SIGNAL_COLORS.ctrl.core,
        selected: this.selectedUnit === 'SEQ',
        hovered: this.hoveredUnit === 'SEQ',
      });
      this.drawBlockHeader(ctx, b, on ? (isErr ? SIGNAL_COLORS.err.core : SIGNAL_COLORS.ctrl.core) : '#cbd5e1');

      // Active phase ring dot indicator
      const phases = ['FETCH', 'DECODE', 'EXECUTE', 'MEMORY', 'WRITEBACK'];
      const activePhaseIdx = phases.indexOf(snap?.phase);
      for (let i = 0; i < phases.length; i++) {
        const py = b.y + 39 + i * 10;
        const lit = i === activePhaseIdx;
        ctx.fillStyle = lit ? (isErr ? SIGNAL_COLORS.err.core : SIGNAL_COLORS.ctrl.core) : 'rgba(51, 65, 85, 0.6)';
        ctx.beginPath();
        ctx.arc(b.x + 18, py, lit ? 3.5 : 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '600 7.5px "IBM Plex Mono", monospace';
        ctx.fillStyle = lit ? '#f8fafc' : '#64748b';
        ctx.textAlign = 'left';
        ctx.fillText(phases[i].slice(0, 4), b.x + 26, py + 2.5);
      }
    }

    // 7. OUTPUT PORT
    {
      const b = BLOCKS.OUT;
      const on = active.has('OUT') || snap?.isDone;
      const col = isErr ? SIGNAL_COLORS.err.core : SIGNAL_COLORS.wb.core;
      this.drawBlockShell(ctx, 'OUT', b, {
        active: on,
        accent: col,
        selected: this.selectedUnit === 'OUT',
        hovered: this.hoveredUnit === 'OUT',
      });
      this.drawBlockHeader(ctx, b, on ? col : '#cbd5e1');

      const outVal = snap?.isError ? 'DIV/0' : snap?.isDone ? fmtShort(snap.result) : fmtShort(snap?.regs?.[3] ?? 0);
      ctx.font = '600 26px "IBM Plex Mono", monospace';
      ctx.fillStyle = on ? (isErr ? '#fecdd3' : '#d1fae5') : '#e2e8f0';
      ctx.textAlign = 'right';
      ctx.fillText(outVal, b.x + b.w - 16, b.y + 62);

      const outNum = snap?.isDone && Number.isFinite(snap.result) ? Math.trunc(snap.result) : (snap?.regs?.[3] ?? 0);
      this.drawBitStrip(ctx, b.x + 16, b.y + 52, toBin(outNum, 8), col, on, 9, 2.5);

      ctx.font = '500 9px "IBM Plex Mono", monospace';
      ctx.fillStyle = on ? col : '#64748b';
      ctx.textAlign = 'left';
      ctx.fillText(isErr ? 'FAULT TRAP' : snap?.isDone ? 'COMMITTED' : 'WAITING', b.x + 16, b.y + 73);
    }

    // 8. MDR
    {
      const b = BLOCKS.MDR;
      const on = active.has('MDR');
      this.drawBlockShell(ctx, 'MDR', b, {
        active: on,
        accent: SIGNAL_COLORS.data.core,
        selected: this.selectedUnit === 'MDR',
        hovered: this.hoveredUnit === 'MDR',
      });
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.fillStyle = on ? SIGNAL_COLORS.data.core : '#94a3b8';
      ctx.textAlign = 'left';
      ctx.fillText('MDR', b.x + 12, b.y + 20);
      ctx.font = '500 8.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#64748b';
      ctx.fillText('DATA BUFFER', b.x + 12, b.y + 34);
      ctx.font = '600 14px "IBM Plex Mono", monospace';
      ctx.fillStyle = on ? '#ccfbf1' : '#e2e8f0';
      ctx.textAlign = 'right';
      ctx.fillText(toHex(snap?.mdr ?? 0, 4), b.x + b.w - 12, b.y + 29);
    }

    // 9. Register File R0..R3
    const regs = snap?.regs || [0, 0, 0, 0];
    ['R0', 'R1', 'R2', 'R3'].forEach((id, i) => {
      const b = BLOCKS[id];
      const on = active.has(id);
      const val = regs[i] ?? 0;
      const intVal = Math.trunc(val);
      const isOut = id === 'R2' || id === 'R3';
      const accent = on ? (isOut ? SIGNAL_COLORS.wb.core : SIGNAL_COLORS.data.core) : '#2ee6d6';

      this.drawBlockShell(ctx, id, b, {
        active: on,
        accent,
        selected: this.selectedUnit === id,
        hovered: this.hoveredUnit === id,
      });

      // Name & role
      ctx.font = '600 12px "IBM Plex Mono", monospace';
      ctx.fillStyle = on ? accent : '#e2e8f0';
      ctx.textAlign = 'left';
      ctx.fillText(id, b.x + 12, b.y + 20);

      ctx.font = '500 9px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#64748b';
      ctx.fillText(REG_ROLES[id], b.x + 36, b.y + 20);

      // Value decimal + hex
      ctx.font = '600 15px "IBM Plex Mono", monospace';
      ctx.fillStyle = on ? '#f8fafc' : '#cbd5e1';
      ctx.textAlign = 'right';
      ctx.fillText(fmtShort(val), b.x + b.w - 12, b.y + 22);

      // Live binary LED strip (8-bit crisp cells, or 12-bit compact if 16-bit active)
      const binStr = toBin(intVal, bitWidth === 16 ? 12 : 8);
      const cellW = bitWidth === 16 ? 8 : 11.5;
      const gap = bitWidth === 16 ? 2 : 3;
      this.drawBitStrip(ctx, b.x + 12, b.y + 34, binStr, accent, on, cellW, gap);

      ctx.font = '500 9.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = on ? accent : '#64748b';
      ctx.textAlign = 'right';
      ctx.fillText(toHex(intVal, bitWidth === 16 ? 4 : 2), b.x + b.w - 12, b.y + 41);
    });
  }

  drawBlockHeader(ctx, b, color) {
    ctx.font = '600 11.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.fillText(b.title, b.x + 12, b.y + 19);

    if (b.w >= 110) {
      ctx.font = '500 8px "IBM Plex Mono", monospace';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.52)';
      ctx.textAlign = 'right';
      ctx.fillText(b.sub, b.x + b.w - 10, b.y + 18);
    }
  }

  drawAlu(ctx, snap, now) {
    const b = BLOCKS.ALU;
    const on = (snap?.activeBlocks || []).includes('ALU');
    const isErr = Boolean(snap?.isError && on);
    const activeOp = snap?.alu?.activeOp;
    const accent = isErr ? SIGNAL_COLORS.err.core : SIGNAL_COLORS.data.core;

    // Iconic V-notched ALU silhouette
    ctx.save();
    if (on || this.selectedUnit === 'ALU') {
      ctx.shadowColor = on ? accent : '#94a3b8';
      ctx.shadowBlur = on ? 26 : 12;
    }

    const drawAluPoly = () => {
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x + b.w - 42, b.y + 38);
      ctx.lineTo(b.x + b.w, b.y + b.h / 2);
      ctx.lineTo(b.x + b.w - 42, b.y + b.h - 38);
      ctx.lineTo(b.x, b.y + b.h);
      ctx.lineTo(b.x, b.y + b.h / 2 + 22);
      ctx.lineTo(b.x + 30, b.y + b.h / 2);
      ctx.lineTo(b.x, b.y + b.h / 2 - 22);
      ctx.closePath();
    };

    drawAluPoly();
    const grad = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
    if (on) {
      grad.addColorStop(0, isErr ? '#2b151c' : '#132631');
      grad.addColorStop(1, '#0d1620');
    } else {
      grad.addColorStop(0, '#141b25');
      grad.addColorStop(1, '#0e131b');
    }
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = on || this.selectedUnit === 'ALU' ? 2 : 1.1;
    ctx.strokeStyle = on
      ? accent
      : this.hoveredUnit === 'ALU'
        ? 'rgba(148, 163, 184, 0.7)'
        : 'rgba(100, 116, 139, 0.34)';
    ctx.stroke();
    ctx.restore();

    // Title inside ALU
    ctx.font = '600 13px "IBM Plex Mono", monospace';
    ctx.fillStyle = on ? accent : '#cbd5e1';
    ctx.textAlign = 'left';
    ctx.fillText('ALU', b.x + 18, b.y + 30);

    // Input port labels A & B
    ctx.font = '600 9.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = on ? '#99f6e4' : '#64748b';
    ctx.fillText('A', b.x + 10, b.y + 56);
    ctx.fillText('B', b.x + 10, b.y + 148);

    // Internal sub-circuit lanes: ADD, SUB, MUL, DIV
    const units = [
      { key: 'adder',      sym: '+', name: 'ADD' },
      { key: 'subtractor', sym: '−', name: 'SUB' },
      { key: 'multiplier', sym: '×', name: 'MUL' },
      { key: 'divider',    sym: '÷', name: 'DIV' },
    ];

    const ux = b.x + 48;
    const uw = 132;
    units.forEach((u, i) => {
      const uy = b.y + 48 + i * 28;
      const isActiveSub = on && (activeOp === u.key || (activeOp === 'modulo' && u.key === 'divider'));
      roundRectPath(ctx, ux, uy, uw, 21, 4);
      ctx.fillStyle = isActiveSub
        ? (isErr ? 'rgba(251, 113, 133, 0.25)' : 'rgba(46, 230, 214, 0.2)')
        : 'rgba(15, 23, 42, 0.52)';
      ctx.fill();
      ctx.lineWidth = isActiveSub ? 1.4 : 0.8;
      ctx.strokeStyle = isActiveSub ? accent : 'rgba(100, 116, 139, 0.22)';
      ctx.stroke();

      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.fillStyle = isActiveSub ? '#f8fafc' : '#64748b';
      ctx.textAlign = 'left';
      ctx.fillText(`${u.sym}  ${u.name}`, ux + 10, uy + 14);

      // Animated ripple-carry gate LEDs inside the active sub-circuit!
      for (let g = 0; g < 4; g++) {
        const wave = Math.floor(now / 110) % 4;
        const lit = isActiveSub && (this.reducedMotion || wave === g || wave === (g + 1) % 4);
        ctx.fillStyle = lit ? accent : 'rgba(51, 65, 85, 0.55)';
        ctx.beginPath();
        ctx.arc(ux + uw - 44 + g * 10, uy + 10.5, lit ? 2.6 : 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    });

      // Live ALU readout near bottom
    if (snap?.alu?.subText) {
      ctx.font = '500 9.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = isErr ? SIGNAL_COLORS.err.core : (on ? '#99f6e4' : '#64748b');
      ctx.textAlign = 'center';
      ctx.fillText(snap.alu.subText.slice(0, 26), b.x + b.w / 2 - 12, b.y + b.h - 22);
    }
  }

  drawFlags(ctx, snap) {
    const b = BLOCKS.FLAGS;
    const on = (snap?.activeBlocks || []).includes('FLAGS');
    const flags = snap?.flags || { Z: 0, C: 0, N: 0, V: 0 };
    const isErr = Boolean(snap?.isError);

    this.drawBlockShell(ctx, 'FLAGS', b, {
      active: on,
      accent: isErr ? SIGNAL_COLORS.err.core : SIGNAL_COLORS.wb.core,
      selected: this.selectedUnit === 'FLAGS',
      hovered: this.hoveredUnit === 'FLAGS',
    });

    ctx.font = '600 9.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = on ? '#d1fae5' : '#94a3b8';
    ctx.textAlign = 'left';
    ctx.fillText('STATUS FLAGS', b.x + 12, b.y + 18);

    const items = [
      { k: 'Z', label: 'ZERO', val: flags.Z, col: '#2ee6d6' },
      { k: 'C', label: 'CARRY', val: flags.C, col: '#f5a623' },
      { k: 'N', label: 'NEG', val: flags.N, col: '#60a5fa' },
      { k: 'V', label: 'OVFL', val: flags.V, col: '#fb7185' },
    ];

    items.forEach((item, i) => {
      const fx = b.x + 12 + i * 60;
      const fy = b.y + 26;
      const lit = item.val === 1;
      roundRectPath(ctx, fx, fy, 52, 27, 4);
      ctx.fillStyle = lit ? `${item.col}26` : 'rgba(15, 23, 42, 0.65)';
      ctx.fill();
      ctx.lineWidth = lit ? 1.4 : 0.8;
      ctx.strokeStyle = lit ? item.col : 'rgba(100, 116, 139, 0.25)';
      ctx.stroke();

      ctx.font = '600 10.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = lit ? item.col : '#64748b';
      ctx.textAlign = 'center';
      ctx.fillText(`${item.k}:${item.val}`, fx + 26, fy + 14);
      ctx.font = '500 7px "IBM Plex Mono", monospace';
      ctx.fillStyle = lit ? '#e2e8f0' : '#475569';
      ctx.fillText(item.label, fx + 26, fy + 23);
    });
  }

  drawRam(ctx, snap) {
    const b = BLOCKS.RAM;
    const on = (snap?.activeBlocks || []).includes('RAM');
    this.drawBlockShell(ctx, 'RAM', b, {
      active: on,
      accent: SIGNAL_COLORS.addr.core,
      selected: this.selectedUnit === 'RAM',
      hovered: this.hoveredUnit === 'RAM',
    });
    this.drawBlockHeader(ctx, b, on ? SIGNAL_COLORS.addr.core : '#cbd5e1');

    const mem = snap?.memory || [];
    const activeAddr = snap?.activeMemAddr;
    const cols = 2;
    const cellW = 94;
    const cellH = 26;
    const gapX = 8;
    const gapY = 4;
    const startX = b.x + 12;
    const startY = b.y + 30;

    for (let i = 0; i < 16; i++) {
      const cell = mem[i] || { addr: i, label: '--', hex: '0x0000', kind: 'empty' };
      const col = i % cols;
      const row = Math.floor(i / cols);
      const cx = startX + col * (cellW + gapX);
      const cy = startY + row * (cellH + gapY);
      const isHot = activeAddr === i;

      roundRectPath(ctx, cx, cy, cellW, cellH, 3.5);
      if (isHot) {
        ctx.fillStyle = cell.kind === 'out' ? 'rgba(52, 211, 153, 0.22)' : 'rgba(96, 165, 250, 0.24)';
      } else if (cell.kind === 'out') {
        ctx.fillStyle = 'rgba(52, 211, 153, 0.08)';
      } else if (cell.kind === 'code') {
        ctx.fillStyle = 'rgba(30, 41, 59, 0.62)';
      } else {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
      }
      ctx.fill();

      ctx.lineWidth = isHot ? 1.4 : 0.7;
      ctx.strokeStyle = isHot
        ? (cell.kind === 'out' ? SIGNAL_COLORS.wb.core : SIGNAL_COLORS.addr.core)
        : cell.kind === 'out'
          ? 'rgba(52, 211, 153, 0.35)'
          : 'rgba(100, 116, 139, 0.2)';
      ctx.stroke();

      ctx.font = '500 8px "IBM Plex Mono", monospace';
      ctx.fillStyle = isHot ? '#e2e8f0' : '#64748b';
      ctx.textAlign = 'left';
      ctx.fillText(toHex(i, 2), cx + 5, cy + 11);

      ctx.font = '600 8.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = isHot
        ? (cell.kind === 'out' ? '#a7f3d0' : '#bae6fd')
        : cell.kind === 'code'
          ? '#cbd5e1'
          : cell.kind === 'out'
            ? '#6ee7b7'
            : '#475569';
      ctx.textAlign = 'right';
      ctx.fillText((cell.label || '--').slice(0, 6), cx + cellW - 5, cy + 11);

      ctx.font = '500 8px "IBM Plex Mono", monospace';
      ctx.fillStyle = isHot ? '#f8fafc' : '#64748b';
      ctx.textAlign = 'right';
      ctx.fillText((cell.hex || '').slice(0, 6), cx + cellW - 5, cy + 21);
    }
  }

  drawDieMarkings(ctx, snap) {
    ctx.font = '500 9.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.36)';
    ctx.textAlign = 'left';
    ctx.fillText('SP-8/16 CORE  ·  VON NEUMANN SCALAR DATAPATH  ·  REV 1.0', 96, 610);

    ctx.textAlign = 'right';
    const modeLabel = snap?.bitWidth === 16 ? '16-BIT WIDE' : '8-BIT ALU';
    ctx.fillText(modeLabel, 964, 610);
  }
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}
