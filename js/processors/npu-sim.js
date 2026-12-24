/**
 * Phase 3 NPU (Neural Processing Unit) Big-Picture Visualizer.
 * Pure high-DPI HTML5 Canvas matching SiliconPath's obsidian-graphite aesthetic.
 *
 * Exports:
 *   - NPU_UNIT_INFO
 *   - NPU_WORKLOADS
 *   - NpuVisualizer
 */

export const LOGICAL_W = 1060;
export const LOGICAL_H = 668;

export const SIGNAL_COLORS = {
  addr: { core: '#60a5fa', glow: 'rgba(96, 165, 250, 0.55)', soft: 'rgba(96, 165, 250, 0.14)', label: 'Address' },
  data: { core: '#2ee6d6', glow: 'rgba(46, 230, 214, 0.58)', soft: 'rgba(46, 230, 214, 0.14)', label: 'Data' },
  ctrl: { core: '#f5a623', glow: 'rgba(245, 166, 35, 0.58)', soft: 'rgba(245, 166, 35, 0.14)', label: 'Control' },
  wb:   { core: '#34d399', glow: 'rgba(52, 211, 153, 0.58)', soft: 'rgba(52, 211, 153, 0.15)', label: 'Result' },
  clk:  { core: '#e2e8f0', glow: 'rgba(226, 232, 240, 0.45)', soft: 'rgba(226, 232, 240, 0.10)', label: 'Clock' },
  err:  { core: '#fb7185', glow: 'rgba(251, 113, 133, 0.65)', soft: 'rgba(251, 113, 133, 0.18)', label: 'Fault' },
};

export const NPU_UNIT_INFO = {
  SCHED: {
    name: 'Instruction / Graph Scheduler',
    role: 'Layer orchestrator',
    desc: 'Decodes fused neural operator graphs (Conv2D, Attention, Quant, Gather) and issues synchronized DMA, SRAM, MAC, and Vector descriptors.',
  },
  DMA: {
    name: 'DMA Engine',
    role: 'Host DRAM ↔ SRAM mover',
    desc: 'Streams contiguous tensor tiles and sparse scatter-gather embedding rows between off-chip Host DRAM and on-chip scratchpad SRAM.',
  },
  WSRAM: {
    name: 'Weight SRAM Scratchpad',
    role: 'Stationary tensor bank',
    desc: 'Ultra-fast local memory storing filter weights, Key projections, and INT8 quantization scale factors for repeated MAC reuse.',
  },
  ASRAM: {
    name: 'Activation SRAM Scratchpad',
    role: 'Feature map buffer',
    desc: 'Holds input activations, Query tokens, and gathered embedding rows right beside the compute tiles to avoid costly DRAM trips.',
  },
  MAC: {
    name: '4×4 Quantized MAC Tile Array',
    role: 'Matrix multiply engine',
    desc: 'Sixteen parallel INT8/BF16 multiply-accumulate tiles firing in synchronized waves to compute convolutions and dot products at high throughput.',
  },
  VPU: {
    name: 'Vector Post-Process Unit',
    role: 'Activation & quantization',
    desc: 'Applies fused element-wise and reduction ops — ReLU, LayerNorm, Softmax, and symmetric INT8 compression — directly downstream of the MAC tiles.',
  },
  OUT: {
    name: 'Output Tensor Buffer',
    role: 'Commit & writeback stage',
    desc: 'Latches finished feature maps, normalized attention scores, or packed INT8 tensors before streaming out or writing back to scratchpad SRAM.',
  },
};

