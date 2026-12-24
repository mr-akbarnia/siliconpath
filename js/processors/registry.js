/**
 * Extensible Processor Architecture Registry.
 * Registers CPU, GPU, NPU, and TPU visualizers under the shared SiliconPath
 * stage contract (playback controls, phase strip, signal legend, inspector).
 */

export const PROCESSOR_REGISTRY = [
  {
    id: 'cpu',
    label: 'CPU',
    fullName: 'Scalar CPU (SP-8/16)',
    shortSpec: '1 Core · Scalar',
    status: 'active',
    tagline: 'Sequential Fetch-Decode-Execute pipeline with scalar ALU, register file, and macro workloads.',
    phase: 'Phase 1',
  },
  {
    id: 'gpu',
    label: 'GPU',
    fullName: 'Parallel SIMD GPU',
    shortSpec: '4 SIMD · 32 Lanes',
    status: 'active',
    tagline: 'Warp-scheduled SIMT execution firing 32 parallel ALU lanes across shaders, vectors, and tiles.',
    phase: 'Phase 2',
  },
  {
    id: 'npu',
    label: 'NPU',
    fullName: 'Neural Matrix NPU',
    shortSpec: '4×4 MAC · INT8/BF16',
    status: 'active',
    tagline: 'DMA-fed scratchpads driving quantized MAC tile bursts and fused vector post-processing.',
    phase: 'Phase 3',
  },
  {
    id: 'tpu',
    label: 'TPU',
    fullName: 'Systolic Array TPU',
    shortSpec: '8×8 MXU · BF16',
    status: 'active',
    tagline: 'Weight-stationary systolic array sweeping diagonal activation waves into accumulator banks.',
    phase: 'Phase 4',
  },
];

export const PROCESSOR_BY_ID = Object.fromEntries(
  PROCESSOR_REGISTRY.map((entry) => [entry.id, entry])
);
