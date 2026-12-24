/**
 * SiliconPath Phase 2 — Parallel SIMD/SIMT GPU Visualizer
 * Pure high-DPI HTML5 Canvas architecture view matching SiliconPath's
 * obsidian-graphite hardware aesthetic. Shows big-picture SIMT execution:
 * Host Command Queue, Warp Scheduler / Dispatcher, 4 SIMD Execution Blocks
 * (32 parallel ALU lanes with lightning waves & divergent branch masking),
 * Shared L1 SRAM, Texture / Register File, L2/HBM Memory Controller,
 * and Output Framebuffer.
 */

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

export const GPU_UNIT_INFO = {
  CMD: {
    name: 'Host Command Queue',
    role: 'Draw & compute ingress',
    desc: 'Receives batched GPU commands (pixel shade tiles, compute dispatches, kernel grids) from the host CPU ring buffer and queues them for warp launch.',
  },
  SCHED: {
    name: 'Warp Scheduler / Dispatcher',
    role: 'SIMT issue & mask control',
    desc: 'Issues one instruction across an entire 32-lane warp in lockstep. Tracks the active execution mask so divergent branches disable lanes cleanly without stalling the chip.',
  },
  SIMD: {
    name: 'SIMD Execution Array (32 Lanes)',
    role: 'Parallel compute fabric',
    desc: 'Four 8-lane SIMD blocks running the same shader or kernel instruction simultaneously on 32 independent pixels, vector elements, or rays.',
  },
  SIMD0: {
    name: 'SIMD Block 0 (Lanes 00–07)',
    role: '8 parallel ALU lanes',
    desc: 'Executes lanes 0–7 of the active 32-lane warp. Each lane carries its own register slice while sharing instruction decode and control signals.',
  },
  SIMD1: {
    name: 'SIMD Block 1 (Lanes 08–15)',
    role: '8 parallel ALU lanes',
    desc: 'Executes lanes 8–15 in parallel with Block 0. On divergent rays, individual lanes mask off while their neighbors continue executing.',
  },
  SIMD2: {
    name: 'SIMD Block 2 (Lanes 16–23)',
    role: '8 parallel ALU lanes',
    desc: 'Executes lanes 16–23 in lockstep. Fused multiply-add (FMA) pipelines complete one vector product + accumulate per lane per wave.',
  },
  SIMD3: {
    name: 'SIMD Block 3 (Lanes 24–31)',
    role: '8 parallel ALU lanes',
    desc: 'Executes the final quarter-warp (lanes 24–31), completing 32 parallel operations every single issue wave.',
  },
  SRAM: {
    name: 'Shared L1 SRAM',
    role: 'On-chip tile reuse buffer',
    desc: 'Ultra-fast banked scratchpad shared across all four SIMD blocks. Reuses overlapping 3×3 blur halo pixels so HBM is only read once per tile.',
  },
  TEX_REG: {
    name: 'Texture / Register File',
    role: 'Operand & sampler banks',
    desc: 'High-bandwidth vector register banks feeding all 32 lanes alongside a filtered texture cache for UV sampling and constant broadcasts.',
  },
  HBM: {
    name: 'L2 / HBM VRAM Controller',
    role: 'Off-chip streaming bandwidth',
    desc: 'Coalesces 32-lane memory requests into wide L2 cache lines and 4-channel HBM3 bursts, hiding DRAM latency with massive throughput.',
  },
  FB: {
    name: 'Output Framebuffer',
    role: 'Raster & result commit',
    desc: 'Receives completed shaded pixels, blurred image tiles, or reduced vector chunks as emerald writeback bursts commit to display memory.',
  },
};

// ---------------------------------------------------------------------------
// Helper to construct concise 32-lane mask states
// ---------------------------------------------------------------------------
function makeMask(fn) {
  const arr = new Array(32);
  for (let i = 0; i < 32; i++) arr[i] = fn(i);
  return arr;
}

const ALL_IDLE = makeMask(() => 'idle');
const ALL_ACTIVE = makeMask(() => 'active');
const ALL_DONE = makeMask(() => 'done');
const ALL_HALO = makeMask((i) => (i % 8 === 0 || i % 8 === 7 || i < 8 || i >= 24 ? 'halo' : 'active'));
const HALF_FIRST_WAVE = makeMask((i) => (i < 16 ? 'done' : 'active'));

// Ray divergence mask: 19 lanes hit geometry (Branch A), 13 miss to sky (Branch B)
const RAY_HIT_BOOL = [
  1, 1, 1, 0, 0, 1, 1, 1,
  1, 1, 0, 0, 0, 0, 1, 1,
  1, 0, 0, 1, 1, 1, 0, 1,
  0, 0, 1, 1, 1, 1, 0, 0,
];
const RAY_HIT_MASK = RAY_HIT_BOOL.map((hit) => (hit ? 'active' : 'masked'));
const RAY_MISS_MASK = RAY_HIT_BOOL.map((hit) => (hit ? 'masked' : 'active'));

const RAY_HIT_COUNT = RAY_HIT_BOOL.filter(Boolean).length;
const RAY_MISS_COUNT = 32 - RAY_HIT_COUNT;

