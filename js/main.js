/**
 * SiliconPath Main Orchestrator
 * Coordinates CPU (Calculator + Macro Ops + Schematic & Silicon Die),
 * GPU (SIMT Parallel), NPU (Neural MAC Array), and TPU (Systolic MXU)
 * under one shared playback clock, phase strip, legend filter, and inspector.
 */

import { buildExecutionTrace, createIdleSnapshot } from './core/cpu-engine.js';
import { CPU_MACRO_WORKLOADS } from './core/cpu-macro.js';
import { HardwareAudio } from './core/audio.js';
import { PROCESSOR_BY_ID } from './processors/registry.js';
import { CpuDieVisualizer, UNIT_INFO as CPU_UNIT_INFO } from './processors/cpu-die.js';
import { CpuSiliconVisualizer } from './processors/cpu-silicon.js';
import { GpuVisualizer, GPU_WORKLOADS, GPU_UNIT_INFO } from './processors/gpu-sim.js';
import { NpuVisualizer, NPU_WORKLOADS, NPU_UNIT_INFO } from './processors/npu-sim.js';
import { TpuVisualizer, TPU_WORKLOADS, TPU_UNIT_INFO } from './processors/tpu-sim.js';
import { CalculatorPanel } from './ui/calculator.js';

const BASE_STEP_MS = 960;
const ACCEL_BASE_STEP_MS = 1150;

const state = {
  activeArch: 'cpu',
  bitWidth: 8,
  speed: 1,
  isPlaying: true,
  signalFilter: null,
  timerId: null,
  viewMode: 'schematic', // 'schematic' | 'silicon'
  showSiliconLabels: true,
};

// Per-architecture session state so switching tabs preserves context cleanly
const sessions = {
  cpu: {
    mode: 'calc', // 'calc' | 'macro'
    lastExpression: null,
    activeMacroId: null,
    compiled: null,
    steps: [],
    stepIndex: -1,
    lastSnapshot: null,
  },
  gpu: {
    activeWorkloadId: GPU_WORKLOADS[0]?.id ?? null,
    steps: [],
    stepIndex: -1,
    lastSnapshot: null,
    initialized: false,
  },
  npu: {
    activeWorkloadId: NPU_WORKLOADS[0]?.id ?? null,
    steps: [],
    stepIndex: -1,
    lastSnapshot: null,
    initialized: false,
  },
  tpu: {
    activeWorkloadId: TPU_WORKLOADS[0]?.id ?? null,
    steps: [],
    stepIndex: -1,
    lastSnapshot: null,
    initialized: false,
  },
};

const audio = new HardwareAudio();

// DOM references
const cpuCanvas = document.getElementById('cpu-canvas');
const siliconCanvas = document.getElementById('silicon-canvas');
const gpuCanvas = document.getElementById('gpu-canvas');
const npuCanvas = document.getElementById('npu-canvas');
const tpuCanvas = document.getElementById('tpu-canvas');

const leftCpu = document.getElementById('left-cpu');
const leftAccel = document.getElementById('left-accel');
const cpuMacroList = document.getElementById('cpu-macro-list');
const accelHeading = document.getElementById('accel-heading');
const accelSpecBadge = document.getElementById('accel-spec-badge');
const workloadList = document.getElementById('workload-list');
const workloadSummary = document.getElementById('workload-summary');
const workloadMetrics = document.getElementById('workload-metrics');
const traceStepCount = document.getElementById('trace-step-count');
const traceList = document.getElementById('trace-list');

const viewOpts = [...document.querySelectorAll('.view-switch .view-opt')];
const btnLabels = document.getElementById('btn-labels');
const btnPlay = document.getElementById('btn-play');
const btnStep = document.getElementById('btn-step');
const btnReset = document.getElementById('btn-reset');
const btnAudio = document.getElementById('btn-audio');
const speedSlider = document.getElementById('speed-slider');
const speedReadout = document.getElementById('speed-readout');
const programList = document.getElementById('program-list');
const cycleCounter = document.getElementById('cycle-counter');
const narrationText = document.getElementById('narration-text');
const phaseNodes = [...document.querySelectorAll('#phase-track .phase-node')];
const legendBtns = [...document.querySelectorAll('.signal-legend .legend-item')];
const widthBtns = [...document.querySelectorAll('.width-switch .width-opt')];

