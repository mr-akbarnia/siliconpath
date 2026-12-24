/**
 * High-level CPU Macro-Instruction Workloads.
 * Emits concise (7–8 step) trace timelines matching the exact snapshot & trace
 * contract of js/core/cpu-engine.js so both CpuDieVisualizer (Schematic) and
 * CpuSiliconVisualizer (Silicon Die lightning) render complex workloads without
 * simulating tedious individual loop iterations.
 */

import { toBin, toHex } from './isa.js';

/**
 * Helper to create a compiled instruction record with encoded metadata.
 */
function makeInstr(addr, op, asm, word, opcodeBits) {
  return {
    addr,
    op,
    asm,
    encoded: {
      hex: toHex(word, 4),
      word,
      opcodeBits,
    },
  };
}

/**
 * Helper to initialize a 16-cell L1 memory image (0x00..0x0F).
 */
function createBaseMemory(instructions, dataSlots = {}) {
  return Array.from({ length: 16 }, (_, addr) => {
    const instr = instructions.find((i) => i.addr === addr);
    if (instr) {
      return {
        addr,
        kind: 'code',
        label: instr.op.slice(0, 6),
        value: instr.encoded.word,
        hex: instr.encoded.hex,
        asm: instr.asm,
      };
    }
    if (dataSlots[addr]) {
      return { addr, ...dataSlots[addr] };
    }
    if (addr === 0x0E) {
      return { addr, kind: 'out', label: 'OUT', value: 0, hex: '0x0000', asm: 'Output Port' };
    }
    if (addr === 0x0F) {
      return { addr, kind: 'io', label: 'FLAG', value: 0, hex: '0x0000', asm: 'Status Reg' };
    }
    return { addr, kind: 'empty', label: '--', value: 0, hex: '0x0000', asm: 'Free' };
  });
}

/**
 * Shared trace recorder that guarantees exact snapshot compatibility with
 * cpu-engine.js (`cycle, stepIndex, totalSteps, phase, instrIndex, pc, ir,
 * irAsm, mar, mdr, regs, flags, alu, activeBlocks, activeTraces, pulses,
 * memory, activeMemAddr, narration, result, isError, isDone, bitWidth,
 * hasFractions, busActivity, heatMap`).
 */
function createTraceBuilder(memoryInit, bitWidth = 8) {
  const steps = [];
  const memory = memoryInit.map((c) => ({ ...c }));
  const heatMap = {};
  let cycle = 0;

  function bumpHeat(blocks, amount) {
    for (const id of blocks) {
      heatMap[id] = Math.min(1, (heatMap[id] || 0) + amount);
    }
  }

  function push({
    phase,
    instrIndex,
    pc,
    ir,
    irAsm,
    mar,
    mdr,
    regs,
    flags,
    alu,
    activeBlocks,
    pulses,
    activeMemAddr = null,
    narration,
    result = null,
    isError = false,
    isDone = false,
  }) {
    cycle += 1;
    bumpHeat(activeBlocks, phase === 'EXECUTE' ? 0.34 : 0.18);
    const activeTraces = [...new Set(pulses.map((p) => p.traceId))];
    const busActivity = {
      addr: pulses.filter((p) => p.type === 'addr').length,
      data: pulses.filter((p) => p.type === 'data').length,
      ctrl: pulses.filter((p) => p.type === 'ctrl').length,
      clk: pulses.filter((p) => p.type === 'clk').length,
      wb: pulses.filter((p) => p.type === 'wb').length,
    };

    steps.push({
      cycle,
      stepIndex: steps.length,
      totalSteps: 0,
      phase,
      instrIndex,
      pc,
      ir,
      irAsm,
      mar,
      mdr,
      regs: [...regs],
      flags: { ...flags },
      alu: { ...alu },
      activeBlocks: [...activeBlocks],
      activeTraces,
      pulses: pulses.map((p) => ({ ...p })),
      memory: memory.map((c) => ({ ...c })),
      activeMemAddr,
      narration,
      result,
      isError,
      isDone,
      bitWidth,
      hasFractions: false,
      busActivity,
      heatMap: { ...heatMap },
    });
  }

  function finalize() {
    const totalSteps = steps.length;
    for (const s of steps) s.totalSteps = totalSteps;
    return steps;
  }

  return { memory, push, finalize };
}

/**
 * 1. Fibonacci Loop with Branch Compare & PC Jump-Back (F(8) = 21)
 */