// ---------------------------------------------------------------------------
// Big-Picture Concise GPU Workloads (7–8 steps each)
// Phases MUST be uppercase: 'FETCH' | 'DECODE' | 'EXECUTE' | 'MEMORY' | 'WRITEBACK'
// ---------------------------------------------------------------------------
export const GPU_WORKLOADS = [
  {
    id: 'pixel-shader',
    label: 'Pixel Shader (64px)',
    opcode: 'FRAG.SHADE · 32-LANE × 2',
    summary: 'Dispatches a 64-pixel tile in two back-to-back 32-lane SIMT waves, shading lighting and texture samples across all 4 SIMD blocks in lockstep.',
    metrics: [
      { label: 'Pixels / tile', value: '64 px' },
      { label: 'Active lanes', value: '32 / 32' },
      { label: 'Throughput', value: '2 waves' },
      { label: 'Precision', value: 'FP16 RGBA' },
    ],
    steps: [
      {
        cycle: 1,
        totalSteps: 7,
        phase: 'FETCH',
        narration: 'Host Command Queue pushes a 64-pixel fragment batch (8×8 screen tile) and binds the compiled pixel shader program.',
        activeUnits: ['CMD', 'SCHED'],
        activeTraces: ['cmd_to_sched', 'cmd_clk'],
        pulses: [
          { traceId: 'cmd_to_sched', type: 'ctrl', label: 'DRAW 64px' },
          { traceId: 'cmd_clk', type: 'clk', label: 'CLK' },
        ],
        laneMask: ALL_IDLE,
        laneMode: 'idle',
        warpState: { activeLanes: 0, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'QUEUE 64PX' },
        sramState: { mode: 'idle', tileLabel: 'IDLE' },
        regState: { label: 'SHADER BIN', occupancy: 0.25, texHit: false },
        hbmState: { dir: 'idle', bw: '—', addr: 'TILE 0xA0' },
        fbState: { progress: 0.05, pattern: 'shader', pass: 0 },
        badge: 'CMD INGRESS',
      },
      {
        cycle: 2,
        totalSteps: 7,
        phase: 'DECODE',
        narration: 'Warp Scheduler splits 64 pixels into two 32-lane warps (Wave 0 & Wave 1) and broadcasts a full 0xFFFFFFFF execution mask.',
        activeUnits: ['SCHED', 'SIMD0', 'SIMD1', 'SIMD2', 'SIMD3'],
        activeTraces: ['sched_to_simd0', 'sched_to_simd1', 'sched_to_simd2', 'sched_to_simd3', 'sched_to_tex'],
        pulses: [
          { traceId: 'sched_to_simd0', type: 'ctrl', label: 'W0 L00-07' },
          { traceId: 'sched_to_simd1', type: 'ctrl', label: 'W0 L08-15' },
          { traceId: 'sched_to_simd2', type: 'ctrl', label: 'W0 L16-23' },
          { traceId: 'sched_to_simd3', type: 'ctrl', label: 'W0 L24-31' },
          { traceId: 'sched_to_tex', type: 'addr', label: 'UV ADDR' },
        ],
        laneMask: ALL_IDLE,
        laneMode: 'idle',
        warpState: { activeLanes: 32, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'MASK 0xFFFFFFFF' },
        sramState: { mode: 'idle', tileLabel: 'READY' },
        regState: { label: 'UV COORDS', occupancy: 0.55, texHit: true },
        hbmState: { dir: 'read', bw: '1.1 TB/s', addr: 'TEX 0x4F' },
        fbState: { progress: 0.08, pattern: 'shader', pass: 0 },
        badge: 'WARP DISPATCH',
      },
      {
        cycle: 3,
        totalSteps: 7,
        phase: 'MEMORY',
        narration: 'L2/HBM streams albedo texels into the Texture/Register File so all 32 pixel lanes receive their color samples simultaneously.',
        activeUnits: ['HBM', 'TEX_REG', 'SIMD0', 'SIMD1', 'SIMD2', 'SIMD3'],
        activeTraces: ['hbm_addr_tex', 'hbm_to_tex', 'tex_to_simd', 'tex_to_simd_low'],
        pulses: [
          { traceId: 'hbm_to_tex', type: 'data', label: 'TEXELS' },
          { traceId: 'tex_to_simd', type: 'data', label: 'RGBA' },
          { traceId: 'tex_to_simd_low', type: 'data', label: 'RGBA' },
        ],
        laneMask: ALL_IDLE,
        laneMode: 'idle',
        warpState: { activeLanes: 32, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'TEX FETCH' },
        sramState: { mode: 'idle', tileLabel: 'BYPASS' },
        regState: { label: 'TEX HIT 96%', occupancy: 0.82, texHit: true },
        hbmState: { dir: 'read', bw: '1.8 TB/s', addr: '0x4F00..7F' },
        fbState: { progress: 0.12, pattern: 'shader', pass: 0 },
        badge: 'TEX STREAM',
      },
      {
        cycle: 4,
        totalSteps: 7,
        phase: 'EXECUTE',
        narration: 'Wave 0 fires: all 32 SIMD ALU lanes shade pixels 0–31 in parallel—normal dot-products, specular lighting, and tone mapping.',
        activeUnits: ['SCHED', 'SIMD0', 'SIMD1', 'SIMD2', 'SIMD3', 'TEX_REG'],
        activeTraces: ['sched_to_simd0', 'sched_to_simd1', 'sched_to_simd2', 'sched_to_simd3', 'tex_to_simd', 'tex_to_simd_low'],
        pulses: [
          { traceId: 'tex_to_simd', type: 'data', label: 'WAVE 0' },
          { traceId: 'tex_to_simd_low', type: 'data', label: 'WAVE 0' },
        ],
        laneMask: ALL_ACTIVE,
        laneMode: 'shade',
        warpState: { activeLanes: 32, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'WAVE 0 · 32/32' },
        sramState: { mode: 'load', tileLabel: 'TILE 0–31' },
        regState: { label: 'LIVE 32×FP16', occupancy: 0.94, texHit: true },
        hbmState: { dir: 'idle', bw: '0.4 TB/s', addr: 'PREFETCH' },
        fbState: { progress: 0.48, pattern: 'shader', pass: 1 },
        badge: '32/32 ACTIVE',
      },
      {
        cycle: 5,
        totalSteps: 7,
        phase: 'WRITEBACK',
        narration: 'First 32 shaded pixels flush straight to the Output Framebuffer while the Warp Scheduler seamlessly rotates in Wave 1.',
        activeUnits: ['SIMD0', 'SIMD1', 'SIMD2', 'SIMD3', 'FB', 'SCHED'],
        activeTraces: ['simd_to_fb', 'sched_to_fb', 'simd_to_sram_r'],
        pulses: [
          { traceId: 'simd_to_fb', type: 'wb', label: 'PX 0–31' },
          { traceId: 'simd_to_sram_r', type: 'wb', label: 'TILE A' },
        ],
        laneMask: HALF_FIRST_WAVE,
        laneMode: 'shade',
        warpState: { activeLanes: 32, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'COMMIT W0' },
        sramState: { mode: 'store', tileLabel: 'HALF DONE' },
        regState: { label: 'SWAP BANK', occupancy: 0.72, texHit: true },
        hbmState: { dir: 'idle', bw: '0.6 TB/s', addr: 'L2 HIT' },
        fbState: { progress: 0.56, pattern: 'shader', pass: 1 },
        badge: '32 PX COMMIT',
      },
      {
        cycle: 6,
        totalSteps: 7,
        phase: 'EXECUTE',
        narration: 'Wave 1 blazes across all 32 SIMD lanes for pixels 32–63, finishing the full 64-pixel tile in just two parallel waves.',
        activeUnits: ['SIMD0', 'SIMD1', 'SIMD2', 'SIMD3', 'SRAM', 'TEX_REG'],
        activeTraces: ['tex_to_simd', 'tex_to_simd_low', 'sram_to_simd', 'sched_to_simd0', 'sched_to_simd3'],
        pulses: [
          { traceId: 'sram_to_simd', type: 'data', label: 'WAVE 1' },
          { traceId: 'tex_to_simd', type: 'data', label: 'LIGHT' },
        ],
        laneMask: ALL_ACTIVE,
        laneMode: 'shade',
        warpState: { activeLanes: 32, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'WAVE 1 · 32/32' },
        sramState: { mode: 'load', tileLabel: 'TILE 32–63' },
        regState: { label: 'LIVE 32×FP16', occupancy: 0.90, texHit: true },
        hbmState: { dir: 'idle', bw: '0.2 TB/s', addr: 'L2 RESIDENT' },
        fbState: { progress: 0.86, pattern: 'shader', pass: 2 },
        badge: '32/32 ACTIVE',
      },
      {
        cycle: 7,
        totalSteps: 7,
        phase: 'WRITEBACK',
        narration: 'All 64 shaded pixels commit cleanly to the Output Framebuffer—32× higher throughput than a single scalar ALU core.',
        activeUnits: ['FB', 'SRAM', 'SIMD0', 'SIMD1', 'SIMD2', 'SIMD3'],
        activeTraces: ['simd_to_fb', 'sram_to_fb', 'tex_to_fb'],
        pulses: [
          { traceId: 'simd_to_fb', type: 'wb', label: '64 PX DONE' },
          { traceId: 'sram_to_fb', type: 'wb', label: 'TILE OK' },
        ],
        laneMask: ALL_DONE,
        laneMode: 'shade',
        warpState: { activeLanes: 0, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'TILE COMPLETE' },
        sramState: { mode: 'store', tileLabel: '64/64 PX' },
        regState: { label: 'RETIRED', occupancy: 0.18, texHit: false },
        hbmState: { dir: 'write', bw: '0.9 TB/s', addr: 'FB FLUSH' },
        fbState: { progress: 1.0, pattern: 'shader', pass: 2 },
        badge: 'TILE COMPLETE',
        isDone: true,
      },
    ],
  },
  {
    id: 'vector-fma',
    label: 'Vector FMA',
    opcode: 'FFMA.F32 · D = A×B + C',
    summary: 'Streams coalesced float32 vectors from HBM directly into 32 parallel fused multiply-add lanes, retiring 64 FLOPs every execution wave.',
    metrics: [
      { label: 'Ops / wave', value: '64 FLOP' },
      { label: 'Active lanes', value: '32 / 32' },
      { label: 'Memory path', value: 'HBM3 Burst' },
      { label: 'Precision', value: 'FP32 FMA' },
    ],
    steps: [
      {
        cycle: 1,
        totalSteps: 7,
        phase: 'FETCH',
        narration: 'Compute queue launches a coalesced Vector FMA grid (D[i] = A[i] × B[i] + C[i]) targeting high-bandwidth HBM3 streaming.',
        activeUnits: ['CMD', 'SCHED'],
        activeTraces: ['cmd_to_sched', 'cmd_clk'],
        pulses: [{ traceId: 'cmd_to_sched', type: 'ctrl', label: 'GRID FMA' }],
        laneMask: ALL_IDLE,
        laneMode: 'idle',
        warpState: { activeLanes: 0, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'KERNEL INIT' },
        sramState: { mode: 'idle', tileLabel: 'STANDBY' },
        regState: { label: 'ALLOC 3 VEC', occupancy: 0.22, texHit: false },
        hbmState: { dir: 'idle', bw: '—', addr: 'VEC A,B,C' },
        fbState: { progress: 0.04, pattern: 'fma', pass: 0 },
        badge: 'KERNEL QUEUED',
      },
      {
        cycle: 2,
        totalSteps: 7,
        phase: 'DECODE',
        narration: 'Scheduler decodes FFMA.F32, reserves A/B/C operand slots in the Register File, and computes coalesced HBM burst addresses.',
        activeUnits: ['SCHED', 'TEX_REG', 'HBM'],
        activeTraces: ['sched_to_tex', 'hbm_addr_tex', 'sched_to_simd0', 'sched_to_simd1'],
        pulses: [
          { traceId: 'sched_to_tex', type: 'addr', label: 'REG ALLOC' },
          { traceId: 'hbm_addr_tex', type: 'addr', label: 'ADDR A/B/C' },
        ],
        laneMask: ALL_IDLE,
        laneMode: 'idle',
        warpState: { activeLanes: 32, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'FFMA.F32' },
        sramState: { mode: 'idle', tileLabel: 'BYPASS' },
        regState: { label: 'A/B/C SLOTS', occupancy: 0.45, texHit: false },
        hbmState: { dir: 'read', bw: '2.1 TB/s', addr: '0x1000..7F' },
        fbState: { progress: 0.08, pattern: 'fma', pass: 0 },
        badge: 'COALESCE ADDR',
      },
      {
        cycle: 3,
        totalSteps: 7,
        phase: 'MEMORY',
        narration: '4-channel HBM3 burst delivers contiguous 128-byte vector lines into the Register File and Shared L1 SRAM in one wide transfer.',
        activeUnits: ['HBM', 'TEX_REG', 'SRAM'],
        activeTraces: ['hbm_to_tex', 'hbm_to_sram', 'hbm_to_simd'],
        pulses: [
          { traceId: 'hbm_to_tex', type: 'data', label: 'VEC A, B' },
          { traceId: 'hbm_to_sram', type: 'data', label: 'VEC C' },
          { traceId: 'hbm_to_simd', type: 'data', label: 'BURST 128B' },
        ],
        laneMask: ALL_IDLE,
        laneMode: 'idle',
        warpState: { activeLanes: 32, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'DMA STREAM' },
        sramState: { mode: 'load', tileLabel: 'BUF C[0..31]' },
        regState: { label: 'A+B READY', occupancy: 0.88, texHit: false },
        hbmState: { dir: 'read', bw: '3.2 TB/s', addr: '4×HBM3 CH' },
        fbState: { progress: 0.14, pattern: 'fma', pass: 0 },
        badge: '3.2 TB/s READ',
      },
      {
        cycle: 4,
        totalSteps: 7,
        phase: 'EXECUTE',
        narration: 'All 32 ALU lanes fuse A[i] × B[i] in lockstep—64 floating-point ops in flight across SIMD 0–3 with zero branch overhead.',
        activeUnits: ['SIMD0', 'SIMD1', 'SIMD2', 'SIMD3', 'TEX_REG', 'SCHED'],
        activeTraces: ['tex_to_simd', 'tex_to_simd_low', 'sched_to_simd0', 'sched_to_simd1', 'sched_to_simd2', 'sched_to_simd3'],
        pulses: [
          { traceId: 'tex_to_simd', type: 'data', label: 'A × B' },
          { traceId: 'tex_to_simd_low', type: 'data', label: 'A × B' },
        ],
        laneMask: ALL_ACTIVE,
        laneMode: 'fma',
        warpState: { activeLanes: 32, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'MUL STAGE · 32' },
        sramState: { mode: 'load', tileLabel: 'PIPE C' },
        regState: { label: 'FEED A×B', occupancy: 0.96, texHit: false },
        hbmState: { dir: 'read', bw: '2.8 TB/s', addr: 'NEXT CHUNK' },
        fbState: { progress: 0.44, pattern: 'fma', pass: 1 },
        badge: 'FMA MUL WAVE',
      },
      {
        cycle: 5,
        totalSteps: 7,
        phase: 'EXECUTE',
        narration: 'Accumulate stage adds streamed vector C directly inside each lane’s fused pipeline—no intermediate rounding or memory round-trip.',
        activeUnits: ['SIMD0', 'SIMD1', 'SIMD2', 'SIMD3', 'SRAM'],
        activeTraces: ['sram_to_simd', 'sram_to_simd_halo', 'hbm_to_simd'],
        pulses: [
          { traceId: 'sram_to_simd', type: 'data', label: '+ C[0..15]' },
          { traceId: 'sram_to_simd_halo', type: 'data', label: '+ C[16..31]' },
        ],
        laneMask: ALL_ACTIVE,
        laneMode: 'fma',
        warpState: { activeLanes: 32, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'ACC STAGE · 32' },
        sramState: { mode: 'load', tileLabel: 'STREAM +C' },
        regState: { label: 'FUSED FP32', occupancy: 0.92, texHit: false },
        hbmState: { dir: 'idle', bw: '1.0 TB/s', addr: 'L2 BUFFER' },
        fbState: { progress: 0.72, pattern: 'fma', pass: 2 },
        badge: '64 FLOP / WAVE',
      },
      {
        cycle: 6,
        totalSteps: 7,
        phase: 'MEMORY',
        narration: 'Coalesced output vector D[0..31] drains through the Register File and Shared L1 write queue to keep HBM channels saturated.',
        activeUnits: ['SIMD0', 'SIMD1', 'SIMD2', 'SIMD3', 'TEX_REG', 'SRAM', 'HBM'],
        activeTraces: ['simd_to_tex', 'simd_to_sram_r', 'sram_to_hbm'],
        pulses: [
          { traceId: 'simd_to_tex', type: 'wb', label: 'VEC D' },
          { traceId: 'simd_to_sram_r', type: 'wb', label: 'COALESCE' },
          { traceId: 'sram_to_hbm', type: 'addr', label: 'WR 0x2000' },
        ],
        laneMask: ALL_DONE,
        laneMode: 'fma',
        warpState: { activeLanes: 32, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'DRAIN VEC D' },
        sramState: { mode: 'store', tileLabel: 'OUT 128B' },
        regState: { label: 'WB QUEUE', occupancy: 0.58, texHit: false },
        hbmState: { dir: 'write', bw: '2.9 TB/s', addr: 'WR 0x2000' },
        fbState: { progress: 0.88, pattern: 'fma', pass: 2 },
        badge: 'COALESCED WB',
      },
      {
        cycle: 7,
        totalSteps: 7,
        phase: 'WRITEBACK',
        narration: 'Vector D commits across output memory and display buffer with 100% lane efficiency—all 32 FP32 results landed in lockstep.',
        activeUnits: ['HBM', 'FB', 'SRAM'],
        activeTraces: ['sram_to_fb', 'simd_to_fb', 'sram_to_hbm'],
        pulses: [
          { traceId: 'sram_to_fb', type: 'wb', label: 'VEC OK' },
          { traceId: 'simd_to_fb', type: 'wb', label: '32×FP32' },
        ],
        laneMask: ALL_DONE,
        laneMode: 'fma',
        warpState: { activeLanes: 0, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'GRID DONE' },
        sramState: { mode: 'store', tileLabel: 'FLUSHED' },
        regState: { label: 'IDLE', occupancy: 0.14, texHit: false },
        hbmState: { dir: 'write', bw: '1.6 TB/s', addr: 'COMMITTED' },
        fbState: { progress: 1.0, pattern: 'fma', pass: 2 },
        badge: 'FMA COMPLETE',
        isDone: true,
      },
    ],
  },
  {
    id: 'blur-kernel',
    label: '3×3 Blur Kernel',
    opcode: 'CONV3×3 · SMEM HALO',
    summary: 'Loads one padded image tile + 1-pixel neighbor halo into Shared L1 SRAM once, then reuses it 9× across all 32 lanes to slash HBM traffic.',
    metrics: [
      { label: 'SRAM reuse', value: '9× / pixel' },
      { label: 'Halo border', value: '+1 px ring' },
      { label: 'HBM saved', value: '~84%' },
      { label: 'Active lanes', value: '32 / 32' },
    ],
    steps: [
      {
        cycle: 1,
        totalSteps: 8,
        phase: 'FETCH',
        narration: 'Command Queue launches a 2D separable/box 3×3 blur kernel over an 8×4 tile plus its surrounding 1-pixel neighbor halo.',
        activeUnits: ['CMD', 'SCHED'],
        activeTraces: ['cmd_to_sched', 'cmd_clk'],
        pulses: [{ traceId: 'cmd_to_sched', type: 'ctrl', label: 'BLUR 3×3' }],
        laneMask: ALL_IDLE,
        laneMode: 'idle',
        warpState: { activeLanes: 0, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'TILE + HALO' },
        sramState: { mode: 'idle', tileLabel: 'EMPTY' },
        regState: { label: 'K-WEIGHTS', occupancy: 0.20, texHit: false },
        hbmState: { dir: 'idle', bw: '—', addr: 'IMG SRC' },
        fbState: { progress: 0.05, pattern: 'blur', pass: 0 },
        badge: 'KERNEL LAUNCH',
      },
      {
        cycle: 2,
        totalSteps: 8,
        phase: 'DECODE',
        narration: 'Scheduler maps 32 lanes to tile coordinates and reserves a padded bank region inside Shared L1 SRAM for zero-bank-conflict reads.',
        activeUnits: ['SCHED', 'SRAM', 'HBM'],
        activeTraces: ['sched_to_simd0', 'sched_to_simd1', 'sram_to_hbm'],
        pulses: [
          { traceId: 'sram_to_hbm', type: 'addr', label: 'HALO REQ' },
          { traceId: 'sched_to_simd0', type: 'ctrl', label: 'MAP 8×4' },
        ],
        laneMask: ALL_IDLE,
        laneMode: 'idle',
        warpState: { activeLanes: 32, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'ALLOC SMEM' },
        sramState: { mode: 'halo', tileLabel: 'ALLOC HALO' },
        regState: { label: '1/9 WEIGHT', occupancy: 0.35, texHit: false },
        hbmState: { dir: 'read', bw: '1.4 TB/s', addr: 'TILE+HALO' },
        fbState: { progress: 0.10, pattern: 'blur', pass: 0 },
        badge: 'RESERVE SMEM',
      },
      {
        cycle: 3,
        totalSteps: 8,
        phase: 'MEMORY',
        narration: 'Single coalesced HBM burst fills Shared L1 SRAM with the center tile AND its border halo—eliminating redundant DRAM reads later.',
        activeUnits: ['HBM', 'SRAM'],
        activeTraces: ['hbm_to_sram', 'sram_to_hbm'],
        pulses: [
          { traceId: 'hbm_to_sram', type: 'data', label: 'TILE+HALO' },
          { traceId: 'hbm_to_sram', type: 'data', label: 'ONCE ONLY' },
        ],
        laneMask: ALL_HALO,
        laneMode: 'blur',
        warpState: { activeLanes: 32, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'SYNC BARRIER' },
        sramState: { mode: 'halo', tileLabel: 'HALO LOADED' },
        regState: { label: 'WAIT BAR', occupancy: 0.48, texHit: true },
        hbmState: { dir: 'read', bw: '2.6 TB/s', addr: 'ONE BURST' },
        fbState: { progress: 0.16, pattern: 'blur', pass: 0 },
        badge: 'HALO FETCHED',
      },
      {
        cycle: 4,
        totalSteps: 8,
        phase: 'EXECUTE',
        narration: 'BAR.SYNC releases the warp: all 32 lanes sample their north/west halo neighbors straight from Shared L1 SRAM with sub-nanosecond latency.',
        activeUnits: ['SRAM', 'SIMD0', 'SIMD1', 'SIMD2', 'SIMD3'],
        activeTraces: ['sram_to_simd', 'sram_to_simd_halo', 'sched_to_simd0', 'sched_to_simd2'],
        pulses: [
          { traceId: 'sram_to_simd', type: 'data', label: 'NW/N/NE' },
          { traceId: 'sram_to_simd_halo', type: 'addr', label: 'HALO READ' },
        ],
        laneMask: ALL_HALO,
        laneMode: 'blur',
        warpState: { activeLanes: 32, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'PASS 1 · TOP' },
        sramState: { mode: 'halo', tileLabel: 'REUSE 3×' },
        regState: { label: 'ACCUM SUM', occupancy: 0.78, texHit: true },
        hbmState: { dir: 'idle', bw: '0.0 TB/s', addr: 'HBM QUIET' },
        fbState: { progress: 0.36, pattern: 'blur', pass: 1 },
        badge: 'HBM IDLE · SMEM',
      },
      {
        cycle: 5,
        totalSteps: 8,
        phase: 'EXECUTE',
        narration: 'Center row tap: SIMD blocks accumulate W / C / E pixels directly from SRAM banks—zero external HBM bandwidth consumed.',
        activeUnits: ['SRAM', 'SIMD0', 'SIMD1', 'SIMD2', 'SIMD3', 'TEX_REG'],
        activeTraces: ['sram_to_simd', 'sram_to_simd_halo', 'tex_to_simd'],
        pulses: [
          { traceId: 'sram_to_simd', type: 'data', label: 'W / C / E' },
          { traceId: 'tex_to_simd', type: 'data', label: 'WEIGHTS' },
        ],
        laneMask: ALL_ACTIVE,
        laneMode: 'blur',
        warpState: { activeLanes: 32, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'PASS 2 · MID' },
        sramState: { mode: 'load', tileLabel: 'REUSE 6×' },
        regState: { label: 'ACCUM SUM', occupancy: 0.88, texHit: true },
        hbmState: { dir: 'idle', bw: '0.0 TB/s', addr: 'HBM QUIET' },
        fbState: { progress: 0.58, pattern: 'blur', pass: 1 },
        badge: '6× TILE REUSE',
      },
      {
        cycle: 6,
        totalSteps: 8,
        phase: 'EXECUTE',
        narration: 'Bottom halo tap (SW / S / SE) completes all 9 neighbor reads per pixel—total 288 taps served purely from Shared L1 SRAM!',
        activeUnits: ['SRAM', 'SIMD0', 'SIMD1', 'SIMD2', 'SIMD3'],
        activeTraces: ['sram_to_simd', 'sram_to_simd_halo'],
        pulses: [
          { traceId: 'sram_to_simd', type: 'data', label: 'SW/S/SE' },
          { traceId: 'sram_to_simd_halo', type: 'addr', label: '9× HIT' },
        ],
        laneMask: ALL_ACTIVE,
        laneMode: 'blur',
        warpState: { activeLanes: 32, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'PASS 3 · BOT' },
        sramState: { mode: 'halo', tileLabel: 'REUSE 9×' },
        regState: { label: 'DIV 9 NORM', occupancy: 0.92, texHit: true },
        hbmState: { dir: 'idle', bw: '0.0 TB/s', addr: '84% SAVED' },
        fbState: { progress: 0.78, pattern: 'blur', pass: 2 },
        badge: '9× REUSE · 288 TAPS',
      },
      {
        cycle: 7,
        totalSteps: 8,
        phase: 'MEMORY',
        narration: 'Normalized blurred tile writes back into Shared L1 output slots before coalescing into a single sequential store.',
        activeUnits: ['SIMD0', 'SIMD1', 'SIMD2', 'SIMD3', 'SRAM', 'FB'],
        activeTraces: ['simd_to_sram', 'simd_to_sram_r', 'sram_to_fb'],
        pulses: [
          { traceId: 'simd_to_sram', type: 'wb', label: 'BLUR TILE' },
          { traceId: 'simd_to_sram_r', type: 'wb', label: 'NORMALIZED' },
        ],
        laneMask: ALL_DONE,
        laneMode: 'blur',
        warpState: { activeLanes: 32, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'STORE TILE' },
        sramState: { mode: 'store', tileLabel: 'OUT READY' },
        regState: { label: 'RELEASE', occupancy: 0.42, texHit: false },
        hbmState: { dir: 'write', bw: '0.5 TB/s', addr: 'L2 STAGE' },
        fbState: { progress: 0.90, pattern: 'blur', pass: 2 },
        badge: 'TILE STAGING',
      },
      {
        cycle: 8,
        totalSteps: 8,
        phase: 'WRITEBACK',
        narration: 'Smooth 3×3 blurred pixels commit to the Output Framebuffer while keeping HBM memory pressure dramatically reduced.',
        activeUnits: ['FB', 'SRAM', 'HBM'],
        activeTraces: ['sram_to_fb', 'simd_to_fb', 'sram_to_hbm'],
        pulses: [
          { traceId: 'sram_to_fb', type: 'wb', label: 'BLUR OK' },
          { traceId: 'simd_to_fb', type: 'wb', label: 'FB COMMIT' },
        ],
        laneMask: ALL_DONE,
        laneMode: 'blur',
        warpState: { activeLanes: 0, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'BLUR COMPLETE' },
        sramState: { mode: 'store', tileLabel: '84% SAVED' },
        regState: { label: 'IDLE', occupancy: 0.16, texHit: false },
        hbmState: { dir: 'write', bw: '0.8 TB/s', addr: 'FB DONE' },
        fbState: { progress: 1.0, pattern: 'blur', pass: 2 },
        badge: 'BLUR COMPLETE',
        isDone: true,
      },
    ],
  },
  {
    id: 'ray-branch',
    label: 'Ray Branch (Masking)',
    opcode: 'SIMT.BRA · DIVERGENT',
    summary: 'Illustrates SIMT warp divergence: when 19 rays hit geometry and 13 miss to sky, the scheduler masks inactive lanes dim so both branches run safely.',
    metrics: [
      { label: 'Hit lanes', value: `${RAY_HIT_COUNT} / 32` },
      { label: 'Miss lanes', value: `${RAY_MISS_COUNT} / 32` },
      { label: 'Divergence', value: '2 passes' },
      { label: 'Reconverge', value: 'POST-BRA' },
    ],
    steps: [
      {
        cycle: 1,
        totalSteps: 8,
        phase: 'FETCH',
        narration: 'Command Queue launches a camera-ray warp (32 rays per tile) testing intersections against scene geometry.',
        activeUnits: ['CMD', 'SCHED'],
        activeTraces: ['cmd_to_sched', 'cmd_clk'],
        pulses: [{ traceId: 'cmd_to_sched', type: 'ctrl', label: 'TRACE 32 RAYS' }],
        laneMask: ALL_IDLE,
        laneMode: 'idle',
        warpState: { activeLanes: 0, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'RAY PACKET' },
        sramState: { mode: 'idle', tileLabel: 'BVH ROOT' },
        regState: { label: 'RAY ORIG/DIR', occupancy: 0.34, texHit: false },
        hbmState: { dir: 'read', bw: '0.8 TB/s', addr: 'BVH 0x80' },
        fbState: { progress: 0.05, pattern: 'ray', pass: 0 },
        badge: 'RAY DISPATCH',
      },
      {
        cycle: 2,
        totalSteps: 8,
        phase: 'MEMORY',
        narration: 'Bounding-volume hierarchy (BVH) nodes stream from HBM into Shared SRAM so all 32 rays test intersection in parallel.',
        activeUnits: ['HBM', 'SRAM', 'TEX_REG'],
        activeTraces: ['hbm_to_sram', 'hbm_to_tex'],
        pulses: [
          { traceId: 'hbm_to_sram', type: 'data', label: 'BVH NODES' },
          { traceId: 'hbm_to_tex', type: 'data', label: 'MATERIALS' },
        ],
        laneMask: ALL_IDLE,
        laneMode: 'idle',
        warpState: { activeLanes: 32, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'BVH FETCH' },
        sramState: { mode: 'load', tileLabel: 'BVH LEAF' },
        regState: { label: 'RAY+MAT', occupancy: 0.68, texHit: true },
        hbmState: { dir: 'read', bw: '2.0 TB/s', addr: 'BVH 0x84' },
        fbState: { progress: 0.12, pattern: 'ray', pass: 0 },
        badge: 'BVH LOAD',
      },
      {
        cycle: 3,
        totalSteps: 8,
        phase: 'EXECUTE',
        narration: 'Intersection test fires on ALL 32 lanes simultaneously. Result splits the warp: 19 rays HIT geometry, 13 rays MISS to the sky.',
        activeUnits: ['SCHED', 'SIMD0', 'SIMD1', 'SIMD2', 'SIMD3', 'SRAM'],
        activeTraces: ['sched_to_simd0', 'sched_to_simd1', 'sched_to_simd2', 'sched_to_simd3', 'sram_to_simd'],
        pulses: [{ traceId: 'sram_to_simd', type: 'data', label: 'HIT TEST' }],
        laneMask: ALL_ACTIVE,
        laneMode: 'ray-hit',
        warpState: { activeLanes: 32, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'TEST 32/32' },
        sramState: { mode: 'load', tileLabel: 'HIT MASK' },
        regState: { label: 'PRED BITS', occupancy: 0.84, texHit: true },
        hbmState: { dir: 'idle', bw: '0.3 TB/s', addr: 'WAIT BRA' },
        fbState: { progress: 0.24, pattern: 'ray', pass: 0 },
        badge: 'PREDICATE SET',
      },
      {
        cycle: 4,
        totalSteps: 8,
        phase: 'DECODE',
        narration: 'WARP DIVERGENCE! Because SIMD shares one instruction stream, the Scheduler pushes the MISS mask onto the stack and masks 13 lanes off.',
        activeUnits: ['SCHED', 'SIMD0', 'SIMD1', 'SIMD2', 'SIMD3'],
        activeTraces: ['sched_to_simd0', 'sched_to_simd1', 'sched_to_simd2', 'sched_to_simd3'],
        pulses: [
          { traceId: 'sched_to_simd0', type: 'err', label: 'MASK 13' },
          { traceId: 'sched_to_simd1', type: 'err', label: 'DIVERGE' },
          { traceId: 'sched_to_simd2', type: 'err', label: 'STACK++' },
          { traceId: 'sched_to_simd3', type: 'err', label: '19 LIVE' },
        ],
        laneMask: RAY_HIT_MASK,
        laneMode: 'ray-hit',
        warpState: { activeLanes: RAY_HIT_COUNT, totalLanes: 32, maskedLanes: RAY_MISS_COUNT, diverged: true, label: 'DIVERGED · 19/32' },
        sramState: { mode: 'idle', tileLabel: 'HOLD STACK' },
        regState: { label: 'MASK STACK', occupancy: 0.80, texHit: false },
        hbmState: { dir: 'idle', bw: '0.1 TB/s', addr: 'STALL' },
        fbState: { progress: 0.32, pattern: 'ray', pass: 1 },
        badge: '19 HIT · 13 MASKED',
      },
      {
        cycle: 5,
        totalSteps: 8,
        phase: 'EXECUTE',
        narration: 'Branch A (Hit Path): 19 active lanes shade PBR surface reflections while the 13 masked lanes stay idle & dark—hardware prevents bad writes.',
        activeUnits: ['SIMD0', 'SIMD1', 'SIMD2', 'SIMD3', 'TEX_REG', 'SCHED'],
        activeTraces: ['tex_to_simd', 'tex_to_simd_low', 'sched_to_simd0', 'sched_to_simd2'],
        pulses: [
          { traceId: 'tex_to_simd', type: 'data', label: 'PBR HIT' },
          { traceId: 'tex_to_simd_low', type: 'data', label: '19 LANES' },
        ],
        laneMask: RAY_HIT_MASK,
        laneMode: 'ray-hit',
        warpState: { activeLanes: RAY_HIT_COUNT, totalLanes: 32, maskedLanes: RAY_MISS_COUNT, diverged: true, label: 'PATH A · 19 HIT' },
        sramState: { mode: 'load', tileLabel: 'SAVE HIT' },
        regState: { label: 'MAT BRDF', occupancy: 0.72, texHit: true },
        hbmState: { dir: 'idle', bw: '0.2 TB/s', addr: 'L2 HIT' },
        fbState: { progress: 0.56, pattern: 'ray', pass: 1 },
        badge: 'PATH A · 19 ACTIVE',
      },
      {
        cycle: 6,
        totalSteps: 8,
        phase: 'EXECUTE',
        narration: 'Mask FLIPS for Branch B (Miss Path): the 19 finished hit-lanes dim out while the 13 sky-miss lanes wake up and sample the environment map.',
        activeUnits: ['SCHED', 'SIMD0', 'SIMD1', 'SIMD2', 'SIMD3', 'TEX_REG'],
        activeTraces: ['sched_to_simd1', 'sched_to_simd3', 'tex_to_simd', 'tex_to_simd_low'],
        pulses: [
          { traceId: 'sched_to_simd1', type: 'ctrl', label: 'FLIP MASK' },
          { traceId: 'tex_to_simd', type: 'addr', label: 'SKY MAP' },
        ],
        laneMask: RAY_MISS_MASK,
        laneMode: 'ray-miss',
        warpState: { activeLanes: RAY_MISS_COUNT, totalLanes: 32, maskedLanes: RAY_HIT_COUNT, diverged: true, label: 'PATH B · 13 MISS' },
        sramState: { mode: 'halo', tileLabel: 'SKY ENV' },
        regState: { label: 'ENV CUBE', occupancy: 0.56, texHit: true },
        hbmState: { dir: 'read', bw: '0.9 TB/s', addr: 'SKY MAP' },
        fbState: { progress: 0.80, pattern: 'ray', pass: 2 },
        badge: 'PATH B · 13 ACTIVE',
      },
      {
        cycle: 7,
        totalSteps: 8,
        phase: 'DECODE',
        narration: 'RECONVERGE: Scheduler pops the divergence stack and restores the full 32/32 mask. Both branches reunite inside the warp!',
        activeUnits: ['SCHED', 'SIMD0', 'SIMD1', 'SIMD2', 'SIMD3'],
        activeTraces: ['sched_to_simd0', 'sched_to_simd1', 'sched_to_simd2', 'sched_to_simd3'],
        pulses: [
          { traceId: 'sched_to_simd0', type: 'wb', label: 'JOIN 32' },
          { traceId: 'sched_to_simd1', type: 'wb', label: 'JOIN 32' },
          { traceId: 'sched_to_simd2', type: 'wb', label: 'JOIN 32' },
          { traceId: 'sched_to_simd3', type: 'wb', label: 'JOIN 32' },
        ],
        laneMask: ALL_ACTIVE,
        laneMode: 'merge',
        warpState: { activeLanes: 32, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'RECONVERGED 32' },
        sramState: { mode: 'store', tileLabel: 'MERGED' },
        regState: { label: 'STACK EMPTY', occupancy: 0.48, texHit: false },
        hbmState: { dir: 'idle', bw: '0.2 TB/s', addr: 'READY' },
        fbState: { progress: 0.92, pattern: 'ray', pass: 2 },
        badge: 'RECONVERGED 32/32',
      },
      {
        cycle: 8,
        totalSteps: 8,
        phase: 'WRITEBACK',
        narration: 'Merged frame tile (19 geometry-hit + 13 sky-miss pixels) commits to the Framebuffer. Note the cost: divergence serialized 2 passes!',
        activeUnits: ['FB', 'SIMD0', 'SIMD1', 'SIMD2', 'SIMD3', 'SRAM'],
        activeTraces: ['simd_to_fb', 'sram_to_fb'],
        pulses: [
          { traceId: 'simd_to_fb', type: 'wb', label: '19H + 13M' },
          { traceId: 'sram_to_fb', type: 'wb', label: 'COMMIT' },
        ],
        laneMask: ALL_DONE,
        laneMode: 'merge',
        warpState: { activeLanes: 0, totalLanes: 32, maskedLanes: 0, diverged: false, label: 'WARP COMPLETE' },
        sramState: { mode: 'store', tileLabel: 'DONE' },
        regState: { label: 'RETIRED', occupancy: 0.14, texHit: false },
        hbmState: { dir: 'write', bw: '0.7 TB/s', addr: 'FB DONE' },
        fbState: { progress: 1.0, pattern: 'ray', pass: 2 },
        badge: 'RAY COMPLETE',
        isDone: true,
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Floorplan geometry inside LOGICAL_W × LOGICAL_H
// ---------------------------------------------------------------------------
const BLOCKS = {
  CMD:     { x: 78,  y: 74,  w: 230, h: 98,  title: 'HOST CMD QUEUE',  sub: 'COMMAND RING' },
  SCHED:   { x: 360, y: 74,  w: 340, h: 98,  title: 'WARP SCHEDULER',  sub: 'DISPATCH · MASK' },
  FB:      { x: 752, y: 74,  w: 230, h: 98,  title: 'FRAMEBUFFER',     sub: 'RASTER TILE' },
  SIMD0:   { x: 94,  y: 244, w: 288, h: 100, title: 'SIMD 0',          sub: 'L00–L07', laneBase: 0 },
  SIMD1:   { x: 396, y: 244, w: 288, h: 100, title: 'SIMD 1',          sub: 'L08–L15', laneBase: 8 },
  SIMD2:   { x: 94,  y: 356, w: 288, h: 100, title: 'SIMD 2',          sub: 'L16–L23', laneBase: 16 },
  SIMD3:   { x: 396, y: 356, w: 288, h: 100, title: 'SIMD 3',          sub: 'L24–L31', laneBase: 24 },
  TEX_REG: { x: 752, y: 214, w: 230, h: 254, title: 'TEX / REG FILE',  sub: 'SAMPLER + REGS' },
  SRAM:    { x: 78,  y: 504, w: 430, h: 112, title: 'SHARED L1 SRAM',  sub: 'TILE & HALO REUSE' },
  HBM:     { x: 548, y: 504, w: 434, h: 112, title: 'L2 / HBM VRAM',   sub: '4×HBM3 CTRL' },
};

const SIMD_CONTAINER = {
  x: 78,
  y: 214,
  w: 622,
  h: 254,
  label: 'STREAMING MULTIPROCESSOR · 32 PARALLEL SIMT LANES (4 × 8)',
};

const TRACES = {
  cmd_to_sched:      { type: 'ctrl', pts: [[308, 123], [360, 123]] },
  cmd_clk:           { type: 'clk',  pts: [[148, 172], [148, 186], [390, 186], [390, 172]] },
  sched_to_simd0:    { type: 'ctrl', pts: [[440, 172], [440, 194], [238, 194], [238, 244]] },
  sched_to_simd1:    { type: 'ctrl', pts: [[495, 172], [495, 194], [540, 194], [540, 244]] },
  sched_to_simd2:    { type: 'ctrl', pts: [[462, 172], [462, 203], [389, 203], [389, 349], [238, 349], [238, 356]] },
  sched_to_simd3:    { type: 'ctrl', pts: [[518, 172], [518, 203], [389, 203], [389, 349], [540, 349], [540, 356]] },
  sched_to_tex:      { type: 'addr', pts: [[650, 172], [650, 188], [867, 188], [867, 214]] },
  sched_to_fb:       { type: 'ctrl', pts: [[700, 123], [752, 123]] },
  tex_to_simd:       { type: 'data', pts: [[752, 294], [684, 294]] },
  tex_to_simd_low:   { type: 'data', pts: [[752, 406], [684, 406]] },
  simd_to_tex:       { type: 'wb',   pts: [[684, 326], [752, 326]] },
  simd_to_fb:        { type: 'wb',   pts: [[684, 266], [718, 266], [718, 146], [752, 146]] },
  tex_to_fb:         { type: 'wb',   pts: [[898, 214], [898, 172]] },
  simd_to_sram:      { type: 'data', pts: [[238, 456], [238, 504]] },
  simd_to_sram_r:    { type: 'wb',   pts: [[454, 456], [454, 504]] },
  sram_to_simd:      { type: 'data', pts: [[340, 504], [340, 480], [286, 480], [286, 456]] },
  sram_to_simd_halo: { type: 'addr', pts: [[416, 504], [416, 484], [586, 484], [586, 456]] },
  hbm_to_sram:       { type: 'data', pts: [[548, 548], [508, 548]] },
  sram_to_hbm:       { type: 'addr', pts: [[508, 574], [548, 574]] },
  hbm_to_tex:        { type: 'data', pts: [[890, 504], [890, 468]] },
  hbm_addr_tex:      { type: 'addr', pts: [[834, 468], [834, 504]] },
  hbm_to_simd:       { type: 'data', pts: [[636, 504], [636, 456]] },
  sram_to_fb:        { type: 'wb',   pts: [[486, 504], [486, 490], [734, 490], [734, 158], [752, 158]] },
};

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
  const f = Math.max(0, Math.min(1, frac));
  const dist = f * m.total;
  for (const s of m.segs) {
    if (dist <= s.start + s.len || s === m.segs[m.segs.length - 1]) {
      const local = s.len > 0 ? Math.max(0, Math.min(1, (dist - s.start) / s.len)) : 0;
      return { x: s.x1 + (s.x2 - s.x1) * local, y: s.y1 + (s.y2 - s.y1) * local };
    }
  }
  return { x: 0, y: 0 };
}

// Deterministic pseudo-random helper for smooth plasma lightning without erratic flicker
function hash01(seed) {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function roundRect(ctx, x, y, w, h, r = 8) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawTracePath(ctx, pts) {
  if (!pts || pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
}

function drawLightningSegment(ctx, x1, y1, x2, y2, color, seed, intensity = 1, amp = 5) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 2) return;
  const steps = Math.max(3, Math.min(10, Math.floor(len / 22)));
  const nx = -dy / len;
  const ny = dx / len;
  const pts = [[x1, y1]];
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const jitter = (hash01(seed + i * 19.3) - 0.5) * 2 * amp;
    pts.push([x1 + dx * t + nx * jitter, y1 + dy * t + ny * jitter]);
  }
  pts.push([x2, y2]);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Wide bloom
  drawTracePath(ctx, pts);
  ctx.strokeStyle = color;
  ctx.lineWidth = 8.5;
  ctx.globalAlpha = Math.max(0, 0.16 * intensity);
  ctx.stroke();

  // Vibrant core
  ctx.lineWidth = 2.6;
  ctx.globalAlpha = Math.max(0, 0.55 * intensity);
  ctx.stroke();

  // Hot white filament
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 0.9;
  ctx.globalAlpha = Math.max(0, 0.85 * intensity);
  ctx.stroke();

  ctx.restore();
}

// ---------------------------------------------------------------------------
// GpuVisualizer Class
// ---------------------------------------------------------------------------
export class GpuVisualizer {
  constructor(canvas, { onSelectUnit, onHoverUnit } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onSelectUnit = onSelectUnit || (() => {});
    this.onHoverUnit = onHoverUnit || (() => {});

    this.snapshot = null;
    this.selectedUnit = null;
    this.hoveredUnit = null;
    this.signalFilter = null;
    this.stepDurationMs = 960;
    this.phaseStartTime = performance.now();
    this.globalTime = 0;
    this.lastFrameTime = performance.now();

    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;
    this.viewW = 1000;
    this.viewH = 620;
    this.dpr = 1;

    this.destroyed = false;
    this.rafId = null;

    this.motionQuery =
      typeof window !== 'undefined' && window.matchMedia
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    this.reducedMotion = Boolean(this.motionQuery?.matches);
    this._onMotionChange = (e) => {
      this.reducedMotion = Boolean(e.matches);
    };
    this.motionQuery?.addEventListener?.('change', this._onMotionChange);

    this._onPointerMove = (e) => this.handlePointerMove(e);
    this._onPointerLeave = () => this.handlePointerLeave();
    this._onClick = (e) => this.handleClick(e);
    this._onWindowResize = () => this.resize();

    this.canvas.addEventListener('pointermove', this._onPointerMove);
    this.canvas.addEventListener('pointerleave', this._onPointerLeave);
    this.canvas.addEventListener('click', this._onClick);

    this.resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.destroyed) this.resize();
      });
      this.resizeObserver.observe(this.canvas.parentElement);
    } else if (typeof window !== 'undefined') {
      window.addEventListener('resize', this._onWindowResize);
    }

    this.resize();
    this.startLoop();
  }

  setSnapshot(step, stepDurationMs = 960) {
    this.snapshot = step || null;
    this.stepDurationMs = Math.max(120, Number(stepDurationMs) || 960);
    this.phaseStartTime = performance.now();
    this.render(this.phaseStartTime);
  }

  setSignalFilter(filter) {
    this.signalFilter = filter || null;
    this.render(performance.now());
  }

  setSelectedUnit(unitId) {
    this.selectedUnit = unitId || null;
    this.render(performance.now());
  }

  resize() {
    if (this.destroyed || !this.canvas) return;
    const parent = this.canvas.parentElement;
    if (!parent) return;

    const rawW = parent.clientWidth || 0;
    const rawH = parent.clientHeight || 0;
    if (rawW <= 0 || rawH <= 0) return;

    const dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
    const w = Math.max(320, Math.floor(rawW));
    const h = Math.max(220, Math.floor(rawH));
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);

    // Only touch canvas intrinsic buffer (never inline CSS style.width / style.height)
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    const padX = 12;
    const padY = 10;
    this.scale = Math.min((w - padX * 2) / LOGICAL_W, (h - padY * 2) / LOGICAL_H);
    this.offsetX = (w - LOGICAL_W * this.scale) / 2;
    this.offsetY = (h - LOGICAL_H * this.scale) / 2;
    this.viewW = w;
    this.viewH = h;
    this.dpr = dpr;

    this.render(performance.now());
  }

  destroy() {
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.motionQuery?.removeEventListener?.('change', this._onMotionChange);
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this._onWindowResize);
    }
    this.canvas?.removeEventListener('pointermove', this._onPointerMove);
    this.canvas?.removeEventListener('pointerleave', this._onPointerLeave);
    this.canvas?.removeEventListener('click', this._onClick);
  }

  toLogical(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const x = (clientX - rect.left - this.offsetX) / (this.scale || 1);
    const y = (clientY - rect.top - this.offsetY) / (this.scale || 1);
    return { x, y };
  }

  hitTest(lx, ly) {
    for (const [id, b] of Object.entries(BLOCKS)) {
      if (lx >= b.x && lx <= b.x + b.w && ly >= b.y && ly <= b.y + b.h) {
        return id;
      }
    }
    const sc = SIMD_CONTAINER;
    if (lx >= sc.x && lx <= sc.x + sc.w && ly >= sc.y && ly <= sc.y + sc.h) {
      return 'SIMD';
    }
    return null;
  }

  handlePointerMove(e) {
    const { x, y } = this.toLogical(e.clientX, e.clientY);
    const hit = this.hitTest(x, y);
    if (hit !== this.hoveredUnit) {
      this.hoveredUnit = hit;
      this.canvas.style.cursor = hit ? 'pointer' : 'default';
      this.onHoverUnit(hit);
    }
  }

  handlePointerLeave() {
    if (this.hoveredUnit !== null) {
      this.hoveredUnit = null;
      this.canvas.style.cursor = 'default';
      this.onHoverUnit(null);
    }
  }

  handleClick(e) {
    const { x, y } = this.toLogical(e.clientX, e.clientY);
    const hit = this.hitTest(x, y);
    this.selectedUnit = hit;
    this.onSelectUnit(hit);
  }

  startLoop() {
    const tick = (now) => {
      if (this.destroyed) return;
      const dt = Math.max(0, Math.min(0.08, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;
      if (!this.reducedMotion) this.globalTime += dt;
      this.render(now);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  render(now = performance.now()) {
    const ctx = this.ctx;
    if (!ctx || this.destroyed) return;

    const snap = this.snapshot;
    const rawProgress = Math.max(0, (now - this.phaseStartTime) / this.stepDurationMs);
    const phaseProgress = this.reducedMotion ? 0.55 : Math.min(1, rawProgress);
    const t = this.globalTime;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Clear full viewport with obsidian canvas color
    ctx.fillStyle = '#090c10';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Subtle background dot grid
    this.drawBackdrop(ctx, this.viewW, this.viewH, snap);

    // Transform into logical coordinate system
    ctx.translate(this.offsetX, this.offsetY);
    ctx.scale(this.scale, this.scale);

    // 1. Ceramic IC Package & Etched Die Base
    this.drawPackage(ctx, snap, t);

    // 2. SIMD Container Backplane
    this.drawSimdContainer(ctx, snap);

    // 3. Interconnect Traces (dimmed baseline + active glow)
    this.drawTraces(ctx, snap, phaseProgress, t);

    // 4. Functional Hardware Blocks
    this.drawCmdQueue(ctx, BLOCKS.CMD, snap, phaseProgress, t);
    this.drawScheduler(ctx, BLOCKS.SCHED, snap, phaseProgress, t);
    this.drawFramebuffer(ctx, BLOCKS.FB, snap, phaseProgress, t);
    this.drawSimdBlock(ctx, 'SIMD0', BLOCKS.SIMD0, snap, phaseProgress, t);
    this.drawSimdBlock(ctx, 'SIMD1', BLOCKS.SIMD1, snap, phaseProgress, t);
    this.drawSimdBlock(ctx, 'SIMD2', BLOCKS.SIMD2, snap, phaseProgress, t);
    this.drawSimdBlock(ctx, 'SIMD3', BLOCKS.SIMD3, snap, phaseProgress, t);
    this.drawTexRegFile(ctx, BLOCKS.TEX_REG, snap, phaseProgress, t);
    this.drawSharedSram(ctx, BLOCKS.SRAM, snap, phaseProgress, t);
    this.drawHbmController(ctx, BLOCKS.HBM, snap, phaseProgress, t);

    // 5. Traveling Signal Pulses (on top of trace wires & block edges)
    this.drawPulses(ctx, snap, phaseProgress, t);

    // 6. Die Stamp / Legend Pill at top-right of bezel
    this.drawDieHeader(ctx, snap);

    ctx.restore();
  }

  drawBackdrop(ctx, w, h, snap) {
    // Ambient radial glow reflecting active execution phase
    const phase = snap?.phase || '';
    const isDiv = Boolean(snap?.warpState?.diverged);
    let glowColor = 'rgba(46, 230, 214, 0.05)';
    if (isDiv) glowColor = 'rgba(251, 113, 133, 0.065)';
    else if (phase === 'EXECUTE') glowColor = 'rgba(46, 230, 214, 0.08)';
    else if (phase === 'WRITEBACK') glowColor = 'rgba(52, 211, 153, 0.065)';
    else if (phase === 'DECODE') glowColor = 'rgba(245, 166, 35, 0.055)';
    else if (phase === 'MEMORY') glowColor = 'rgba(96, 165, 250, 0.065)';

    const grad = ctx.createRadialGradient(w * 0.45, h * 0.5, 20, w * 0.45, h * 0.5, Math.max(w, h) * 0.65);
    grad.addColorStop(0, glowColor);
    grad.addColorStop(1, 'rgba(9, 12, 16, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Micro wafer dots
    ctx.fillStyle = 'rgba(148, 163, 184, 0.08)';
    const step = 28;
    for (let x = 14; x < w; x += step) {
      for (let y = 14; y < h; y += step) {
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  drawPackage(ctx, snap) {
    // Outer shadow
    ctx.save();
    roundRect(ctx, 28, 22, LOGICAL_W - 56, LOGICAL_H - 44, 18);
    ctx.fillStyle = '#0d1219';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.stroke();

    // Metallic perimeter bond pads / pins
    const pinColor = 'rgba(148, 163, 184, 0.28)';
    ctx.fillStyle = pinColor;
    for (let x = 86; x <= LOGICAL_W - 86; x += 28) {
      ctx.fillRect(x - 4, 12, 8, 10);
      ctx.fillRect(x - 4, LOGICAL_H - 22, 8, 10);
    }
    for (let y = 78; y <= LOGICAL_H - 78; y += 28) {
      ctx.fillRect(18, y - 4, 10, 8);
      ctx.fillRect(LOGICAL_W - 28, y - 4, 10, 8);
    }

    // Inner silicon die cavity
    roundRect(ctx, 48, 42, LOGICAL_W - 96, LOGICAL_H - 84, 12);
    const dieGrad = ctx.createLinearGradient(0, 42, 0, LOGICAL_H - 42);
    dieGrad.addColorStop(0, '#10161e');
    dieGrad.addColorStop(0.5, '#0b1016');
    dieGrad.addColorStop(1, '#0e141c');
    ctx.fillStyle = dieGrad;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.14)';
    ctx.stroke();

    // Fine internal wafer lithography lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.035)';
    ctx.lineWidth = 1;
    for (let x = 88; x < LOGICAL_W - 60; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 48);
      ctx.lineTo(x, LOGICAL_H - 48);
      ctx.stroke();
    }
    for (let y = 74; y < LOGICAL_H - 50; y += 40) {
      ctx.beginPath();
      ctx.moveTo(54, y);
      ctx.lineTo(LOGICAL_W - 54, y);
      ctx.stroke();
    }

    // Corner fiducial marks
    const fid = [
      [60, 54],
      [LOGICAL_W - 60, 54],
      [60, LOGICAL_H - 54],
      [LOGICAL_W - 60, LOGICAL_H - 54],
    ];
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.30)';
    ctx.lineWidth = 1.2;
    for (const [fx, fy] of fid) {
      ctx.beginPath();
      ctx.arc(fx, fy, 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Subtle package corner pin-1 indicator
    ctx.fillStyle = snap?.phase === 'EXECUTE' ? SIGNAL_COLORS.data.core : 'rgba(245, 166, 35, 0.65)';
    ctx.beginPath();
    ctx.arc(42, 36, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  drawDieHeader(ctx, snap) {
    ctx.save();
    ctx.font = '600 10px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(154, 166, 181, 0.85)';
    ctx.textAlign = 'left';
    ctx.fillText('SP-GPU · SIMT-32 PARALLEL CORE  //  4×8 ALU LANES', 78, 60);

    if (snap?.badge) {
      const text = snap.badge;
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      const tw = ctx.measureText(text).width;
      const bw = tw + 18;
      const bx = 982 - bw;
      const by = 46;
      const isDiv = Boolean(snap.warpState?.diverged);
      const col = isDiv
        ? SIGNAL_COLORS.err
        : snap.phase === 'WRITEBACK'
          ? SIGNAL_COLORS.wb
          : snap.phase === 'EXECUTE'
            ? SIGNAL_COLORS.data
            : snap.phase === 'DECODE'
              ? SIGNAL_COLORS.ctrl
              : SIGNAL_COLORS.addr;

      roundRect(ctx, bx, by, bw, 20, 5);
      ctx.fillStyle = col.soft;
      ctx.fill();
      ctx.strokeStyle = col.core;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = col.core;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + bw / 2, by + 10.5);
    }
    ctx.restore();
  }

  drawSimdContainer(ctx, snap) {
    const c = SIMD_CONTAINER;
    const isHover = this.hoveredUnit === 'SIMD';
    const isSel = this.selectedUnit === 'SIMD';
    const isExec = snap?.phase === 'EXECUTE';
    const isDiv = Boolean(snap?.warpState?.diverged);

    ctx.save();
    roundRect(ctx, c.x, c.y, c.w, c.h, 12);
    ctx.fillStyle = 'rgba(14, 20, 28, 0.72)';
    ctx.fill();

    ctx.lineWidth = isSel ? 2 : isHover ? 1.5 : 1;
    ctx.strokeStyle = isSel
      ? SIGNAL_COLORS.data.core
      : isDiv
        ? 'rgba(251, 113, 133, 0.42)'
        : isExec
          ? 'rgba(46, 230, 214, 0.35)'
          : 'rgba(148, 163, 184, 0.16)';
    ctx.stroke();

    // Label strip
    ctx.font = '600 10px "IBM Plex Mono", monospace';
    ctx.fillStyle = isDiv ? SIGNAL_COLORS.err.core : isExec ? SIGNAL_COLORS.data.core : '#8a99ad';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(c.label, c.x + 16, c.y + 16);

    // Live active lane counter on right
    const activeLanes = snap?.warpState?.activeLanes ?? 0;
    const maskedLanes = snap?.warpState?.maskedLanes ?? 0;
    const statusTxt =
      maskedLanes > 0
        ? `${activeLanes} ACTIVE · ${maskedLanes} MASKED`
        : `${activeLanes} / 32 LANES`;
    ctx.textAlign = 'right';
    ctx.fillStyle = maskedLanes > 0 ? SIGNAL_COLORS.err.core : activeLanes > 0 ? SIGNAL_COLORS.wb.core : '#6c798a';
    ctx.fillText(statusTxt, c.x + c.w - 16, c.y + 16);

    ctx.restore();
  }

  drawTraces(ctx, snap, phaseProgress, t) {
    const activeSet = new Set(snap?.activeTraces || []);
    const filter = this.signalFilter;

    for (const [id, trace] of Object.entries(TRACES)) {
      const col = SIGNAL_COLORS[trace.type] || SIGNAL_COLORS.data;
      const isActive = activeSet.has(id);
      const matchesFilter = !filter || filter === trace.type;

      ctx.save();
      drawTracePath(ctx, trace.pts);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      if (isActive && matchesFilter) {
        // Outer etched glow
        ctx.strokeStyle = col.core;
        ctx.lineWidth = 6.5;
        ctx.globalAlpha = 0.22;
        ctx.stroke();

        // Crisp energized trace
        ctx.lineWidth = 2.2;
        ctx.globalAlpha = 0.88;
        ctx.stroke();

        // Subtle lightning filament during EXECUTE or divergent transitions
        if (trace.pts.length >= 2 && (snap?.phase === 'EXECUTE' || snap?.warpState?.diverged)) {
          const [p1, p2] = [trace.pts[0], trace.pts[trace.pts.length - 1]];
          if (Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) > 24) {
            const waveTick = this.reducedMotion ? 1 : Math.floor(t * 14);
            for (let i = 0; i < trace.pts.length - 1; i++) {
              const a = trace.pts[i];
              const b = trace.pts[i + 1];
              drawLightningSegment(ctx, a[0], a[1], b[0], b[1], col.core, waveTick + i * 7 + id.length, 0.35 + phaseProgress * 0.25, 2.5);
            }
          }
        }
      } else {
        ctx.strokeStyle = matchesFilter ? 'rgba(148, 163, 184, 0.16)' : 'rgba(148, 163, 184, 0.06)';
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = 1;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawPulses(ctx, snap, phaseProgress, t) {
    const pulses = snap?.pulses || [];
    if (!pulses.length) return;
    const filter = this.signalFilter;

    for (let idx = 0; idx < pulses.length; idx++) {
      const p = pulses[idx];
      if (!TRACES[p.traceId]) continue;
      if (filter && filter !== p.type && p.type !== 'err') continue;

      const col = SIGNAL_COLORS[p.type] || SIGNAL_COLORS.data;
      const travel = this.reducedMotion
        ? 0.52
        : ((phaseProgress * 1.15 + idx * 0.14 + (t * 0.25) % 1) % 1);
      const frac = Math.max(0, Math.min(1, travel));
      const pos = pointOnTrace(p.traceId, frac);

      // Trailing tail
      const tailFrac = Math.max(0, frac - 0.14);
      const tailPos = pointOnTrace(p.traceId, tailFrac);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const grad = ctx.createLinearGradient(tailPos.x, tailPos.y, pos.x, pos.y);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, col.core);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tailPos.x, tailPos.y);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();

      // Glowing packet orb
      ctx.fillStyle = col.core;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 7.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Concise packet label pill
      if (p.label) {
        ctx.save();
        ctx.font = '600 9px "IBM Plex Mono", monospace';
        const tw = ctx.measureText(p.label).width;
        const pw = tw + 10;
        const ph = 15;
        const lx = Math.max(54, Math.min(LOGICAL_W - 54 - pw, pos.x - pw / 2));
        const ly = Math.max(46, Math.min(LOGICAL_H - 46 - ph, pos.y - 20));
        roundRect(ctx, lx, ly, pw, ph, 4);
        ctx.fillStyle = 'rgba(9, 12, 16, 0.92)';
        ctx.fill();
        ctx.strokeStyle = col.core;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = col.core;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(p.label, lx + pw / 2, ly + ph / 2 + 0.5);
        ctx.restore();
      }
    }
  }

  drawBlockShell(ctx, id, b, snap, accent = SIGNAL_COLORS.data) {
    const activeSet = new Set(snap?.activeUnits || []);
    const isActive = activeSet.has(id);
    const isHover = this.hoveredUnit === id;
    const isSel = this.selectedUnit === id;

    ctx.save();
    roundRect(ctx, b.x, b.y, b.w, b.h, 10);

    const g = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    if (isActive) {
      g.addColorStop(0, '#16202b');
      g.addColorStop(1, '#101720');
    } else {
      g.addColorStop(0, '#121821');
      g.addColorStop(1, '#0d1219');
    }
    ctx.fillStyle = g;
    ctx.fill();

    // Soft halo bloom when active or selected
    if (isActive || isSel) {
      ctx.shadowColor = isSel ? SIGNAL_COLORS.data.glow : accent.glow;
      ctx.shadowBlur = isSel ? 18 : 12;
    }
    ctx.lineWidth = isSel ? 2.2 : isHover ? 1.8 : isActive ? 1.5 : 1;
    ctx.strokeStyle = isSel
      ? '#f8fafc'
      : isActive
        ? accent.core
        : isHover
          ? 'rgba(226, 232, 240, 0.45)'
          : 'rgba(148, 163, 184, 0.18)';
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Selection corner brackets
    if (isSel) {
      ctx.strokeStyle = SIGNAL_COLORS.data.core;
      ctx.lineWidth = 2;
      const len = 10;
      const { x, y, w, h } = b;
      const corners = [
        [x - 4, y - 4, 1, 1],
        [x + w + 4, y - 4, -1, 1],
        [x - 4, y + h + 4, 1, -1],
        [x + w + 4, y + h + 4, -1, -1],
      ];
      for (const [cx, cy, dx, dy] of corners) {
        ctx.beginPath();
        ctx.moveTo(cx + dx * len, cy);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx, cy + dy * len);
        ctx.stroke();
      }
    }

    // Top subtle header divider bar
    ctx.fillStyle = isActive ? accent.core : 'rgba(148, 163, 184, 0.35)';
    ctx.fillRect(b.x + 12, b.y + 11, 3, 11);

    ctx.font = '600 11px "IBM Plex Sans", sans-serif';
    ctx.fillStyle = isActive ? '#eef2f7' : '#c6d0dc';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.title, b.x + 20, b.y + 16.5);

    ctx.font = '500 9px "IBM Plex Mono", monospace';
    ctx.fillStyle = isActive ? accent.core : '#6c798a';
    ctx.textAlign = 'right';
    ctx.fillText(b.sub, b.x + b.w - 12, b.y + 16.5);

    ctx.restore();
    return isActive;
  }

  drawCmdQueue(ctx, b, snap, phaseProgress, t) {
    const isActive = this.drawBlockShell(ctx, 'CMD', b, snap, SIGNAL_COLORS.ctrl);
    const items = ['DRAW', 'FMA', 'BLUR', 'RAY'];
    const activePhase = snap?.phase === 'FETCH';

    ctx.save();
    for (let i = 0; i < 4; i++) {
      const slotX = b.x + 14 + i * 52;
      const slotY = b.y + 38;
      const slotW = 46;
      const slotH = 44;
      const hot = isActive && (i === 0 || (activePhase && i === Math.floor((phaseProgress * 4) % 4)));

      roundRect(ctx, slotX, slotY, slotW, slotH, 6);
      ctx.fillStyle = hot ? 'rgba(245, 166, 35, 0.16)' : 'rgba(15, 21, 29, 0.85)';
      ctx.fill();
      ctx.strokeStyle = hot ? SIGNAL_COLORS.ctrl.core : 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = hot ? 1.4 : 1;
      ctx.stroke();

      ctx.font = '600 9px "IBM Plex Mono", monospace';
      ctx.fillStyle = hot ? SIGNAL_COLORS.ctrl.core : '#6c798a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(items[i], slotX + slotW / 2, slotY + 17);

      // Tiny animated enqueue bar
      const pulse = this.reducedMotion ? 0.65 : 0.4 + 0.6 * Math.abs(Math.sin(t * 3 + i));
      ctx.fillStyle = hot ? SIGNAL_COLORS.ctrl.core : 'rgba(148, 163, 184, 0.25)';
      ctx.globalAlpha = hot ? 0.85 : pulse * 0.4;
      ctx.fillRect(slotX + 8, slotY + 30, slotW - 16, 4);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  drawScheduler(ctx, b, snap, phaseProgress, t) {
    const isDiv = Boolean(snap?.warpState?.diverged);
    const accent = isDiv ? SIGNAL_COLORS.err : SIGNAL_COLORS.ctrl;
    this.drawBlockShell(ctx, 'SCHED', b, snap, accent);

    const mask = snap?.laneMask || ALL_IDLE;
    const warpLabel = snap?.warpState?.label || 'READY';

    ctx.save();
    // Status pill
    roundRect(ctx, b.x + 14, b.y + 34, b.w - 28, 22, 5);
    ctx.fillStyle = isDiv ? 'rgba(251, 113, 133, 0.12)' : 'rgba(15, 22, 31, 0.9)';
    ctx.fill();
    ctx.strokeStyle = isDiv ? 'rgba(251, 113, 133, 0.5)' : 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = '600 10px "IBM Plex Mono", monospace';
    ctx.fillStyle = isDiv ? SIGNAL_COLORS.err.core : SIGNAL_COLORS.ctrl.core;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('EXEC MASK:', b.x + 22, b.y + 45.5);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#eef2f7';
    ctx.fillText(warpLabel, b.x + b.w - 22, b.y + 45.5);

    // 32-bit visual lane mask LED strip
    const ledStartX = b.x + 14;
    const ledW = (b.w - 28 - 31 * 2) / 32;
    const ledY = b.y + 66;
    const ledH = 18;
    for (let i = 0; i < 32; i++) {
      const st = mask[i] || 'idle';
      const lx = ledStartX + i * (ledW + 2);
      ctx.fillStyle =
        st === 'active'
          ? (snap?.laneMode === 'ray-miss' ? SIGNAL_COLORS.addr.core : SIGNAL_COLORS.data.core)
          : st === 'halo'
            ? SIGNAL_COLORS.ctrl.core
            : st === 'done'
              ? SIGNAL_COLORS.wb.core
              : st === 'masked'
                ? 'rgba(251, 113, 133, 0.28)'
                : 'rgba(148, 163, 184, 0.15)';
      ctx.fillRect(lx, ledY, Math.max(3, ledW), ledH);

      if (st === 'masked') {
        // Diagonal dim slash inside masked bit
        ctx.strokeStyle = SIGNAL_COLORS.err.core;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(lx, ledY + ledH);
        ctx.lineTo(lx + Math.max(3, ledW), ledY);
        ctx.stroke();
      } else if (st === 'active' && !this.reducedMotion) {
        const wave = Math.sin(t * 7 - i * 0.35 + phaseProgress * 4);
        if (wave > 0.65) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
          ctx.fillRect(lx, ledY, Math.max(3, ledW), 4);
        }
      }
    }
    ctx.restore();
  }

  drawSimdBlock(ctx, id, b, snap, phaseProgress, t) {
    const mask = snap?.laneMask || ALL_IDLE;
    const laneMode = snap?.laneMode || 'idle';
    const isExec = snap?.phase === 'EXECUTE';
    const isDonePhase = snap?.phase === 'WRITEBACK';
    const isDiv = Boolean(snap?.warpState?.diverged);

    let activeCount = 0;
    let maskedCount = 0;
    for (let i = 0; i < 8; i++) {
      const s = mask[b.laneBase + i];
      if (s === 'active' || s === 'halo') activeCount++;
      if (s === 'masked') maskedCount++;
    }

    const accent = isDiv && maskedCount > 0
      ? SIGNAL_COLORS.err
      : isDonePhase
        ? SIGNAL_COLORS.wb
        : isExec
          ? SIGNAL_COLORS.data
          : SIGNAL_COLORS.ctrl;

    this.drawBlockShell(ctx, id, b, snap, accent);

    // Mini lane badge
    ctx.save();
    ctx.font = '600 9px "IBM Plex Mono", monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const countColor = maskedCount > 0 ? SIGNAL_COLORS.err.core : activeCount > 0 ? SIGNAL_COLORS.data.core : '#6c798a';
    ctx.fillStyle = countColor;
    ctx.fillText(
      maskedCount > 0 ? `${activeCount}/8 · ${maskedCount} MSK` : `${activeCount}/8 ON`,
      b.x + b.w - 58,
      b.y + 16.5,
    );

    // Draw 8 parallel ALU lane cells
    const startX = b.x + 12;
    const laneY = b.y + 30;
    const laneW = 30;
    const laneH = 58;
    const gap = 3.5;

    // Cross-lane ionized plasma wavefront sweeping horizontally during EXECUTE
    if (isExec && activeCount > 0) {
      const sweepFrac = this.reducedMotion ? 0.55 : (phaseProgress * 1.3 + (t * 0.45) % 1) % 1;
      const waveX = startX + sweepFrac * (laneW * 8 + gap * 7);
      const waveGrad = ctx.createRadialGradient(waveX, laneY + laneH / 2, 2, waveX, laneY + laneH / 2, 68);
      const wc = laneMode === 'ray-miss' ? 'rgba(96, 165, 250, 0.25)' : 'rgba(46, 230, 214, 0.26)';
      waveGrad.addColorStop(0, wc);
      waveGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = waveGrad;
      ctx.fillRect(b.x + 6, laneY - 2, b.w - 12, laneH + 4);
    }

    let prevActivePt = null;
    for (let i = 0; i < 8; i++) {
      const globalIdx = b.laneBase + i;
      const st = mask[globalIdx] || 'idle';
      const lx = startX + i * (laneW + gap);

      let fill = '#0e141c';
      let stroke = 'rgba(148, 163, 184, 0.16)';
      let coreCol = '#6c798a';

      if (st === 'active') {
        if (laneMode === 'ray-miss') {
          fill = 'rgba(96, 165, 250, 0.20)';
          stroke = SIGNAL_COLORS.addr.core;
          coreCol = SIGNAL_COLORS.addr.core;
        } else if (laneMode === 'fma') {
          fill = 'rgba(46, 230, 214, 0.22)';
          stroke = SIGNAL_COLORS.data.core;
          coreCol = SIGNAL_COLORS.data.core;
        } else if (laneMode === 'merge') {
          fill = 'rgba(52, 211, 153, 0.22)';
          stroke = SIGNAL_COLORS.wb.core;
          coreCol = SIGNAL_COLORS.wb.core;
        } else {
          fill = 'rgba(46, 230, 214, 0.20)';
          stroke = SIGNAL_COLORS.data.core;
          coreCol = SIGNAL_COLORS.data.core;
        }
      } else if (st === 'halo') {
        fill = 'rgba(245, 166, 35, 0.19)';
        stroke = SIGNAL_COLORS.ctrl.core;
        coreCol = SIGNAL_COLORS.ctrl.core;
      } else if (st === 'done') {
        fill = 'rgba(52, 211, 153, 0.17)';
        stroke = SIGNAL_COLORS.wb.core;
        coreCol = SIGNAL_COLORS.wb.core;
      } else if (st === 'masked') {
        fill = 'rgba(10, 13, 18, 0.92)';
        stroke = 'rgba(251, 113, 133, 0.35)';
        coreCol = SIGNAL_COLORS.err.core;
      }

      roundRect(ctx, lx, laneY, laneW, laneH, 4);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = st === 'active' || st === 'halo' ? 1.3 : 0.9;
      ctx.stroke();

      if (st === 'masked') {
        // Hatch diagonal lines clearly indicating disabled divergent lane
        ctx.save();
        roundRect(ctx, lx, laneY, laneW, laneH, 4);
        ctx.clip();
        ctx.strokeStyle = 'rgba(251, 113, 133, 0.22)';
        ctx.lineWidth = 1;
        for (let d = -laneH; d < laneW + laneH; d += 8) {
          ctx.beginPath();
          ctx.moveTo(lx + d, laneY);
          ctx.lineTo(lx + d - laneH * 0.55, laneY + laneH);
          ctx.stroke();
        }
        ctx.restore();

        ctx.font = '600 8px "IBM Plex Mono", monospace';
        ctx.fillStyle = 'rgba(251, 113, 133, 0.72)';
        ctx.textAlign = 'center';
        ctx.fillText('MSK', lx + laneW / 2, laneY + 29);
      } else if (st === 'active' || st === 'halo') {
        // Animated vertical plasma bar inside active ALU lane
        const amp = this.reducedMotion
          ? 0.72
          : 0.38 + 0.58 * Math.abs(Math.sin(t * 6.5 - globalIdx * 0.42 + phaseProgress * 3));
        const barH = Math.max(8, Math.round(amp * 28));
        ctx.fillStyle = coreCol;
        ctx.globalAlpha = 0.85;
        roundRect(ctx, lx + 7, laneY + 34 - barH / 2, laneW - 14, barH, 2);
        ctx.fill();

        // White-hot peak spark inside lane
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.75;
        ctx.fillRect(lx + 9, laneY + 34 - barH / 2, laneW - 18, 2);
        ctx.globalAlpha = 1;

        const currPt = [lx + laneW / 2, laneY + 30];
        if (prevActivePt && isExec) {
          const tick = this.reducedMotion ? 3 : Math.floor(t * 16);
          drawLightningSegment(ctx, prevActivePt[0], prevActivePt[1], currPt[0], currPt[1], coreCol, tick + globalIdx * 11, 0.58, 3.2);
        }
        prevActivePt = currPt;
      } else if (st === 'done') {
        ctx.fillStyle = SIGNAL_COLORS.wb.core;
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.arc(lx + laneW / 2, laneY + 28, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.fillRect(lx + 8, laneY + 27, laneW - 16, 3);
      }

      // Lane index label at bottom of cell
      ctx.font = '500 8px "IBM Plex Mono", monospace';
      ctx.fillStyle = st === 'masked' ? 'rgba(251, 113, 133, 0.55)' : st === 'idle' ? '#5f6c7d' : '#cfd8e3';
      ctx.textAlign = 'center';
      ctx.fillText(String(globalIdx).padStart(2, '0'), lx + laneW / 2, laneY + laneH - 7);
    }

    ctx.restore();
  }

  drawTexRegFile(ctx, b, snap, _phaseProgress, t) {
    const texHit = Boolean(snap?.regState?.texHit);
    const accent = texHit ? SIGNAL_COLORS.data : SIGNAL_COLORS.addr;
    this.drawBlockShell(ctx, 'TEX_REG', b, snap, accent);

    const occ = Math.max(0, Math.min(1, snap?.regState?.occupancy ?? 0.2));
    const lbl = snap?.regState?.label || 'STANDBY';

    ctx.save();
    // Texture Sampler 4×4 mini cache grid
    ctx.font = '600 9px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#8a99ad';
    ctx.textAlign = 'left';
    ctx.fillText('TEXTURE CACHE', b.x + 16, b.y + 42);
    ctx.textAlign = 'right';
    ctx.fillStyle = texHit ? SIGNAL_COLORS.data.core : '#6c798a';
    ctx.fillText(texHit ? 'HIT' : 'IDLE', b.x + b.w - 16, b.y + 42);

    const gX = b.x + 16;
    const gY = b.y + 54;
    const cw = 46;
    const ch = 18;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const idx = r * 4 + c;
        const lit = texHit && (this.reducedMotion ? (idx % 3 === 0 || r === 1) : ((idx + Math.floor(t * 6)) % 4 === 0 || (idx === 5 || idx === 10)));
        roundRect(ctx, gX + c * (cw + 4), gY + r * (ch + 4), cw, ch, 3);
        ctx.fillStyle = lit ? 'rgba(46, 230, 214, 0.28)' : 'rgba(15, 22, 31, 0.9)';
        ctx.fill();
        ctx.strokeStyle = lit ? SIGNAL_COLORS.data.core : 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Vector Register File Banks
    const ry = b.y + 156;
    ctx.font = '600 9px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#8a99ad';
    ctx.textAlign = 'left';
    ctx.fillText('VEC REGS · 32×', b.x + 16, ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#eef2f7';
    ctx.fillText(lbl, b.x + b.w - 16, ry);

    const banks = ['V0', 'V1', 'V2', 'V3'];
    for (let i = 0; i < 4; i++) {
      const by = ry + 14 + i * 19;
      roundRect(ctx, b.x + 16, by, b.w - 32, 13, 3);
      ctx.fillStyle = 'rgba(15, 22, 31, 0.9)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.stroke();

      const fillFrac = Math.max(0.06, Math.min(1, occ * (0.75 + 0.25 * Math.sin(i * 1.4 + t * 2))));
      roundRect(ctx, b.x + 42, by + 2, (b.w - 60) * fillFrac, 9, 2);
      ctx.fillStyle = texHit ? SIGNAL_COLORS.data.core : SIGNAL_COLORS.addr.core;
      ctx.globalAlpha = 0.5 + occ * 0.4;
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.font = '600 8px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#9aa6b5';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(banks[i], b.x + 21, by + 7);
    }
    ctx.restore();
  }

  drawSharedSram(ctx, b, snap, _phaseProgress, t) {
    const mode = snap?.sramState?.mode || 'idle';
    const label = snap?.sramState?.tileLabel || 'IDLE';
    const accent = mode === 'halo' ? SIGNAL_COLORS.ctrl : mode === 'store' ? SIGNAL_COLORS.wb : SIGNAL_COLORS.data;
    this.drawBlockShell(ctx, 'SRAM', b, snap, accent);

    ctx.save();
    // Tile matrix: 10 cols × 4 rows (outer border = 1px halo ring during blur!)
    const startX = b.x + 16;
    const startY = b.y + 34;
    const cols = 10;
    const rows = 4;
    const cw = 30;
    const ch = 14;
    const gap = 3;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const isBorder = r === 0 || r === rows - 1 || c === 0 || c === cols - 1;
        const cx = startX + c * (cw + gap);
        const cy = startY + r * (ch + gap);

        let fill = 'rgba(15, 22, 31, 0.85)';
        let stroke = 'rgba(148, 163, 184, 0.14)';
        if (mode === 'halo') {
          if (isBorder) {
            fill = 'rgba(245, 166, 35, 0.25)';
            stroke = SIGNAL_COLORS.ctrl.core;
          } else {
            fill = 'rgba(46, 230, 214, 0.22)';
            stroke = SIGNAL_COLORS.data.core;
          }
        } else if (mode === 'load') {
          const wave = this.reducedMotion ? 0.5 : (Math.sin(t * 5 - c * 0.6) + 1) * 0.5;
          fill = `rgba(46, 230, 214, ${(0.08 + wave * 0.24).toFixed(2)})`;
          stroke = 'rgba(46, 230, 214, 0.45)';
        } else if (mode === 'store') {
          fill = 'rgba(52, 211, 153, 0.22)';
          stroke = SIGNAL_COLORS.wb.core;
        }

        roundRect(ctx, cx, cy, cw, ch, 2);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = isBorder && mode === 'halo' ? 1.2 : 0.8;
        ctx.stroke();
      }
    }

    // Dashed 3×3 stencil highlight box during halo mode
    if (mode === 'halo') {
      const hx = startX + 3 * (cw + gap) - 2;
      const hy = startY + 0 * (ch + gap) - 2;
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(hx, hy, 3 * (cw + gap) + 1, 3 * (ch + gap) + 1);
      ctx.setLineDash([]);
    }

    // Status column on right
    const sx = b.x + 358;
    ctx.font = '600 9px "IBM Plex Mono", monospace';
    ctx.fillStyle = accent.core;
    ctx.textAlign = 'left';
    ctx.fillText(label, sx, b.y + 52);

    ctx.font = '500 8.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#8a99ad';
    ctx.fillText(mode === 'halo' ? '3×3 HALO' : 'BANK 0–7', sx, b.y + 68);
    ctx.fillText(mode === 'store' ? 'COMMIT' : 'ON-CHIP', sx, b.y + 82);
    ctx.restore();
  }

  drawHbmController(ctx, b, snap, _phaseProgress, t) {
    const dir = snap?.hbmState?.dir || 'idle';
    const bw = snap?.hbmState?.bw || '—';
    const addr = snap?.hbmState?.addr || 'IDLE';
    const accent = dir === 'write' ? SIGNAL_COLORS.wb : dir === 'read' ? SIGNAL_COLORS.data : SIGNAL_COLORS.addr;
    this.drawBlockShell(ctx, 'HBM', b, snap, accent);

    ctx.save();
    // 4 stacked HBM3 memory channels
    for (let ch = 0; ch < 4; ch++) {
      const cx = b.x + 16;
      const cy = b.y + 34 + ch * 17;
      const cw = 266;
      const chH = 12;

      roundRect(ctx, cx, cy, cw, chH, 3);
      ctx.fillStyle = 'rgba(15, 22, 31, 0.9)';
      ctx.fill();
      ctx.strokeStyle = dir === 'idle' ? 'rgba(148, 163, 184, 0.14)' : accent.core;
      ctx.lineWidth = dir === 'idle' ? 0.8 : 1.0;
      ctx.stroke();

      if (dir !== 'idle') {
        const speed = dir === 'write' ? -1.4 : 1.4;
        const pos = this.reducedMotion ? 0.5 : (((t * speed + ch * 0.25) % 1) + 1) % 1;
        const segW = 66;
        const sx = cx + 4 + pos * (cw - segW - 8);
        roundRect(ctx, sx, cy + 2, segW, chH - 4, 2);
        ctx.fillStyle = accent.core;
        ctx.globalAlpha = 0.78;
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      ctx.font = '600 8px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#9aa6b5';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(`CH${ch}`, cx + cw + 22, cy + 6.5);
    }

    // Live bandwidth telemetry readout
    const tx = b.x + 322;
    ctx.font = '600 13px "IBM Plex Mono", monospace';
    ctx.fillStyle = dir === 'idle' ? '#6c798a' : accent.core;
    ctx.textAlign = 'left';
    ctx.fillText(bw, tx, b.y + 52);

    ctx.font = '500 9px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#8a99ad';
    ctx.fillText(dir === 'read' ? 'STREAM IN' : dir === 'write' ? 'BURST OUT' : 'COALESCED', tx, b.y + 70);
    ctx.fillStyle = '#c6d0dc';
    ctx.fillText(addr, tx, b.y + 86);
    ctx.restore();
  }

  drawFramebuffer(ctx, b, snap, _phaseProgress, t) {
    const fb = snap?.fbState || { progress: 0, pattern: 'idle', pass: 0 };
    const prog = Math.max(0, Math.min(1, fb.progress || 0));
    const accent = prog >= 0.99 ? SIGNAL_COLORS.wb : SIGNAL_COLORS.data;
    this.drawBlockShell(ctx, 'FB', b, snap, accent);

    ctx.save();
    // 8×4 miniature output tile grid (each dot represents 2 pixels = 64px total)
    const gx = b.x + 14;
    const gy = b.y + 34;
    const cols = 8;
    const rows = 4;
    const cw = 16;
    const ch = 12;
    const gap = 3;

    const litCount = Math.round(prog * cols * rows);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const lit = idx < litCount;
        const px = gx + c * (cw + gap);
        const py = gy + r * (ch + gap);

        let col = 'rgba(15, 22, 31, 0.88)';
        if (lit) {
          if (fb.pattern === 'ray') {
            col = RAY_HIT_BOOL[idx] ? '#2ee6d6' : '#60a5fa';
          } else if (fb.pattern === 'blur') {
            const blend = (c / 7) * 0.5 + (r / 3) * 0.5;
            col = `rgba(${Math.round(52 + blend * 40)}, ${Math.round(180 + blend * 40)}, ${Math.round(190 + (1 - blend) * 40)}, 0.82)`;
          } else if (fb.pattern === 'fma') {
            col = idx % 2 === 0 ? '#34d399' : '#2ee6d6';
          } else {
            // Shader gradient swatch
            const s = (c + r * 2) / 14;
            col = `rgba(${Math.round(46 + s * 60)}, ${Math.round(215 - s * 40)}, ${Math.round(214 + s * 36)}, 0.88)`;
          }
        }

        roundRect(ctx, px, py, cw, ch, 2);
        ctx.fillStyle = col;
        ctx.fill();
        if (lit && !this.reducedMotion && idx === litCount - 1) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        } else {
          ctx.strokeStyle = lit ? 'rgba(255,255,255,0.18)' : 'rgba(148, 163, 184, 0.14)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }
    }

    // Percentage readout right beside the mini framebuffer
    ctx.font = '600 13px "IBM Plex Mono", monospace';
    ctx.fillStyle = prog >= 0.99 ? SIGNAL_COLORS.wb.core : '#eef2f7';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round(prog * 100)}%`, b.x + b.w - 14, b.y + 52);

    ctx.font = '500 8.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#8a99ad';
    const shimmer = this.reducedMotion ? 1 : 0.7 + 0.3 * Math.sin(t * 4);
    ctx.globalAlpha = prog >= 0.99 ? 1 : shimmer;
    ctx.fillText(prog >= 0.99 ? 'DONE' : 'SHADE', b.x + b.w - 14, b.y + 70);
    ctx.restore();
  }
}