const unitPopover = document.getElementById('unit-popover');
const unitName = document.getElementById('unit-name');
const unitRole = document.getElementById('unit-role');
const unitDesc = document.getElementById('unit-desc');
const unitClose = document.getElementById('unit-close');

const archTabs = [...document.querySelectorAll('.arch-tab')];
const archPanels = {
  cpu: document.getElementById('panel-cpu'),
  gpu: document.getElementById('panel-gpu'),
  npu: document.getElementById('panel-npu'),
  tpu: document.getElementById('panel-tpu'),
};

const stageChips = {
  gpu: document.getElementById('gpu-stage-chip'),
  npu: document.getElementById('npu-stage-chip'),
  tpu: document.getElementById('tpu-stage-chip'),
};

// Visualizers
const cpuDieVisualizer = new CpuDieVisualizer(cpuCanvas, {
  onSelectUnit: (unitId) => {
    cpuSiliconVisualizer.setSelectedUnit(unitId);
    showUnitPopover('cpu', unitId);
  },
});

const cpuSiliconVisualizer = new CpuSiliconVisualizer(siliconCanvas, {
  onSelectUnit: (unitId) => {
    cpuDieVisualizer.setSelectedUnit(unitId);
    showUnitPopover('cpu', unitId);
  },
});

const gpuVisualizer = new GpuVisualizer(gpuCanvas, {
  onSelectUnit: (unitId) => showUnitPopover('gpu', unitId),
});

const npuVisualizer = new NpuVisualizer(npuCanvas, {
  onSelectUnit: (unitId) => showUnitPopover('npu', unitId),
});

const tpuVisualizer = new TpuVisualizer(tpuCanvas, {
  onSelectUnit: (unitId) => showUnitPopover('tpu', unitId),
});

const ACCEL_CONFIG = {
  gpu: {
    heading: 'GPU Workloads',
    workloads: GPU_WORKLOADS,
    unitInfo: GPU_UNIT_INFO,
    visualizer: gpuVisualizer,
  },
  npu: {
    heading: 'NPU Workloads',
    workloads: NPU_WORKLOADS,
    unitInfo: NPU_UNIT_INFO,
    visualizer: npuVisualizer,
  },
  tpu: {
    heading: 'TPU Workloads',
    workloads: TPU_WORKLOADS,
    unitInfo: TPU_UNIT_INFO,
    visualizer: tpuVisualizer,
  },
};

// Calculator (CPU mode)
const calculator = new CalculatorPanel(document.getElementById('calculator-mount'), {
  bitWidthGetter: () => state.bitWidth,
  onExecute: (expr) => startCpuCalculation(expr),
  onClear: () => resetCpuToIdle(),
});

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function getUnitInfoMap(archId) {
  if (archId === 'cpu') return CPU_UNIT_INFO;
  return ACCEL_CONFIG[archId]?.unitInfo ?? {};
}

function clearAllSelectedUnits() {
  cpuDieVisualizer.setSelectedUnit(null);
  cpuSiliconVisualizer.setSelectedUnit(null);
  gpuVisualizer.setSelectedUnit(null);
  npuVisualizer.setSelectedUnit(null);
  tpuVisualizer.setSelectedUnit(null);
}

function showUnitPopover(archId, unitId) {
  const infoMap = getUnitInfoMap(archId);
  const info = unitId ? infoMap?.[unitId] : null;
  if (!info) {
    unitPopover.hidden = true;
    return;
  }
  unitName.textContent = info.name ?? unitId;
  unitRole.textContent = info.role ?? '';
  unitDesc.textContent = info.desc ?? '';
  unitPopover.hidden = false;
}

unitClose.addEventListener('click', () => {
  clearAllSelectedUnits();
  unitPopover.hidden = true;
});

function getStepDurationMs(archId = state.activeArch) {
  const base = archId === 'cpu' ? BASE_STEP_MS : ACCEL_BASE_STEP_MS;
  return Math.max(170, Math.round(base / state.speed));
}