export const NPU_WORKLOADS = [
  {
    id: 'conv2d',
    label: 'Conv2D Layer',
    opcode: 'CONV2D · 3×3',
    summary:
      'DMA loads a 3×3 filter bank and input activation tile into dedicated SRAM scratchpads, sweeps the 4×4 INT8 MAC array with local weight reuse, and fuses ReLU into the output feature map.',
    metrics: [
      { label: 'Precision', value: 'INT8' },
      { label: 'MAC Tiles', value: '16 / 16' },
      { label: 'Throughput', value: '256 MAC/cyc' },
      { label: 'SRAM Reuse', value: '9×' },
    ],
    steps: [
      {
        cycle: 1,
        stepIndex: 0,
        totalSteps: 7,
        phase: 'FETCH',
        precision: 'INT8',
        opLabel: 'CONV2D 3×3',
        util: 14,
        activeUnits: ['SCHED'],
        activeTraces: ['clk_sched'],
        pulses: [{ trace: 'clk_sched', type: 'clk', label: 'CLK' }],
        schedQueue: ['LOAD', 'MAC', 'RELU'],
        schedIdx: 0,
        macPattern: 'idle',
        vpuOp: 'ReLU',
        outMode: 'empty',
        dmaMode: 'idle',
        result: 'Descriptor loaded',
        narration:
          'Graph Scheduler fetches the CONV2D 3×3 operator descriptor from the command queue and selects INT8 quantized dataflow.',
      },
      {
        cycle: 2,
        stepIndex: 1,
        totalSteps: 7,
        phase: 'DECODE',
        precision: 'INT8',
        opLabel: 'CONV2D 3×3',
        util: 28,
        activeUnits: ['SCHED', 'DMA', 'WSRAM', 'ASRAM', 'MAC', 'VPU', 'OUT'],
        activeTraces: ['sched_dma', 'sched_wsram', 'sched_asram', 'sched_mac', 'sched_vpu', 'sched_out'],
        pulses: [
          { trace: 'sched_dma', type: 'ctrl', label: 'DMA' },
          { trace: 'sched_mac', type: 'ctrl', label: 'I8' },
          { trace: 'sched_vpu', type: 'ctrl', label: 'RELU' },
        ],
        schedQueue: ['LOAD', 'MAC', 'RELU'],
        schedIdx: 0,
        macPattern: 'arm',
        vpuOp: 'ReLU',
        outMode: 'empty',
        dmaMode: 'arm',
        result: 'Pipeline armed',
        narration:
          'Scheduler broadcasts fused control signals so DMA, both SRAM scratchpads, the 4×4 MAC array, and ReLU stage lock in step.',
      },
      {
        cycle: 3,
        stepIndex: 2,
        totalSteps: 7,
        phase: 'MEMORY',
        precision: 'INT8',
        opLabel: 'LOAD WEIGHTS',
        util: 48,
        activeUnits: ['DMA', 'WSRAM'],
        activeTraces: ['dram_addr', 'dram_to_dma', 'dma_to_wsram_addr', 'dma_to_wsram'],
        pulses: [
          { trace: 'dram_addr', type: 'addr', label: '0x400' },
          { trace: 'dram_to_dma', type: 'data', label: 'W3×3' },
          { trace: 'dma_to_wsram', type: 'data', label: 'FILT' },
        ],
        schedQueue: ['LOAD', 'MAC', 'RELU'],
        schedIdx: 0,
        wsramRows: [0, 1, 2, 3, 4],
        wsramLabel: 'W: 3×3×64',
        dmaMode: 'read-w',
        dmaTag: 'DRAM → WSRAM',
        macPattern: 'arm',
        vpuOp: 'ReLU',
        outMode: 'empty',
        result: 'Weights cached',
        narration:
          'DMA bursts 3×3 filter weights from Host DRAM into Weight SRAM so the MAC array can reuse them 9× without extra DRAM reads.',
      },
      {
        cycle: 4,
        stepIndex: 3,
        totalSteps: 7,
        phase: 'MEMORY',
        precision: 'INT8',
        opLabel: 'LOAD INPUT TILE',
        util: 62,
        activeUnits: ['DMA', 'ASRAM'],
        activeTraces: ['dram_addr', 'dram_to_dma', 'dma_to_asram_addr', 'dma_to_asram'],
        pulses: [
          { trace: 'dram_addr', type: 'addr', label: '0x8C0' },
          { trace: 'dram_to_dma', type: 'data', label: 'ACT' },
          { trace: 'dma_to_asram', type: 'data', label: 'TILE' },
        ],
        schedQueue: ['LOAD', 'MAC', 'RELU'],
        schedIdx: 0,
        wsramRows: [0, 1, 2, 3, 4],
        wsramLabel: 'W: 3×3×64',
        asramRows: [0, 1, 2, 3, 4, 5],
        asramLabel: 'X: 6×6×64',
        dmaMode: 'read-a',
        dmaTag: 'DRAM → ASRAM',
        macPattern: 'arm',
        vpuOp: 'ReLU',
        outMode: 'empty',
        result: 'Input tile staged',
        narration:
          'DMA streams the 6×6 input activation tile from Host DRAM into Activation SRAM right beside the 4×4 compute tiles.',
      },
      {
        cycle: 5,
        stepIndex: 4,
        totalSteps: 7,
        phase: 'EXECUTE',
        precision: 'INT8',
        opLabel: 'MAC SWEEP',
        util: 98,
        activeUnits: ['WSRAM', 'ASRAM', 'MAC'],
        activeTraces: [
          'clk_mac',
          'wsram_to_mac_0',
          'wsram_to_mac_1',
          'wsram_to_mac_2',
          'asram_to_mac_0',
          'asram_to_mac_1',
        ],
        pulses: [
          { trace: 'wsram_to_mac_1', type: 'data', label: 'W_INT8' },
          { trace: 'asram_to_mac_0', type: 'data', label: 'X_INT8' },
          { trace: 'clk_mac', type: 'clk', label: 'CLK' },
        ],
        schedQueue: ['LOAD', 'MAC', 'RELU'],
        schedIdx: 1,
        wsramRows: [0, 1, 2, 3, 4],
        wsramLabel: 'REUSE 9×',
        asramRows: [0, 1, 2, 3, 4, 5],
        asramLabel: 'STREAM',
        macPattern: 'sweep',
        macBadge: '256 MAC/CYC',
        vpuOp: 'ReLU',
        outMode: 'empty',
        dmaMode: 'idle',
        result: '16 tiles firing',
        narration:
          'All 16 INT8 MAC tiles ignite in a sweeping plasma wave — multiplying stationary weights by streaming activations with zero DRAM traffic.',
      },
      {
        cycle: 6,
        stepIndex: 5,
        totalSteps: 7,
        phase: 'EXECUTE',
        precision: 'INT8',
        opLabel: 'FUSED ReLU',
        util: 86,
        activeUnits: ['MAC', 'VPU'],
        activeTraces: ['mac_to_vpu_0', 'mac_to_vpu_1', 'mac_to_vpu_2', 'mac_to_vpu_3'],
        pulses: [
          { trace: 'mac_to_vpu_0', type: 'data', label: 'PSUM' },
          { trace: 'mac_to_vpu_2', type: 'data', label: 'PSUM' },
          { trace: 'mac_to_vpu_3', type: 'data', label: 'BIAS' },
        ],
        schedQueue: ['LOAD', 'MAC', 'RELU'],
        schedIdx: 2,
        wsramRows: [0, 1, 2, 3, 4],
        wsramLabel: 'STATIONARY',
        asramRows: [0, 1, 2, 3, 4, 5],
        asramLabel: 'CONSUMED',
        macPattern: 'drain',
        macBadge: 'PSUM DRAIN',
        vpuOp: 'ReLU',
        vpuActive: true,
        vpuLabel: 'max(0, x + b)',
        outMode: 'partial',
        dmaMode: 'idle',
        result: 'ReLU clamped',
        narration:
          'Partial sums pour straight down from all 4 MAC columns into the Vector Unit for fused bias-add and ReLU clamping.',
      },
      {
        cycle: 7,
        stepIndex: 6,
        totalSteps: 7,
        phase: 'WRITEBACK',
        precision: 'INT8',
        opLabel: 'COMMIT MAP',
        util: 54,
        activeUnits: ['VPU', 'OUT'],
        activeTraces: ['vpu_to_out', 'out_to_pins'],
        pulses: [
          { trace: 'vpu_to_out', type: 'wb', label: 'FMAP' },
          { trace: 'out_to_pins', type: 'wb', label: 'OUT' },
        ],
        schedQueue: ['LOAD', 'MAC', 'RELU'],
        schedIdx: 2,
        macPattern: 'done',
        vpuOp: 'ReLU',
        vpuLabel: 'DONE',
        outMode: 'feature-map',
        outLabel: 'FMAP 4×4',
        dmaMode: 'idle',
        isDone: true,
        result: 'Feature map ready',
        narration:
          'Activated feature map commits into the Output Tensor Buffer and streams out over the package bus, completing the Conv2D tile.',
      },
    ],
  },
  {
    id: 'attention',
    label: 'Attention Score',
    opcode: 'ATTN · Q·Kᵀ',
    summary:
      'Fetches Query (Q) and Key (Kᵀ) BF16 projection tiles, fires a parallel dot-product burst across the 4×4 MAC array, and normalizes attention scores with hardware Softmax in the Vector Unit.',
    metrics: [
      { label: 'Precision', value: 'BF16' },
      { label: 'Scale', value: '1 / √d_k' },
      { label: 'VPU Stage', value: 'Softmax' },
      { label: 'DRAM Saved', value: '4.2×' },
    ],
    steps: [
      {
        cycle: 1,
        stepIndex: 0,
        totalSteps: 7,
        phase: 'FETCH',
        precision: 'BF16',
        opLabel: 'ATTN Q·Kᵀ',
        util: 16,
        activeUnits: ['SCHED'],
        activeTraces: ['clk_sched'],
        pulses: [{ trace: 'clk_sched', type: 'clk', label: 'CLK' }],
        schedQueue: ['Q/K', 'Q·Kᵀ', 'SFTMX'],
        schedIdx: 0,
        macPattern: 'idle',
        vpuOp: 'Softmax',
        outMode: 'empty',
        dmaMode: 'idle',
        result: 'Head graph queued',
        narration:
          'Graph Scheduler fetches the fused Transformer attention score kernel (Q·Kᵀ + scale + Softmax) for the active head.',
      },
      {
        cycle: 2,
        stepIndex: 1,
        totalSteps: 7,
        phase: 'DECODE',
        precision: 'BF16',
        opLabel: 'ATTN Q·Kᵀ',
        util: 30,
        activeUnits: ['SCHED', 'DMA', 'MAC', 'VPU'],
        activeTraces: ['sched_dma', 'sched_wsram', 'sched_asram', 'sched_mac', 'sched_vpu'],
        pulses: [
          { trace: 'sched_mac', type: 'ctrl', label: 'BF16' },
          { trace: 'sched_vpu', type: 'ctrl', label: 'SFTMX' },
        ],
        schedQueue: ['Q/K', 'Q·Kᵀ', 'SFTMX'],
        schedIdx: 0,
        macPattern: 'arm',
        vpuOp: 'Softmax',
        outMode: 'empty',
        dmaMode: 'arm',
        result: 'BF16 armed',
        narration:
          'Decoder configures BF16 accumulation on the 4×4 MAC tiles and arms 1/√d_k scaling plus row-wise Softmax reduction in the VPU.',
      },
      {
        cycle: 3,
        stepIndex: 2,
        totalSteps: 7,
        phase: 'MEMORY',
        precision: 'BF16',
        opLabel: 'FETCH Q & Kᵀ',
        util: 68,
        activeUnits: ['DMA', 'WSRAM', 'ASRAM'],
        activeTraces: [
          'dram_addr',
          'dram_to_dma',
          'dma_to_wsram_addr',
          'dma_to_wsram',
          'dma_to_asram_addr',
          'dma_to_asram',
        ],
        pulses: [
          { trace: 'dma_to_wsram', type: 'data', label: 'Kᵀ' },
          { trace: 'dma_to_asram', type: 'data', label: 'Q' },
        ],
        schedQueue: ['Q/K', 'Q·Kᵀ', 'SFTMX'],
        schedIdx: 0,
        wsramRows: [1, 2, 3, 4, 5],
        wsramLabel: 'Kᵀ TILE',
        asramRows: [1, 2, 3, 4, 5],
        asramLabel: 'Q TILE',
        dmaMode: 'read-dual',
        dmaTag: 'Q + Kᵀ BURST',
        macPattern: 'arm',
        vpuOp: 'Softmax',
        outMode: 'empty',
        result: 'Q/Kᵀ staged',
        narration:
          'DMA stages Key tile (Kᵀ) into Weight SRAM and Query tile (Q) into Activation SRAM simultaneously over high-bandwidth bursts.',
      },
      {
        cycle: 4,
        stepIndex: 3,
        totalSteps: 7,
        phase: 'EXECUTE',
        precision: 'BF16',
        opLabel: 'DOT-PRODUCT',
        util: 99,
        activeUnits: ['WSRAM', 'ASRAM', 'MAC'],
        activeTraces: [
          'clk_mac',
          'wsram_to_mac_0',
          'wsram_to_mac_1',
          'wsram_to_mac_2',
          'asram_to_mac_0',
          'asram_to_mac_1',
        ],
        pulses: [
          { trace: 'wsram_to_mac_0', type: 'data', label: 'Kᵀ' },
          { trace: 'asram_to_mac_1', type: 'data', label: 'Q' },
        ],
        schedQueue: ['Q/K', 'Q·Kᵀ', 'SFTMX'],
        schedIdx: 1,
        wsramRows: [1, 2, 3, 4, 5],
        wsramLabel: 'Kᵀ STREAM',
        asramRows: [1, 2, 3, 4, 5],
        asramLabel: 'Q STREAM',
        macPattern: 'diagonal',
        macBadge: 'BF16 DOT',
        vpuOp: 'Softmax',
        outMode: 'empty',
        dmaMode: 'idle',
        result: 'Logits computed',
        narration:
          'Diagonal BF16 wavefront cascades through all 16 MAC tiles, firing token-to-token dot products to produce raw attention logits.',
      },
      {
        cycle: 5,
        stepIndex: 4,
        totalSteps: 7,
        phase: 'EXECUTE',
        precision: 'BF16',
        opLabel: 'SOFTMAX NORM',
        util: 91,
        activeUnits: ['MAC', 'VPU'],
        activeTraces: ['mac_to_vpu_0', 'mac_to_vpu_1', 'mac_to_vpu_2', 'mac_to_vpu_3'],
        pulses: [
          { trace: 'mac_to_vpu_1', type: 'data', label: 'LOGIT' },
          { trace: 'mac_to_vpu_3', type: 'data', label: '1/√d' },
        ],
        schedQueue: ['Q/K', 'Q·Kᵀ', 'SFTMX'],
        schedIdx: 2,
        macPattern: 'drain',
        macBadge: 'SCALE + EXP',
        vpuOp: 'Softmax',
        vpuActive: true,
        vpuLabel: 'exp(x)/Σexp',
        outMode: 'partial',
        dmaMode: 'idle',
        result: 'Rows sum to 1.0',
        narration:
          'Vector Unit scales each row by 1/√d_k and runs hardware exp() + sum reduction, normalizing logits into Softmax probabilities.',
      },
      {
        cycle: 6,
        stepIndex: 5,
        totalSteps: 7,
        phase: 'MEMORY',
        precision: 'BF16',
        opLabel: 'STAGE SCORES',
        util: 64,
        activeUnits: ['VPU', 'OUT'],
        activeTraces: ['vpu_to_out', 'out_to_asram'],
        pulses: [
          { trace: 'vpu_to_out', type: 'wb', label: 'PROB' },
          { trace: 'out_to_asram', type: 'wb', label: 'REUSE' },
        ],
        schedQueue: ['Q/K', 'Q·Kᵀ', 'SFTMX'],
        schedIdx: 2,
        macPattern: 'done',
        vpuOp: 'Softmax',
        vpuLabel: 'NORMALIZED',
        outMode: 'attention',
        outLabel: 'ATTN P(i,j)',
        dmaMode: 'idle',
        result: 'Kept on-chip',
        narration:
          'Normalized attention probabilities latch in the Output Buffer and loop on-chip toward Activation SRAM for the Value (V) multiply.',
      },
      {
        cycle: 7,
        stepIndex: 6,
        totalSteps: 7,
        phase: 'WRITEBACK',
        precision: 'BF16',
        opLabel: 'ATTN COMMIT',
        util: 42,
        activeUnits: ['OUT', 'ASRAM'],
        activeTraces: ['out_to_asram', 'out_to_pins'],
        pulses: [
          { trace: 'out_to_pins', type: 'wb', label: 'SCORES' },
          { trace: 'out_to_asram', type: 'wb', label: 'NEXT V' },
        ],
        schedQueue: ['Q/K', 'Q·Kᵀ', 'SFTMX'],
        schedIdx: 2,
        asramRows: [0, 1, 2, 3],
        asramLabel: 'ATTN READY',
        macPattern: 'done',
        vpuOp: 'Softmax',
        vpuLabel: 'DONE',
        outMode: 'attention',
        outLabel: 'HEAD 0 OK',
        dmaMode: 'idle',
        isDone: true,
        result: '0 DRAM spills',
        narration:
          'Attention score matrix commits with zero intermediate Host DRAM spills — saving 4.2× external memory bandwidth.',
      },
    ],
  },
  {
    id: 'int8-quant',
    label: 'ReLU + INT8 Quant',
    opcode: 'QUANT · I8',
    summary:
      'Bypasses the MAC array completely, streams BF16 activations straight into the Vector Unit for fused ReLU + symmetric INT8 quantization, and writes 2× compressed tensors back to SRAM.',
    metrics: [
      { label: 'Precision', value: 'BF16→INT8' },
      { label: 'Compression', value: '2.0× smaller' },
      { label: 'MAC Bypass', value: '0W idle' },
      { label: 'DRAM Trips', value: '0 spills' },
    ],
    steps: [
      {
        cycle: 1,
        stepIndex: 0,
        totalSteps: 6,
        phase: 'FETCH',
        precision: 'INT8',
        opLabel: 'FUSED QUANT',
        util: 12,
        activeUnits: ['SCHED'],
        activeTraces: ['clk_sched'],
        pulses: [{ trace: 'clk_sched', type: 'clk', label: 'CLK' }],
        schedQueue: ['BYP', 'QUANT', 'PACK'],
        schedIdx: 0,
        macPattern: 'bypass',
        vpuOp: 'INT8 Quant',
        outMode: 'empty',
        dmaMode: 'idle',
        result: 'Quant op loaded',
        narration:
          'Graph Scheduler loads the fused RELU_QUANT_INT8 post-process op alongside its calibrated per-channel scale factor.',
      },
      {
        cycle: 2,
        stepIndex: 1,
        totalSteps: 6,
        phase: 'DECODE',
        precision: 'INT8',
        opLabel: 'BYPASS MAC',
        util: 24,
        activeUnits: ['SCHED', 'ASRAM', 'VPU', 'OUT'],
        activeTraces: ['sched_wsram', 'sched_asram', 'sched_vpu', 'sched_out'],
        pulses: [
          { trace: 'sched_vpu', type: 'ctrl', label: 'Q-LANE' },
          { trace: 'sched_asram', type: 'ctrl', label: 'BF16' },
        ],
        schedQueue: ['BYP', 'QUANT', 'PACK'],
        schedIdx: 0,
        macPattern: 'bypass',
        vpuOp: 'INT8 Quant',
        outMode: 'empty',
        dmaMode: 'idle',
        result: 'MAC gated off',
        narration:
          'Scheduler gates off the 4×4 MAC array to save power and routes the direct Activation SRAM → Vector Unit bypass highway.',
      },
      {
        cycle: 3,
        stepIndex: 2,
        totalSteps: 6,
        phase: 'MEMORY',
        precision: 'BF16→I8',
        opLabel: 'READ BF16',
        util: 56,
        activeUnits: ['ASRAM', 'WSRAM', 'VPU'],
        activeTraces: ['asram_to_vpu', 'wsram_addr_sel', 'asram_addr_sel'],
        pulses: [
          { trace: 'asram_to_vpu', type: 'data', label: 'BF16' },
          { trace: 'wsram_addr_sel', type: 'addr', label: 'SCALE' },
        ],
        schedQueue: ['BYP', 'QUANT', 'PACK'],
        schedIdx: 0,
        wsramRows: [0, 1],
        wsramLabel: 'SCALE Vec',
        asramRows: [0, 1, 2, 3, 4, 5],
        asramLabel: 'BF16 SRC',
        macPattern: 'bypass',
        vpuOp: 'INT8 Quant',
        outMode: 'empty',
        dmaMode: 'idle',
        result: 'Bypass streaming',
        narration:
          'Raw BF16 activations stream directly from Activation SRAM into the VPU while scale vectors lock from Weight SRAM.',
      },
      {
        cycle: 4,
        stepIndex: 3,
        totalSteps: 6,
        phase: 'EXECUTE',
        precision: 'INT8',
        opLabel: 'RELU + QUANT',
        util: 84,
        activeUnits: ['ASRAM', 'VPU'],
        activeTraces: ['asram_to_vpu'],
        pulses: [{ trace: 'asram_to_vpu', type: 'data', label: 'Q(x)' }],
        schedQueue: ['BYP', 'QUANT', 'PACK'],
        schedIdx: 1,
        asramRows: [0, 1, 2, 3, 4, 5],
        asramLabel: 'BF16 SRC',
        macPattern: 'bypass',
        vpuOp: 'INT8 Quant',
        vpuActive: true,
        vpuLabel: 'clamp(ReLU·s)',
        outMode: 'partial',
        dmaMode: 'idle',
        result: 'Packed to INT8',
        narration:
          'Vector Unit fuses ReLU clamping and symmetric INT8 rounding in one pass, shrinking every 16-bit activation down to 8 bits.',
      },
      {
        cycle: 5,
        stepIndex: 4,
        totalSteps: 6,
        phase: 'WRITEBACK',
        precision: 'INT8',
        opLabel: 'PACK 2×',
        util: 68,
        activeUnits: ['VPU', 'OUT'],
        activeTraces: ['vpu_to_out', 'out_to_asram'],
        pulses: [
          { trace: 'vpu_to_out', type: 'wb', label: 'I8×2' },
          { trace: 'out_to_asram', type: 'wb', label: 'PACK' },
        ],
        schedQueue: ['BYP', 'QUANT', 'PACK'],
        schedIdx: 2,
        macPattern: 'bypass',
        vpuOp: 'INT8 Quant',
        vpuLabel: '2× SMALLER',
        outMode: 'quant',
        outLabel: 'INT8 50%',
        dmaMode: 'idle',
        result: 'Half footprint',
        narration:
          'Two INT8 values pack into every 16-bit word in the Output Buffer and loop back across the bottom return bus.',
      },
      {
        cycle: 6,
        stepIndex: 5,
        totalSteps: 6,
        phase: 'WRITEBACK',
        precision: 'INT8',
        opLabel: 'SRAM COMMIT',
        util: 38,
        activeUnits: ['OUT', 'ASRAM'],
        activeTraces: ['out_to_asram'],
        pulses: [{ trace: 'out_to_asram', type: 'wb', label: 'WB SRAM' }],
        schedQueue: ['BYP', 'QUANT', 'PACK'],
        schedIdx: 2,
        asramRows: [0, 1, 2],
        asramLabel: 'I8 COMPACT',
        macPattern: 'bypass',
        vpuOp: 'INT8 Quant',
        vpuLabel: 'DONE',
        outMode: 'quant',
        outLabel: '2.0× COMP',
        dmaMode: 'idle',
        isDone: true,
        result: 'Committed to SRAM',
        narration:
          'Compressed INT8 tensor commits straight into Activation SRAM for the next layer — zero Host DRAM trips consumed.',
      },
    ],
  },
  {
    id: 'embed-lookup',
    label: 'Embedding Gather',
    opcode: 'GATHER · LUT',
    summary:
      'Dispatches sparse token indices to the DMA Engine, which gathers non-contiguous embedding rows from Host DRAM straight into Activation SRAM to assemble a dense batch.',
    metrics: [
      { label: 'Access', value: 'Sparse LUT' },
      { label: 'Tokens', value: '4 rows' },
      { label: 'Table Size', value: '32K × 768' },
      { label: 'Precision', value: 'INT8 LUT' },
    ],
    steps: [
      {
        cycle: 1,
        stepIndex: 0,
        totalSteps: 6,
        phase: 'FETCH',
        precision: 'INT8',
        opLabel: 'EMBED GATHER',
        util: 15,
        activeUnits: ['SCHED'],
        activeTraces: ['clk_sched'],
        pulses: [{ trace: 'clk_sched', type: 'clk', label: 'CLK' }],
        schedQueue: ['IDX', 'GTHR', 'ALIGN'],
        schedIdx: 0,
        macPattern: 'idle',
        vpuOp: 'LayerNorm',
        outMode: 'empty',
        dmaMode: 'idle',
        result: '4 token IDs',
        narration:
          'Scheduler fetches the EMBED_GATHER command carrying 4 sparse token IDs: [104, 29, 881, 14].',
      },
      {
        cycle: 2,
        stepIndex: 1,
        totalSteps: 6,
        phase: 'DECODE',
        precision: 'INT8',
        opLabel: 'OFFSET MAP',
        util: 32,
        activeUnits: ['SCHED', 'DMA', 'ASRAM'],
        activeTraces: ['sched_dma', 'sched_asram'],
        pulses: [
          { trace: 'sched_dma', type: 'ctrl', label: 'LUT' },
          { trace: 'sched_asram', type: 'ctrl', label: 'SLOTS' },
        ],
        schedQueue: ['IDX', 'GTHR', 'ALIGN'],
        schedIdx: 0,
        macPattern: 'bypass',
        vpuOp: 'LayerNorm',
        outMode: 'empty',
        dmaMode: 'arm',
        dmaTag: '4 STRIDES',
        result: 'DRAM offsets set',
        narration:
          'Scheduler translates token IDs into strided Host DRAM byte addresses and reserves 4 dense target rows in Activation SRAM.',
      },
      {
        cycle: 3,
        stepIndex: 2,
        totalSteps: 6,
        phase: 'MEMORY',
        precision: 'INT8',
        opLabel: 'ADDR BURST',
        util: 64,
        activeUnits: ['DMA'],
        activeTraces: ['dram_addr'],
        pulses: [{ trace: 'dram_addr', type: 'addr', label: 'ID×STR' }],
        schedQueue: ['IDX', 'GTHR', 'ALIGN'],
        schedIdx: 1,
        macPattern: 'bypass',
        vpuOp: 'LayerNorm',
        outMode: 'empty',
        dmaMode: 'gather-req',
        dmaTag: '104·29·881·14',
        result: 'Requests issued',
        narration:
          'DMA issues non-contiguous row requests across the cobalt Address Bus to pull scattered embedding vectors from Host DRAM.',
      },
      {
        cycle: 4,
        stepIndex: 3,
        totalSteps: 6,
        phase: 'MEMORY',
        precision: 'INT8',
        opLabel: 'SPARSE STREAM',
        util: 86,
        activeUnits: ['DMA', 'ASRAM'],
        activeTraces: ['dram_to_dma', 'dma_to_asram_addr', 'dma_to_asram'],
        pulses: [
          { trace: 'dram_to_dma', type: 'data', label: 'ROWS' },
          { trace: 'dma_to_asram', type: 'data', label: 'PACK' },
        ],
        schedQueue: ['IDX', 'GTHR', 'ALIGN'],
        schedIdx: 1,
        asramRows: [0, 2, 4, 6],
        asramSparse: true,
        asramLabel: 'SPARSE→DENSE',
        macPattern: 'bypass',
        vpuOp: 'LayerNorm',
        outMode: 'empty',
        dmaMode: 'gather',
        dmaTag: 'GATHER ×4',
        result: 'Rows gathered',
        narration:
          'Scattered DRAM rows stream back in parallel DMA bursts and pack neatly into Activation SRAM scratchpad slots.',
      },
      {
        cycle: 5,
        stepIndex: 4,
        totalSteps: 6,
        phase: 'EXECUTE',
        precision: 'BF16',
        opLabel: 'POS + NORM',
        util: 72,
        activeUnits: ['ASRAM', 'VPU'],
        activeTraces: ['asram_to_vpu'],
        pulses: [{ trace: 'asram_to_vpu', type: 'data', label: 'POS+LN' }],
        schedQueue: ['IDX', 'GTHR', 'ALIGN'],
        schedIdx: 2,
        asramRows: [0, 1, 2, 3],
        asramLabel: 'DENSE BATCH',
        macPattern: 'bypass',
        vpuOp: 'LayerNorm',
        vpuActive: true,
        vpuLabel: 'Dequant + Pos',
        outMode: 'partial',
        dmaMode: 'idle',
        result: 'Batch aligned',
        narration:
          'Vector Unit dequantizes the 4 gathered rows, adds positional encodings, and runs LayerNorm for Transformer Layer 0.',
      },
      {
        cycle: 6,
        stepIndex: 5,
        totalSteps: 6,
        phase: 'WRITEBACK',
        precision: 'BF16',
        opLabel: 'BATCH READY',
        util: 44,
        activeUnits: ['VPU', 'OUT'],
        activeTraces: ['vpu_to_out', 'out_to_pins'],
        pulses: [
          { trace: 'vpu_to_out', type: 'wb', label: 'TKN×4' },
          { trace: 'out_to_pins', type: 'wb', label: 'L0 IN' },
        ],
        schedQueue: ['IDX', 'GTHR', 'ALIGN'],
        schedIdx: 2,
        macPattern: 'bypass',
        vpuOp: 'LayerNorm',
        vpuLabel: 'DONE',
        outMode: 'embed',
        outLabel: '4×768 OK',
        dmaMode: 'idle',
        isDone: true,
        result: 'Embeddings ready',
        narration:
          'Dense token embedding batch commits into the Output Tensor Buffer, ready to feed the first self-attention layer.',
      },
    ],
  },
];