function buildBranchLoopTrace(bitWidth = 8) {
  const hexDigits = bitWidth === 8 ? 2 : 4;
  const instructions = [
    makeInstr(0x00, 'LOADI', 'LOADI R0, #1',      0x1001, '0001'),
    makeInstr(0x01, 'LOADI', 'LOADI R1, #1',      0x1401, '0001'),
    makeInstr(0x02, 'ADD',   'ADD R2, R0, R1',    0x3801, '0011'),
    makeInstr(0x03, 'CMP',   'SUB R3, #8, CNT',   0x4C08, '0100'),
    makeInstr(0x04, 'BRNZ',  'BRNZ 0x02',         0xA002, '1010'),
    makeInstr(0x05, 'STORE', 'STORE [0x0E], R2',  0x9E02, '1001'),
    makeInstr(0x06, 'HALT',  'HALT',              0xF000, '1111'),
  ];

  const baseMem = createBaseMemory(instructions, {
    0x0C: { kind: 'data', label: 'N_LIM', value: 8,  hex: toHex(8, hexDigits),  asm: 'Target F(8)' },
    0x0D: { kind: 'data', label: 'FIB_K', value: 1,  hex: toHex(1, hexDigits),  asm: 'Loop Seed' },
  });

  const tb = createTraceBuilder(baseMem, bitWidth);
  const idleFlags = { Z: 0, C: 0, N: 0, V: 0 };

  // 1. FETCH loop entry & seed registers
  tb.push({
    phase: 'FETCH',
    instrIndex: 0,
    pc: 0x01,
    ir: instructions[0].encoded.hex,
    irAsm: instructions[0].asm,
    mar: 0x00,
    mdr: instructions[0].encoded.word,
    regs: [1, 1, 0, 8],
    flags: idleFlags,
    alu: { activeOp: null, a: 1, b: 1, out: 0, subText: 'Seed F(1)=1, F(2)=1' },
    activeBlocks: ['CLK', 'PC', 'MAR', 'RAM', 'MDR', 'IR', 'R0', 'R1'],
    activeMemAddr: 0x00,
    pulses: [
      { traceId: 'clk_pc', type: 'clk', label: 'CLK', bits: '↑' },
      { traceId: 'pc_to_mar', type: 'addr', label: '0x00', bits: '0000' },
      { traceId: 'mar_to_ram', type: 'addr', label: 'FETCH', bits: '0000' },
      { traceId: 'ram_to_mdr', type: 'data', label: instructions[0].encoded.hex, bits: '0001' },
      { traceId: 'mdr_to_ir', type: 'data', label: 'SEED', bits: '0001' },
      { traceId: 'ctrl_mem_rd', type: 'ctrl', label: 'MEM_RD', bits: '1' },
    ],
    narration: 'Fetch: Load Fibonacci kernel from RAM 0x00 and initialize R0 = 1, R1 = 1, target N = 8.',
  });

  // 2. DECODE loop body & arm branch control
  tb.push({
    phase: 'DECODE',
    instrIndex: 2,
    pc: 0x02,
    ir: instructions[2].encoded.hex,
    irAsm: instructions[2].asm,
    mar: 0x02,
    mdr: instructions[2].encoded.word,
    regs: [1, 1, 2, 8],
    flags: idleFlags,
    alu: { activeOp: 'adder', a: 1, b: 1, out: 2, subText: 'Loop kernel armed' },
    activeBlocks: ['IR', 'DEC', 'SEQ', 'PC'],
    pulses: [
      { traceId: 'ir_to_dec', type: 'data', label: '0011', bits: '0011' },
      { traceId: 'dec_to_seq', type: 'ctrl', label: 'LOOP', bits: 'DEC' },
      { traceId: 'ctrl_reg_rd', type: 'ctrl', label: 'RD R0/R1', bits: '1' },
      { traceId: 'ctrl_alu_op', type: 'ctrl', label: 'ALU:ADD', bits: '0011' },
    ],
    narration: 'Decode: Sequencer arms ALU adder and conditional branch logic for the Fibonacci recurrence loop.',
  });

  // 3. EXECUTE fast-forward burst F(3..5)
  tb.push({
    phase: 'EXECUTE',
    instrIndex: 2,
    pc: 0x03,
    ir: instructions[2].encoded.hex,
    irAsm: 'ADD R2, R0, R1',
    mar: 0x02,
    mdr: instructions[2].encoded.word,
    regs: [3, 5, 8, 2],
    flags: idleFlags,
    alu: { activeOp: 'adder', a: 3, b: 5, out: 8, subText: 'Burst F(3..6): 3 + 5 = 8' },
    activeBlocks: ['CLK', 'R0', 'R1', 'R2', 'ALU'],
    pulses: [
      { traceId: 'r0_to_alu_a', type: 'data', label: 'A=3', bits: toBin(3, bitWidth) },
      { traceId: 'r1_to_alu_b', type: 'data', label: 'B=5', bits: toBin(5, bitWidth) },
      { traceId: 'clk_alu', type: 'clk', label: '×4', bits: '↑' },
      { traceId: 'alu_internal_loop', type: 'data', label: 'F6=8', bits: toBin(8, bitWidth) },
      { traceId: 'alu_to_bus', type: 'wb', label: '8', bits: toBin(8, bitWidth) },
      { traceId: 'bus_to_r2', type: 'wb', label: 'R2=8', bits: toBin(8, bitWidth) },
    ],
    narration: 'Execute (Burst): Macro-step advances iterations F(3)→F(6); ALU sums 3 + 5 = 8 (remaining count = 2).',
  });

  // 4. EXECUTE branch compare (8 - 6 = 2, Z=0 -> branch taken)
  tb.push({
    phase: 'EXECUTE',
    instrIndex: 3,
    pc: 0x04,
    ir: instructions[3].encoded.hex,
    irAsm: instructions[3].asm,
    mar: 0x03,
    mdr: instructions[3].encoded.word,
    regs: [3, 5, 8, 2],
    flags: { Z: 0, C: 0, N: 0, V: 0 },
    alu: { activeOp: 'subtractor', a: 8, b: 6, out: 2, subText: 'CMP 8−6=2 (Z=0)' },
    activeBlocks: ['ALU', 'FLAGS', 'DEC', 'SEQ'],
    pulses: [
      { traceId: 'ctrl_alu_op', type: 'ctrl', label: 'CMP', bits: '0100' },
      { traceId: 'alu_internal_loop', type: 'data', label: '8−6=2', bits: toBin(2, bitWidth) },
      { traceId: 'alu_to_flags', type: 'wb', label: 'Z0 C0', bits: '0000' },
      { traceId: 'dec_to_seq', type: 'ctrl', label: 'BRNZ!', bits: '1010' },
    ],
    narration: 'Execute (Compare): Subtractor checks remaining iterations (8 − 6 = 2). Z=0 triggers BRNZ taken!',
  });

  // 5. FETCH — PC jump-back from 0x04 -> 0x02
  tb.push({
    phase: 'FETCH',
    instrIndex: 4,
    pc: 0x02,
    ir: instructions[4].encoded.hex,
    irAsm: 'BRNZ 0x02  ↺',
    mar: 0x02,
    mdr: instructions[2].encoded.word,
    regs: [8, 13, 8, 2],
    flags: { Z: 0, C: 0, N: 0, V: 0 },
    alu: { activeOp: null, a: 8, b: 13, out: 0, subText: 'PC jump: 0x04 → 0x02' },
    activeBlocks: ['CLK', 'SEQ', 'PC', 'MAR', 'RAM', 'IR'],
    activeMemAddr: 0x02,
    pulses: [
      { traceId: 'clk_ir', type: 'clk', label: 'JMP', bits: '0010' },
      { traceId: 'ir_to_bus', type: 'addr', label: '0x02', bits: '0010' },
      { traceId: 'pc_to_mar', type: 'addr', label: 'PC←02', bits: '0010' },
      { traceId: 'mar_to_ram', type: 'addr', label: 'LOOP', bits: '0010' },
      { traceId: 'ram_to_mdr', type: 'data', label: 'ADD', bits: '0011' },
      { traceId: 'mdr_to_ir', type: 'data', label: 'RELOAD', bits: '0011' },
    ],
    narration: 'Branch Jump-Back: BRNZ overrides PC from 0x04 back to 0x02, re-fetching the loop body for the final burst.',
  });

  // 6. EXECUTE final loop burst F(7..8) -> 21, Z=1 loop exit
  const fib8 = 21;
  tb.push({
    phase: 'EXECUTE',
    instrIndex: 2,
    pc: 0x05,
    ir: instructions[2].encoded.hex,
    irAsm: 'ADD R2, R0, R1',
    mar: 0x04,
    mdr: instructions[2].encoded.word,
    regs: [8, 13, fib8, 0],
    flags: { Z: 1, C: 0, N: 0, V: 0 },
    alu: { activeOp: 'adder', a: 8, b: 13, out: fib8, subText: '8 + 13 = 21 (Z=1 EXIT)' },
    activeBlocks: ['R0', 'R1', 'R2', 'ALU', 'FLAGS'],
    pulses: [
      { traceId: 'r0_to_alu_a', type: 'data', label: 'A=8', bits: toBin(8, bitWidth) },
      { traceId: 'r1_to_alu_b', type: 'data', label: 'B=13', bits: toBin(13, bitWidth) },
      { traceId: 'alu_internal_loop', type: 'data', label: 'F8=21', bits: toBin(fib8, bitWidth) },
      { traceId: 'alu_to_flags', type: 'wb', label: 'Z1 EXIT', bits: '1000' },
      { traceId: 'alu_to_bus', type: 'wb', label: '21', bits: toBin(fib8, bitWidth) },
      { traceId: 'bus_to_r2', type: 'wb', label: 'R2=21', bits: toBin(fib8, bitWidth) },
    ],
    narration: 'Execute (Final Burst): ALU computes 8 + 13 = 21 (F(8)). Loop counter hits 0 so Zero flag (Z=1) exits loop.',
  });

  // 7. MEMORY commit F(8)=21 to RAM[0x0E] and R3
  tb.memory[0x0D] = { addr: 0x0D, kind: 'data', label: 'FIB_K', value: 8, hex: toHex(8, hexDigits), asm: 'Done N=8' };
  tb.memory[0x0E] = { addr: 0x0E, kind: 'out', label: 'OUT', value: fib8, hex: toHex(fib8, hexDigits), asm: 'F(8) = 21' };
  tb.memory[0x0F] = { addr: 0x0F, kind: 'io', label: 'FLAG', value: 0x8, hex: 'Z1C0', asm: 'Loop Exit' };
  tb.push({
    phase: 'MEMORY',
    instrIndex: 5,
    pc: 0x06,
    ir: instructions[5].encoded.hex,
    irAsm: instructions[5].asm,
    mar: 0x0E,
    mdr: fib8,
    regs: [8, 13, fib8, fib8],
    flags: { Z: 1, C: 0, N: 0, V: 0 },
    alu: { activeOp: null, a: 8, b: 13, out: fib8, subText: 'Commit F(8)=21' },
    activeBlocks: ['R2', 'R3', 'MDR', 'MAR', 'RAM'],
    activeMemAddr: 0x0E,
    pulses: [
      { traceId: 'r2_to_bus', type: 'wb', label: '21', bits: toBin(fib8, bitWidth) },
      { traceId: 'bus_to_r3', type: 'wb', label: 'R3=21', bits: toBin(fib8, bitWidth) },
      { traceId: 'bus_to_mdr', type: 'data', label: '0x15', bits: toBin(fib8, bitWidth) },
      { traceId: 'mar_to_ram', type: 'addr', label: '0x0E', bits: '1110' },
      { traceId: 'mdr_to_ram', type: 'wb', label: 'WR OUT', bits: toBin(fib8, bitWidth) },
      { traceId: 'ctrl_mem_wr', type: 'ctrl', label: 'MEM_WR', bits: '1' },
    ],
    narration: 'Memory: Branch falls through to STORE; final result F(8) = 21 (0x15) writes to R3 and RAM[0x0E].',
  });

  // 8. WRITEBACK halt
  tb.push({
    phase: 'WRITEBACK',
    instrIndex: 6,
    pc: 0x06,
    ir: instructions[6].encoded.hex,
    irAsm: 'HALT',
    mar: 0x0E,
    mdr: fib8,
    regs: [8, 13, fib8, fib8],
    flags: { Z: 1, C: 0, N: 0, V: 0 },
    alu: { activeOp: null, a: 8, b: 13, out: fib8, subText: 'F(8) = 21 DONE' },
    activeBlocks: ['SEQ', 'R3', 'OUT', 'FLAGS'],
    activeMemAddr: 0x0E,
    pulses: [
      { traceId: 'ctrl_halt', type: 'wb', label: 'DONE', bits: 'OK' },
      { traceId: 'r3_to_output', type: 'wb', label: 'F8=21', bits: toBin(fib8, bitWidth) },
    ],
    narration: 'Halt: Fibonacci loop completed in 8 macro-cycles (saving 30+ scalar ticks). Output port committed: 21.',
    result: fib8,
    isDone: true,
  });

  return {
    compiled: { instructions },
    steps: tb.finalize(),
  };
}