function clearTimer() {
  if (state.timerId !== null) {
    window.clearTimeout(state.timerId);
    state.timerId = null;
  }
}

function syncPlayButton() {
  btnPlay.classList.toggle('is-paused', !state.isPlaying);
  const label = btnPlay.querySelector('[data-label]');
  if (label) label.textContent = state.isPlaying ? 'Pause' : 'Play';
}

function syncSlider() {
  const val = parseFloat(speedSlider.value);
  state.speed = val;
  speedSlider.style.setProperty('--control-value', String(val));
  speedSlider.setAttribute('aria-valuetext', `${val}x clock speed`);
  speedReadout.textContent = `${val.toFixed(val % 1 === 0 ? 1 : 2)}×`;
}

function getActiveWorkload(archId) {
  const cfg = ACCEL_CONFIG[archId];
  const session = sessions[archId];
  if (!cfg || !session) return null;
  return cfg.workloads.find((w) => w.id === session.activeWorkloadId) ?? cfg.workloads[0] ?? null;
}

// =====================================================================
// Rendering Helpers
// =====================================================================

function renderCpuMacroPills() {
  const activeId = sessions.cpu.mode === 'macro' ? sessions.cpu.activeMacroId : null;
  cpuMacroList.innerHTML = CPU_MACRO_WORKLOADS.map((w) => {
    const isActive = w.id === activeId;
    const tag = w.tag ? `<span class="macro-pill-tag">${escapeHtml(w.tag)}</span>` : '';
    return `
      <button type="button" class="macro-pill${isActive ? ' is-active' : ''}" data-macro-id="${escapeHtml(w.id)}" title="${escapeHtml(w.summary || w.label)}" aria-pressed="${isActive}">
        <span>${escapeHtml(w.label)}</span>
        ${tag}
      </button>
    `;
  }).join('');

  cpuMacroList.querySelectorAll('.macro-pill').forEach((btn) => {
    btn.addEventListener('click', () => startCpuMacro(btn.dataset.macroId));
  });
}

function renderProgramList(activeInstrIdx = -1) {
  const compiled = sessions.cpu.compiled;
  if (!compiled?.instructions?.length) {
    programList.innerHTML = `<li class="program-empty">Run any calculation or macro op to inspect instructions.</li>`;
    return;
  }

  programList.innerHTML = compiled.instructions
    .map((instr, idx) => {
      const cls =
        idx === activeInstrIdx
          ? 'program-row is-active'
          : idx < activeInstrIdx
            ? 'program-row is-done'
            : 'program-row';
      const addrHex = '0x' + (instr.addr ?? idx).toString(16).toUpperCase().padStart(2, '0');
      const hexStr = instr.encoded?.hex ?? '';
      return `
        <li class="${cls}">
          <span class="prog-addr">${addrHex}</span>
          <span class="prog-asm">${escapeHtml(instr.asm)}</span>
          <span class="prog-hex">${escapeHtml(hexStr)}</span>
        </li>
      `;
    })
    .join('');

  const activeRow = programList.querySelector('.program-row.is-active');
  if (activeRow) {
    activeRow.scrollIntoView({ block: 'nearest' });
  }
}

function syncStageChip(archId, workload) {
  const chip = stageChips[archId];
  if (!chip || !workload) return;
  const titleEl = chip.querySelector('[data-chip-title]');
  const opEl = chip.querySelector('[data-chip-op]');
  if (titleEl) titleEl.textContent = workload.label;
  if (opEl) opEl.textContent = workload.opcode ?? '';
}

