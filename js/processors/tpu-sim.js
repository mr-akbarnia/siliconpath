/**
 * Interactive High-DPI HTML5 Canvas TPU (Tensor Processing Unit) Systolic Array Visualizer.
 * Renders an obsidian-graphite ceramic package & etched silicon die featuring:
 *  - Host / Scalar Control, HBM Memory Interface, Weight FIFO, Unified Buffer
 *  - Signature 8×8 Weight-Stationary MXU Systolic Array with diagonal activation wavefronts (row+col=diag)
 *  - Accumulator Banks, Vector Activation Unit (ReLU / GeLU / Softmax / Scale+Norm), Output Queue
 *  - High-DPI ResizeObserver layout, click/hover unit inspection, signal filtering, reduced-motion support.
 */

export const LOGICAL_W = 1060;
export const LOGICAL_H = 668;

export const SIGNAL_COLORS = {
  addr: { core: '#60a5fa', glow: 'rgba(96, 165, 250, 0.55)', soft: 'rgba(96, 165, 250, 0.14)', label: 'Address' },
  data: { core: '#2ee6d6', glow: 'rgba(46, 230, 214, 0.58)', soft: 'rgba(46, 230, 214, 0.15)', label: 'Data' },
  ctrl: { core: '#f5a623', glow: 'rgba(245, 166, 35, 0.58)', soft: 'rgba(245, 166, 35, 0.14)', label: 'Control' },
  clk:  { core: '#e2e8f0', glow: 'rgba(226, 232, 240, 0.45)', soft: 'rgba(226, 232, 240, 0.10)', label: 'Clock' },
  wb:   { core: '#34d399', glow: 'rgba(52, 211, 153, 0.58)', soft: 'rgba(52, 211, 153, 0.15)', label: 'Result' },
  err:  { core: '#fb7185', glow: 'rgba(251, 113, 133, 0.65)', soft: 'rgba(251, 113, 133, 0.18)', label: 'Fault' },
};

export const TPU_UNIT_INFO = {
  HOST: {
    name: 'Host / Scalar Control',
    role: 'Instruction & tile sequencer',
    desc: 'Dispatches XLA-compiled macro tensor instructions, synchronizes systolic skew timing, and orchestrates DMA transfers across the die.',
  },
  HBM: {
    name: 'HBM Memory Interface',
    role: 'Off-chip tensor bandwidth',
    desc: 'Multi-stack High Bandwidth Memory supplying weight matrices and activation batches while committing finished output tiles.',
  },
  WFIFO: {
    name: 'Weight FIFO',
    role: 'Top-edge weight feeder',
    desc: 'Queues pre-fetched weight tiles and drops them down 8 parallel vertical lanes to latch stationary weights into the MXU.',
  },
  UB: {
    name: 'Unified Buffer (UB)',
    role: 'On-chip activation SRAM',
    desc: 'High-speed scratchpad feeding skewed input activation rows into the left edge of the MXU and staging vectors for nonlinear ops.',
  },
  MXU: {
    name: '8×8 MXU Systolic Array',
    role: 'Matrix Multiply Unit',
    desc: 'Weight-stationary grid of 64 MAC cells. Amber weights stay latched while cyan activation wavefronts sweep diagonally (row + col = diag), passing partial sums downward.',
  },
  ACCUM: {
    name: 'Accumulator Banks',
    role: 'Partial-sum reduction SRAM',
    desc: '8 column-aligned FP32 accumulator banks directly beneath the MXU that catch and sum streaming dot-product results across tiles.',
  },
  ACT: {
    name: 'Vector Activation Unit',
    role: 'Nonlinear & norm pipe',
    desc: 'SIMD vector lanes applying fused ReLU, GeLU, scaling (1/√d), LayerNorm, and Softmax normalization directly to accumulated rows.',
  },
  OUTQ: {
    name: 'Output Queue',
    role: 'Writeback router',
    desc: 'Buffers finalized activation tensors and routes them over the emerald writeback bus back into the Unified Buffer or HBM stacks.',
  },
};

// Floorplan rectangles inside LOGICAL_W × LOGICAL_H (matching SiliconPath ceramic IC package)
const BLOCKS = {
  HOST:  { x: 78,  y: 72,  w: 186, h: 98,  title: 'HOST / SCALAR',   sub: 'CONTROL SEQUENCER' },
  WFIFO: { x: 454, y: 72,  w: 324, h: 98,  title: 'WEIGHT FIFO',     sub: '8-LANE TOP FEED' },
  HBM:   { x: 78,  y: 200, w: 186, h: 274, title: 'HBM INTERFACE',   sub: 'HIGH-BW MEMORY' },
  UB:    { x: 294, y: 200, w: 120, h: 274, title: 'UNIFIED BUF',     sub: 'ACT SRAM' },
  MXU:   { x: 454, y: 200, w: 324, h: 274, title: '8×8 MXU SYSTOLIC', sub: 'WEIGHT-STATIONARY' },
  ACT:   { x: 808, y: 200, w: 174, h: 274, title: 'VECTOR ACT',      sub: 'RELU · GELU · SOFTMAX' },
  ACCUM: { x: 454, y: 504, w: 324, h: 92,  title: 'ACCUMULATORS',    sub: 'FP32 COLUMN BANKS' },
  OUTQ:  { x: 808, y: 504, w: 174, h: 92,  title: 'OUTPUT QUEUE',    sub: 'WB TO UB / HBM' },
};

// Decorative etched die badges (non-interactive telemetry & skew diagram)
const TELEMETRY_RECT = { x: 78, y: 504, w: 336, h: 92 };
const SKEW_BADGE_RECT = { x: 808, y: 72, w: 174, h: 98 };

// Clean Manhattan trace routes with zero label collisions
const TRACES = {
  host_to_wfifo: {
    signal: 'ctrl',
    pts: [[264, 112], [454, 112]],
  },
  host_to_ub: {
    signal: 'ctrl',
    pts: [[264, 138], [279, 138], [279, 224], [294, 224]],
  },
  host_to_hbm: {
    signal: 'ctrl',
    pts: [[171, 170], [171, 200]],
  },
  host_to_mxu: {
    signal: 'ctrl',
    pts: [[264, 152], [434, 152], [434, 212], [454, 212]],
  },
  host_to_act: {
    signal: 'ctrl',
    pts: [[171, 72], [171, 56], [895, 56], [895, 200]],
  },
  hbm_to_wfifo: {
    signal: 'addr',
    pts: [[264, 232], [282, 232], [282, 88], [454, 88]],
  },
  hbm_to_ub: {
    signal: 'data',
    pts: [[264, 314], [294, 314]],
  },
  hbm_to_ub_b: {
    signal: 'data',
    pts: [[264, 378], [294, 378]],
  },
  wfifo_to_mxu: {
    signal: 'ctrl',
    pts: [[616, 170], [616, 200]],
    multiCol: true,
  },
  ub_to_mxu: {
    signal: 'data',
    pts: [[414, 338], [454, 338]],
    multiRow: true,
  },
  ub_to_act_bypass: {
    signal: 'data',
    pts: [[354, 200], [354, 62], [860, 62], [860, 200]],
  },
  mxu_to_accum: {
    signal: 'wb',
    pts: [[616, 474], [616, 504]],
    multiCol: true,
  },
  mxu_to_act: {
    signal: 'data',
    pts: [[778, 338], [808, 338]],
  },
  accum_to_act: {
    signal: 'data',
    pts: [[778, 532], [793, 532], [793, 398], [808, 398]],
  },
  accum_to_outq: {
    signal: 'wb',
    pts: [[778, 558], [808, 558]],
  },
  act_to_outq: {
    signal: 'wb',
    pts: [[895, 474], [895, 504]],
  },
  outq_to_ub: {
    signal: 'wb',
    pts: [[895, 596], [895, 611], [354, 611], [354, 596], [354, 492], [354, 474]],
  },
  outq_to_hbm: {
    signal: 'wb',
    pts: [[895, 596], [895, 611], [171, 611], [171, 474]],
  },
};

// Carefully tuned bottom return bus avoids passing over Telemetry text
TRACES.outq_to_ub.pts = [[895, 596], [895, 610], [434, 610], [434, 456], [414, 456]];
TRACES.outq_to_hbm.pts = [[895, 596], [895, 610], [66, 610], [66, 428], [78, 428]];

function buildStep(base) {
  return {
    isDone: false,
    isError: false,
    activeTraces: [],
    activeUnits: [],
    systolic: {
      mode: 'idle',
      weightLoaded: 0,
      diagStart: 0,
      diagEnd: 0,
      waveColor: 'data',
      waveLabel: '',
      dualTile: false,
    },
    mxuReadout: 'IDLE · 64 PE STANDBY',
    accumFill: 0,
    actOp: null,
    actCurve: null,
    hbmRead: false,
    hbmWrite: false,
    fifoLevel: 0,
    ubLevel: 0,
    outqLevel: 0,
    ...base,
  };
}