/**
 * 2. Array Sort Pass (Bubble Compare & Swap in L1 Memory)
 */
function buildSortPassTrace(bitWidth = 8) {
  const hexDigits = bitWidth === 8 ? 2 : 4;
  const instructions = [
    makeInstr(0x00, 'LDPAIR', 'LD R0/R1, [0x08..09]', 0x2089, '0010'),
    makeInstr(0x01, 'CMPSWP', 'CMP/SWP R0, R1',       0x4010, '0100'),
    makeInstr(0x02, 'STPAIR', 'ST [0x08..09], R0/R1', 0x9089, '1001'),
    makeInstr(0x03, 'LDPAIR', 'LD R0/R1, [0x0A..0B]', 0x20AB, '0010'),
    makeInstr(0x04, 'CMPSWP', 'CMP/SWP R0, R1',       0x4011, '0100'),
    makeInstr(0x05, 'STPAIR', 'ST [0x0A..0B], MAX',   0x90AB, '1001'),
    makeInstr(0x06, 'HALT',   'HALT',                 0xF000, '1111'),
  ];

  const baseMem = createBaseMemory(instructions, {
    0x08: { kind: 'data', label: 'A[0]', value: 42, hex: toHex(42, hexDigits), asm: 'arr[0]=42' },
    0x09: { kind: 'data', label: 'A[1]', value: 17, hex: toHex(17, hexDigits), asm: 'arr[1]=17' },
    0x0A: { kind: 'data', label: 'A[2]', value: 53, hex: toHex(53, hexDigits), asm: 'arr[2]=53' },
    0x0B: { kind: 'data', label: 'A[3]', value: 9,  hex: toHex(9, hexDigits),  asm: 'arr[3]=9' },
  });

  const tb = createTraceBuilder(baseMem, bitWidth);

  // 1. FETCH sort pass descriptor
  tb.push({
    phase: 'FETCH',
    instrIndex: 0,
    pc: 0x01,
    ir: instructions[0].encoded.hex,
    irAsm: instructions[0].asm,
    mar: 0x00,
    mdr: instructions[0].encoded.word,
    regs: [0, 0, 0, 0],
    flags: { Z: 0, C: 0, N: 0, V: 0 },
    alu: { activeOp: null, a: 0, b: 0, out: 0, subText: '[42, 17, 53, 9]' },
    activeBlocks: ['CLK', 'PC', 'MAR', 'IR', 'DEC', 'RAM'],
    activeMemAddr: 0x00,
    pulses: [
      { traceId: 'clk_pc', type: 'clk', label: 'CLK', bits: '↑' },
      { traceId: 'pc_to_mar', type: 'addr', label: '0x00', bits: '0000' },
      { traceId: 'mar_to_ram', type: 'addr', label: 'DESC', bits: '0000' },
      { traceId: 'ram_to_mdr', type: 'data', label: 'SORT', bits: '0010' },
      { traceId: 'mdr_to_ir', type: 'data', label: 'PASS1', bits: '0010' },
      { traceId: 'ir_to_dec', type: 'data', label: '0010', bits: '0010' },
    ],
    narration: 'Fetch: Load Bubble-Sort Pass 1 targeting L1 array [42, 17, 53, 9] at addresses 0x08–0x0B.',
  });

  // 2. MEMORY burst read pair A[0]=42, A[1]=17
  tb.push({
    phase: 'MEMORY',
    instrIndex: 0,
    pc: 0x01,
    ir: instructions[0].encoded.hex,
    irAsm: instructions[0].asm,
    mar: 0x08,
    mdr: (42 << 8) | 17,
    regs: [42, 17, 0, 0],
    flags: { Z: 0, C: 0, N: 0, V: 0 },
    alu: { activeOp: null, a: 42, b: 17, out: 0, subText: 'Pair 0: 42, 17' },
    activeBlocks: ['MAR', 'RAM', 'MDR', 'R0', 'R1'],
    activeMemAddr: 0x08,
    pulses: [
      { traceId: 'mar_to_ram', type: 'addr', label: '08..09', bits: '1000' },
      { traceId: 'ctrl_mem_rd', type: 'ctrl', label: 'BURST', bits: '1' },
      { traceId: 'ram_to_mdr', type: 'data', label: '42,17', bits: toBin(42, bitWidth) },
      { traceId: 'bus_to_r0', type: 'wb', label: 'R0=42', bits: toBin(42, bitWidth) },
      { traceId: 'bus_to_r1', type: 'wb', label: 'R1=17', bits: toBin(17, bitWidth) },
    ],
    narration: 'Memory Burst Read: Stream A[0]=42 and A[1]=17 from RAM[0x08..0x09] into R0 and R1.',
  });

  // 3. EXECUTE compare 42 - 17 = 25 (swap needed!)
  tb.push({
    phase: 'EXECUTE',
    instrIndex: 1,
    pc: 0x02,
    ir: instructions[1].encoded.hex,
    irAsm: instructions[1].asm,
    mar: 0x08,
    mdr: 25,
    regs: [42, 17, 25, 0],
    flags: { Z: 0, C: 0, N: 0, V: 0 },
    alu: { activeOp: 'subtractor', a: 42, b: 17, out: 25, subText: '42−17=25 → SWAP!' },
    activeBlocks: ['R0', 'R1', 'ALU', 'FLAGS', 'SEQ'],
    pulses: [
      { traceId: 'r0_to_alu_a', type: 'data', label: 'A=42', bits: toBin(42, bitWidth) },
      { traceId: 'r1_to_alu_b', type: 'data', label: 'B=17', bits: toBin(17, bitWidth) },
      { traceId: 'ctrl_alu_op', type: 'ctrl', label: 'CMP', bits: '0100' },
      { traceId: 'alu_internal_loop', type: 'data', label: '42>17', bits: toBin(25, bitWidth) },
      { traceId: 'alu_to_flags', type: 'wb', label: 'SWAP', bits: '0000' },
    ],
    narration: 'Execute (Compare): Subtractor computes 42 − 17 = +25 (N=0, Z=0). A[0] > A[1], so sequencer schedules swap!',
  });

  // 4. MEMORY swap write-back 17 -> [0x08], 42 -> [0x09]
  tb.memory[0x08] = { addr: 0x08, kind: 'data', label: 'A[0]*', value: 17, hex: toHex(17, hexDigits), asm: 'swapped=17' };
  tb.memory[0x09] = { addr: 0x09, kind: 'data', label: 'A[1]*', value: 42, hex: toHex(42, hexDigits), asm: 'swapped=42' };
  tb.push({
    phase: 'MEMORY',
    instrIndex: 2,
    pc: 0x03,
    ir: instructions[2].encoded.hex,
    irAsm: instructions[2].asm,
    mar: 0x09,
    mdr: (17 << 8) | 42,
    regs: [17, 42, 25, 1],
    flags: { Z: 0, C: 0, N: 0, V: 0 },
    alu: { activeOp: null, a: 17, b: 42, out: 0, subText: 'Swapped: [17, 42]' },
    activeBlocks: ['R0', 'R1', 'MDR', 'MAR', 'RAM'],
    activeMemAddr: 0x09,
    pulses: [
      { traceId: 'r2_to_bus', type: 'wb', label: '17↔42', bits: toBin(17, bitWidth) },
      { traceId: 'bus_to_mdr', type: 'data', label: 'SWAP', bits: toBin(42, bitWidth) },
      { traceId: 'mar_to_ram', type: 'addr', label: '08..09', bits: '1001' },
      { traceId: 'mdr_to_ram', type: 'wb', label: 'WR SWP', bits: toBin(17, bitWidth) },
      { traceId: 'ctrl_mem_wr', type: 'ctrl', label: 'MEM_WR', bits: '1' },
    ],
    narration: 'Memory Burst Write: Swapped pair commits to L1 RAM: [0x08]=17, [0x09]=42 (swap count = 1).',
  });

  // 5. MEMORY burst read pair A[2]=53, A[3]=9
  tb.push({
    phase: 'MEMORY',
    instrIndex: 3,
    pc: 0x04,
    ir: instructions[3].encoded.hex,
    irAsm: instructions[3].asm,
    mar: 0x0A,
    mdr: (53 << 8) | 9,
    regs: [53, 9, 25, 1],
    flags: { Z: 0, C: 0, N: 0, V: 0 },
    alu: { activeOp: null, a: 53, b: 9, out: 0, subText: 'Pair 1: 53, 9' },
    activeBlocks: ['MAR', 'RAM', 'MDR', 'R0', 'R1'],
    activeMemAddr: 0x0A,
    pulses: [
      { traceId: 'mar_to_ram', type: 'addr', label: '0A..0B', bits: '1010' },
      { traceId: 'ctrl_mem_rd', type: 'ctrl', label: 'BURST', bits: '1' },
      { traceId: 'ram_to_mdr', type: 'data', label: '53,9', bits: toBin(53, bitWidth) },
      { traceId: 'bus_to_r0', type: 'wb', label: 'R0=53', bits: toBin(53, bitWidth) },
      { traceId: 'bus_to_r1', type: 'wb', label: 'R1=9', bits: toBin(9, bitWidth) },
    ],
    narration: 'Memory Burst Read: Advance window to RAM[0x0A..0x0B] and load A[2]=53, A[3]=9 into R0 and R1.',
  });

  // 6. EXECUTE compare 53 - 9 = 44 (swap needed!)
  tb.push({
    phase: 'EXECUTE',
    instrIndex: 4,
    pc: 0x05,
    ir: instructions[4].encoded.hex,
    irAsm: instructions[4].asm,
    mar: 0x0A,
    mdr: 44,
    regs: [53, 9, 44, 1],
    flags: { Z: 0, C: 0, N: 0, V: 0 },
    alu: { activeOp: 'subtractor', a: 53, b: 9, out: 44, subText: '53−9=44 → SWAP!' },
    activeBlocks: ['R0', 'R1', 'R2', 'ALU', 'FLAGS'],
    pulses: [
      { traceId: 'r0_to_alu_a', type: 'data', label: 'A=53', bits: toBin(53, bitWidth) },
      { traceId: 'r1_to_alu_b', type: 'data', label: 'B=9', bits: toBin(9, bitWidth) },
      { traceId: 'alu_internal_loop', type: 'data', label: '53>9', bits: toBin(44, bitWidth) },
      { traceId: 'alu_to_flags', type: 'wb', label: 'SWAP', bits: '0000' },
      { traceId: 'alu_to_bus', type: 'wb', label: '44', bits: toBin(44, bitWidth) },
    ],
    narration: 'Execute (Compare): ALU computes 53 − 9 = +44. Maximum element 53 bubbles to the tail slot!',
  });

  // 7. MEMORY swap write-back 9 -> [0x0A], 53 -> [0x0B] & max 53 -> [0x0E]
  const maxVal = 53;
  tb.memory[0x0A] = { addr: 0x0A, kind: 'data', label: 'A[2]*', value: 9,      hex: toHex(9, hexDigits),      asm: 'swapped=9' };
  tb.memory[0x0B] = { addr: 0x0B, kind: 'data', label: 'A[3]*', value: maxVal, hex: toHex(maxVal, hexDigits), asm: 'max=53' };
  tb.memory[0x0E] = { addr: 0x0E, kind: 'out',  label: 'OUT',   value: maxVal, hex: toHex(maxVal, hexDigits), asm: 'Max = 53' };
  tb.memory[0x0F] = { addr: 0x0F, kind: 'io',   label: 'FLAG',  value: 2,      hex: 'SWP:2',                    asm: '2 swaps' };
  tb.push({
    phase: 'MEMORY',
    instrIndex: 5,
    pc: 0x06,
    ir: instructions[5].encoded.hex,
    irAsm: instructions[5].asm,
    mar: 0x0E,
    mdr: maxVal,
    regs: [9, maxVal, 44, maxVal],
    flags: { Z: 0, C: 0, N: 0, V: 0 },
    alu: { activeOp: null, a: 9, b: 53, out: maxVal, subText: '[17, 42, 9, 53]' },
    activeBlocks: ['R1', 'R2', 'R3', 'MDR', 'MAR', 'RAM'],
    activeMemAddr: 0x0E,
    pulses: [
      { traceId: 'r2_to_bus', type: 'wb', label: '9↔53', bits: toBin(maxVal, bitWidth) },
      { traceId: 'bus_to_r3', type: 'wb', label: 'MAX=53', bits: toBin(maxVal, bitWidth) },
      { traceId: 'bus_to_mdr', type: 'data', label: '0x35', bits: toBin(maxVal, bitWidth) },
      { traceId: 'mar_to_ram', type: 'addr', label: '0B,0E', bits: '1110' },
      { traceId: 'mdr_to_ram', type: 'wb', label: 'COMMIT', bits: toBin(maxVal, bitWidth) },
      { traceId: 'ctrl_mem_wr', type: 'ctrl', label: 'MEM_WR', bits: '1' },
    ],
    narration: 'Memory Burst Write: Array updated to [17, 42, 9, 53]. Bubbled max 53 (0x35) latched in R3 & RAM[0x0E].',
  });

  // 8. WRITEBACK halt
  tb.push({
    phase: 'WRITEBACK',
    instrIndex: 6,
    pc: 0x06,
    ir: instructions[6].encoded.hex,
    irAsm: 'HALT',
    mar: 0x0E,
    mdr: maxVal,
    regs: [9, maxVal, 44, maxVal],
    flags: { Z: 0, C: 0, N: 0, V: 0 },
    alu: { activeOp: null, a: 9, b: 53, out: maxVal, subText: 'PASS 1 COMPLETE' },
    activeBlocks: ['SEQ', 'R3', 'OUT', 'RAM'],
    activeMemAddr: 0x0B,
    pulses: [
      { traceId: 'ctrl_halt', type: 'wb', label: 'DONE', bits: 'OK' },
      { traceId: 'r3_to_output', type: 'wb', label: 'MAX=53', bits: toBin(maxVal, bitWidth) },
    ],
    narration: 'Halt: Sort pass completed (2 swaps). L1 Memory holds [17, 42, 9, 53]; output port commits max = 53.',
    result: maxVal,
    isDone: true,
  });

  return {
    compiled: { instructions },
    steps: tb.finalize(),
  };
}