function renderAccelPanel(archId) {
  const cfg = ACCEL_CONFIG[archId];
  const session = sessions[archId];
  const registryEntry = PROCESSOR_BY_ID[archId];
  if (!cfg || !session) return;

  const workload = getActiveWorkload(archId);
  accelHeading.textContent = cfg.heading;
  accelSpecBadge.textContent = registryEntry?.shortSpec ?? archId.toUpperCase();

  workloadList.innerHTML = cfg.workloads
    .map((w) => {
      const active = workload && w.id === workload.id;
      return `
        <button type="button" class="workload-card${active ? ' is-active' : ''}" data-workload-id="${escapeHtml(w.id)}" aria-pressed="${Boolean(active)}">
          <div class="workload-card-top">
            <span class="workload-card-title">${escapeHtml(w.label)}</span>
            ${w.opcode ? `<span class="workload-card-op">${escapeHtml(w.opcode)}</span>` : ''}
          </div>
        </button>
      `;
    })
    .join('');

  workloadList.querySelectorAll('.workload-card').forEach((btn) => {
    btn.addEventListener('click', () => startAccelWorkload(archId, btn.dataset.workloadId));
  });

  if (workload) {
    workloadSummary.textContent = workload.summary ?? '';
    const metrics = Array.isArray(workload.metrics) ? workload.metrics : [];
    workloadMetrics.innerHTML = metrics
      .map(
        (m) => `
          <div class="metric-chip">
            <dt>${escapeHtml(m.label)}</dt>
            <dd>${escapeHtml(m.value)}</dd>
          </div>
        `
      )
      .join('');
    syncStageChip(archId, workload);
  } else {
    workloadSummary.textContent = '';
    workloadMetrics.innerHTML = '';
  }

  renderAccelTrace(archId);
}

function renderAccelTrace(archId) {
  const session = sessions[archId];
  const steps = session?.steps ?? [];
  const activeIdx = session?.stepIndex ?? -1;

  traceStepCount.textContent = `${steps.length} step${steps.length === 1 ? '' : 's'}`;
  traceList.innerHTML = steps
    .map((step, idx) => {
      const phase = String(step.phase || 'EXECUTE').toUpperCase();
      const cls =
        idx === activeIdx
          ? 'trace-row is-active'
          : idx < activeIdx
            ? 'trace-row is-done'
            : 'trace-row';
      return `
        <li>
          <button type="button" class="${cls}" data-step-index="${idx}">
            <span class="trace-idx">${idx + 1}</span>
            <span class="trace-phase" data-phase="${escapeHtml(phase)}">${escapeHtml(phase)}</span>
            <span class="trace-text">${escapeHtml(step.narration ?? '')}</span>
          </button>
        </li>
      `;
    })
    .join('');

  traceList.querySelectorAll('.trace-row').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.stepIndex);
      if (Number.isNaN(idx)) return;
      state.isPlaying = false;
      syncPlayButton();
      clearTimer();
      jumpToAccelStep(archId, idx);
    });
  });

  const activeRow = traceList.querySelector('.trace-row.is-active');
  if (activeRow) {
    activeRow.scrollIntoView({ block: 'nearest' });
  }
}

function updateSharedFooter(snapshot) {
  if (!snapshot) return;
  const activePhase = String(snapshot.phase || '').toUpperCase();
  const isError = Boolean(snapshot.isError);

  for (const node of phaseNodes) {
    const match = node.dataset.phase === activePhase;
    node.classList.toggle('is-active', match);
    node.classList.toggle('is-error', Boolean(isError && match));
  }

  const total = snapshot.totalSteps || 0;
  const cycle = snapshot.cycle ?? 0;
  cycleCounter.textContent = total ? `Cycle ${cycle} / ${total}` : 'Cycle 0 / 0';
  narrationText.textContent = snapshot.narration ?? '';
}

// =====================================================================
// Snapshot & Playback Engine
// =====================================================================

function applyCpuSnapshot(snapshot) {
  sessions.cpu.lastSnapshot = snapshot;
  const dur = getStepDurationMs('cpu');
  cpuDieVisualizer.setSnapshot(snapshot, dur);
  cpuSiliconVisualizer.setSnapshot(snapshot, dur);

  if (state.activeArch === 'cpu') {
    updateSharedFooter(snapshot);
  }

  if (sessions.cpu.compiled) {
    renderProgramList(snapshot.instrIndex ?? -1);
  }

  if (sessions.cpu.mode === 'calc' && snapshot.isDone) {
    calculator.commitResult(snapshot.result, snapshot.isError);
  }
}

