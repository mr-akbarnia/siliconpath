# SiliconPath

An interactive browser-based processor simulator and visualizer showing how computers execute instructions across **CPU**, **GPU**, **NPU**, and **TPU** architectures.

## Features

- **CPU** (Schematic & Actual Silicon Die lightning views)
  - Tactile calculator with live **decimal / binary / hex** readouts, keyboard shortcuts, quick presets (`12 + 7`, `9 × 6`, `42 ÷ 6`, `25 − 18`, `255 + 1`, `8 ÷ 0`), and `8-bit` / `16-bit` ALU toggle.
  - Cycle-accurate Fetch → Decode → Execute → Memory → Writeback engine with compiled **Program memory** and `Z`, `C`, `N`, `V` status flags.
  - Toggle seamlessly between **Schematic** view and **Silicon Die** view (branching electric lightning pathways across an overhead macro silicon die shot).
  - Big-picture **Macro ops**: *Fib Loop (Branch)*, *Array Sort Swap*, *Hash Mix (XOR/ROT)*, and *DMA Block Copy*.
- **GPU** (Parallel SIMT)
  - Big-picture workloads showing **Warp Scheduler**, live 32-bit `EXEC MASK`, 4×8 parallel ALU lanes with divergent branch masking, Shared L1 SRAM, Texture/Register File, HBM VRAM channels, and live Framebuffer raster tile preview.
  - Workloads: *Pixel Shader (64px)*, *Vector FMA*, *3×3 Blur Kernel*, *Ray Branch (Masking)*.
- **NPU** (Neural Processing Unit)
  - Big-picture workloads across **Graph Scheduler**, 4-channel **DMA Engine**, **Weight & Activation SRAM**, **4×4 INT8/BF16 MAC Array**, **Vector Post-Process Unit** (`ReLU`, `LayerNorm`, `Softmax`, `INT8 Quant`), and **Output Tensor Buffer**.
  - Workloads: *Conv2D Layer*, *Attention Score*, *ReLU + INT8 Quant*, *Embedding Gather*.
- **TPU** (MXU Systolic Array)
  - **Weight-stationary 8×8 MXU** showing amber latched weights, cyan diagonal activation wavefronts (`row + col = diag`), skewed **Unified Buffer** feeds, **Diagonal Wavefront Timing** histogram, **FP32 Accumulators**, and **Vector Activation Unit**.
  - Workloads: *MatMul 128×128 (BF16)*, *Transformer Q·Kᵀ*, *Feed-Forward MLP*, *Batch Softmax*.
- **Shared Controls**
  - `Play / Pause`, single-cycle `Step`, `Replay`, variable `Speed` slider (`0.25×`–`4.0×`), optional muted clock-tick audio, clickable signal bus legend filters (`Address`, `Data`, `Control`, `Result`, `Clock`), and click-to-inspect unit popovers.

## Run Locally

No build step required (pure HTML, CSS, and ES Modules):

```bash
python3 -m http.server 4173 --bind 127.0.0.1
```

Then open `http://127.0.0.1:4173/` in your browser.