export const TPU_WORKLOADS = [
  {
    id: 'matmul-bf16',
    label: 'MatMul 128×128 (BF16)',
    opcode: 'MXU.MATMUL.BF16',
    summary: 'HBM streams BF16 weight tiles into the Weight FIFO, latches them inside the 8×8 MXU, sweeps a diagonal cyan activation wave across row+col=diag, and drains FP32 sums into the Accumulator Banks.',
    metrics: [
      { label: 'Precision', value: 'BF16 → FP32' },
      { label: 'MXU Tile', value: '8×8 (64 MACs)' },
      { label: 'Throughput', value: '128 FLOP/cyc' },
      { label: 'Dataflow', value: 'Weight-Stat.' },
    ],
    steps: [
      buildStep({
        cycle: 1, totalSteps: 8, phase: 'FETCH',
        narration: 'Host dispatches MXU.MATMUL.BF16 descriptor and opens HBM read channels for tile W₀ and activation batch A₀.',
        activeUnits: ['HOST', 'HBM'],
        activeTraces: [
          { id: 'host_to_hbm', signal: 'ctrl', label: 'DMA DESC' },
          { id: 'host_to_wfifo', signal: 'ctrl', label: 'PREFETCH' },
          { id: 'host_to_ub', signal: 'ctrl', label: 'STAGE' },
        ],
        hbmRead: true,
        mxuReadout: 'AWAITING WEIGHT TILE W₀',
      }),
      buildStep({
        cycle: 2, totalSteps: 8, phase: 'DECODE',
        narration: 'HBM streams BF16 weights up into the 8-lane Weight FIFO while activation rows populate the Unified Buffer SRAM.',
        activeUnits: ['HBM', 'WFIFO', 'UB'],
        activeTraces: [
          { id: 'hbm_to_wfifo', signal: 'addr', label: 'W₀ [128×128]' },
          { id: 'hbm_to_ub', signal: 'data', label: 'A₀ [0:3]' },
          { id: 'hbm_to_ub_b', signal: 'data', label: 'A₀ [4:7]' },
        ],
        hbmRead: true,
        fifoLevel: 0.92,
        ubLevel: 0.85,
        mxuReadout: 'STAGING FIFO + UB',
      }),
      buildStep({
        cycle: 3, totalSteps: 8, phase: 'MEMORY',
        narration: 'Weight FIFO drops 8 parallel amber columns straight into the MXU, latching stationary weights across all 64 MAC cells.',
        activeUnits: ['WFIFO', 'MXU'],
        activeTraces: [
          { id: 'wfifo_to_mxu', signal: 'ctrl', label: 'LATCH W₀' },
        ],
        systolic: { mode: 'load', weightLoaded: 1, diagStart: 0, diagEnd: 0, waveColor: 'ctrl', waveLabel: 'LATCH W₀' },
        fifoLevel: 0.45,
        ubLevel: 0.85,
        mxuReadout: '64 AMBER WEIGHTS LATCHED',
      }),
      buildStep({
        cycle: 4, totalSteps: 8, phase: 'EXECUTE',
        narration: 'Skewed activation rows enter from Unified Buffer; diagonal cyan wavefront sweeps row+col = 0→6 across the upper MXU triangle.',
        activeUnits: ['UB', 'MXU'],
        activeTraces: [
          { id: 'ub_to_mxu', signal: 'data', label: 'SKEW A₀' },
          { id: 'host_to_mxu', signal: 'ctrl', label: 'SYSTOLIC CLK' },
        ],
        systolic: { mode: 'wave', weightLoaded: 1, diagStart: 0, diagEnd: 7, waveColor: 'data', waveLabel: 'BF16 MAC' },
        fifoLevel: 0.35,
        ubLevel: 0.65,
        accumFill: 0.22,
        mxuReadout: 'DIAG WAVE d = 0..7 · ACTIVE',
      }),
      buildStep({
        cycle: 5, totalSteps: 8, phase: 'EXECUTE',
        narration: 'Peak systolic occupancy! Cyan wavefront crosses the main diagonal (row+col = 7→14), firing all 64 weight-stationary MACs in lockstep.',
        activeUnits: ['UB', 'MXU', 'ACCUM'],
        activeTraces: [
          { id: 'ub_to_mxu', signal: 'data', label: 'A₀ STREAM' },
          { id: 'mxu_to_accum', signal: 'wb', label: 'PARTIAL SUM' },
        ],
        systolic: { mode: 'wave', weightLoaded: 1, diagStart: 4, diagEnd: 14, waveColor: 'data', waveLabel: 'PEAK MAC' },
        fifoLevel: 0.25,
        ubLevel: 0.45,
        accumFill: 0.68,
        mxuReadout: 'PEAK WAVE · 64/64 MACs HOT',
      }),
      buildStep({
        cycle: 6, totalSteps: 8, phase: 'MEMORY',
        narration: 'Completed dot-product partial sums drain straight out the bottom edge of each MXU column into the 8 FP32 Accumulator Banks.',
        activeUnits: ['MXU', 'ACCUM'],
        activeTraces: [
          { id: 'mxu_to_accum', signal: 'wb', label: 'FP32 DRAIN' },
        ],
        systolic: { mode: 'drain', weightLoaded: 1, diagStart: 10, diagEnd: 14, waveColor: 'wb', waveLabel: 'DRAIN' },
        fifoLevel: 0.2,
        ubLevel: 0.3,
        accumFill: 0.96,
        mxuReadout: 'DRAINING → ACCUM BANKS',
      }),
      buildStep({
        cycle: 7, totalSteps: 8, phase: 'WRITEBACK',
        narration: 'Accumulator Banks forward finished BF16 tile C₀ into the Output Queue, staging emerald writeback frames back to SRAM & HBM.',
        activeUnits: ['ACCUM', 'OUTQ'],
        activeTraces: [
          { id: 'accum_to_outq', signal: 'wb', label: 'TILE C₀' },
        ],
        systolic: { mode: 'idle', weightLoaded: 0.6, diagStart: 0, diagEnd: 0, waveColor: 'data', waveLabel: '' },
        accumFill: 0.48,
        outqLevel: 0.9,
        mxuReadout: 'TILE C₀ COMMITTING',
      }),
      buildStep({
        cycle: 8, totalSteps: 8, phase: 'WRITEBACK',
        narration: 'Output Queue commits C₀ across the return bus to both Unified Buffer (for reuse) and HBM. MatMul 128×128 complete.',
        activeUnits: ['OUTQ', 'UB', 'HBM'],
        activeTraces: [
          { id: 'outq_to_ub', signal: 'wb', label: 'REUSE C₀' },
          { id: 'outq_to_hbm', signal: 'wb', label: 'COMMIT HBM' },
        ],
        systolic: { mode: 'idle', weightLoaded: 0.3, diagStart: 0, diagEnd: 0, waveColor: 'wb', waveLabel: 'DONE' },
        hbmWrite: true,
        ubLevel: 0.8,
        outqLevel: 0.22,
        mxuReadout: 'DONE · C₀ = W₀ × A₀',
        isDone: true,
      }),
    ],
  },
  {
    id: 'transformer-qkt',
    label: 'Transformer Q·Kᵀ',
    opcode: 'ATTN.QKT.SCALE',
    summary: 'Dual projection tiles stream Q into Unified Buffer and Kᵀ into Weight FIFO. Pipelined diagonal waves compute attention logits, then the Vector Activation Unit scales by 1/√d and normalizes with Softmax.',
    metrics: [
      { label: 'Precision', value: 'BF16 / FP32' },
      { label: 'Head Tile', value: '64×64 Q·Kᵀ' },
      { label: 'Fused Op', value: 'Scale+Softmax' },
      { label: 'Pipeline', value: 'Dual Wave' },
    ],
    steps: [
      buildStep({
        cycle: 1, totalSteps: 9, phase: 'FETCH',
        narration: 'Scalar Control launches fused Attention kernel ATTN.QKT.SCALE, requesting Q and transposed Kᵀ blocks from HBM.',
        activeUnits: ['HOST', 'HBM'],
        activeTraces: [
          { id: 'host_to_hbm', signal: 'ctrl', label: 'FETCH Q,Kᵀ' },
          { id: 'host_to_act', signal: 'ctrl', label: 'ARM SOFTMAX' },
        ],
        hbmRead: true,
        mxuReadout: 'DISPATCH Q·Kᵀ ATTENTION',
      }),
      buildStep({
        cycle: 2, totalSteps: 9, phase: 'MEMORY',
        narration: 'Dual HBM channels load Kᵀ keys into Weight FIFO and Q queries into Unified Buffer in parallel for zero stall.',
        activeUnits: ['HBM', 'WFIFO', 'UB'],
        activeTraces: [
          { id: 'hbm_to_wfifo', signal: 'addr', label: 'KEY TILE Kᵀ' },
          { id: 'hbm_to_ub', signal: 'data', label: 'QUERY Q₀' },
          { id: 'hbm_to_ub_b', signal: 'data', label: 'QUERY Q₁' },
        ],
        hbmRead: true,
        fifoLevel: 0.94,
        ubLevel: 0.9,
        mxuReadout: 'DUAL TILE LOADED',
      }),
      buildStep({
        cycle: 3, totalSteps: 9, phase: 'DECODE',
        narration: 'Weight FIFO latches Kᵀ columns across all 64 systolic cells as amber stationary weights ready for multi-query dot products.',
        activeUnits: ['WFIFO', 'MXU'],
        activeTraces: [
          { id: 'wfifo_to_mxu', signal: 'ctrl', label: 'LATCH Kᵀ' },
        ],
        systolic: { mode: 'load', weightLoaded: 1, diagStart: 0, diagEnd: 0, waveColor: 'ctrl', waveLabel: 'Kᵀ LATCH' },
        fifoLevel: 0.4,
        ubLevel: 0.9,
        mxuReadout: 'Kᵀ WEIGHT-STATIONARY',
      }),
      buildStep({
        cycle: 4, totalSteps: 9, phase: 'EXECUTE',
        narration: 'First query tile Q₀ enters skewed from UB; leading cyan diagonal wave sweeps across the stationary Kᵀ matrix.',
        activeUnits: ['UB', 'MXU'],
        activeTraces: [
          { id: 'ub_to_mxu', signal: 'data', label: 'QUERY Q₀' },
        ],
        systolic: { mode: 'wave', weightLoaded: 1, diagStart: 0, diagEnd: 11, waveColor: 'data', waveLabel: 'Q₀·Kᵀ' },
        ubLevel: 0.65,
        accumFill: 0.3,
        mxuReadout: 'Q₀·Kᵀ WAVEFRONT',
      }),
      buildStep({
        cycle: 5, totalSteps: 9, phase: 'EXECUTE',
        narration: 'Dual-wave pipeline! Q₁ trails Q₀ directly across the MXU while raw Q₀·Kᵀ logits already begin draining downward.',
        activeUnits: ['UB', 'MXU', 'ACCUM'],
        activeTraces: [
          { id: 'ub_to_mxu', signal: 'data', label: 'QUERY Q₁' },
          { id: 'mxu_to_accum', signal: 'wb', label: 'LOGITS S₀' },
        ],
        systolic: { mode: 'wave', weightLoaded: 1, diagStart: 2, diagEnd: 14, waveColor: 'data', waveLabel: 'Q₀/Q₁·Kᵀ', dualTile: true },
        ubLevel: 0.32,
        accumFill: 0.8,
        mxuReadout: 'DUAL WAVE · Q₀ + Q₁',
      }),
      buildStep({
        cycle: 6, totalSteps: 9, phase: 'MEMORY',
        narration: 'Accumulators finish collecting full score rows and stream raw logits sideways into the Vector Activation Unit.',
        activeUnits: ['ACCUM', 'ACT'],
        activeTraces: [
          { id: 'accum_to_act', signal: 'data', label: 'RAW SCORES' },
        ],
        systolic: { mode: 'drain', weightLoaded: 0.85, diagStart: 12, diagEnd: 14, waveColor: 'wb', waveLabel: 'DRAIN' },
        accumFill: 0.92,
        actOp: 'Scale 1/√d',
        actCurve: 'scale',
        mxuReadout: 'STREAMING → VECTOR ACT',
      }),
      buildStep({
        cycle: 7, totalSteps: 9, phase: 'EXECUTE',
        narration: 'Vector Activation lanes multiply logits by 1/√d and run row-wise exp + sum normalization (Softmax) into probabilities.',
        activeUnits: ['ACT'],
        activeTraces: [
          { id: 'accum_to_act', signal: 'data', label: 'NORM ROWS' },
          { id: 'host_to_act', signal: 'ctrl', label: 'SOFTMAX' },
        ],
        systolic: { mode: 'idle', weightLoaded: 0.45, diagStart: 0, diagEnd: 0, waveColor: 'data', waveLabel: '' },
        accumFill: 0.45,
        actOp: 'Softmax',
        actCurve: 'softmax',
        mxuReadout: 'ACT: SCALE + SOFTMAX',
      }),
      buildStep({
        cycle: 8, totalSteps: 9, phase: 'WRITEBACK',
        narration: 'Normalized attention weights drain from Vector Activation into Output Queue for downstream Value (V) multiplication.',
        activeUnits: ['ACT', 'OUTQ'],
        activeTraces: [
          { id: 'act_to_outq', signal: 'wb', label: 'ATTN PROBS' },
        ],
        systolic: { mode: 'idle', weightLoaded: 0.25, diagStart: 0, diagEnd: 0, waveColor: 'wb', waveLabel: '' },
        actOp: 'Softmax',
        actCurve: 'softmax',
        outqLevel: 0.88,
        mxuReadout: 'PROBS → OUTPUT QUEUE',
      }),
      buildStep({
        cycle: 9, totalSteps: 9, phase: 'WRITEBACK',
        narration: 'Attention map P = Softmax(Q·Kᵀ/√d) committed to Unified Buffer for immediate P·V matmul and mirrored to HBM.',
        activeUnits: ['OUTQ', 'UB', 'HBM'],
        activeTraces: [
          { id: 'outq_to_ub', signal: 'wb', label: 'TO P·V' },
          { id: 'outq_to_hbm', signal: 'wb', label: 'STORE HBM' },
        ],
        systolic: { mode: 'idle', weightLoaded: 0.2, diagStart: 0, diagEnd: 0, waveColor: 'wb', waveLabel: 'DONE' },
        hbmWrite: true,
        ubLevel: 0.86,
        outqLevel: 0.2,
        mxuReadout: 'DONE · P = SOFTMAX(Q·Kᵀ)',
        isDone: true,
      }),
    ],
  },
  {
    id: 'ffn-mlp',
    label: 'Feed-Forward MLP',
    opcode: 'FFN.DENSE.GELU',
    summary: 'Dense weight-stationary burst blasts hidden activations across a pre-loaded MXU and streams accumulated logits directly into fused GeLU activation with zero off-chip round trips.',
    metrics: [
      { label: 'Precision', value: 'BF16 Dense' },
      { label: 'Activation', value: 'Fused GeLU' },
      { label: 'Reuse', value: '8× Weight Hold' },
      { label: 'Round-Trip', value: 'Zero HBM' },
    ],
    steps: [
      buildStep({
        cycle: 1, totalSteps: 8, phase: 'FETCH',
        narration: 'Host sequences FFN.DENSE.GELU: pre-stage MLP projection matrix W_up and fuse downstream GeLU activation stage.',
        activeUnits: ['HOST', 'HBM', 'ACT'],
        activeTraces: [
          { id: 'host_to_wfifo', signal: 'ctrl', label: 'LOAD W_up' },
          { id: 'host_to_act', signal: 'ctrl', label: 'FUSE GELU' },
          { id: 'host_to_hbm', signal: 'ctrl', label: 'BURST RD' },
        ],
        hbmRead: true,
        actOp: 'GeLU',
        actCurve: 'gelu',
        mxuReadout: 'SEQUENCING FFN + GELU',
      }),
      buildStep({
        cycle: 2, totalSteps: 8, phase: 'MEMORY',
        narration: 'HBM streams dense projection weights into Weight FIFO while hidden-state tokens stage in Unified Buffer.',
        activeUnits: ['HBM', 'WFIFO', 'UB'],
        activeTraces: [
          { id: 'hbm_to_wfifo', signal: 'addr', label: 'W_up [4d×d]' },
          { id: 'hbm_to_ub', signal: 'data', label: 'TOKENS X' },
        ],
        hbmRead: true,
        fifoLevel: 0.98,
        ubLevel: 0.88,
        mxuReadout: 'FIFO FULL · READY',
      }),
      buildStep({
        cycle: 3, totalSteps: 8, phase: 'DECODE',
        narration: 'Amber MLP weights lock into all 64 MXU cells. They will stay stationary across the entire token micro-batch.',
        activeUnits: ['WFIFO', 'MXU'],
        activeTraces: [
          { id: 'wfifo_to_mxu', signal: 'ctrl', label: 'LOCK W_up' },
        ],
        systolic: { mode: 'load', weightLoaded: 1, diagStart: 0, diagEnd: 0, waveColor: 'ctrl', waveLabel: 'W_up LOCK' },
        fifoLevel: 0.5,
        ubLevel: 0.88,
        mxuReadout: 'W_up LOCKED (8× REUSE)',
      }),
      buildStep({
        cycle: 4, totalSteps: 8, phase: 'EXECUTE',
        narration: 'Dense systolic burst! Back-to-back diagonal cyan pulses sweep the MXU continuously, maximizing arithmetic intensity.',
        activeUnits: ['UB', 'MXU'],
        activeTraces: [
          { id: 'ub_to_mxu', signal: 'data', label: 'BURST X[0:7]' },
          { id: 'host_to_mxu', signal: 'ctrl', label: 'BURST CLK' },
        ],
        systolic: { mode: 'burst', weightLoaded: 1, diagStart: 0, diagEnd: 14, waveColor: 'data', waveLabel: 'MLP BURST', dualTile: true },
        ubLevel: 0.58,
        accumFill: 0.55,
        mxuReadout: 'BURST SWEEP · 64/64 HOT',
      }),
      buildStep({
        cycle: 5, totalSteps: 8, phase: 'EXECUTE',
        narration: 'Accumulators absorb continuous FP32 partial-sum waves while forwarding completed feature rows straight to Vector Act.',
        activeUnits: ['MXU', 'ACCUM', 'ACT'],
        activeTraces: [
          { id: 'mxu_to_accum', signal: 'wb', label: 'DENSE SUM' },
          { id: 'accum_to_act', signal: 'data', label: 'FUSE → ACT' },
        ],
        systolic: { mode: 'burst', weightLoaded: 1, diagStart: 3, diagEnd: 14, waveColor: 'data', waveLabel: 'OVERLAP', dualTile: true },
        ubLevel: 0.35,
        accumFill: 0.94,
        actOp: 'GeLU',
        actCurve: 'gelu',
        mxuReadout: 'MXU ⇄ ACCUM ⇄ GELU',
      }),
      buildStep({
        cycle: 6, totalSteps: 8, phase: 'EXECUTE',
        narration: 'Fused GeLU nonlinearity evaluates smooth x·Φ(x) curves on all 8 vector lanes — keeping data entirely on-chip.',
        activeUnits: ['ACCUM', 'ACT'],
        activeTraces: [
          { id: 'accum_to_act', signal: 'data', label: 'GELU IN' },
        ],
        systolic: { mode: 'drain', weightLoaded: 0.9, diagStart: 10, diagEnd: 14, waveColor: 'wb', waveLabel: 'FLUSH' },
        accumFill: 0.55,
        actOp: 'GeLU',
        actCurve: 'gelu',
        mxuReadout: 'ACT: EVALUATING GELU(x)',
      }),
      buildStep({
        cycle: 7, totalSteps: 8, phase: 'WRITEBACK',
        narration: 'Activated MLP tensors exit Vector Act into Output Queue and stream straight back to Unified Buffer without touching HBM.',
        activeUnits: ['ACT', 'OUTQ', 'UB'],
        activeTraces: [
          { id: 'act_to_outq', signal: 'wb', label: 'GELU OUT' },
          { id: 'outq_to_ub', signal: 'wb', label: 'ON-CHIP UB' },
        ],
        systolic: { mode: 'idle', weightLoaded: 0.55, diagStart: 0, diagEnd: 0, waveColor: 'wb', waveLabel: '' },
        actOp: 'GeLU',
        actCurve: 'gelu',
        outqLevel: 0.85,
        ubLevel: 0.78,
        mxuReadout: 'ON-CHIP LOOPBACK → UB',
      }),
      buildStep({
        cycle: 8, totalSteps: 8, phase: 'WRITEBACK',
        narration: 'Hidden layer output committed to Unified Buffer ready for W_down projection. Zero intermediate HBM bandwidth spent.',
        activeUnits: ['OUTQ', 'UB'],
        activeTraces: [
          { id: 'outq_to_ub', signal: 'wb', label: 'READY W_dn' },
        ],
        systolic: { mode: 'idle', weightLoaded: 0.35, diagStart: 0, diagEnd: 0, waveColor: 'wb', waveLabel: 'DONE' },
        ubLevel: 0.92,
        outqLevel: 0.18,
        mxuReadout: 'DONE · ZERO HBM SPILL',
        isDone: true,
      }),
    ],
  },
  {
    id: 'batch-softmax',
    label: 'Batch Softmax',
    opcode: 'VEC.SOFTMAX.B8',
    summary: 'Bypasses the 8×8 MXU (preserving stationary weights inside!) and streams 8 logit rows straight from Unified Buffer to the Vector Activation Unit for max-subtract, exp, and sum normalization.',
    metrics: [
      { label: 'Unit Focus', value: 'Vector Act' },
      { label: 'MXU State', value: 'Bypassed' },
      { label: 'Batch', value: '8 Rows × 64' },
      { label: 'Norm', value: 'Σpᵢ = 1.00' },
    ],
    steps: [
      buildStep({
        cycle: 1, totalSteps: 7, phase: 'FETCH',
        narration: 'Host decodes VEC.SOFTMAX.B8 and opens the Unified Buffer bypass highway straight into the Vector Activation Unit.',
        activeUnits: ['HOST', 'UB', 'ACT'],
        activeTraces: [
          { id: 'host_to_ub', signal: 'ctrl', label: 'BYPASS RD' },
          { id: 'host_to_act', signal: 'ctrl', label: 'CFG NORM' },
        ],
        systolic: { mode: 'bypass', weightLoaded: 0.45, diagStart: 0, diagEnd: 0, waveColor: 'ctrl', waveLabel: 'HOLD' },
        ubLevel: 0.92,
        actOp: 'Softmax',
        actCurve: 'softmax',
        mxuReadout: 'MXU BYPASSED · WEIGHTS HELD',
      }),
      buildStep({
        cycle: 2, totalSteps: 7, phase: 'MEMORY',
        narration: 'Batch logit rows stream along the top bypass rail from Unified Buffer straight to Vector Act — skipping the MXU completely.',
        activeUnits: ['UB', 'ACT'],
        activeTraces: [
          { id: 'ub_to_act_bypass', signal: 'data', label: 'BYPASS B[0:7]' },
        ],
        systolic: { mode: 'bypass', weightLoaded: 0.45, diagStart: 0, diagEnd: 0, waveColor: 'data', waveLabel: 'BYPASS' },
        ubLevel: 0.68,
        actOp: 'Softmax',
        actCurve: 'softmax',
        mxuReadout: 'BYPASS ACTIVE (NO MAC)',
      }),
      buildStep({
        cycle: 3, totalSteps: 7, phase: 'DECODE',
        narration: 'Pass 1 (Reduce): Vector lanes find each row maximum (mᵢ) to guarantee numerical stability before exponentiation.',
        activeUnits: ['ACT'],
        activeTraces: [
          { id: 'ub_to_act_bypass', signal: 'data', label: 'FIND MAX' },
        ],
        systolic: { mode: 'bypass', weightLoaded: 0.4, diagStart: 0, diagEnd: 0, waveColor: 'data', waveLabel: 'HOLD' },
        ubLevel: 0.55,
        actOp: 'Max Reduce',
        actCurve: 'softmax',
        mxuReadout: 'ACT PASS 1 · ROW MAX',
      }),
      buildStep({
        cycle: 4, totalSteps: 7, phase: 'EXECUTE',
        narration: 'Pass 2 (Exponentiate): Lanes evaluate exp(x − mᵢ) across all 8 batch rows in parallel and sum denominators locally.',
        activeUnits: ['ACT'],
        activeTraces: [
          { id: 'host_to_act', signal: 'ctrl', label: 'EXP + SUM' },
        ],
        systolic: { mode: 'bypass', weightLoaded: 0.35, diagStart: 0, diagEnd: 0, waveColor: 'data', waveLabel: 'HOLD' },
        ubLevel: 0.45,
        actOp: 'exp(x-m)',
        actCurve: 'softmax',
        mxuReadout: 'ACT PASS 2 · EXP & SUM',
      }),
      buildStep({
        cycle: 5, totalSteps: 7, phase: 'EXECUTE',
        narration: 'Pass 3 (Normalize): Dividing by Σexp scales every probability row so each row sums strictly to 1.00.',
        activeUnits: ['ACT', 'OUTQ'],
        activeTraces: [
          { id: 'act_to_outq', signal: 'wb', label: 'Σpᵢ = 1.00' },
        ],
        systolic: { mode: 'bypass', weightLoaded: 0.35, diagStart: 0, diagEnd: 0, waveColor: 'wb', waveLabel: 'HOLD' },
        ubLevel: 0.35,
        outqLevel: 0.72,
        actOp: 'Normalize',
        actCurve: 'softmax',
        mxuReadout: 'ACT PASS 3 · NORMALIZE',
      }),
      buildStep({
        cycle: 6, totalSteps: 7, phase: 'WRITEBACK',
        narration: 'Output Queue streams normalized probability rows back into Unified Buffer SRAM over the emerald writeback highway.',
        activeUnits: ['OUTQ', 'UB'],
        activeTraces: [
          { id: 'outq_to_ub', signal: 'wb', label: 'PROB ROWS' },
        ],
        systolic: { mode: 'bypass', weightLoaded: 0.35, diagStart: 0, diagEnd: 0, waveColor: 'wb', waveLabel: 'HOLD' },
        ubLevel: 0.84,
        outqLevel: 0.45,
        mxuReadout: 'RETURNING → UNIFIED BUF',
      }),
      buildStep({
        cycle: 7, totalSteps: 7, phase: 'WRITEBACK',
        narration: 'Batch Softmax complete! Normalized rows mirrored to HBM while the MXU still holds its stationary weights ready for the next MatMul.',
        activeUnits: ['OUTQ', 'HBM', 'UB'],
        activeTraces: [
          { id: 'outq_to_hbm', signal: 'wb', label: 'MIRROR HBM' },
          { id: 'outq_to_ub', signal: 'wb', label: 'FINAL UB' },
        ],
        systolic: { mode: 'bypass', weightLoaded: 0.35, diagStart: 0, diagEnd: 0, waveColor: 'wb', waveLabel: 'PRESERVED' },
        hbmWrite: true,
        ubLevel: 0.9,
        outqLevel: 0.15,
        mxuReadout: 'DONE · WEIGHTS PRESERVED',
        isDone: true,
      }),
    ],
  },
];