// Clean, non-overlapping floorplan inside LOGICAL_W × LOGICAL_H
const BLOCKS = {
  SCHED: { x: 88,  y: 74,  w: 468, h: 82,  title: 'GRAPH SCHEDULER', sub: 'SUBGRAPH / OPCODE DISPATCH' },
  DMA:   { x: 88,  y: 194, w: 150, h: 388, title: 'DMA ENGINE',      sub: 'HOST DRAM ↔ SRAM' },
  WSRAM: { x: 278, y: 194, w: 152, h: 176, title: 'WEIGHT SRAM',     sub: '2 MB SCRATCHPAD' },
  ASRAM: { x: 278, y: 406, w: 152, h: 176, title: 'ACTIVATION SRAM', sub: '4 MB SCRATCHPAD' },
  MAC:   { x: 470, y: 194, w: 268, h: 268, title: '4×4 MAC ARRAY',   sub: 'INT8 / BF16 TILES' },
  VPU:   { x: 470, y: 492, w: 268, h: 90,  title: 'VECTOR UNIT',     sub: 'ReLU · LayerNorm · Softmax' },
  OUT:   { x: 780, y: 194, w: 192, h: 388, title: 'OUTPUT BUFFER',   sub: 'TENSOR COMMIT' },
};

// Decorative etched telemetry header (non-clickable, complements SCHED)
const STATUS_BOX = { x: 586, y: 74, w: 386, h: 82 };