function applyAccelSnapshot(archId, snapshot) {
  const cfg = ACCEL_CONFIG[archId];
  const session = sessions[archId];
  if (!cfg || !session || !snapshot) return;

  session.lastSnapshot = snapshot;
  const dur = getStepDurationMs(archId);
  const normalized = {
    ...snapshot,
    phase: String(snapshot.phase || 'EXECUTE').toUpperCase(),
    cycle: snapshot.cycle ?? session.stepIndex + 1,
    totalSteps: snapshot.totalSteps ?? session.steps.length,
  };
  cfg.visualizer.setSnapshot(normalized, dur);

  if (state.activeArch === archId) {
    updateSharedFooter(normalized);
    // Update active state classes in-place for smooth highlighting
    const rows = traceList.querySelectorAll('.trace-row');
    if (rows.length === session.steps.length) {
      rows.forEach((row, idx) => {
        row.classList.toggle('is-active', idx === session.stepIndex);
        row.classList.toggle('is-done', idx < session.stepIndex);
      });
      const activeRow = traceList.querySelector('.trace-row.is-active');
      if (activeRow) activeRow.scrollIntoView({ block: 'nearest' });
    } else {
      renderAccelTrace(archId);
    }
  }
}

function jumpToAccelStep(archId, idx) {
  const session = sessions[archId];
  if (!session || !session.steps.length) return;
  const clamped = Math.max(0, Math.min(idx, session.steps.length - 1));
  session.stepIndex = clamped;
  const snap = session.steps[clamped];
  applyAccelSnapshot(archId, snap);
  audio.playStep(
    String(snap.phase || 'EXECUTE').toUpperCase(),
    Boolean(snap.isError),
    clamped === session.steps.length - 1
  );
}

function scheduleNextStep() {
  clearTimer();
  if (!state.isPlaying) return;
  const session = sessions[state.activeArch];
  if (!session?.steps?.length || session.stepIndex >= session.steps.length - 1) return;

  state.timerId = window.setTimeout(() => {
    advanceOneStep();
    const cur = sessions[state.activeArch];
    if (state.isPlaying && cur.stepIndex < cur.steps.length - 1) {
      scheduleNextStep();
    }
  }, getStepDurationMs(state.activeArch));
}

function advanceOneStep() {
  const archId = state.activeArch;
  const session = sessions[archId];
  if (!session?.steps?.length) return;
  if (session.stepIndex >= session.steps.length - 1) return;

  session.stepIndex += 1;
  const snap = session.steps[session.stepIndex];

  if (archId === 'cpu') {
    applyCpuSnapshot(snap);
    audio.playStep(String(snap.phase || 'EXECUTE').toUpperCase(), Boolean(snap.isError), Boolean(snap.isDone));
  } else {
    applyAccelSnapshot(archId, snap);
    audio.playStep(
      String(snap.phase || 'EXECUTE').toUpperCase(),
      Boolean(snap.isError),
      session.stepIndex === session.steps.length - 1
    );
  }
}

function startCpuCalculation(expr) {
  clearTimer();
  const session = sessions.cpu;
  session.mode = 'calc';
  session.activeMacroId = null;
  session.lastExpression = { ...expr };
  renderCpuMacroPills();

  const trace = buildExecutionTrace({
    a: expr.a,
    op: expr.op,
    b: expr.b,
    bitWidth: state.bitWidth,
  });

  session.compiled = trace.compiled;
  session.steps = trace.steps;
  session.stepIndex = -1;
  state.isPlaying = true;
  syncPlayButton();
  calculator.setRunning();

  advanceOneStep();
  scheduleNextStep();
}

function startCpuMacro(macroId) {
  const macro = CPU_MACRO_WORKLOADS.find((w) => w.id === macroId);
  if (!macro) return;
  clearTimer();

  const session = sessions.cpu;
  session.mode = 'macro';
  session.activeMacroId = macro.id;
  renderCpuMacroPills();

  const trace = macro.buildTrace(state.bitWidth);
  session.compiled = trace.compiled;
  session.steps = trace.steps;
  session.stepIndex = -1;
  state.isPlaying = true;
  syncPlayButton();

  advanceOneStep();
  scheduleNextStep();
}

function resetCpuToIdle() {
  clearTimer();
  const session = sessions.cpu;
  session.mode = 'calc';
  session.activeMacroId = null;
  session.compiled = null;
  session.steps = [];
  session.stepIndex = -1;
  renderCpuMacroPills();
  renderProgramList(-1);
  applyCpuSnapshot(createIdleSnapshot(state.bitWidth));
}