/**
 * 3. Hash Mix (Multi-round ALU Avalanche Burst → Digest Hex)
 */
function buildHashMixTrace(bitWidth = 8) {
  const mask = bitWidth === 8 ? 0xFF : 0xFFFF;
  const hexDigits = bitWidth === 8 ? 2 : 4;
  const seed = bitWidth === 8 ? 0x5A : 0x5A3C;
  const key  = bitWidth === 8 ? 0x3D : 0x3D1F;
  const bias = bitWidth === 8 ? 0x1D : 0x1D2B;
  const rotShift = bitWidth === 8 ? 3 : 5;

  const h1 = (seed + key) & mask;
  const h2 = (h1 * 13) & mask;
  const h3 = (h2 - bias) & mask;
  const rot = ((h1 << rotShift) | (h1 >>> (bitWidth - rotShift))) & mask;
  const digest = (h3 + rot) & mask;
  const digestHex = toHex(digest, hexDigits);

  const instructions = [
    makeInstr(0x00, 'LOADI', `LDSEED R0, ${toHex(seed, hexDigits)}`, 0x105A, '0001'),
    makeInstr(0x01, 'ADD',   'MIX1 ADD R2, R0, R1',                  0x3801, '0011'),
    makeInstr(0x02, 'MUL',   'MIX2 MUL R2, R2, #13',                 0x5A0D, '0101'),
    makeInstr(0x03, 'SUB',   `MIX3 SUB R2, R2, ${toHex(bias, hexDigits)}`, 0x4A1D, '0100'),
    makeInstr(0x04, 'ADD',   'FOLD ADD R2, R2, ROT',                 0x3B02, '0011'),
    makeInstr(0x05, 'STORE', 'STORE [0x0E], R2',                     0x9E02, '1001'),
    makeInstr(0x06, 'HALT',  'HALT',                                 0xF000, '1111'),
  ];

  const baseMem = createBaseMemory(instructions, {
    0x0C: { kind: 'data', label: 'SEED', value: seed, hex: toHex(seed, hexDigits), asm: 'Input seed' },
    0x0D: { kind: 'data', label: 'KEY',  value: key,  hex: toHex(key, hexDigits),  asm: 'Mix key' },
  });

  const tb = createTraceBuilder(baseMem, bitWidth);

  // 1. FETCH hash mix kernel + seed/key
  tb.push({
    phase: 'FETCH',
    instrIndex: 0,
    pc: 0x01,
    ir: instructions[0].encoded.hex,
    irAsm: instructions[0].asm,
    mar: 0x0C,
    mdr: seed,
    regs: [seed, key, 0, 0],
    flags: { Z: 0, C: 0, N: 0, V: 0 },
    alu: { activeOp: null, a: seed, b: key, out: 0, subText: `Seed ${toHex(seed, hexDigits)}` },
    activeBlocks: ['CLK', 'PC', 'MAR', 'RAM', 'MDR', 'R0', 'R1'],
    activeMemAddr: 0x0C,
    pulses: [
      { traceId: 'clk_pc', type: 'clk', label: 'CLK', bits: '↑' },
      { traceId: 'pc_to_mar', type: 'addr', label: '0x0C', bits: '1100' },
      { traceId: 'mar_to_ram', type: 'addr', label: 'SEED', bits: '1100' },
      { traceId: 'ram_to_mdr', type: 'data', label: toHex(seed, hexDigits), bits: toBin(seed, bitWidth) },
      { traceId: 'bus_to_r0', type: 'wb', label: `R0=${toHex(seed, hexDigits)}`, bits: toBin(seed, bitWidth) },
      { traceId: 'bus_to_r1', type: 'wb', label: `R1=${toHex(key, hexDigits)}`, bits: toBin(key, bitWidth) },
    ],
    narration: `Fetch: Load hash seed ${toHex(seed, hexDigits)} and key ${toHex(key, hexDigits)} into R0 and R1.`,
  });

  // 2. DECODE multi-round schedule
  tb.push({
    phase: 'DECODE',
    instrIndex: 1,
    pc: 0x01,
    ir: instructions[1].encoded.hex,
    irAsm: 'MIX: ADD→MUL→SUB',
    mar: 0x01,
    mdr: instructions[1].encoded.word,
    regs: [seed, key, 0, 0],
    flags: { Z: 0, C: 0, N: 0, V: 0 },
    alu: { activeOp: 'adder', a: seed, b: key, out: 0, subText: '4-round burst armed' },
    activeBlocks: ['IR', 'DEC', 'SEQ'],
    pulses: [
      { traceId: 'ir_to_dec', type: 'data', label: 'MIX4', bits: '0011' },
      { traceId: 'dec_to_seq', type: 'ctrl', label: 'BURST', bits: 'DEC' },
      { traceId: 'ctrl_alu_op', type: 'ctrl', label: 'PIPELINE', bits: '0101' },
    ],
    narration: 'Decode: Sequencer schedules a 4-round ALU diffusion burst across ADD, MUL, SUB, and ROT-FOLD lanes.',
  });

  // 3. EXECUTE Round 1 (adder): seed + key
  const c1 = seed + key > mask ? 1 : 0;
  tb.push({
    phase: 'EXECUTE',
    instrIndex: 1,
    pc: 0x02,
    ir: instructions[1].encoded.hex,
    irAsm: instructions[1].asm,
    mar: 0x01,
    mdr: h1,
    regs: [seed, key, h1, 0],
    flags: { Z: h1 === 0 ? 1 : 0, C: c1, N: 0, V: 0 },
    alu: { activeOp: 'adder', a: seed, b: key, out: h1, subText: `R1 ADD → ${toHex(h1, hexDigits)}` },
    activeBlocks: ['R0', 'R1', 'R2', 'ALU', 'FLAGS'],
    pulses: [
      { traceId: 'r0_to_alu_a', type: 'data', label: toHex(seed, hexDigits), bits: toBin(seed, bitWidth) },
      { traceId: 'r1_to_alu_b', type: 'data', label: toHex(key, hexDigits), bits: toBin(key, bitWidth) },
      { traceId: 'alu_internal_loop', type: 'data', label: toHex(h1, hexDigits), bits: toBin(h1, bitWidth) },
      { traceId: 'alu_to_flags', type: 'wb', label: `C${c1}`, bits: `${h1 === 0 ? 1 : 0}${c1}00` },
      { traceId: 'alu_to_bus', type: 'wb', label: toHex(h1, hexDigits), bits: toBin(h1, bitWidth) },
    ],
    narration: `Round 1 (ADD): Pre-mix ${toHex(seed, hexDigits)} + ${toHex(key, hexDigits)} = ${toHex(h1, hexDigits)} (masked ${bitWidth}-bit).`,
  });

  // 4. EXECUTE Round 2 (multiplier): h1 * 13
  const c2 = h1 * 13 > mask ? 1 : 0;
  tb.push({
    phase: 'EXECUTE',
    instrIndex: 2,
    pc: 0x03,
    ir: instructions[2].encoded.hex,
    irAsm: instructions[2].asm,
    mar: 0x02,
    mdr: h2,
    regs: [h1, 13, h2, 0],
    flags: { Z: h2 === 0 ? 1 : 0, C: c2, N: 0, V: 0 },
    alu: { activeOp: 'multiplier', a: h1, b: 13, out: h2, subText: `R2 MUL ×13 → ${toHex(h2, hexDigits)}` },
    activeBlocks: ['CLK', 'ALU', 'R2', 'FLAGS'],
    pulses: [
      { traceId: 'clk_alu', type: 'clk', label: 'MUL', bits: '↑' },
      { traceId: 'ctrl_alu_op', type: 'ctrl', label: '×13', bits: '0101' },
      { traceId: 'alu_internal_loop', type: 'data', label: toHex(h2, hexDigits), bits: toBin(h2, bitWidth) },
      { traceId: 'alu_to_flags', type: 'wb', label: `C${c2} MIX`, bits: `0${c2}00` },
      { traceId: 'bus_to_r2', type: 'wb', label: toHex(h2, hexDigits), bits: toBin(h2, bitWidth) },
    ],
    narration: `Round 2 (MUL): Multiplier avalanches bits via ${toHex(h1, hexDigits)} × 13 ≡ ${toHex(h2, hexDigits)} (Carry=${c2}).`,
  });

  // 5. EXECUTE Round 3 (subtractor): h2 - bias
  const c3 = h2 < bias ? 1 : 0;
  tb.push({
    phase: 'EXECUTE',
    instrIndex: 3,
    pc: 0x04,
    ir: instructions[3].encoded.hex,
    irAsm: instructions[3].asm,
    mar: 0x03,
    mdr: h3,
    regs: [h2, bias, h3, rot],
    flags: { Z: h3 === 0 ? 1 : 0, C: c3, N: 0, V: 0 },
    alu: { activeOp: 'subtractor', a: h2, b: bias, out: h3, subText: `R3 SUB → ${toHex(h3, hexDigits)}` },
    activeBlocks: ['R0', 'R1', 'R2', 'ALU', 'FLAGS'],
    pulses: [
      { traceId: 'r0_to_alu_a', type: 'data', label: toHex(h2, hexDigits), bits: toBin(h2, bitWidth) },
      { traceId: 'r1_to_alu_b', type: 'data', label: toHex(bias, hexDigits), bits: toBin(bias, bitWidth) },
      { traceId: 'alu_internal_loop', type: 'data', label: toHex(h3, hexDigits), bits: toBin(h3, bitWidth) },
      { traceId: 'alu_to_flags', type: 'wb', label: `ROT`, bits: `0${c3}00` },
      { traceId: 'alu_to_bus', type: 'wb', label: toHex(h3, hexDigits), bits: toBin(h3, bitWidth) },
    ],
    narration: `Round 3 (SUB): Bias fold ${toHex(h2, hexDigits)} − ${toHex(bias, hexDigits)} ≡ ${toHex(h3, hexDigits)}; rotated lane prepares ${toHex(rot, hexDigits)}.`,
  });

  // 6. EXECUTE Round 4 (adder): fold rotated word into digest
  const c4 = h3 + rot > mask ? 1 : 0;
  tb.push({
    phase: 'EXECUTE',
    instrIndex: 4,
    pc: 0x05,
    ir: instructions[4].encoded.hex,
    irAsm: instructions[4].asm,
    mar: 0x04,
    mdr: digest,
    regs: [h3, rot, digest, 0],
    flags: { Z: digest === 0 ? 1 : 0, C: c4, N: 0, V: 0 },
    alu: { activeOp: 'adder', a: h3, b: rot, out: digest, subText: `DIGEST = ${digestHex}` },
    activeBlocks: ['R0', 'R1', 'R2', 'ALU', 'FLAGS'],
    pulses: [
      { traceId: 'r0_to_alu_a', type: 'data', label: toHex(h3, hexDigits), bits: toBin(h3, bitWidth) },
      { traceId: 'r1_to_alu_b', type: 'data', label: toHex(rot, hexDigits), bits: toBin(rot, bitWidth) },
      { traceId: 'alu_internal_loop', type: 'data', label: digestHex, bits: toBin(digest, bitWidth) },
      { traceId: 'alu_to_flags', type: 'wb', label: `Z${digest === 0 ? 1 : 0} C${c4}`, bits: `${digest === 0 ? 1 : 0}${c4}00` },
      { traceId: 'bus_to_r2', type: 'wb', label: digestHex, bits: toBin(digest, bitWidth) },
    ],
    narration: `Round 4 (FOLD): Final ALU add ${toHex(h3, hexDigits)} + ${toHex(rot, hexDigits)} yields digest ${digestHex} (${digest}).`,
  });

  // 7. MEMORY store digest to RAM[0x0E] & R3
  tb.memory[0x0E] = { addr: 0x0E, kind: 'out', label: 'HASH', value: digest, hex: digestHex, asm: `Digest ${digestHex}` };
  tb.memory[0x0F] = { addr: 0x0F, kind: 'io',  label: 'FLAG', value: c4 << 2, hex: `Z0C${c4}`, asm: 'Mix flags' };
  tb.push({
    phase: 'MEMORY',
    instrIndex: 5,
    pc: 0x06,
    ir: instructions[5].encoded.hex,
    irAsm: instructions[5].asm,
    mar: 0x0E,
    mdr: digest,
    regs: [h3, rot, digest, digest],
    flags: { Z: digest === 0 ? 1 : 0, C: c4, N: 0, V: 0 },
    alu: { activeOp: null, a: h3, b: rot, out: digest, subText: `Commit ${digestHex}` },
    activeBlocks: ['R2', 'R3', 'MDR', 'MAR', 'RAM'],
    activeMemAddr: 0x0E,
    pulses: [
      { traceId: 'r2_to_bus', type: 'wb', label: digestHex, bits: toBin(digest, bitWidth) },
      { traceId: 'bus_to_r3', type: 'wb', label: digestHex, bits: toBin(digest, bitWidth) },
      { traceId: 'bus_to_mdr', type: 'data', label: digestHex, bits: toBin(digest, bitWidth) },
      { traceId: 'mar_to_ram', type: 'addr', label: '0x0E', bits: '1110' },
      { traceId: 'mdr_to_ram', type: 'wb', label: 'WR HEX', bits: toBin(digest, bitWidth) },
      { traceId: 'ctrl_mem_wr', type: 'ctrl', label: 'MEM_WR', bits: '1' },
    ],
    narration: `Memory: Digest ${digestHex} latches into output register R3 and commits to RAM[0x0E].`,
  });

  // 8. WRITEBACK halt
  tb.push({
    phase: 'WRITEBACK',
    instrIndex: 6,
    pc: 0x06,
    ir: instructions[6].encoded.hex,
    irAsm: 'HALT',
    mar: 0x0E,
    mdr: digest,
    regs: [h3, rot, digest, digest],
    flags: { Z: digest === 0 ? 1 : 0, C: c4, N: 0, V: 0 },
    alu: { activeOp: null, a: h3, b: rot, out: digest, subText: `DIGEST ${digestHex}` },
    activeBlocks: ['SEQ', 'R3', 'OUT', 'FLAGS'],
    activeMemAddr: 0x0E,
    pulses: [
      { traceId: 'ctrl_halt', type: 'wb', label: 'DONE', bits: 'OK' },
      { traceId: 'r3_to_output', type: 'wb', label: digestHex, bits: toBin(digest, bitWidth) },
    ],
    narration: `Halt: Multi-round Hash Mix complete. Output port displays digest hex ${digestHex} (dec ${digest}).`,
    result: digestHex,
    isDone: true,
  });

  return {
    compiled: { instructions },
    steps: tb.finalize(),
  };
}