function clamp(v, min = 0, max = 1) {
  return v < min ? min : v > max ? max : v;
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

function polyPath(ctx, pts, radius = 6) {
  if (!pts.length) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const d1 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const d2 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const r = Math.min(radius, d1 * 0.45, d2 * 0.45);
    ctx.arcTo(p1[0], p1[1], p2[0], p2[1], r);
  }
  ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
}

function samplePolyline(pts, tNorm) {
  const t = clamp(tNorm, 0, 1);
  if (pts.length < 2) return { x: pts[0]?.[0] || 0, y: pts[0]?.[1] || 0, ang: 0 };
  let total = 0;
  const segs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    segs.push(len);
    total += len;
  }
  if (total === 0) return { x: pts[0][0], y: pts[0][1], ang: 0 };
  let target = t * total;
  for (let i = 0; i < segs.length; i++) {
    if (target <= segs[i] || i === segs.length - 1) {
      const f = segs[i] > 0 ? clamp(target / segs[i], 0, 1) : 0;
      const x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f;
      const y = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f;
      const ang = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]);
      return { x, y, ang };
    }
    target -= segs[i];
  }
  return { x: pts[pts.length - 1][0], y: pts[pts.length - 1][1], ang: 0 };
}

export class TpuVisualizer {
  constructor(canvas, { onSelectUnit, onHoverUnit } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onSelectUnit = onSelectUnit || (() => {});
    this.onHoverUnit = onHoverUnit || (() => {});

    this.snapshot = null;
    this.stepDurationMs = 960;
    this.phaseStartTime = performance.now();
    this.signalFilter = null;
    this.selectedUnit = null;
    this.hoveredUnit = null;

    this.dpr = 1;
    this.viewW = 800;
    this.viewH = 500;
    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;

    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
    this.motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)') || null;
    this._onMotionChange = (e) => { this.reducedMotion = e.matches; };
    this.motionQuery?.addEventListener?.('change', this._onMotionChange);