function startAccelWorkload(archId, workloadId) {
  const cfg = ACCEL_CONFIG[archId];
  const session = sessions[archId];
  if (!cfg || !session) return;

  const workload = cfg.workloads.find((w) => w.id === workloadId) ?? cfg.workloads[0];
  if (!workload) return;

  if (state.activeArch === archId) {
    clearTimer();
  }

  session.activeWorkloadId = workload.id;
  session.steps = Array.isArray(workload.steps) ? workload.steps : [];
  session.stepIndex = -1;
  session.initialized = true;

  if (state.activeArch === archId) {
    renderAccelPanel(archId);
    state.isPlaying = true;
    syncPlayButton();
    advanceOneStep();
    scheduleNextStep();
  }
}

// =====================================================================
// Controls & Event Wiring
// =====================================================================

function replayActive() {
  const archId = state.activeArch;
  if (archId === 'cpu') {
    if (sessions.cpu.mode === 'macro' && sessions.cpu.activeMacroId) {
      startCpuMacro(sessions.cpu.activeMacroId);
    } else if (sessions.cpu.lastExpression) {
      startCpuCalculation(sessions.cpu.lastExpression);
    } else {
      calculator.runPreset(12, '+', 7);
    }
  } else {
    startAccelWorkload(archId, sessions[archId].activeWorkloadId);
  }
}

btnPlay.addEventListener('click', () => {
  const session = sessions[state.activeArch];
  if (!session.steps.length || session.stepIndex >= session.steps.length - 1) {
    replayActive();
    return;
  }
  state.isPlaying = !state.isPlaying;
  syncPlayButton();
  if (state.isPlaying) {
    scheduleNextStep();
  } else {
    clearTimer();
  }
});

btnStep.addEventListener('click', () => {
  const session = sessions[state.activeArch];
  if (!session.steps.length) {
    replayActive();
    state.isPlaying = false;
    syncPlayButton();
    clearTimer();
    return;
  }
  state.isPlaying = false;
  syncPlayButton();
  clearTimer();
  advanceOneStep();
});

btnReset.addEventListener('click', () => replayActive());

btnAudio.addEventListener('click', () => {
  const next = btnAudio.getAttribute('aria-pressed') !== 'true';
  btnAudio.setAttribute('aria-pressed', String(next));
  audio.setEnabled(next);
});

speedSlider.addEventListener('input', () => {
  syncSlider();
  const session = sessions[state.activeArch];
  if (state.isPlaying && session.stepIndex < session.steps.length - 1) {
    scheduleNextStep();
  }
});

// Signal filter legend buttons (shared across all 4 visualizers)
legendBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const sig = btn.dataset.signal;
    const active = btn.getAttribute('aria-pressed') === 'true';
    legendBtns.forEach((b) => b.setAttribute('aria-pressed', 'false'));
    const nextFilter = active ? null : sig;
    state.signalFilter = nextFilter;
    if (nextFilter) btn.setAttribute('aria-pressed', 'true');

    cpuDieVisualizer.setSignalFilter(nextFilter);
    cpuSiliconVisualizer.setSignalFilter(nextFilter);
    gpuVisualizer.setSignalFilter(nextFilter);
    npuVisualizer.setSignalFilter(nextFilter);
    tpuVisualizer.setSignalFilter(nextFilter);
  });
});

// Schematic / Silicon Die view switcher (CPU only)
function setViewMode(mode) {
  state.viewMode = mode;
  viewOpts.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.view === mode)));
  const isSilicon = mode === 'silicon';
  cpuCanvas.hidden = isSilicon;
  siliconCanvas.hidden = !isSilicon;
  btnLabels.hidden = !isSilicon;
  cpuSiliconVisualizer.setActive(isSilicon);
  if (isSilicon) {
    cpuSiliconVisualizer.resize();
  } else {
    cpuDieVisualizer.resize();
  }
}

viewOpts.forEach((btn) => {
  btn.addEventListener('click', () => setViewMode(btn.dataset.view));
});