// Orthogonal Manhattan etched silicon traces
const TRACES = {
  // Clock
  clk_sched:         { type: 'clk',  pts: [[586, 104], [556, 104]] },
  clk_mac:           { type: 'clk',  pts: [[604, 156], [604, 194]] },

  // Control spine from Graph Scheduler
  sched_dma:         { type: 'ctrl', pts: [[163, 156], [163, 194]] },
  sched_wsram:       { type: 'ctrl', pts: [[354, 156], [354, 194]] },
  sched_asram:       { type: 'ctrl', pts: [[258, 156], [258, 388], [326, 388], [326, 406]] },
  sched_mac:         { type: 'ctrl', pts: [[520, 156], [520, 194]] },
  sched_vpu:         { type: 'ctrl', pts: [[450, 156], [450, 537], [470, 537]] },
  sched_out:         { type: 'ctrl', pts: [[542, 156], [542, 174], [876, 174], [876, 194]] },

  // Address lines
  dram_addr:         { type: 'addr', pts: [[42, 268], [88, 268]] },
  dma_to_wsram_addr: { type: 'addr', pts: [[238, 240], [278, 240]] },
  dma_to_asram_addr: { type: 'addr', pts: [[238, 452], [278, 452]] },
  wsram_addr_sel:    { type: 'addr', pts: [[430, 228], [470, 228]] },
  asram_addr_sel:    { type: 'addr', pts: [[430, 444], [470, 444]] },

  // High-bandwidth data buses
  dram_to_dma:       { type: 'data', pts: [[42, 356], [88, 356]] },
  dma_to_wsram:      { type: 'data', pts: [[238, 294], [278, 294]] },
  dma_to_asram:      { type: 'data', pts: [[238, 506], [278, 506]] },
  wsram_to_mac_0:    { type: 'data', pts: [[430, 262], [470, 262]] },
  wsram_to_mac_1:    { type: 'data', pts: [[430, 304], [470, 304]] },
  wsram_to_mac_2:    { type: 'data', pts: [[430, 344], [470, 344]] },
  asram_to_mac_0:    { type: 'data', pts: [[430, 422], [452, 422], [452, 384], [470, 384]] },
  asram_to_mac_1:    { type: 'data', pts: [[430, 470], [458, 470], [458, 428], [470, 428]] },
  asram_to_vpu:      { type: 'data', pts: [[430, 554], [470, 554]] },
  mac_to_vpu_0:      { type: 'data', pts: [[508, 462], [508, 492]] },
  mac_to_vpu_1:      { type: 'data', pts: [[572, 462], [572, 492]] },
  mac_to_vpu_2:      { type: 'data', pts: [[636, 462], [636, 492]] },
  mac_to_vpu_3:      { type: 'data', pts: [[700, 462], [700, 492]] },

  // Writeback / output results
  vpu_to_out:        { type: 'wb',   pts: [[738, 537], [780, 537]] },
  out_to_pins:       { type: 'wb',   pts: [[972, 388], [1018, 388]] },
  out_to_asram:      { type: 'wb',   pts: [[876, 582], [876, 604], [354, 604], [354, 582]] },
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
  if (!pts || pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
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

function clamp01(v) {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

// Deterministic pseudo-random helper for stable lightning jitter when reducedMotion is on
function hash2(a, b) {
  const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function drawElectricArc(ctx, x1, y1, x2, y2, color, intensity, seed, animated) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 2) return;
  const nx = -dy / len;
  const ny = dx / len;
  const segs = 5;
  const pts = [[x1, y1]];
  for (let i = 1; i < segs; i++) {
    const t = i / segs;
    const jitter = animated ? (Math.sin(seed * 3.1 + i * 2.7) * 0.65 + (hash2(seed, i) - 0.5) * 0.9) : (hash2(1, i) - 0.5) * 0.3;
    const amp = jitter * 5.2 * intensity;
    pts.push([x1 + dx * t + nx * amp, y1 + dy * t + ny * amp]);
  }
  pts.push([x2, y2]);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Wide plasma glow
  tracePolyline(ctx, pts);
  ctx.strokeStyle = color;
  ctx.lineWidth = 8.5;
  ctx.globalAlpha = 0.14 * intensity;
  ctx.stroke();

  // Mid aura
  ctx.lineWidth = 3.2;
  ctx.globalAlpha = 0.42 * intensity;
  ctx.stroke();

  // White-hot core filament
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.05;
  ctx.globalAlpha = 0.88 * intensity;
  ctx.stroke();

  ctx.restore();
}

export class NpuVisualizer {
  constructor(canvas, { onSelectUnit, onHoverUnit } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onSelectUnit = onSelectUnit || (() => {});
    this.onHoverUnit = onHoverUnit || (() => {});

    this.snapshot = NPU_WORKLOADS[0].steps[0];
    this.selectedUnit = null;
    this.hoveredUnit = null;
    this.signalFilter = null;
    this.stepDurationMs = 960;
    this.phaseStartTime = performance.now();
    this.reducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;
    this.dpr = 1;
    this.viewW = LOGICAL_W;
    this.viewH = LOGICAL_H;
    this.rafId = null;
    this.lastTime = performance.now();
    this.globalTime = 0;
    this.destroyed = false;

    this.substrateImg = new Image();
    this.substrateReady = false;
    this.substrateImg.onload = () => {
      this.substrateReady = true;
    };
    this.substrateImg.src = './assets/substrate.jpg';

    this.motionQuery =
      typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : null;
    this._onMotionChange = (e) => {
      this.reducedMotion = Boolean(e.matches);
    };
    this.motionQuery?.addEventListener?.('change', this._onMotionChange);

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
    if (!step) return;
    this.snapshot = step;
    this.stepDurationMs = Math.max(120, Number(stepDurationMs) || 960);
    this.phaseStartTime = performance.now();
  }

  setSignalFilter(filter) {
    this.signalFilter = filter || null;
  }

  setSelectedUnit(unitId) {
    this.selectedUnit = unitId || null;
  }

  resize() {
    if (this.destroyed || !this.canvas) return;
    const parent = this.canvas.parentElement;
    if (!parent) return;

    const w = Math.floor(parent.clientWidth);
    const h = Math.floor(parent.clientHeight);
    if (w <= 0 || h <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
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
    if (!this.scale) return { x: -1, y: -1 };
    return {
      x: (clientX - rect.left - this.offsetX) / this.scale,
      y: (clientY - rect.top - this.offsetY) / this.scale,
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
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver?.disconnect();
    this.motionQuery?.removeEventListener?.('change', this._onMotionChange);
    this.canvas.removeEventListener('pointermove', this._onPointerMove);
    this.canvas.removeEventListener('pointerleave', this._onPointerLeave);
    this.canvas.removeEventListener('click', this._onClick);
  }

  startLoop() {
    const tick = (now) => {
      if (this.destroyed) return;
      const dt = Math.min(50, Math.max(0, now - this.lastTime));
      this.lastTime = now;
      this.globalTime += dt;
      this.render(now);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  getPhaseColor(phase) {
    switch (phase) {
      case 'FETCH':     return SIGNAL_COLORS.addr.core;
      case 'DECODE':    return SIGNAL_COLORS.ctrl.core;
      case 'EXECUTE':   return SIGNAL_COLORS.data.core;
      case 'MEMORY':    return SIGNAL_COLORS.addr.core;
      case 'WRITEBACK': return SIGNAL_COLORS.wb.core;
      default:          return SIGNAL_COLORS.clk.core;
    }
  }

  render(now) {
    const ctx = this.ctx;
    if (!ctx || this.viewW <= 0 || this.viewH <= 0) return;

    const snap = this.snapshot || NPU_WORKLOADS[0].steps[0];
    const progress = this.reducedMotion
      ? 0.52
      : clamp01((now - this.phaseStartTime) / this.stepDurationMs);
    const activeUnits = new Set(snap.activeUnits || []);
    const activeTraces = new Set(snap.activeTraces || []);
    const phaseColor = snap.isError ? SIGNAL_COLORS.err.core : this.getPhaseColor(snap.phase);

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.viewW, this.viewH);

    // Obsidian-graphite backdrop
    ctx.fillStyle = '#090c10';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    if (this.substrateReady) {
      ctx.save();
      ctx.globalAlpha = 0.2;
      const imgAspect = this.substrateImg.width / Math.max(1, this.substrateImg.height);
      const viewAspect = this.viewW / Math.max(1, this.viewH);
      let dw, dh, dx, dy;
      if (imgAspect > viewAspect) {
        dh = this.viewH;
        dw = dh * imgAspect;
        dx = (this.viewW - dw) / 2;
        dy = 0;
      } else {
        dw = this.viewW;
        dh = dw / imgAspect;
        dx = 0;
        dy = (this.viewH - dh) / 2;
      }
      ctx.drawImage(this.substrateImg, dx, dy, dw, dh);
      ctx.restore();
    }

    // Subtle radial ambient vignette
    const vig = ctx.createRadialGradient(
      this.viewW * 0.5,
      this.viewH * 0.48,
      this.viewW * 0.08,
      this.viewW * 0.5,
      this.viewH * 0.5,
      this.viewW * 0.65
    );
    vig.addColorStop(0, 'rgba(20, 30, 44, 0.22)');
    vig.addColorStop(1, 'rgba(5, 7, 10, 0.62)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Logical die coordinate space
    ctx.translate(this.offsetX, this.offsetY);
    ctx.scale(this.scale, this.scale);

    this.drawPackageFrame(ctx, snap);
    this.drawDieGrid(ctx);
    this.drawTraces(ctx, activeTraces, progress, snap);
    this.drawStatusHeader(ctx, snap, phaseColor);

    // Hardware Units
    this.drawSchedBlock(ctx, BLOCKS.SCHED, activeUnits.has('SCHED'), snap);
    this.drawDmaBlock(ctx, BLOCKS.DMA, activeUnits.has('DMA'), snap, progress);
    this.drawSramBlock(ctx, BLOCKS.WSRAM, activeUnits.has('WSRAM'), snap, 'weight', progress);
    this.drawSramBlock(ctx, BLOCKS.ASRAM, activeUnits.has('ASRAM'), snap, 'act', progress);
    this.drawMacArrayBlock(ctx, BLOCKS.MAC, activeUnits.has('MAC'), snap, progress);
    this.drawVpuBlock(ctx, BLOCKS.VPU, activeUnits.has('VPU'), snap, progress);
    this.drawOutBlock(ctx, BLOCKS.OUT, activeUnits.has('OUT'), snap, progress);

    // Traveling electron packets on active buses
    this.drawPulses(ctx, snap, progress);

    // Subtle die corner pin / legend label
    ctx.font = '500 10px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.42)';
    ctx.textAlign = 'left';
    ctx.fillText('SP-NPU 4×4 · MATRIX ACCELERATOR DIE', 88, 616);
    ctx.textAlign = 'right';
    ctx.fillText(snap.isDone ? 'LAYER COMMITTED · CLICK ANY UNIT TO INSPECT' : 'CLICK ANY UNIT TO INSPECT', 972, 616);

    ctx.restore();
  }

  drawPackageFrame(ctx, snap) {
    // Outer shadow
    ctx.save();
    roundRectPath(ctx, 28, 22, 1004, 624, 18);
    ctx.fillStyle = '#0c1016';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.stroke();
    ctx.restore();

    // Left Host DRAM pins & bus labels
    const leftPinsY = [248, 268, 288, 336, 356, 376, 494, 514, 534];
    for (let i = 0; i < leftPinsY.length; i++) {
      const py = leftPinsY[i];
      const isAddr = i < 3;
      const isData = i >= 3 && i < 6;
      const lit =
        (isAddr && (snap.activeTraces || []).includes('dram_addr')) ||
        (isData && (snap.activeTraces || []).includes('dram_to_dma'));
      ctx.fillStyle = lit
        ? isAddr
          ? SIGNAL_COLORS.addr.core
          : SIGNAL_COLORS.data.core
        : 'rgba(148, 163, 184, 0.22)';
      ctx.fillRect(18, py - 3, 24, 6);
    }

    // Left Host DRAM label
    ctx.save();
    ctx.translate(14, 404);
    ctx.rotate(-Math.PI / 2);
    ctx.font = '600 9px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.52)';
    ctx.textAlign = 'center';
    ctx.fillText('HOST DRAM · LPDDR5X', 0, 0);
    ctx.restore();

    // Right Output bus pins
    const rightPinsY = [348, 368, 388, 408, 428];
    const outLit = (snap.activeTraces || []).includes('out_to_pins');
    for (const py of rightPinsY) {
      ctx.fillStyle = outLit ? SIGNAL_COLORS.wb.core : 'rgba(148, 163, 184, 0.22)';
      ctx.fillRect(1018, py - 3, 24, 6);
    }

    ctx.save();
    ctx.translate(1046, 388);
    ctx.rotate(Math.PI / 2);
    ctx.font = '600 9px "IBM Plex Mono", monospace';
    ctx.fillStyle = outLit ? SIGNAL_COLORS.wb.core : 'rgba(148, 163, 184, 0.48)';
    ctx.textAlign = 'center';
    ctx.fillText('OUTPUT TENSOR BUS', 0, 0);
    ctx.restore();

    // Inner silicon die cavity
    roundRectPath(ctx, 60, 48, 940, 576, 12);
    const dieGrad = ctx.createLinearGradient(60, 48, 1000, 624);
    dieGrad.addColorStop(0, '#10151d');
    dieGrad.addColorStop(0.5, '#0d1218');
    dieGrad.addColorStop(1, '#10161f');
    ctx.fillStyle = dieGrad;
    ctx.fill();
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.stroke();

    // Subtle metallic corner alignment fiducials
    const corners = [
      [70, 58],
      [990, 58],
      [70, 614],
      [990, 614],
    ];
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.26)';
    ctx.lineWidth = 1;
    for (const [cx, cy] of corners) {
      ctx.beginPath();
      ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  drawDieGrid(ctx) {
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.035)';
    ctx.lineWidth = 1;
    for (let x = 80; x < 990; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 54);
      ctx.lineTo(x, 616);
      ctx.stroke();
    }
    for (let y = 70; y < 616; y += 28) {
      ctx.beginPath();
      ctx.moveTo(68, y);
      ctx.lineTo(992, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawTraces(ctx, activeTraces, progress, snap) {
    const filter = this.signalFilter;

    // Pass 1: Etched base copper/graphite traces
    for (const [id, tr] of Object.entries(TRACES)) {
      const col = SIGNAL_COLORS[tr.type] || SIGNAL_COLORS.data;
      const isAct = activeTraces.has(id);
      const dimmed = filter && filter !== tr.type;

      ctx.save();
      tracePolyline(ctx, tr.pts);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = isAct ? 3.2 : 1.75;
      ctx.strokeStyle = isAct ? col.soft : 'rgba(148, 163, 184, 0.12)';
      ctx.globalAlpha = dimmed ? 0.16 : 1;
      ctx.stroke();

      if (isAct && !dimmed) {
        // Glowing outer energy trace
        tracePolyline(ctx, tr.pts);
        ctx.strokeStyle = col.core;
        ctx.lineWidth = 6.5;
        ctx.globalAlpha = 0.14;
        ctx.stroke();

        // Crisp illuminated wire core
        tracePolyline(ctx, tr.pts);
        ctx.strokeStyle = col.core;
        ctx.lineWidth = 2.0;
        ctx.globalAlpha = 0.88;
        ctx.stroke();

        // Subtle marching dashes along energized bus
        if (!this.reducedMotion) {
          ctx.setLineDash([7, 9]);
          ctx.lineDashOffset = -(this.globalTime * 0.042 + progress * 24);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.0;
          ctx.globalAlpha = 0.45;
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      ctx.restore();
    }

    // Subtle return-bus caption on bottom highway
    const wbReturnLit = activeTraces.has('out_to_asram');
    ctx.font = '500 9px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = wbReturnLit ? SIGNAL_COLORS.wb.core : 'rgba(148, 163, 184, 0.34)';
    ctx.fillText(
      snap.opLabel === 'PACK 2×' || snap.opLabel === 'SRAM COMMIT'
        ? 'FUSED INT8 RETURN WRITEBACK → ON-CHIP SRAM'
        : 'ON-CHIP TENSOR RETURN HIGHWAY',
      615,
      600
    );
  }

  drawPulses(ctx, snap, progress) {
    const pulses = snap.pulses || [];
    const filter = this.signalFilter;
    for (let i = 0; i < pulses.length; i++) {
      const p = pulses[i];
      if (!TRACES[p.trace]) continue;
      const type = p.type || TRACES[p.trace].type;
      if (filter && filter !== type) continue;
      const col = SIGNAL_COLORS[type] || SIGNAL_COLORS.data;

      // Primary traveling spark + trailing secondary bead
      const loops = this.reducedMotion ? [0.5] : [clamp01((progress * 1.15 + i * 0.08) % 1)];
      for (const frac of loops) {
        const pt = pointOnTrace(p.trace, frac);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(pt.x, pt.y, 0.5, pt.x, pt.y, 13);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.28, col.core);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (p.label) {
          ctx.save();
          ctx.font = '600 9px "IBM Plex Mono", monospace';
          const tw = ctx.measureText(p.label).width + 10;
          const bx = Math.max(66, Math.min(990 - tw, pt.x - tw / 2));
          const by = pt.y - 21;
          roundRectPath(ctx, bx, by, tw, 15, 4);
          ctx.fillStyle = 'rgba(11, 16, 23, 0.92)';
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = col.core;
          ctx.stroke();
          ctx.fillStyle = col.core;
          ctx.textAlign = 'center';
          ctx.fillText(p.label, bx + tw / 2, by + 10.5);
          ctx.restore();
        }
      }
    }
  }

  drawBlockShell(ctx, id, b, isActive, accentColor) {
    const isSelected = this.selectedUnit === id;
    const isHovered = this.hoveredUnit === id;

    ctx.save();
    roundRectPath(ctx, b.x, b.y, b.w, b.h, 10);

    // Subtle glowing aura when active or selected
    if (isActive || isSelected || isHovered) {
      ctx.shadowColor = isSelected ? '#eef2f7' : accentColor;
      ctx.shadowBlur = isSelected ? 18 : isActive ? 16 : 10;
    }

    const grad = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    grad.addColorStop(0, isActive ? '#17202b' : '#121820');
    grad.addColorStop(1, isActive ? '#121922' : '#0f141b');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.lineWidth = isSelected ? 2 : isActive ? 1.65 : 1.1;
    ctx.strokeStyle = isSelected
      ? '#eef2f7'
      : isActive
        ? accentColor
        : isHovered
          ? 'rgba(226, 232, 240, 0.42)'
          : 'rgba(148, 163, 184, 0.2)';
    ctx.stroke();

    // Subtle top accent hairline when active
    if (isActive) {
      ctx.fillStyle = accentColor;
      ctx.globalAlpha = 0.72;
      roundRectPath(ctx, b.x + 12, b.y + 1, b.w - 24, 2.2, 1);
      ctx.fill();
    }
    ctx.restore();

    // Header title + role
    ctx.save();
    ctx.textAlign = 'left';
    ctx.font = '700 11px "IBM Plex Sans", sans-serif';
    ctx.fillStyle = isActive ? '#f1f5f9' : '#cbd5e1';
    ctx.fillText(b.title, b.x + 12, b.y + 20);

    ctx.font = '500 9px "IBM Plex Mono", monospace';
    ctx.fillStyle = isActive ? 'rgba(226, 232, 240, 0.7)' : 'rgba(148, 163, 184, 0.48)';
    ctx.fillText(b.sub, b.x + 12, b.y + 33);

    // Status LED dot top-right
    ctx.beginPath();
    ctx.arc(b.x + b.w - 13, b.y + 16, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = isActive ? accentColor : 'rgba(148, 163, 184, 0.22)';
    ctx.fill();
    if (isActive) {
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.arc(b.x + b.w - 13, b.y + 16, 7.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawStatusHeader(ctx, snap, phaseColor) {
    const b = STATUS_BOX;
    ctx.save();
    roundRectPath(ctx, b.x, b.y, b.w, b.h, 10);
    ctx.fillStyle = 'rgba(16, 22, 30, 0.9)';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.stroke();

    // Precision badge
    const prec = snap.precision || 'INT8';
    roundRectPath(ctx, b.x + 14, b.y + 14, 72, 22, 5);
    ctx.fillStyle = 'rgba(46, 230, 214, 0.12)';
    ctx.fill();
    ctx.strokeStyle = SIGNAL_COLORS.data.core;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.font = '700 10px "IBM Plex Mono", monospace';
    ctx.fillStyle = SIGNAL_COLORS.data.core;
    ctx.textAlign = 'center';
    ctx.fillText(prec, b.x + 50, b.y + 28.5);

    // Phase pill
    roundRectPath(ctx, b.x + 96, b.y + 14, 90, 22, 5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.fill();
    ctx.strokeStyle = phaseColor;
    ctx.stroke();
    ctx.fillStyle = phaseColor;
    ctx.fillText(snap.phase || 'IDLE', b.x + 141, b.y + 28.5);

    // Op readout right
    ctx.textAlign = 'right';
    ctx.font = '600 10.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#eef2f7';
    ctx.fillText(snap.opLabel || 'READY', b.x + b.w - 14, b.y + 28.5);

    // MAC Utilization meter
    const util = Math.max(0, Math.min(100, Number(snap.util) || 0));
    ctx.textAlign = 'left';
    ctx.font = '500 9px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.fillText('ARRAY UTILIZATION', b.x + 14, b.y + 53);
    ctx.textAlign = 'right';
    ctx.fillStyle = util > 80 ? SIGNAL_COLORS.data.core : '#cbd5e1';
    ctx.fillText(`${util}%`, b.x + b.w - 14, b.y + 53);

    const barX = b.x + 14;
    const barY = b.y + 60;
    const barW = b.w - 28;
    roundRectPath(ctx, barX, barY, barW, 8, 4);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.fill();

    if (util > 0) {
      const fw = Math.max(8, (barW * util) / 100);
      roundRectPath(ctx, barX, barY, fw, 8, 4);
      const ug = ctx.createLinearGradient(barX, barY, barX + barW, barY);
      ug.addColorStop(0, SIGNAL_COLORS.addr.core);
      ug.addColorStop(0.55, SIGNAL_COLORS.data.core);
      ug.addColorStop(1, SIGNAL_COLORS.wb.core);
      ctx.fillStyle = ug;
      ctx.fill();
    }
    ctx.restore();
  }

  drawSchedBlock(ctx, b, isActive, snap) {
    this.drawBlockShell(ctx, 'SCHED', b, isActive, SIGNAL_COLORS.ctrl.core);

    const q = snap.schedQueue || ['FETCH', 'EXEC', 'OUT'];
    const activeIdx = typeof snap.schedIdx === 'number' ? snap.schedIdx : -1;
    const pillW = 86;
    const gap = 10;
    const startX = b.x + b.w - 16 - (q.length * pillW + (q.length - 1) * gap);
    const py = b.y + 42;

    for (let i = 0; i < q.length; i++) {
      const px = startX + i * (pillW + gap);
      const cur = i === activeIdx;
      const done = activeIdx >= 0 && i < activeIdx;
      roundRectPath(ctx, px, py, pillW, 26, 5);
      ctx.fillStyle = cur
        ? 'rgba(245, 166, 35, 0.2)'
        : done
          ? 'rgba(52, 211, 153, 0.12)'
          : 'rgba(148, 163, 184, 0.08)';
      ctx.fill();
      ctx.lineWidth = cur ? 1.4 : 1;
      ctx.strokeStyle = cur
        ? SIGNAL_COLORS.ctrl.core
        : done
          ? 'rgba(52, 211, 153, 0.55)'
          : 'rgba(148, 163, 184, 0.2)';
      ctx.stroke();

      ctx.font = '700 10px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = cur ? '#fde68a' : done ? SIGNAL_COLORS.wb.core : '#94a3b8';
      ctx.fillText(q[i], px + pillW / 2, py + 16.5);

      if (i < q.length - 1) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.36)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(px + pillW + 2, py + 13);
        ctx.lineTo(px + pillW + gap - 2, py + 13);
        ctx.stroke();
      }
    }

    // Current step descriptor on left
    ctx.textAlign = 'left';
    ctx.font = '600 11px "IBM Plex Mono", monospace';
    ctx.fillStyle = isActive ? SIGNAL_COLORS.ctrl.core : '#9aa6b5';
    ctx.fillText(snap.result || 'READY', b.x + 12, b.y + 60);
  }

  drawDmaBlock(ctx, b, isActive, snap, progress) {
    const mode = snap.dmaMode || 'idle';
    const col = mode === 'gather-req' ? SIGNAL_COLORS.addr.core : SIGNAL_COLORS.data.core;
    this.drawBlockShell(ctx, 'DMA', b, isActive, col);

    const channels = 4;
    const chX = b.x + 14;
    const chW = b.w - 28;
    const startY = b.y + 66;
    const chH = 44;
    const gap = 14;

    const labels =
      mode === 'gather' || mode === 'gather-req'
        ? ['ID 104', 'ID 029', 'ID 881', 'ID 014']
        : mode === 'read-dual'
          ? ['Kᵀ CH0', 'Kᵀ CH1', 'Q CH2', 'Q CH3']
          : ['CH 0', 'CH 1', 'CH 2', 'CH 3'];

    for (let i = 0; i < channels; i++) {
      const cy = startY + i * (chH + gap);
      roundRectPath(ctx, chX, cy, chW, chH, 6);
      const chLit =
        isActive &&
        (mode === 'read-w'
          ? i < 2
          : mode === 'read-a'
            ? i >= 2
            : mode !== 'idle');

      ctx.fillStyle = chLit ? 'rgba(46, 230, 214, 0.08)' : 'rgba(148, 163, 184, 0.04)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = chLit ? col : 'rgba(148, 163, 184, 0.14)';
      ctx.stroke();

      ctx.font = '600 9.5px "IBM Plex Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = chLit ? '#e2e8f0' : '#64748b';
      ctx.fillText(labels[i], chX + 9, cy + 16);

      // Transfer bar inside channel
      const barY = cy + 25;
      roundRectPath(ctx, chX + 9, barY, chW - 18, 9, 4);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.fill();

      if (chLit) {
        const wave = this.reducedMotion ? 0.68 : clamp01(0.28 + 0.72 * ((progress + i * 0.18) % 1));
        const fillW = Math.max(10, (chW - 18) * wave);
        roundRectPath(ctx, chX + 9, barY, fillW, 9, 4);
        ctx.fillStyle = col;
        ctx.globalAlpha = mode === 'arm' ? 0.45 : 0.88;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }

    // Bottom DMA direction tag
    roundRectPath(ctx, b.x + 14, b.y + b.h - 48, b.w - 28, 30, 6);
    ctx.fillStyle = isActive ? 'rgba(96, 165, 250, 0.1)' : 'rgba(148, 163, 184, 0.05)';
    ctx.fill();
    ctx.strokeStyle = isActive ? col : 'rgba(148, 163, 184, 0.15)';
    ctx.stroke();

    ctx.font = '700 9.5px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = isActive ? col : '#64748b';
    ctx.fillText(snap.dmaTag || 'IDLE · READY', b.x + b.w / 2, b.y + b.h - 29.5);
  }

  drawSramBlock(ctx, b, isActive, snap, kind, progress) {
    const id = kind === 'weight' ? 'WSRAM' : 'ASRAM';
    const col = kind === 'weight' ? SIGNAL_COLORS.ctrl.core : SIGNAL_COLORS.data.core;
    this.drawBlockShell(ctx, id, b, isActive, col);

    const rows = 7;
    const cols = 4;
    const gx = b.x + 14;
    const gy = b.y + 46;
    const gw = b.w - 28;
    const gh = 92;
    const cellW = (gw - (cols - 1) * 4) / cols;
    const cellH = (gh - (rows - 1) * 3) / rows;
    const hotRows = new Set(kind === 'weight' ? snap.wsramRows || [] : snap.asramRows || []);
    const isSparse = kind === 'act' && Boolean(snap.asramSparse);

    for (let r = 0; r < rows; r++) {
      const rowHot = hotRows.has(r);
      const sweep = isActive && rowHot
        ? this.reducedMotion
          ? 0.85
          : 0.55 + 0.45 * Math.sin(this.globalTime * 0.008 + r * 0.9 + progress * 4)
        : 0;
      for (let c = 0; c < cols; c++) {
        const cx = gx + c * (cellW + 4);
        const cy = gy + r * (cellH + 3);
        roundRectPath(ctx, cx, cy, cellW, cellH, 2.5);
        if (rowHot && isActive) {
          ctx.fillStyle = col;
          ctx.globalAlpha = isSparse ? 0.35 + sweep * 0.65 : 0.25 + sweep * 0.58;
          ctx.fill();
          ctx.globalAlpha = 1;
        } else if (rowHot) {
          ctx.fillStyle = kind === 'weight' ? 'rgba(245, 166, 35, 0.22)' : 'rgba(46, 230, 214, 0.2)';
          ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(148, 163, 184, 0.08)';
          ctx.fill();
        }
      }
    }

    // Bottom bank caption
    roundRectPath(ctx, b.x + 14, b.y + b.h - 29, b.w - 28, 19, 4);
    ctx.fillStyle = isActive ? 'rgba(255, 255, 255, 0.05)' : 'rgba(148, 163, 184, 0.04)';
    ctx.fill();
    ctx.font = '600 9px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = isActive ? col : '#94a3b8';
    const label = kind === 'weight' ? snap.wsramLabel || 'WEIGHT BANK' : snap.asramLabel || 'ACT BANK';
    ctx.fillText(label, b.x + b.w / 2, b.y + b.h - 16.5);
  }

  drawMacArrayBlock(ctx, b, isActive, snap, progress) {
    const pattern = snap.macPattern || 'idle';
    const isBypass = pattern === 'bypass';
    const col =
      snap.precision === 'BF16' ? SIGNAL_COLORS.addr.core : SIGNAL_COLORS.data.core;
    const accent = isActive ? (pattern === 'drain' ? SIGNAL_COLORS.wb.core : col) : SIGNAL_COLORS.data.core;
    this.drawBlockShell(ctx, 'MAC', b, isActive && !isBypass, accent);

    // 4x4 grid centered inside MAC block
    const gridSize = 4;
    const tile = 48;
    const gap = 8;
    const totalW = gridSize * tile + (gridSize - 1) * gap;
    const startX = b.x + (b.w - totalW) / 2;
    const startY = b.y + 42;
    const tileCenters = [];
    const litStates = [];

    for (let r = 0; r < gridSize; r++) {
      tileCenters[r] = [];
      litStates[r] = [];
      for (let c = 0; c < gridSize; c++) {
        const tx = startX + c * (tile + gap);
        const ty = startY + r * (tile + gap);
        tileCenters[r][c] = { x: tx + tile / 2, y: ty + tile / 2 };

        let energy = 0;
        if (pattern === 'sweep') {
          const wave = this.reducedMotion ? 3.2 : (this.globalTime * 0.008) % 8;
          const d = Math.abs(r + c - wave);
          energy = clamp01(1.15 - d * 0.34);
          energy = Math.max(0.32, energy);
        } else if (pattern === 'diagonal') {
          const wave = this.reducedMotion ? 3 : ((progress * 7.5 + 0.5) % 7);
          const d = Math.abs(r + c - wave);
          energy = Math.max(0.28, clamp01(1.2 - d * 0.42));
        } else if (pattern === 'drain') {
          energy = clamp01(0.45 + (r / 3) * 0.5);
        } else if (pattern === 'done') {
          energy = 0.24;
        } else if (pattern === 'arm') {
          energy = 0.14;
        } else if (pattern === 'bypass') {
          energy = 0;
        }

        litStates[r][c] = energy;

        // Tile body
        roundRectPath(ctx, tx, ty, tile, tile, 6);
        if (energy > 0.05) {
          const tileCol =
            pattern === 'drain' || pattern === 'done'
              ? SIGNAL_COLORS.wb.core
              : pattern === 'diagonal'
                ? (r + c) % 2 === 0
                  ? SIGNAL_COLORS.data.core
                  : SIGNAL_COLORS.addr.core
                : col;

          // Subtle inner glow
          ctx.save();
          if (energy > 0.5) {
            ctx.shadowColor = tileCol;
            ctx.shadowBlur = 14 * energy;
          }
          ctx.fillStyle = tileCol;
          ctx.globalAlpha = 0.08 + energy * 0.34;
          ctx.fill();
          ctx.shadowBlur = 0;

          ctx.globalAlpha = 0.35 + energy * 0.65;
          ctx.lineWidth = energy > 0.5 ? 1.6 : 1;
          ctx.strokeStyle = tileCol;
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.fillStyle = isBypass ? 'rgba(15, 23, 33, 0.72)' : 'rgba(148, 163, 184, 0.05)';
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = isBypass ? 'rgba(148, 163, 184, 0.1)' : 'rgba(148, 163, 184, 0.16)';
          ctx.stroke();
        }

        // Tile label + mini accumulator dot matrix
        ctx.textAlign = 'center';
        ctx.font = '700 8.5px "IBM Plex Mono", monospace';
        ctx.fillStyle =
          energy > 0.45
            ? '#ffffff'
            : isBypass
              ? 'rgba(100, 116, 139, 0.42)'
              : 'rgba(148, 163, 184, 0.65)';
        ctx.fillText(`T${r}${c}`, tx + tile / 2, ty + 16);

        ctx.font = '500 8px "IBM Plex Mono", monospace';
        ctx.fillStyle =
          energy > 0.45
            ? 'rgba(255, 255, 255, 0.88)'
            : 'rgba(148, 163, 184, 0.42)';
        ctx.fillText(isBypass ? 'OFF' : snap.precision === 'BF16' ? 'BF16' : 'INT8', tx + tile / 2, ty + 30);

        // Mini MAC bar
        const barW = tile - 14;
        ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.fillRect(tx + 7, ty + 36, barW, 4);
        if (energy > 0.05) {
          ctx.fillStyle = energy > 0.7 ? '#ffffff' : accent;
          ctx.fillRect(tx + 7, ty + 36, barW * energy, 4);
        }
      }
    }

    // Glowing plasma / lightning cascade arcs across firing MAC tiles
    if (pattern === 'sweep' || pattern === 'diagonal' || pattern === 'drain') {
      const seed = this.reducedMotion ? 1 : Math.floor(this.globalTime / 65);
      for (let r = 0; r < gridSize; r++) {
        for (let c = 0; c < gridSize; c++) {
          const e = litStates[r][c];
          if (e < 0.48) continue;
          const p1 = tileCenters[r][c];
          if (c < gridSize - 1 && litStates[r][c + 1] > 0.42) {
            const p2 = tileCenters[r][c + 1];
            drawElectricArc(ctx, p1.x, p1.y, p2.x, p2.y, accent, Math.min(1, e), seed + r * 7 + c, !this.reducedMotion);
          }
          if (r < gridSize - 1 && litStates[r + 1][c] > 0.42) {
            const p2 = tileCenters[r + 1][c];
            drawElectricArc(ctx, p1.x, p1.y, p2.x, p2.y, col, Math.min(1, e), seed + r * 13 + c, !this.reducedMotion);
          }
        }
      }
    }

    // Bypass pill overlay when MAC array is power-gated (e.g. INT8 Quant / Gather)
    if (isBypass) {
      ctx.save();
      roundRectPath(ctx, b.x + 68, b.y + 132, b.w - 136, 32, 7);
      ctx.fillStyle = 'rgba(11, 15, 22, 0.9)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.stroke();
      ctx.font = '700 10px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('BYPASSED · 0W IDLE', b.x + b.w / 2, b.y + 152);
      ctx.restore();
    } else if (snap.macBadge) {
      ctx.save();
      roundRectPath(ctx, b.x + b.w - 102, b.y + 8, 78, 16, 4);
      ctx.fillStyle = 'rgba(11, 16, 23, 0.85)';
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.font = '700 8px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = accent;
      ctx.fillText(snap.macBadge, b.x + b.w - 63, b.y + 19);
      ctx.restore();
    }
  }

  drawVpuBlock(ctx, b, isActive, snap, progress) {
    const col = snap.vpuActive ? SIGNAL_COLORS.wb.core : SIGNAL_COLORS.data.core;
    this.drawBlockShell(ctx, 'VPU', b, isActive, col);

    const ops = ['ReLU', 'LayerNorm', 'Softmax', 'INT8 Quant'];
    const selectedOp = snap.vpuOp || 'ReLU';
    const px = b.x + 12;
    const py = b.y + 44;
    const pillW = 58;
    const gap = 5;

    for (let i = 0; i < ops.length; i++) {
      const x = px + i * (pillW + gap);
      const isMatch = ops[i] === selectedOp;
      const lit = isMatch && (isActive || snap.vpuActive);
      roundRectPath(ctx, x, py, pillW, 30, 5);
      ctx.fillStyle = lit ? 'rgba(52, 211, 153, 0.18)' : isMatch ? 'rgba(46, 230, 214, 0.08)' : 'rgba(148, 163, 184, 0.05)';
      ctx.fill();
      ctx.lineWidth = lit ? 1.4 : 1;
      ctx.strokeStyle = lit ? SIGNAL_COLORS.wb.core : isMatch ? 'rgba(46, 230, 214, 0.45)' : 'rgba(148, 163, 184, 0.14)';
      ctx.stroke();

      ctx.font = '700 8.5px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = lit ? '#d1fae5' : isMatch ? '#e2e8f0' : '#64748b';
      const shortName = ops[i] === 'LayerNorm' ? 'NORM' : ops[i] === 'INT8 Quant' ? 'QUANT' : ops[i].toUpperCase();
      ctx.fillText(shortName, x + pillW / 2, py + 13);

      // Mini animated activation bar inside active pill
      const bw = pillW - 14;
      ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.fillRect(x + 7, py + 20, bw, 4);
      if (lit) {
        const w = this.reducedMotion ? 0.8 : clamp01(0.35 + 0.65 * progress);
        ctx.fillStyle = SIGNAL_COLORS.wb.core;
        ctx.fillRect(x + 7, py + 20, bw * w, 4);
      }
    }

    if (snap.vpuLabel) {
      ctx.textAlign = 'right';
      ctx.font = '600 9px "IBM Plex Mono", monospace';
      ctx.fillStyle = snap.vpuActive ? SIGNAL_COLORS.wb.core : '#94a3b8';
      ctx.fillText(snap.vpuLabel, b.x + b.w - 28, b.y + 20);
    }
  }

  drawOutBlock(ctx, b, isActive, snap, progress) {
    const mode = snap.outMode || 'empty';
    const col = SIGNAL_COLORS.wb.core;
    this.drawBlockShell(ctx, 'OUT', b, isActive, col);

    // 4x4 output tensor grid showing visual pattern per workload
    const gx = b.x + 18;
    const gy = b.y + 56;
    const cols = 4;
    const rows = 4;
    const cell = 36;
    const gap = 4;

    // Distinct normalized heatmaps per workload output
    const maps = {
      empty: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      partial: [0.35, 0.15, 0.45, 0.2, 0.1, 0.6, 0.3, 0.25, 0.4, 0.2, 0.15, 0.5, 0.25, 0.35, 0.2, 0.4],
      'feature-map': [0.85, 0.2, 0.0, 0.72, 0.6, 0.92, 0.18, 0.0, 0.0, 0.54, 0.88, 0.36, 0.42, 0.0, 0.65, 0.96],
      attention: [0.95, 0.28, 0.14, 0.08, 0.16, 0.82, 0.42, 0.18, 0.06, 0.22, 0.78, 0.62, 0.12, 0.08, 0.34, 0.92],
      quant: [0.9, 0.9, 0.45, 0.45, 0.85, 0.85, 0.5, 0.5, 0.75, 0.75, 0.6, 0.6, 0.95, 0.95, 0.3, 0.3],
      embed: [0.76, 0.44, 0.88, 0.52, 0.91, 0.38, 0.64, 0.82, 0.58, 0.94, 0.36, 0.71, 0.84, 0.62, 0.48, 0.95],
    };
    const vals = maps[mode] || maps.empty;
    const rev = mode === 'empty' ? 0 : this.reducedMotion ? 1 : clamp01(progress * 1.4);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const v = vals[idx] * rev;
        const cx = gx + c * (cell + gap);
        const cy = gy + r * (cell + gap);

        roundRectPath(ctx, cx, cy, cell, cell, 5);
        if (v > 0.02) {
          ctx.fillStyle = mode === 'attention' ? SIGNAL_COLORS.data.core : col;
          ctx.globalAlpha = 0.12 + v * 0.58;
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.lineWidth = 1;
          ctx.strokeStyle = mode === 'attention' ? SIGNAL_COLORS.data.core : col;
          ctx.stroke();

          ctx.font = '600 8.5px "IBM Plex Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = v > 0.45 ? '#061214' : '#e2e8f0';
          const text =
            mode === 'quant'
              ? String(Math.round(vals[idx] * 127))
              : mode === 'attention'
                ? (vals[idx] * 0.5).toFixed(2)
                : String(Math.round(vals[idx] * 99));
          ctx.fillText(text, cx + cell / 2, cy + cell / 2 + 3);
        } else {
          ctx.fillStyle = 'rgba(148, 163, 184, 0.05)';
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
          ctx.stroke();
        }
      }
    }

    // Mini spark summary below grid
    const sy = gy + rows * (cell + gap) + 22;
    ctx.textAlign = 'left';
    ctx.font = '600 9px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.6)';
    ctx.fillText('TENSOR SHAPE', b.x + 18, sy);
    ctx.font = '700 11px "IBM Plex Mono", monospace';
    ctx.fillStyle = mode !== 'empty' ? col : '#64748b';
    ctx.fillText(snap.outLabel || 'PENDING', b.x + 18, sy + 18);

    ctx.font = '600 9px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.6)';
    ctx.fillText('STATE', b.x + 18, sy + 48);

    roundRectPath(ctx, b.x + 18, sy + 58, b.w - 36, 30, 6);
    ctx.fillStyle = snap.isDone ? 'rgba(52, 211, 153, 0.16)' : 'rgba(148, 163, 184, 0.06)';
    ctx.fill();
    ctx.strokeStyle = snap.isDone ? col : 'rgba(148, 163, 184, 0.18)';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = '700 10px "IBM Plex Mono", monospace';
    ctx.fillStyle = snap.isDone ? '#d1fae5' : isActive ? col : '#64748b';
    ctx.fillText(snap.isDone ? 'COMMITTED ✓' : isActive ? 'WRITING…' : 'WAITING', b.x + b.w / 2, sy + 76.5);

    // Compact footer summary
    ctx.font = '500 9px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.5)';
    ctx.fillText(snap.isDone ? snap.result || 'LAYER COMPLETE' : `${snap.precision || 'INT8'} · ZERO-COPY`, b.x + b.w / 2, b.y + b.h - 18);
  }
}