    // Optional matching ceramic substrate texture
    this.substrateReady = false;
    this.substrateImg = new Image();
    this.substrateImg.onload = () => { this.substrateReady = true; };
    this.substrateImg.onerror = () => { this.substrateReady = false; };
    this.substrateImg.src = './assets/substrate.jpg';

    this.rafId = null;
    this.lastTime = performance.now();

    this._onPointerMove = (e) => {
      const { x, y } = this.toLogical(e.clientX, e.clientY);
      const hit = this.hitTest(x, y);
      if (hit !== this.hoveredUnit) {
        this.hoveredUnit = hit;
        this.canvas.style.cursor = hit ? 'pointer' : 'default';
        this.onHoverUnit(hit);
      }
    };
    this._onPointerLeave = () => {
      this.hoveredUnit = null;
      this.canvas.style.cursor = 'default';
      this.onHoverUnit(null);
    };
    this._onClick = (e) => {
      const { x, y } = this.toLogical(e.clientX, e.clientY);
      const hit = this.hitTest(x, y);
      this.selectedUnit = hit === this.selectedUnit ? null : hit;
      this.onSelectUnit(this.selectedUnit);
    };

    this.bindEvents();
    this.resize();
    this.startLoop();
  }

  setSnapshot(step, stepDurationMs = 960) {
    this.snapshot = step || null;
    this.stepDurationMs = Math.max(120, stepDurationMs);
    this.phaseStartTime = performance.now();
  }

  setSignalFilter(filter) {
    this.signalFilter = filter || null;
  }

  setSelectedUnit(unitId) {
    this.selectedUnit = unitId || null;
  }

  resize() {
    const parent = this.canvas?.parentElement;
    if (!parent) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(240, Math.floor(parent.clientWidth || this.canvas.clientWidth || 800));
    const h = Math.max(200, Math.floor(parent.clientHeight || this.canvas.clientHeight || 500));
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
    return {
      x: (clientX - rect.left - this.offsetX) / (this.scale || 1),
      y: (clientY - rect.top - this.offsetY) / (this.scale || 1),
    };
  }

  hitTest(lx, ly) {
    for (const [id, b] of Object.entries(BLOCKS)) {
      if (lx >= b.x && lx <= b.x + b.w && ly >= b.y && ly <= b.y + b.h) {
        return id;
      }
    }
    return null;
  }

  bindEvents() {
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      if (this.canvas.parentElement) {
        this.resizeObserver.observe(this.canvas.parentElement);
      }
    }
    this.canvas.addEventListener('pointermove', this._onPointerMove);
    this.canvas.addEventListener('pointerleave', this._onPointerLeave);
    this.canvas.addEventListener('click', this._onClick);
  }

  destroy() {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.resizeObserver?.disconnect();
    this.motionQuery?.removeEventListener?.('change', this._onMotionChange);
    this.canvas.removeEventListener('pointermove', this._onPointerMove);
    this.canvas.removeEventListener('pointerleave', this._onPointerLeave);
    this.canvas.removeEventListener('click', this._onClick);
  }

  startLoop() {
    const tick = (now) => {
      this.lastTime = now;
      this.render(now);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  getMxuGridGeom() {
    const b = BLOCKS.MXU;
    const padL = 22;
    const padR = 14;
    const padT = 38;
    const padB = 22;
    const gw = b.w - padL - padR;
    const gh = b.h - padT - padB;
    const gap = 3.5;
    const cellW = (gw - gap * 7) / 8;
    const cellH = (gh - gap * 7) / 8;
    return {
      x0: b.x + padL,
      y0: b.y + padT,
      gw,
      gh,
      gap,
      cellW,
      cellH,
      colCenter: (c) => b.x + padL + c * (cellW + gap) + cellW / 2,
      rowCenter: (r) => b.y + padT + r * (cellH + gap) + cellH / 2,
    };
  }

  signalDimmed(sig) {
    return Boolean(this.signalFilter && this.signalFilter !== sig);
  }

  render(now) {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.viewW, this.viewH);

    // Obsidian background matching SiliconPath
    ctx.fillStyle = '#090c10';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    if (this.substrateReady) {
      ctx.save();
      ctx.globalAlpha = 0.22;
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

    const vig = ctx.createRadialGradient(
      this.viewW / 2, this.viewH / 2, this.viewW * 0.14,
      this.viewW / 2, this.viewH / 2, Math.max(this.viewW, this.viewH) * 0.72
    );
    vig.addColorStop(0, 'rgba(18, 24, 34, 0.08)');
    vig.addColorStop(1, 'rgba(5, 7, 10, 0.78)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    ctx.translate(this.offsetX, this.offsetY);
    ctx.scale(this.scale, this.scale);

    const snap = this.snapshot;
    const elapsed = Math.max(0, now - this.phaseStartTime);
    const prog = this.reducedMotion
      ? 0.65
      : clamp(elapsed / Math.max(220, this.stepDurationMs * 0.88), 0, 1);

    // Compute live diagonal wave position (0..14 across 8×8 MXU)
    const waveState = this.computeWaveState(snap, prog, now);

    this.drawCeramicPackage(ctx);
    this.drawSiliconDie(ctx);
    this.drawInactiveTraces(ctx);
    this.drawSystolicRails(ctx, snap, prog, now, waveState);
    this.drawActiveTraces(ctx, snap, prog, now);
    this.drawHostBlock(ctx, snap, now);
    this.drawHbmBlock(ctx, snap, now);
    this.drawWeightFifo(ctx, snap, now);
    this.drawUnifiedBuffer(ctx, snap, now);
    this.drawMxuArray(ctx, snap, now, waveState);
    this.drawAccumulators(ctx, snap, now);
    this.drawVectorAct(ctx, snap, now);
    this.drawOutputQueue(ctx, snap, now);
    this.drawSkewBadge(ctx, snap, now, waveState);
    this.drawTelemetryStrip(ctx, snap, now, waveState);
    this.drawDieMarkings(ctx, snap);

    ctx.restore();
  }

  computeWaveState(snap, prog, now) {
    const sys = snap?.systolic;
    if (!sys) {
      // Gentle idle shimmer so the systolic array never looks dead before workload launch
      const idleDiag = this.reducedMotion ? 7 : ((now / 380) % 19) - 2;
      return {
        mode: 'idle',
        weightLoaded: 0.25,
        diag: idleDiag,
        secondaryDiag: -99,
        waveColor: 'data',
        waveLabel: 'STANDBY',
        dualTile: false,
      };
    }

    const mode = sys.mode || 'idle';
    const d0 = sys.diagStart ?? 0;
    const d1 = sys.diagEnd ?? 14;
    let diag = d0;
    let secondaryDiag = -99;

    if (mode === 'wave') {
      if (this.reducedMotion) {
        diag = (d0 + d1) * 0.5;
        if (sys.dualTile) secondaryDiag = diag - 5;
      } else {
        // Combine initial progress sweep with smooth looping diagonal cursor so paused EXECUTE stays vivid
        const cycle = (now % 2100) / 2100;
        const span = Math.max(4, d1 - d0 + 3);
        const loopDiag = d0 - 1 + cycle * span;
        diag = prog < 0.92 ? d0 + (d1 - d0) * prog : loopDiag;
        if (sys.dualTile) {
          secondaryDiag = diag - 5.2;
          if (secondaryDiag < -1.5) secondaryDiag += 16;
        }
      }
    } else if (mode === 'burst') {
      if (this.reducedMotion) {
        diag = 7;
        secondaryDiag = 2;
      } else {
        const cycle = (now % 1350) / 1350;
        diag = -1 + cycle * 17;
        secondaryDiag = ((diag + 8.5) % 17) - 1;
      }
    } else if (mode === 'drain') {
      diag = d0 + (d1 - d0) * prog;
    } else if (mode === 'load') {
      diag = -10;
    } else {
      diag = -10;
    }

    return {
      mode,
      weightLoaded: clamp(sys.weightLoaded ?? 0, 0, 1),
      diag,
      secondaryDiag,
      waveColor: sys.waveColor || 'data',
      waveLabel: sys.waveLabel || '',
      dualTile: Boolean(sys.dualTile),
    };
  }

  drawCeramicPackage(ctx) {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.68)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 10;
    roundRectPath(ctx, 32, 24, 996, 620, 18);
    ctx.fillStyle = '#141920';
    ctx.fill();
    ctx.restore();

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

    // Gold perimeter pins
    for (let x = 92; x <= 968; x += 28) {
      ctx.fillStyle = '#9c7b3b';
      ctx.fillRect(x, 15, 10, 11);
      ctx.fillRect(x, 642, 10, 11);
      ctx.fillStyle = '#d4af63';
      ctx.fillRect(x + 1, 16, 8, 3);
      ctx.fillRect(x + 1, 648, 8, 3);
    }
    for (let y = 78; y <= 586; y += 28) {
      ctx.fillStyle = '#9c7b3b';
      ctx.fillRect(20, y, 12, 10);
      ctx.fillRect(1028, y, 12, 10);
      ctx.fillStyle = '#d4af63';
      ctx.fillRect(21, y + 1, 3, 8);
      ctx.fillRect(1036, y + 1, 3, 8);
    }

    // Corner mounting fiducials
    for (const [cx, cy] of [[52, 44], [1008, 44], [52, 624], [1008, 624]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 5.2, 0, Math.PI * 2);
      ctx.fillStyle = '#0b0f14';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(212, 175, 99, 0.45)';
      ctx.stroke();
    }
  }

  drawSiliconDie(ctx) {
    roundRectPath(ctx, 54, 44, 952, 578, 10);
    const dieGrad = ctx.createLinearGradient(54, 44, 1006, 622);
    dieGrad.addColorStop(0, '#0f141c');
    dieGrad.addColorStop(0.55, '#0b1017');
    dieGrad.addColorStop(1, '#090d13');
    ctx.fillStyle = dieGrad;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.stroke();

    // Subtle silicon reticle grid
    ctx.save();
    roundRectPath(ctx, 54, 44, 952, 578, 10);
    ctx.clip();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.035)';
    ctx.lineWidth = 1;
    for (let x = 78; x < 1006; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 44);
      ctx.lineTo(x, 622);
      ctx.stroke();
    }
    for (let y = 64; y < 622; y += 32) {
      ctx.beginPath();
      ctx.moveTo(54, y);
      ctx.lineTo(1006, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawInactiveTraces(ctx) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const trace of Object.values(TRACES)) {
      if (trace.multiCol || trace.multiRow) continue;
      const dimmed = this.signalDimmed(trace.signal);
      polyPath(ctx, trace.pts, 6);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = dimmed
        ? 'rgba(71, 85, 105, 0.14)'
        : 'rgba(100, 116, 139, 0.24)';
      ctx.stroke();
    }
    ctx.restore();
  }

  drawSystolicRails(ctx, snap, prog, now, waveState) {
    const g = this.getMxuGridGeom();
    const wfifo = BLOCKS.WFIFO;
    const ub = BLOCKS.UB;
    const mxu = BLOCKS.MXU;
    const accum = BLOCKS.ACCUM;

    const activeIds = new Set((snap?.activeTraces || []).map((t) => t.id));
    const wActive = activeIds.has('wfifo_to_mxu') && !this.signalDimmed('ctrl');
    const aActive = activeIds.has('ub_to_mxu') && !this.signalDimmed('data');
    const dActive = activeIds.has('mxu_to_accum') && !this.signalDimmed('wb');

    ctx.save();
    ctx.lineCap = 'round';

    // 8 vertical Weight FIFO -> MXU lanes (amber #f5a623)
    for (let c = 0; c < 8; c++) {
      const x = g.colCenter(c);
      const y1 = wfifo.y + wfifo.h;
      const y2 = mxu.y;
      ctx.beginPath();
      ctx.moveTo(x, y1);
      ctx.lineTo(x, y2);
      ctx.lineWidth = wActive ? 2.2 : 1.2;
      ctx.strokeStyle = wActive
        ? SIGNAL_COLORS.ctrl.core
        : this.signalDimmed('ctrl')
          ? 'rgba(71, 85, 105, 0.14)'
          : 'rgba(245, 166, 35, 0.25)';
      ctx.stroke();

      // Tiny arrow tip at bottom into MXU
      ctx.fillStyle = wActive ? SIGNAL_COLORS.ctrl.core : 'rgba(245, 166, 35, 0.35)';
      ctx.beginPath();
      ctx.moveTo(x, y2 + 1);
      ctx.lineTo(x - 3, y2 - 5);
      ctx.lineTo(x + 3, y2 - 5);
      ctx.closePath();
      ctx.fill();

      if (wActive && !this.reducedMotion) {
        const p = clamp(((now / 650) + c * 0.08) % 1, 0, 1);
        const py = y1 + (y2 - y1) * p;
        ctx.fillStyle = '#fde68a';
        ctx.shadowColor = SIGNAL_COLORS.ctrl.core;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(x, py, 2.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    }

    // 8 horizontal Unified Buffer -> MXU skewed activation lanes (cyan #2ee6d6)
    for (let r = 0; r < 8; r++) {
      const y = g.rowCenter(r);
      const x1 = ub.x + ub.w;
      const x2 = mxu.x;
      ctx.beginPath();
      ctx.moveTo(x1, y);
      ctx.lineTo(x2, y);
      ctx.lineWidth = aActive ? 2.2 : 1.2;
      ctx.strokeStyle = aActive
        ? SIGNAL_COLORS.data.core
        : this.signalDimmed('data')
          ? 'rgba(71, 85, 105, 0.14)'
          : 'rgba(46, 230, 214, 0.24)';
      ctx.stroke();

      // Visual skew delay latch dot staggered diagonally per row!
      const skewX = x1 + 6 + r * 3.8;
      ctx.fillStyle = aActive ? '#99f6e4' : 'rgba(46, 230, 214, 0.35)';
      ctx.beginPath();
      ctx.arc(skewX, y, aActive ? 2.1 : 1.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = aActive ? SIGNAL_COLORS.data.core : 'rgba(46, 230, 214, 0.35)';
      ctx.beginPath();
      ctx.moveTo(x2 + 1, y);
      ctx.lineTo(x2 - 5, y - 3);
      ctx.lineTo(x2 - 5, y + 3);
      ctx.closePath();
      ctx.fill();

      if (aActive && !this.reducedMotion) {
        // Staggered phase creates the classic systolic triangle entering from UB!
        const raw = ((now / 900) - r * 0.085) % 1;
        const p = clamp(raw < 0 ? raw + 1 : raw, 0, 1);
        const px = x1 + (x2 - x1) * p;
        ctx.fillStyle = '#ccfbf1';
        ctx.shadowColor = SIGNAL_COLORS.data.core;
        ctx.shadowBlur = 9;
        ctx.beginPath();
        ctx.arc(px, y, 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    }

    // 8 vertical MXU -> Accumulator partial-sum drain lanes (emerald #34d399)
    for (let c = 0; c < 8; c++) {
      const x = g.colCenter(c);
      const y1 = mxu.y + mxu.h;
      const y2 = accum.y;
      const colWaveHot =
        (waveState.mode === 'wave' || waveState.mode === 'burst' || waveState.mode === 'drain') &&
        waveState.diag >= 7 + c - 1.5;
      const lit = (dActive || colWaveHot) && !this.signalDimmed('wb');

      ctx.beginPath();
      ctx.moveTo(x, y1);
      ctx.lineTo(x, y2);
      ctx.lineWidth = lit ? 2.2 : 1.2;
      ctx.strokeStyle = lit
        ? SIGNAL_COLORS.wb.core
        : this.signalDimmed('wb')
          ? 'rgba(71, 85, 105, 0.14)'
          : 'rgba(52, 211, 153, 0.24)';
      ctx.stroke();

      ctx.fillStyle = lit ? SIGNAL_COLORS.wb.core : 'rgba(52, 211, 153, 0.35)';
      ctx.beginPath();
      ctx.moveTo(x, y2 + 1);
      ctx.lineTo(x - 3, y2 - 5);
      ctx.lineTo(x + 3, y2 - 5);
      ctx.closePath();
      ctx.fill();

      if (lit && !this.reducedMotion) {
        const p = clamp(((now / 620) - c * 0.06) % 1, 0, 1);
        const py = y1 + (y2 - y1) * (p < 0 ? p + 1 : p);
        ctx.fillStyle = '#d1fae5';
        ctx.shadowColor = SIGNAL_COLORS.wb.core;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(x, py, 2.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    }

    ctx.restore();
  }

  drawActiveTraces(ctx, snap, prog, now) {
    const traces = snap?.activeTraces || [];
    if (!traces.length) return;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const item of traces) {
      const def = TRACES[item.id];
      if (!def || def.multiCol || def.multiRow) continue;
      const sigKey = item.signal || def.signal || 'data';
      if (this.signalDimmed(sigKey)) continue;
      const sig = SIGNAL_COLORS[sigKey] || SIGNAL_COLORS.data;

      // Soft outer glow
      polyPath(ctx, def.pts, 6);
      ctx.lineWidth = 6;
      ctx.strokeStyle = sig.soft;
      ctx.stroke();

      // Core energized trace
      polyPath(ctx, def.pts, 6);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = sig.core;
      ctx.stroke();

      // Traveling electron packets clamped >= 0
      const packetCount = 3;
      for (let i = 0; i < packetCount; i++) {
        const rawP = this.reducedMotion
          ? (i + 1) / (packetCount + 1)
          : (((now / 1200) + i / packetCount) % 1);
        const p = clamp(rawP, 0, 1);
        const pos = samplePolyline(def.pts, p);

        ctx.save();
        ctx.shadowColor = sig.core;
        ctx.shadowBlur = 12;
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 3.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Trailing comet spark
        const tailP = clamp(p - 0.06, 0, 1);
        const tail = samplePolyline(def.pts, tailP);
        ctx.strokeStyle = sig.core;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(tail.x, tail.y);
        ctx.lineTo(pos.x, pos.y);
        ctx.stroke();
      }

      // Concise floating bus badge near midpoint
      if (item.label) {
        const mid = samplePolyline(def.pts, 0.5);
        ctx.font = '600 8.5px "IBM Plex Mono", monospace';
        const tw = ctx.measureText(item.label).width;
        const bw = tw + 10;
        const bh = 15;
        roundRectPath(ctx, mid.x - bw / 2, mid.y - bh / 2 - 1, bw, bh, 4);
        ctx.fillStyle = '#0c121a';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = sig.core;
        ctx.stroke();
        ctx.fillStyle = sig.core;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.label, mid.x, mid.y - 0.5);
        ctx.textBaseline = 'alphabetic';
      }
    }

    ctx.restore();
  }

  drawBlockShell(ctx, id, b, { active = false, accent = SIGNAL_COLORS.data.core } = {}) {
    const selected = this.selectedUnit === id;
    const hovered = this.hoveredUnit === id;

    ctx.save();
    if (active || selected) {
      ctx.shadowColor = selected ? '#f8fafc' : accent;
      ctx.shadowBlur = selected ? 18 : 14;
    }

    roundRectPath(ctx, b.x, b.y, b.w, b.h, 8);
    const g = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    if (active) {
      g.addColorStop(0, '#182230');
      g.addColorStop(1, '#101722');
    } else {
      g.addColorStop(0, '#121821');
      g.addColorStop(1, '#0d1219');
    }
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();

    roundRectPath(ctx, b.x, b.y, b.w, b.h, 8);
    ctx.lineWidth = selected ? 2.1 : hovered ? 1.7 : active ? 1.5 : 1.05;
    ctx.strokeStyle = selected
      ? '#f8fafc'
      : hovered
        ? '#cbd5e1'
        : active
          ? accent
          : 'rgba(148, 163, 184, 0.22)';
    ctx.stroke();

    // Subtle top accent hairline
    if (active) {
      ctx.fillStyle = accent;
      ctx.fillRect(b.x + 12, b.y + 1, b.w - 24, 2);
    }
  }

  drawBlockHeader(ctx, b, titleColor, subText = null) {
    ctx.font = '600 9.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = titleColor;
    ctx.textAlign = 'left';
    ctx.fillText(b.title, b.x + 11, b.y + 17);

    ctx.font = '500 7.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'left';
    ctx.fillText(subText || b.sub, b.x + 11, b.y + 28);
  }

  drawHostBlock(ctx, snap, now) {
    const b = BLOCKS.HOST;
    const on = (snap?.activeUnits || []).includes('HOST');
    this.drawBlockShell(ctx, 'HOST', b, { active: on, accent: SIGNAL_COLORS.ctrl.core });
    this.drawBlockHeader(ctx, b, on ? '#fde68a' : '#cbd5e1');

    // Instruction pill
    roundRectPath(ctx, b.x + 11, b.y + 39, b.w - 22, 23, 4);
    ctx.fillStyle = on ? 'rgba(245, 166, 35, 0.14)' : 'rgba(15, 23, 42, 0.65)';
    ctx.fill();
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = on ? 'rgba(245, 166, 35, 0.55)' : 'rgba(100, 116, 139, 0.24)';
    ctx.stroke();

    ctx.font = '600 8.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = on ? '#fde68a' : '#94a3b8';
    ctx.textAlign = 'center';
    const phaseTxt = snap?.phase || 'STANDBY';
    ctx.fillText(`PHASE: ${phaseTxt}`, b.x + b.w / 2, b.y + 54);

    // Mini clock square wave
    const wx0 = b.x + 12;
    const wy = b.y + 78;
    const ww = b.w - 24;
    ctx.beginPath();
    const shift = this.reducedMotion ? 0 : Math.floor(now / 190) % 2;
    for (let i = 0; i < 10; i++) {
      const sx = wx0 + (i / 10) * ww;
      const nx = wx0 + ((i + 1) / 10) * ww;
      const hi = ((i + shift) % 2) === 0;
      const sy = hi ? wy - 6 : wy + 4;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
      ctx.lineTo(nx, sy);
    }
    ctx.strokeStyle = on ? SIGNAL_COLORS.clk.core : 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    ctx.font = '500 7.2px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'right';
    ctx.fillText('TPU-V4 SKEW CLK', b.x + b.w - 11, b.y + 92);
  }

  drawHbmBlock(ctx, snap, now) {
    const b = BLOCKS.HBM;
    const on = (snap?.activeUnits || []).includes('HBM');
    const isWr = Boolean(snap?.hbmWrite);
    const accent = isWr ? SIGNAL_COLORS.wb.core : SIGNAL_COLORS.addr.core;
    this.drawBlockShell(ctx, 'HBM', b, { active: on, accent });
    this.drawBlockHeader(ctx, b, on ? (isWr ? '#a7f3d0' : '#bae6fd') : '#cbd5e1');

    // 4 stacked HBM die banks
    const stackLabels = ['STACK 0 · WEIGHTS', 'STACK 1 · WEIGHTS', 'STACK 2 · ACTIVATIONS', 'STACK 3 · OUTPUTS'];
    for (let i = 0; i < 4; i++) {
      const sy = b.y + 42 + i * 54;
      const sx = b.x + 12;
      const sw = b.w - 24;
      const sh = 44;

      const hotRead = on && snap?.hbmRead && i < 3;
      const hotWrite = on && isWr && i === 3;
      const hot = hotRead || hotWrite;
      const col = hotWrite ? SIGNAL_COLORS.wb.core : SIGNAL_COLORS.addr.core;

      roundRectPath(ctx, sx, sy, sw, sh, 5);
      ctx.fillStyle = hot
        ? (hotWrite ? 'rgba(52, 211, 153, 0.14)' : 'rgba(96, 165, 250, 0.15)')
        : 'rgba(15, 23, 42, 0.56)';
      ctx.fill();
      ctx.lineWidth = hot ? 1.25 : 0.8;
      ctx.strokeStyle = hot ? col : 'rgba(100, 116, 139, 0.24)';
      ctx.stroke();

      ctx.font = '600 7.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = hot ? '#e2e8f0' : '#64748b';
      ctx.textAlign = 'left';
      ctx.fillText(stackLabels[i], sx + 8, sy + 14);

      // 8 tiny animated memory cell strips per HBM stack
      for (let k = 0; k < 8; k++) {
        const cx = sx + 8 + k * 18.2;
        const cy = sy + 22;
        const pulse = this.reducedMotion ? 0 : Math.floor(now / 140 + i * 2) % 8;
        const lit = hot && (k === pulse || k === (pulse + 1) % 8 || k === (pulse + 4) % 8);
        ctx.fillStyle = lit ? col : 'rgba(51, 65, 85, 0.55)';
        roundRectPath(ctx, cx, cy, 14.5, 13, 2);
        ctx.fill();
      }
    }

    ctx.font = '500 7.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = on ? '#93c5fd' : '#64748b';
    ctx.textAlign = 'center';
    ctx.fillText(isWr ? 'HBM WRITEBACK' : snap?.hbmRead ? 'HBM STREAM READ' : '1.2 TB/s PEAK', b.x + b.w / 2, b.y + b.h - 10);
  }

  drawWeightFifo(ctx, snap, now) {
    const b = BLOCKS.WFIFO;
    const on = (snap?.activeUnits || []).includes('WFIFO');
    this.drawBlockShell(ctx, 'WFIFO', b, { active: on, accent: SIGNAL_COLORS.ctrl.core });
    this.drawBlockHeader(ctx, b, on ? '#fde68a' : '#cbd5e1');

    const g = this.getMxuGridGeom();
    const fill = clamp(snap?.fifoLevel ?? 0, 0, 1);
    const activeSlots = Math.round(fill * 4);

    // 8 column queues aligned strictly with MXU columns!
    for (let c = 0; c < 8; c++) {
      const cx = g.colCenter(c) - g.cellW / 2;
      for (let s = 0; s < 4; s++) {
        const sy = b.y + 38 + s * 13;
        const slotIdx = 3 - s; // bottom fills first
        const filled = slotIdx < activeSlots || (on && s === 3);
        const pulse = this.reducedMotion ? false : on && ((Math.floor(now / 150) + c) % 4 === s);

        roundRectPath(ctx, cx, sy, g.cellW, 9.5, 2.5);
        if (pulse) {
          ctx.fillStyle = 'rgba(253, 230, 138, 0.78)';
        } else if (filled) {
          ctx.fillStyle = 'rgba(245, 166, 35, 0.34)';
        } else {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
        }
        ctx.fill();
        ctx.lineWidth = 0.7;
        ctx.strokeStyle = filled ? 'rgba(245, 166, 35, 0.75)' : 'rgba(100, 116, 139, 0.2)';
        ctx.stroke();
      }
    }

    ctx.font = '500 7.2px "IBM Plex Mono", monospace';
    ctx.fillStyle = on ? '#fde68a' : '#64748b';
    ctx.textAlign = 'right';
    ctx.fillText('COL 0..7 ↓', b.x + b.w - 11, b.y + 17);
  }

  drawUnifiedBuffer(ctx, snap, now) {
    const b = BLOCKS.UB;
    const on = (snap?.activeUnits || []).includes('UB');
    this.drawBlockShell(ctx, 'UB', b, { active: on, accent: SIGNAL_COLORS.data.core });
    this.drawBlockHeader(ctx, b, on ? '#99f6e4' : '#cbd5e1');

    const g = this.getMxuGridGeom();
    const fill = clamp(snap?.ubLevel ?? 0, 0, 1);

    // 8 row buffers aligned with MXU rows!
    for (let r = 0; r < 8; r++) {
      const cy = g.rowCenter(r) - g.cellH / 2 + 2;
      const ch = Math.max(12, g.cellH - 4);
      const x0 = b.x + 11;
      const maxW = b.w - 22;

      roundRectPath(ctx, x0, cy, maxW, ch, 3);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
      ctx.fill();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = on ? 'rgba(46, 230, 214, 0.45)' : 'rgba(100, 116, 139, 0.22)';
      ctx.stroke();

      // Animated skewed fill bar inside each SRAM row
      const skewShift = this.reducedMotion ? 0 : Math.sin(now / 280 - r * 0.6) * 0.08;
      const barFrac = clamp(fill + (on ? skewShift : 0), 0, 1);
      if (barFrac > 0.05) {
        roundRectPath(ctx, x0 + 2, cy + 2, (maxW - 4) * barFrac, ch - 4, 2);
        ctx.fillStyle = on
          ? `rgba(46, 230, 214, ${0.32 + 0.16 * ((r + 1) / 8)})`
          : 'rgba(46, 230, 214, 0.16)';
        ctx.fill();
      }

      ctx.font = '600 7.2px "IBM Plex Mono", monospace';
      ctx.fillStyle = on ? '#ccfbf1' : '#64748b';
      ctx.textAlign = 'left';
      ctx.fillText(`R${r}`, x0 + 5, cy + ch / 2 + 2.5);
    }

    ctx.font = '500 7px "IBM Plex Mono", monospace';
    ctx.fillStyle = on ? '#99f6e4' : '#64748b';
    ctx.textAlign = 'center';
    ctx.fillText('24 MiB SRAM →', b.x + b.w / 2, b.y + b.h - 9);
  }

  drawMxuArray(ctx, snap, now, waveState) {
    const b = BLOCKS.MXU;
    const on = (snap?.activeUnits || []).includes('MXU');
    const isWaveHot = waveState.mode === 'wave' || waveState.mode === 'burst';
    const mxuAccent = isWaveHot
      ? SIGNAL_COLORS.data.core
      : waveState.mode === 'load'
        ? SIGNAL_COLORS.ctrl.core
        : waveState.mode === 'drain'
          ? SIGNAL_COLORS.wb.core
          : SIGNAL_COLORS.data.core;

    this.drawBlockShell(ctx, 'MXU', b, { active: on || isWaveHot, accent: mxuAccent });
    this.drawBlockHeader(ctx, b, on || isWaveHot ? '#e2e8f0' : '#cbd5e1', '8×8 WEIGHT-STATIONARY MATRIX');

    // Mode pill in top-right of MXU
    if (waveState.waveLabel) {
      ctx.font = '600 7.5px "IBM Plex Mono", monospace';
      const label = waveState.waveLabel;
      const tw = ctx.measureText(label).width + 10;
      const pillCol = waveState.mode === 'load'
        ? SIGNAL_COLORS.ctrl.core
        : waveState.mode === 'drain'
          ? SIGNAL_COLORS.wb.core
          : waveState.mode === 'bypass'
            ? '#94a3b8'
            : SIGNAL_COLORS.data.core;
      roundRectPath(ctx, b.x + b.w - tw - 10, b.y + 8, tw, 16, 4);
      ctx.fillStyle = `${pillCol}22`;
      ctx.fill();
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = `${pillCol}aa`;
      ctx.stroke();
      ctx.fillStyle = pillCol;
      ctx.textAlign = 'center';
      ctx.fillText(label, b.x + b.w - tw / 2 - 10, b.y + 18.8);
    }

    const g = this.getMxuGridGeom();

    // Subtle column & row indices
    ctx.font = '500 6.8px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#475569';
    ctx.textAlign = 'center';
    for (let c = 0; c < 8; c++) {
      ctx.fillText(`C${c}`, g.colCenter(c), g.y0 - 4);
    }
    ctx.textAlign = 'right';
    for (let r = 0; r < 8; r++) {
      ctx.fillText(`R${r}`, g.x0 - 4, g.rowCenter(r) + 2.5);
    }

    // Soft glowing diagonal wavefront ribbon behind active PE cells
    if (isWaveHot && !this.signalDimmed('data')) {
      ctx.save();
      roundRectPath(ctx, g.x0 - 2, g.y0 - 2, g.gw + 4, g.gh + 4, 5);
      ctx.clip();
      this.drawDiagonalRibbon(ctx, g, waveState.diag, SIGNAL_COLORS.data.core, 0.24);
      if (waveState.dualTile && waveState.secondaryDiag > -2) {
        this.drawDiagonalRibbon(ctx, g, waveState.secondaryDiag, '#60a5fa', 0.18);
      }
      ctx.restore();
    }

    // Draw all 64 Processing Elements (8×8)
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cx = g.x0 + c * (g.cellW + g.gap);
        const cy = g.y0 + r * (g.cellH + g.gap);
        const d = r + c;

        // Weight-stationary amber latch state
        const wAlpha = waveState.weightLoaded;
        const loadDrop = waveState.mode === 'load'
          ? clamp((waveState.weightLoaded * 10) - r * 0.4, 0, 1)
          : wAlpha;

        // Diagonal activation wave intensity
        let waveHit = 0;
        let secHit = 0;
        if (isWaveHot || waveState.mode === 'drain') {
          const dist = Math.abs(d - waveState.diag);
          waveHit = clamp(1 - dist / 1.45, 0, 1);
          if (waveState.dualTile && waveState.secondaryDiag > -2) {
            const dist2 = Math.abs(d - waveState.secondaryDiag);
            secHit = clamp(1 - dist2 / 1.4, 0, 1);
          }
        } else if (waveState.mode === 'idle') {
          const dist = Math.abs(d - waveState.diag);
          waveHit = clamp(1 - dist / 1.8, 0, 1) * 0.26;
        }

        const behindWave = isWaveHot && d < waveState.diag - 1.1 && d > waveState.diag - 4.5;
        const drainHot = waveState.mode === 'drain' && r >= 4;

        roundRectPath(ctx, cx, cy, g.cellW, g.cellH, 3.5);

        // Cell fill blends amber stationary weight + cyan wavefront peak + emerald partial sum trail
        if (waveHit > 0.35 && isWaveHot) {
          ctx.fillStyle = `rgba(46, 230, 214, ${0.28 + waveHit * 0.56})`;
        } else if (secHit > 0.35 && isWaveHot) {
          ctx.fillStyle = `rgba(96, 165, 250, ${0.22 + secHit * 0.44})`;
        } else if (drainHot) {
          ctx.fillStyle = 'rgba(52, 211, 153, 0.24)';
        } else if (behindWave) {
          ctx.fillStyle = 'rgba(52, 211, 153, 0.16)';
        } else if (loadDrop > 0.15) {
          ctx.fillStyle = `rgba(245, 166, 35, ${0.06 + loadDrop * 0.13})`;
        } else {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        }
        ctx.fill();

        // Cell border
        if (waveHit > 0.45 && isWaveHot) {
          ctx.save();
          ctx.shadowColor = SIGNAL_COLORS.data.core;
          ctx.shadowBlur = 10 * waveHit;
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = waveHit > 0.8 ? '#ecfeff' : SIGNAL_COLORS.data.core;
          ctx.stroke();
          ctx.restore();
        } else if (secHit > 0.45 && isWaveHot) {
          ctx.lineWidth = 1.25;
          ctx.strokeStyle = SIGNAL_COLORS.addr.core;
          ctx.stroke();
        } else if (drainHot) {
          ctx.lineWidth = 1.1;
          ctx.strokeStyle = SIGNAL_COLORS.wb.core;
          ctx.stroke();
        } else if (loadDrop > 0.35) {
          ctx.lineWidth = 0.85;
          ctx.strokeStyle = `rgba(245, 166, 35, ${0.25 + loadDrop * 0.42})`;
          ctx.stroke();
        } else {
          ctx.lineWidth = 0.65;
          ctx.strokeStyle = 'rgba(100, 116, 139, 0.22)';
          ctx.stroke();
        }

        // Amber stationary weight core dot inside each cell
        const centerX = cx + g.cellW / 2;
        const centerY = cy + g.cellH / 2;
        if (loadDrop > 0.2) {
          ctx.fillStyle = waveHit > 0.6 && isWaveHot
            ? '#ffffff'
            : `rgba(245, 166, 35, ${0.35 + loadDrop * 0.6})`;
          ctx.beginPath();
          ctx.arc(centerX, centerY, waveHit > 0.6 && isWaveHot ? 2.6 : 2.1, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Subtle faint MAC reticle
          ctx.fillStyle = 'rgba(100, 116, 139, 0.35)';
          ctx.fillRect(centerX - 1.5, centerY - 0.5, 3, 1);
          ctx.fillRect(centerX - 0.5, centerY - 1.5, 1, 3);
        }

        // Inter-PE activation & partial-sum micro-connectors on hot wavefront cells
        if (waveHit > 0.55 && isWaveHot) {
          if (c < 7) {
            ctx.strokeStyle = 'rgba(46, 230, 214, 0.8)';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(cx + g.cellW, centerY);
            ctx.lineTo(cx + g.cellW + g.gap, centerY);
            ctx.stroke();
          }
          if (r < 7) {
            ctx.strokeStyle = 'rgba(52, 211, 153, 0.8)';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(centerX, cy + g.cellH);
            ctx.lineTo(centerX, cy + g.cellH + g.gap);
            ctx.stroke();
          }
        }
      }
    }

    // Bottom readout strip inside MXU
    ctx.font = '600 7.6px "IBM Plex Mono", monospace';
    ctx.fillStyle = isWaveHot ? '#99f6e4' : waveState.mode === 'drain' ? '#a7f3d0' : '#94a3b8';
    ctx.textAlign = 'center';
    ctx.fillText(snap?.mxuReadout || '8×8 WEIGHT-STATIONARY · READY', b.x + b.w / 2, b.y + b.h - 7);
  }

  drawDiagonalRibbon(ctx, g, diagVal, color, alpha) {
    // Draw a soft diagonal glow band centered at r + c = diagVal
    const steps = 16;
    const pts = [];
    for (let i = -2; i <= steps; i++) {
      const c = i;
      const r = diagVal - c;
      pts.push([g.colCenter(c), g.rowCenter(r)]);
    }
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
    ctx.lineWidth = g.cellW * 1.1;
    ctx.lineCap = 'round';
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.stroke();
    ctx.restore();
  }

  drawAccumulators(ctx, snap, now) {
    const b = BLOCKS.ACCUM;
    const on = (snap?.activeUnits || []).includes('ACCUM');
    this.drawBlockShell(ctx, 'ACCUM', b, { active: on, accent: SIGNAL_COLORS.wb.core });
    this.drawBlockHeader(ctx, b, on ? '#a7f3d0' : '#cbd5e1');

    const g = this.getMxuGridGeom();
    const fill = clamp(snap?.accumFill ?? 0, 0, 1);

    for (let c = 0; c < 8; c++) {
      const cx = g.colCenter(c) - g.cellW / 2;
      const cy = b.y + 36;
      const ch = 44;

      roundRectPath(ctx, cx, cy, g.cellW, ch, 3);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.7)';
      ctx.fill();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = on ? 'rgba(52, 211, 153, 0.55)' : 'rgba(100, 116, 139, 0.22)';
      ctx.stroke();

      const colWave = this.reducedMotion ? 0 : Math.sin(now / 260 - c * 0.55) * 0.08;
      const frac = clamp(fill + (on ? colWave : 0), 0, 1);
      if (frac > 0.04) {
        const fh = (ch - 4) * frac;
        roundRectPath(ctx, cx + 2, cy + ch - 2 - fh, g.cellW - 4, fh, 2);
        const fg = ctx.createLinearGradient(0, cy + ch - fh, 0, cy + ch);
        fg.addColorStop(0, on ? '#6ee7b7' : 'rgba(52, 211, 153, 0.45)');
        fg.addColorStop(1, on ? 'rgba(16, 185, 129, 0.55)' : 'rgba(16, 185, 129, 0.22)');
        ctx.fillStyle = fg;
        ctx.fill();
      }
    }

    ctx.font = '500 7.2px "IBM Plex Mono", monospace';
    ctx.fillStyle = on ? '#a7f3d0' : '#64748b';
    ctx.textAlign = 'right';
    ctx.fillText(`FP32 ${Math.round(fill * 100)}%`, b.x + b.w - 11, b.y + 17);
  }

  drawVectorAct(ctx, snap, now) {
    const b = BLOCKS.ACT;
    const on = (snap?.activeUnits || []).includes('ACT');
    this.drawBlockShell(ctx, 'ACT', b, { active: on, accent: SIGNAL_COLORS.data.core });
    this.drawBlockHeader(ctx, b, on ? '#99f6e4' : '#cbd5e1');

    // Mini function curve viewport
    const px = b.x + 12;
    const py = b.y + 40;
    const pw = b.w - 24;
    const ph = 72;
    roundRectPath(ctx, px, py, pw, ph, 5);
    ctx.fillStyle = 'rgba(9, 13, 20, 0.82)';
    ctx.fill();
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = on ? 'rgba(46, 230, 214, 0.5)' : 'rgba(100, 116, 139, 0.24)';
    ctx.stroke();

    // Axes
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(px + 8, py + ph - 12);
    ctx.lineTo(px + pw - 8, py + ph - 12);
    ctx.moveTo(px + pw / 2, py + 8);
    ctx.lineTo(px + pw / 2, py + ph - 6);
    ctx.stroke();

    // Plot active nonlinear curve (ReLU / GeLU / Softmax / Scale)
    const curve = snap?.actCurve || 'gelu';
    ctx.save();
    ctx.beginPath();
    const samples = 36;
    for (let i = 0; i <= samples; i++) {
      const t = i / samples; // 0..1
      const u = (t - 0.5) * 6; // -3..3
      let yNorm = 0;
      if (curve === 'relu') {
        yNorm = Math.max(0, u / 3);
      } else if (curve === 'softmax') {
        yNorm = Math.exp(-Math.pow(u - 0.2, 2) * 0.95);
      } else if (curve === 'scale') {
        yNorm = 1 / (1 + Math.exp(-u * 1.1));
      } else {
        // GeLU approximation
        const sig = 1 / (1 + Math.exp(-1.702 * u));
        yNorm = clamp((u * sig + 0.22) / 3.2, 0, 1);
      }
      const x = px + 8 + t * (pw - 16);
      const y = py + ph - 12 - yNorm * (ph - 24);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineWidth = on ? 2.2 : 1.4;
    ctx.strokeStyle = on ? SIGNAL_COLORS.data.core : 'rgba(148, 163, 184, 0.4)';
    if (on) {
      ctx.shadowColor = SIGNAL_COLORS.data.core;
      ctx.shadowBlur = 8;
    }
    ctx.stroke();
    ctx.restore();

    ctx.font = '600 8px "IBM Plex Mono", monospace';
    ctx.fillStyle = on ? '#ccfbf1' : '#64748b';
    ctx.textAlign = 'center';
    ctx.fillText(snap?.actOp || 'ReLU / GeLU / Softmax', b.x + b.w / 2, py + ph + 14);

    // 8 parallel lane normalization bars
    const barLabels = ['ReLU', 'GeLU', 'Smax', 'Norm'];
    for (let i = 0; i < 8; i++) {
      const ly = py + ph + 24 + i * 13.5;
      const lx = px + 4;
      const lw = pw - 8;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      roundRectPath(ctx, lx, ly, lw, 8.5, 2.5);
      ctx.fill();

      const wave = this.reducedMotion ? 0.6 : 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(now / 260 + i * 0.75));
      const fillFrac = on ? wave : 0.22 + (i % 3) * 0.1;
      roundRectPath(ctx, lx, ly, lw * fillFrac, 8.5, 2.5);
      ctx.fillStyle = on
        ? (curve === 'softmax' ? 'rgba(52, 211, 153, 0.78)' : 'rgba(46, 230, 214, 0.76)')
        : 'rgba(100, 116, 139, 0.25)';
      ctx.fill();
    }

    // Sub-chips
    const cw = (pw - 12) / 4;
    barLabels.forEach((lbl, i) => {
      const opLow = (snap?.actOp || '').toLowerCase();
      const activeTag = on && (
        (lbl === 'ReLU' && opLow.includes('relu')) ||
        (lbl === 'GeLU' && opLow.includes('gelu')) ||
        (lbl === 'Smax' && (curve === 'softmax' || opLow.includes('soft') || opLow.includes('exp'))) ||
        (lbl === 'Norm' && (opLow.includes('norm') || opLow.includes('scale')))
      );
      ctx.font = '600 6.8px "IBM Plex Mono", monospace';
      ctx.fillStyle = activeTag ? SIGNAL_COLORS.data.core : '#475569';
      ctx.textAlign = 'center';
      ctx.fillText(lbl, px + i * (cw + 4) + cw / 2, b.y + b.h - 10);
    });
  }

  drawOutputQueue(ctx, snap, now) {
    const b = BLOCKS.OUTQ;
    const on = (snap?.activeUnits || []).includes('OUTQ');
    this.drawBlockShell(ctx, 'OUTQ', b, { active: on, accent: SIGNAL_COLORS.wb.core });
    this.drawBlockHeader(ctx, b, on ? '#a7f3d0' : '#cbd5e1');

    const fill = clamp(snap?.outqLevel ?? 0, 0, 1);
    const sx = b.x + 14;
    const sy = b.y + 44;
    const sw = b.w - 28;
    const slots = 6;
    const gap = 4;
    const slotW = (sw - gap * (slots - 1)) / slots;

    for (let i = 0; i < slots; i++) {
      const filled = i < Math.ceil(fill * slots);
      const hot = on && !this.reducedMotion && (Math.floor(now / 160) % slots === i);
      roundRectPath(ctx, sx + i * (slotW + gap), sy, slotW, 24, 3);
      ctx.fillStyle = hot
        ? 'rgba(167, 243, 208, 0.85)'
        : filled
          ? 'rgba(52, 211, 153, 0.34)'
          : 'rgba(15, 23, 42, 0.65)';
      ctx.fill();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = filled ? SIGNAL_COLORS.wb.core : 'rgba(100, 116, 139, 0.24)';
      ctx.stroke();
    }

    ctx.font = '500 7.2px "IBM Plex Mono", monospace';
    ctx.fillStyle = on ? '#a7f3d0' : '#64748b';
    ctx.textAlign = 'center';
    ctx.fillText('← TO UB / HBM RETURN', b.x + b.w / 2, b.y + b.h - 10);
  }

  drawSkewBadge(ctx, snap, now, waveState) {
    const r = SKEW_BADGE_RECT;
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 8);
    ctx.fillStyle = 'rgba(12, 17, 24, 0.78)';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.stroke();

    ctx.font = '600 8px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'left';
    ctx.fillText('SYSTOLIC DATAFLOW', r.x + 12, r.y + 18);

    // Legend swatches
    const items = [
      { col: SIGNAL_COLORS.ctrl.core, txt: '↓ Weights (Stationary)' },
      { col: SIGNAL_COLORS.data.core, txt: '→ Activations (Skewed)' },
      { col: SIGNAL_COLORS.wb.core,   txt: '↓ Partial Sums (FP32)' },
    ];
    items.forEach((it, i) => {
      const y = r.y + 36 + i * 16;
      ctx.fillStyle = it.col;
      ctx.beginPath();
      ctx.arc(r.x + 16, y - 3, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '500 7.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#cbd5e1';
      ctx.textAlign = 'left';
      ctx.fillText(it.txt, r.x + 25, y);
    });

    const isHot = waveState.mode === 'wave' || waveState.mode === 'burst';
    const dStr = isHot ? `d = ${Math.max(0, Math.min(14, Math.round(waveState.diag)))}` : 'd = --';
    ctx.font = '600 7.8px "IBM Plex Mono", monospace';
    ctx.fillStyle = isHot ? SIGNAL_COLORS.data.core : '#64748b';
    ctx.textAlign = 'left';
    ctx.fillText(`WAVEFRONT ${dStr} / 14`, r.x + 12, r.y + 88);
  }

  drawTelemetryStrip(ctx, snap, now, waveState) {
    const r = TELEMETRY_RECT;
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 8);
    ctx.fillStyle = 'rgba(12, 17, 24, 0.78)';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.stroke();

    ctx.font = '600 8px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'left';
    ctx.fillText('DIAGONAL WAVEFRONT TIMING  (row + col = diag)', r.x + 12, r.y + 18);

    // 15 diagonal slice bars (diag 0..14) lighting up in sync with MXU wave!
    const bx = r.x + 12;
    const by = r.y + 30;
    const bw = r.w - 24;
    const bh = 38;
    const segW = (bw - 14 * 3) / 15;
    const isHot = waveState.mode === 'wave' || waveState.mode === 'burst';

    for (let d = 0; d < 15; d++) {
      // Diamond height profile matches # of cells on diagonal d of 8×8 grid
      const count = d < 8 ? d + 1 : 15 - d;
      const barH = Math.max(8, (count / 8) * bh);
      const x = bx + d * (segW + 3);
      const y = by + bh - barH;
      const hit = isHot ? clamp(1 - Math.abs(d - waveState.diag) / 1.45, 0, 1) : 0;
      const hit2 = isHot && waveState.dualTile && waveState.secondaryDiag > -2
        ? clamp(1 - Math.abs(d - waveState.secondaryDiag) / 1.45, 0, 1)
        : 0;

      roundRectPath(ctx, x, y, segW, barH, 2.5);
      if (hit > 0.2) {
        ctx.fillStyle = `rgba(46, 230, 214, ${0.35 + hit * 0.65})`;
      } else if (hit2 > 0.2) {
        ctx.fillStyle = `rgba(96, 165, 250, ${0.3 + hit2 * 0.55})`;
      } else {
        ctx.fillStyle = waveState.weightLoaded > 0.3
          ? 'rgba(245, 166, 35, 0.2)'
          : 'rgba(51, 65, 85, 0.42)';
      }
      ctx.fill();
    }

    ctx.font = '500 7px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'left';
    ctx.fillText('d=0 (R0,C0)', bx, r.y + r.h - 10);
    ctx.textAlign = 'center';
    ctx.fillText('d=7 (8 MACs peak)', r.x + r.w / 2, r.y + r.h - 10);
    ctx.textAlign = 'right';
    ctx.fillText('d=14 (R7,C7)', r.x + r.w - 12, r.y + r.h - 10);
  }

  drawDieMarkings(ctx, snap) {
    ctx.font = '500 9px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.38)';
    ctx.textAlign = 'left';
    ctx.fillText('TPU-8X8 SYSTOLIC  ·  WEIGHT-STATIONARY MXU  ·  BF16 / FP32', 78, 636);

    ctx.textAlign = 'right';
    const cycTxt = snap?.totalSteps ? `CYCLE ${snap.cycle}/${snap.totalSteps}` : 'STANDBY';
    ctx.fillText(cycTxt, 982, 636);
  }
}