btnLabels.addEventListener('click', () => {
  state.showSiliconLabels = !state.showSiliconLabels;
  btnLabels.setAttribute('aria-pressed', String(state.showSiliconLabels));
  cpuSiliconVisualizer.setShowLabels(state.showSiliconLabels);
});

// Bit-width switch (CPU 8-bit / 16-bit)
widthBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const w = Number(btn.dataset.width);
    state.bitWidth = w;
    widthBtns.forEach((b) => b.setAttribute('aria-checked', String(b === btn)));
    calculator.updateDisplay();
    if (sessions.cpu.mode === 'macro' && sessions.cpu.activeMacroId) {
      startCpuMacro(sessions.cpu.activeMacroId);
    } else if (sessions.cpu.lastExpression) {
      startCpuCalculation(sessions.cpu.lastExpression);
    } else {
      applyCpuSnapshot(createIdleSnapshot(w));
    }
  });
});

// Accessible Architecture Tabs (CPU / GPU / NPU / TPU)
function selectArch(archId) {
  if (!archPanels[archId]) return;
  clearTimer();
  clearAllSelectedUnits();
  unitPopover.hidden = true;

  state.activeArch = archId;
  archTabs.forEach((tab) => {
    const selected = tab.dataset.arch === archId;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
  });

  for (const [id, panel] of Object.entries(archPanels)) {
    panel.hidden = id !== archId;
  }

  const isCpu = archId === 'cpu';
  leftCpu.hidden = !isCpu;
  leftAccel.hidden = isCpu;

  if (isCpu) {
    cpuDieVisualizer.resize();
    if (state.viewMode === 'silicon') cpuSiliconVisualizer.resize();
    if (sessions.cpu.lastSnapshot) {
      updateSharedFooter(sessions.cpu.lastSnapshot);
    }
    window.requestAnimationFrame(() => {
      cpuDieVisualizer.resize();
      if (state.viewMode === 'silicon') cpuSiliconVisualizer.resize();
    });
    if (state.isPlaying && sessions.cpu.stepIndex < sessions.cpu.steps.length - 1) {
      scheduleNextStep();
    }
    return;
  }

  // Accelerator tab (GPU / NPU / TPU)
  const cfg = ACCEL_CONFIG[archId];
  const session = sessions[archId];
  cfg.visualizer.resize();

  if (!session.initialized) {
    startAccelWorkload(archId, session.activeWorkloadId);
    window.requestAnimationFrame(() => cfg.visualizer.resize());
  } else {
    renderAccelPanel(archId);
    if (session.lastSnapshot) {
      applyAccelSnapshot(archId, session.lastSnapshot);
    }
    window.requestAnimationFrame(() => {
      cfg.visualizer.resize();
      if (session.lastSnapshot) {
        cfg.visualizer.setSnapshot(
          {
            ...session.lastSnapshot,
            phase: String(session.lastSnapshot.phase || 'EXECUTE').toUpperCase(),
            cycle: session.lastSnapshot.cycle ?? session.stepIndex + 1,
            totalSteps: session.lastSnapshot.totalSteps ?? session.steps.length,
          },
          getStepDurationMs(archId)
        );
      }
    });
    if (state.isPlaying && session.stepIndex < session.steps.length - 1) {
      scheduleNextStep();
    }
  }
}

archTabs.forEach((tab, idx) => {
  tab.tabIndex = idx === 0 ? 0 : -1;
  tab.addEventListener('click', () => selectArch(tab.dataset.arch));
  tab.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const dir = e.key === 'ArrowRight' ? 1 : -1;
      const next = archTabs[(idx + dir + archTabs.length) % archTabs.length];
      next.focus();
      selectArch(next.dataset.arch);
    }
  });
});

// Initial boot
syncSlider();
syncPlayButton();
renderCpuMacroPills();
applyCpuSnapshot(createIdleSnapshot(state.bitWidth));

// Immediately kick off a friendly welcome calculation on the CPU schematic
window.setTimeout(() => {
  if (state.activeArch === 'cpu' && sessions.cpu.stepIndex === -1 && sessions.cpu.mode === 'calc') {
    calculator.runPreset(12, '+', 7);
  }
}, 350);