/**
 * 4. DMA Block Copy (Burst Transfer: RAM[0x06..0x09] → RAM[0x0A..0x0D] + Checksum)
 */
function buildMemCopyTrace(bitWidth = 8) {
  const hexDigits = bitWidth === 8 ? 2 : 4;
  const srcVals = [0x11, 0x22, 0x33, 0x44];
  const checksum = srcVals.reduce((acc, v) => acc + v, 0); // 170 (0xAA)

  const instructions = [
    makeInstr(0x00, 'DMACFG', 'DMA SRC=0x06 DST=0x0A', 0x26A4, '0010'),
    makeInstr(0x01, 'BURST',  'DMA.RD [0x06..0x07]',   0x1067, '0001'),
    makeInstr(0x02, 'BURST',  'DMA.WR [0x0A..0x0B]',   0x90AB, '1001'),
    makeInstr(0x03, 'BURST',  'DMA.CPY [08..09→0C..0D]', 0x98CD, '1001'),
    makeInstr(0x04, 'CSUM',   'ADD CSUM, R0..R3',      0x3C0F, '0011'),
    makeInstr(0x05, 'HALT',   'HALT',                  0xF000, '1111'),
  ];

  const baseMem = createBaseMemory(instructions, {
    0x06: { kind: 'data', label: 'SRC0', value: srcVals[0], hex: toHex(srcVals[0], hexDigits), asm: 'Source [0]' },
    0x07: { kind: 'data', label: 'SRC1', value: srcVals[1], hex: toHex(srcVals[1], hexDigits), asm: 'Source [1]' },
    0x08: { kind: 'data', label: 'SRC2', value: srcVals[2], hex: toHex(srcVals[2], hexDigits), asm: 'Source [2]' },
    0x09: { kind: 'data', label: 'SRC3', value: srcVals[3], hex: toHex(srcVals[3], hexDigits), asm: 'Source [3]' },
    0x0A: { kind: 'empty', label: 'DST0', value: 0, hex: toHex(0, hexDigits), asm: 'Buffer [0]' },
    0x0B: { kind: 'empty', label: 'DST1', value: 0, hex: toHex(0, hexDigits), asm: 'Buffer [1]' },
    0x0C: { kind: 'empty', label: 'DST2', value: 0, hex: toHex(0, hexDigits), asm: 'Buffer [2]' },
    0x0D: { kind: 'empty', label: 'DST3', value: 0, hex: toHex(0, hexDigits), asm: 'Buffer [3]' },
  });

  const tb = createTraceBuilder(baseMem, bitWidth);

  // 1. FETCH DMA descriptor
  tb.push({
    phase: 'FETCH',
    instrIndex: 0,
    pc: 0x01,
    ir: instructions[0].encoded.hex,
    irAsm: instructions[0].asm,
    mar: 0x00,
    mdr: instructions[0].encoded.word,
    regs: [0x06, 0x0A, 4, 0],
    flags: { Z: 0, C: 0, N: 0, V: 0 },
    alu: { activeOp: null, a: 0x06, b: 0x0A, out: 4, subText: 'DMA LEN = 4 words' },
    activeBlocks: ['CLK', 'PC', 'MAR', 'RAM', 'MDR', 'IR'],
    activeMemAddr: 0x00,
    pulses: [
      { traceId: 'clk_pc', type: 'clk', label: 'CLK', bits: '↑' },
      { traceId: 'pc_to_mar', type: 'addr', label: '0x00', bits: '0000' },
      { traceId: 'mar_to_ram', type: 'addr', label: 'CFG', bits: '0000' },
      { traceId: 'ram_to_mdr', type: 'data', label: 'DMA', bits: '0010' },
      { traceId: 'mdr_to_ir', type: 'data', label: '4 WDS', bits: '0010' },
      { traceId: 'ctrl_mem_rd', type: 'ctrl', label: 'MEM_RD', bits: '1' },
    ],
    narration: 'Fetch: Load DMA block-copy descriptor — source 0x06..0x09 → output buffer 0x0A..0x0D (4 words).',
  });

  // 2. DECODE arm burst channel
  tb.push({
    phase: 'DECODE',
    instrIndex: 0,
    pc: 0x01,
    ir: instructions[0].encoded.hex,
    irAsm: 'ARM DMA BURST',
    mar: 0x06,
    mdr: 0x060A,
    regs: [0x06, 0x0A, 4, 0],
    flags: { Z: 0, C: 0, N: 0, V: 0 },
    alu: { activeOp: null, a: 0x06, b: 0x0A, out: 4, subText: 'Bus burst enabled' },
    activeBlocks: ['IR', 'DEC', 'SEQ', 'MAR'],
    pulses: [
      { traceId: 'ir_to_dec', type: 'data', label: 'DMA', bits: '0010' },
      { traceId: 'dec_to_seq', type: 'ctrl', label: 'BURST', bits: 'DEC' },
      { traceId: 'ctrl_mem_rd', type: 'ctrl', label: 'RD_EN', bits: '1' },
      { traceId: 'ctrl_mem_wr', type: 'ctrl', label: 'WR_EN', bits: '1' },
    ],
    narration: 'Decode: Sequencer locks memory read/write enables into high-throughput DMA burst mode.',
  });

  // 3. MEMORY burst read first half (0x06, 0x07) -> R0, R1
  tb.push({
    phase: 'MEMORY',
    instrIndex: 1,
    pc: 0x02,
    ir: instructions[1].encoded.hex,
    irAsm: instructions[1].asm,
    mar: 0x06,
    mdr: (srcVals[0] << 8) | srcVals[1],
    regs: [srcVals[0], srcVals[1], 0, 0],
    flags: { Z: 0, C: 0, N: 0, V: 0 },
    alu: { activeOp: null, a: srcVals[0], b: srcVals[1], out: 0, subText: 'RD 0x11, 0x22' },
    activeBlocks: ['MAR', 'RAM', 'MDR', 'R0', 'R1'],
    activeMemAddr: 0x06,
    pulses: [
      { traceId: 'mar_to_ram', type: 'addr', label: '06..07', bits: '0110' },
      { traceId: 'ctrl_mem_rd', type: 'ctrl', label: 'BURST', bits: '1' },
      { traceId: 'ram_to_mdr', type: 'data', label: '11,22', bits: toBin(srcVals[0], bitWidth) },
      { traceId: 'bus_to_r0', type: 'wb', label: '0x11', bits: toBin(srcVals[0], bitWidth) },
      { traceId: 'bus_to_r1', type: 'wb', label: '0x22', bits: toBin(srcVals[1], bitWidth) },
    ],
    narration: 'DMA Read (1/2): Stream words 0x11 and 0x22 from RAM[0x06..0x07] through MDR into R0 and R1.',
  });

  // 4. MEMORY burst write first half -> DST[0x0A, 0x0B]
  tb.memory[0x0A] = { addr: 0x0A, kind: 'out', label: 'DST0', value: srcVals[0], hex: toHex(srcVals[0], hexDigits), asm: 'Copied 0x11' };
  tb.memory[0x0B] = { addr: 0x0B, kind: 'out', label: 'DST1', value: srcVals[1], hex: toHex(srcVals[1], hexDigits), asm: 'Copied 0x22' };
  tb.push({
    phase: 'MEMORY',
    instrIndex: 2,
    pc: 0x03,
    ir: instructions[2].encoded.hex,
    irAsm: instructions[2].asm,
    mar: 0x0A,
    mdr: (srcVals[0] << 8) | srcVals[1],
    regs: [srcVals[0], srcVals[1], srcVals[0] + srcVals[1], 0],
    flags: { Z: 0, C: 0, N: 0, V: 0 },
    alu: { activeOp: null, a: srcVals[0], b: srcVals[1], out: 0x33, subText: 'WR 0x11, 0x22' },
    activeBlocks: ['R0', 'R1', 'MDR', 'MAR', 'RAM'],
    activeMemAddr: 0x0A,
    pulses: [
      { traceId: 'r2_to_bus', type: 'wb', label: '11,22', bits: toBin(srcVals[0], bitWidth) },
      { traceId: 'bus_to_mdr', type: 'data', label: 'BUF0', bits: toBin(srcVals[1], bitWidth) },
      { traceId: 'mar_to_ram', type: 'addr', label: '0A..0B', bits: '1010' },
      { traceId: 'mdr_to_ram', type: 'wb', label: 'WR DST', bits: toBin(srcVals[1], bitWidth) },
      { traceId: 'ctrl_mem_wr', type: 'ctrl', label: 'MEM_WR', bits: '1' },
    ],
    narration: 'DMA Write (1/2): Burst-write 0x11 and 0x22 into destination buffer RAM[0x0A..0x0B].',
  });

  // 5. MEMORY burst copy second half (0x08..0x09 -> 0x0C..0x0D)
  tb.memory[0x0C] = { addr: 0x0C, kind: 'out', label: 'DST2', value: srcVals[2], hex: toHex(srcVals[2], hexDigits), asm: 'Copied 0x33' };
  tb.memory[0x0D] = { addr: 0x0D, kind: 'out', label: 'DST3', value: srcVals[3], hex: toHex(srcVals[3], hexDigits), asm: 'Copied 0x44' };
  tb.push({
    phase: 'MEMORY',
    instrIndex: 3,
    pc: 0x04,
    ir: instructions[3].encoded.hex,
    irAsm: instructions[3].asm,
    mar: 0x0C,
    mdr: (srcVals[2] << 8) | srcVals[3],
    regs: [srcVals[2], srcVals[3], 0x33, 0x77],
    flags: { Z: 0, C: 0, N: 0, V: 0 },
    alu: { activeOp: null, a: srcVals[2], b: srcVals[3], out: 0x77, subText: 'CPY 0x33, 0x44' },
    activeBlocks: ['R0', 'R1', 'MDR', 'MAR', 'RAM'],
    activeMemAddr: 0x0C,
    pulses: [
      { traceId: 'mar_to_ram', type: 'addr', label: '08→0C', bits: '1100' },
      { traceId: 'ram_to_mdr', type: 'data', label: '33,44', bits: toBin(srcVals[2], bitWidth) },
      { traceId: 'bus_to_mdr', type: 'data', label: 'BUF1', bits: toBin(srcVals[3], bitWidth) },
      { traceId: 'mdr_to_ram', type: 'wb', label: 'WR DST', bits: toBin(srcVals[3], bitWidth) },
      { traceId: 'ctrl_mem_rd', type: 'ctrl', label: 'RD', bits: '1' },
      { traceId: 'ctrl_mem_wr', type: 'ctrl', label: 'WR', bits: '1' },
    ],
    narration: 'DMA Burst (2/2): Stream words 0x33 and 0x44 directly from RAM[0x08..0x09] into RAM[0x0C..0x0D].',
  });

  // 6. EXECUTE rolling checksum & commit to R3 + [0x0E]
  tb.memory[0x0E] = { addr: 0x0E, kind: 'out', label: 'CSUM', value: checksum, hex: toHex(checksum, hexDigits), asm: 'Checksum 0xAA' };
  tb.memory[0x0F] = { addr: 0x0F, kind: 'io',  label: 'FLAG', value: 4, hex: 'LEN:4', asm: '4 words ok' };
  tb.push({
    phase: 'EXECUTE',
    instrIndex: 4,
    pc: 0x05,
    ir: instructions[4].encoded.hex,
    irAsm: instructions[4].asm,
    mar: 0x0E,
    mdr: checksum,
    regs: [0x33, 0x77, checksum, checksum],
    flags: { Z: 0, C: 0, N: 0, V: 0 },
    alu: { activeOp: 'adder', a: 0x33, b: 0x77, out: checksum, subText: 'CSUM = 0xAA (170)' },
    activeBlocks: ['R2', 'R3', 'ALU', 'FLAGS', 'MDR', 'RAM'],
    activeMemAddr: 0x0E,
    pulses: [
      { traceId: 'r0_to_alu_a', type: 'data', label: '0x33', bits: toBin(0x33, bitWidth) },
      { traceId: 'r1_to_alu_b', type: 'data', label: '0x77', bits: toBin(0x77, bitWidth) },
      { traceId: 'alu_internal_loop', type: 'data', label: '0xAA', bits: toBin(checksum, bitWidth) },
      { traceId: 'alu_to_bus', type: 'wb', label: '170', bits: toBin(checksum, bitWidth) },
      { traceId: 'bus_to_r3', type: 'wb', label: 'CSUM', bits: toBin(checksum, bitWidth) },
      { traceId: 'mdr_to_ram', type: 'wb', label: '0x0E', bits: toBin(checksum, bitWidth) },
    ],
    narration: 'Execute (Checksum): ALU verifies burst transfer sum 0x11+0x22+0x33+0x44 = 170 (0xAA), saved to RAM[0x0E].',
  });

  // 7. WRITEBACK halt
  tb.push({
    phase: 'WRITEBACK',
    instrIndex: 5,
    pc: 0x05,
    ir: instructions[5].encoded.hex,
    irAsm: 'HALT',
    mar: 0x0E,
    mdr: checksum,
    regs: [0x33, 0x77, checksum, checksum],
    flags: { Z: 0, C: 0, N: 0, V: 0 },
    alu: { activeOp: null, a: 0x33, b: 0x77, out: checksum, subText: 'DMA VERIFIED OK' },
    activeBlocks: ['SEQ', 'R3', 'OUT', 'RAM'],
    activeMemAddr: 0x0E,
    pulses: [
      { traceId: 'ctrl_halt', type: 'wb', label: 'DONE', bits: 'OK' },
      { traceId: 'r3_to_output', type: 'wb', label: '170', bits: toBin(checksum, bitWidth) },
    ],
    narration: 'Halt: DMA block copy verified — 4 words mirrored to RAM[0x0A..0x0D], checksum 170 (0xAA) on Output Port.',
    result: checksum,
    isDone: true,
  });

  return {
    compiled: { instructions },
    steps: tb.finalize(),
  };
}

export const CPU_MACRO_WORKLOADS = [
  {
    id: 'branch-loop',
    label: 'Fib Loop (Branch)',
    summary: 'Fetch, compare, PC jump-back loop & committed F(8) = 21.',
    tag: 'BRANCH',
    buildTrace: buildBranchLoopTrace,
  },
  {
    id: 'sort-pass',
    label: 'Array Sort Swap',
    summary: 'Compare & swap burst across L1 Memory [42, 17, 53, 9].',
    tag: 'MEMORY',
    buildTrace: buildSortPassTrace,
  },
  {
    id: 'hash-mix',
    label: 'Hash Mix (XOR/ROT)',
    summary: 'Multi-round ALU mix burst (ADD/MUL/SUB) producing digest hex.',
    tag: 'ALU',
    buildTrace: buildHashMixTrace,
  },
  {
    id: 'mem-copy',
    label: 'DMA Block Copy',
    summary: 'Burst transfer from RAM[0x06..09] to buffer [0x0A..0D] + checksum.',
    tag: 'DMA',
    buildTrace: buildMemCopyTrace,
  },
];
