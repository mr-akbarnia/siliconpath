/**
 * Deterministic cycle-accurate CPU micro-step engine.
 * Compiles any calculator expression into an ordered timeline of hardware
 * micro-operations with exact active blocks, buses, traces, packets, and flags.
 */

import { compileExpression, OPCODES, toBin, toHex } from './isa.js';

export const PHASES = ['FETCH', 'DECODE', 'EXECUTE', 'MEMORY', 'WRITEBACK'];

/**
 * Generates initial idle CPU snapshot.
 */
export function createIdleSnapshot(bitWidth = 8) {
  return {
    cycle: 0,
    stepIndex: -1,
    totalSteps: 0,
    phase: 'IDLE',
    instrIndex: -1,
    pc: 0,
    ir: '0x0000',
    irAsm: 'IDLE',
    mar: 0,
    mdr: 0,
    regs: [0, 0, 0, 0],
    flags: { Z: 0, C: 0, N: 0, V: 0 },
    alu: { activeOp: null, a: 0, b: 0, out: 0, subText: '' },
    activeBlocks: [],
    activeTraces: [],
    pulses: [],
    memory: Array.from({ length: 16 }, (_, addr) => ({
      addr,
      kind: addr === 0x0E ? 'out' : addr === 0x0F ? 'io' : 'empty',
      label: addr === 0x0E ? 'OUT' : addr === 0x0F ? 'FLAG' : '--',
      value: 0,
      hex: '0x0000',
      asm: addr === 0x0E ? 'Output Port' : addr === 0x0F ? 'Status Reg' : 'Free',
    })),
    activeMemAddr: null,
    narration: 'Enter a calculation on the left or pick an example to trace the silicon pathways.',
    result: null,
    isError: false,
    isDone: false,
    bitWidth,
    hasFractions: false,
    busActivity: { addr: 0, data: 0, ctrl: 0, clk: 0, wb: 0 },
    heatMap: {},
  };
}

/**
 * Evaluates arithmetic safely for both display result and hardware flags.
 */
function evaluateArithmetic(a, opKey, b, bitWidth) {
  let result = 0;
  let isError = false;
  let errorMsg = '';

  switch (opKey) {
    case 'ADD':
      result = a + b;
      break;
    case 'SUB':
      result = a - b;
      break;
    case 'MUL':
      result = a * b;
      break;
    case 'DIV':
      if (b === 0) {
        isError = true;
        errorMsg = 'Divide by zero fault! Control unit traps ALU exception.';
        result = 0;
      } else {
        result = a / b;
      }
      break;
    case 'MOD':
      if (b === 0) {
        isError = true;
        errorMsg = 'Modulo by zero fault! Control unit traps ALU exception.';
        result = 0;
      } else {
        result = a % b;
      }
      break;
    default:
      result = a + b;
  }

  // Round floating point noise cleanly (e.g., 0.1 + 0.2)
  if (!isError && Number.isFinite(result)) {
    result = Number(result.toPrecision(10));
  }

  const maxUnsigned = (1 << bitWidth) - 1;
  const maxSigned = (1 << (bitWidth - 1)) - 1;
  const minSigned = -(1 << (bitWidth - 1));
  const intResult = Math.trunc(result);
  const maskedLow = (intResult & maxUnsigned) >>> 0;

  const carry =
    !isError && (
      (opKey === 'ADD' && (a >= 0 && b >= 0 && intResult > maxUnsigned)) ||
      (opKey === 'SUB' && a >= 0 && b >= 0 && intResult < 0) ||
      (opKey === 'MUL' && intResult > maxUnsigned) ||
      Math.abs(intResult) > maxUnsigned
    )
      ? 1
      : 0;

  const overflow =
    isError ||
    ((a >= 0 && b >= 0 && opKey === 'ADD' && intResult > maxSigned && intResult > maxUnsigned) ||
      intResult > maxUnsigned ||
      intResult < minSigned)
      ? 1
      : 0;

  const flags = {
    Z: !isError && (maskedLow === 0 || result === 0) ? 1 : 0,
    C: isError ? 1 : carry,
    N: !isError && result < 0 ? 1 : 0,
    // Authentic signed two's-complement overflow (V)
    V: isError
      ? 1
      : (opKey === 'ADD' && a >= 0 && b >= 0 && ((a & maxUnsigned) <= maxSigned) && ((b & maxUnsigned) <= maxSigned) && intResult > maxSigned) ||
        (opKey === 'ADD' && a < 0 && b < 0 && intResult < minSigned) ||
        (opKey === 'SUB' && a >= 0 && b < 0 && intResult > maxSigned) ||
        (opKey === 'SUB' && a < 0 && b >= 0 && intResult < minSigned)
        ? 1
        : 0,
  };

  return {
    result,
    intResult,
    maskedLow,
    flags,
    isError,
    errorMsg,
  };
}

/**
 * Compiles an expression into a full array of micro-step snapshots.
 */
export function buildExecutionTrace({ a, op, b, bitWidth = 8 }) {
  const compiled = compileExpression({ a, op, b });
  const { instructions, expression } = compiled;
  const { opKey, hasFractions } = expression;
  const evalOut = evaluateArithmetic(a, opKey, b, bitWidth);

  const steps = [];
  let cycle = 0;
  let regs = [0, 0, 0, 0];
  let flags = { Z: 0, C: 0, N: 0, V: 0 };
  let pc = 0;
  let ir = '0x0000';
  let irAsm = 'NOP';
  let mar = 0;
  let mdr = 0;
  let aluState = { activeOp: null, a: 0, b: 0, out: 0, subText: '' };
  const memory = compiled.memory.map((cell) => ({ ...cell }));
  const heatMap = {};

  function bumpHeat(blocks, amount = 0.25) {
    for (const id of blocks) {
      heatMap[id] = Math.min(1, (heatMap[id] || 0) + amount);
    }
  }

  function pushStep({
    phase,
    instrIndex,
    activeBlocks,
    pulses,
    activeMemAddr = null,
    narration,
    isDone = false,
  }) {
    cycle += 1;
    bumpHeat(activeBlocks, phase === 'EXECUTE' ? 0.35 : 0.16);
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
      totalSteps: 0, // filled at end
      phase,
      instrIndex,
      pc,
      ir,
      irAsm,
      mar,
      mdr,
      regs: [...regs],
      flags: { ...flags },
      alu: { ...aluState },
      activeBlocks: [...activeBlocks],
      activeTraces,
      pulses: pulses.map((p) => ({ ...p })),
      memory: memory.map((c) => ({ ...c })),
      activeMemAddr,
      narration,
      result: isDone ? evalOut.result : null,
      isError: evalOut.isError && (phase === 'EXECUTE' || phase === 'WRITEBACK' || isDone),
      isDone,
      bitWidth,
      hasFractions,
      busActivity,
      heatMap: { ...heatMap },
    });
  }

  const fmtVal = (n) => (Number.isInteger(n) ? String(n) : String(Number(n.toFixed(4))));

  instructions.forEach((instr, idx) => {
    const addrHex = toHex(instr.addr, 2);

    // 1. FETCH_ADDR: PC -> MAR -> Address Bus -> RAM
    mar = instr.addr;
    pushStep({
      phase: 'FETCH',
      instrIndex: idx,
      activeBlocks: ['CLK', 'PC', 'MAR', 'RAM'],
      activeMemAddr: instr.addr,
      pulses: [
        { traceId: 'clk_pc', type: 'clk', label: 'CLK', bits: '↑' },
        { traceId: 'pc_to_mar', type: 'addr', label: addrHex, bits: toBin(instr.addr, 4) },
        { traceId: 'mar_to_ram', type: 'addr', label: `ADDR ${addrHex}`, bits: toBin(instr.addr, 4) },
        { traceId: 'ctrl_mem_rd', type: 'ctrl', label: 'MEM_RD', bits: '1' },
      ],
      narration: `Fetch: Program Counter sends address ${addrHex} across the Address Bus to L1 Memory.`,
    });

    // 2. FETCH_DATA: RAM -> Data Bus -> MDR -> IR, PC++
    mdr = instr.encoded.word;
    ir = instr.encoded.hex;
    irAsm = instr.asm;
    pc = instr.addr + 1;
    pushStep({
      phase: 'FETCH',
      instrIndex: idx,
      activeBlocks: ['RAM', 'MDR', 'IR', 'PC'],
      activeMemAddr: instr.addr,
      pulses: [
        { traceId: 'ram_to_mdr', type: 'data', label: instr.encoded.hex, bits: instr.encoded.opcodeBits },
        { traceId: 'mdr_to_ir', type: 'data', label: instr.op, bits: instr.encoded.opcodeBits },
        { traceId: 'clk_ir', type: 'clk', label: 'PC+1', bits: toBin(pc, 4) },
      ],
      narration: `Fetch: Memory returns machine word ${instr.encoded.hex} (${instr.asm}) into the Instruction Register; PC increments to ${toHex(pc, 2)}.`,
    });

    // 3. DECODE: IR -> DEC -> SEQ control lines
    const ctrlPulses = [
      { traceId: 'ir_to_dec', type: 'data', label: instr.encoded.opcodeBits, bits: instr.encoded.opcodeBits },
      { traceId: 'dec_to_seq', type: 'ctrl', label: instr.op, bits: 'DEC' },
    ];
    if (instr.op === 'LOADI') {
      ctrlPulses.push({ traceId: 'ctrl_reg_we', type: 'ctrl', label: `WE R${instr.rd}`, bits: '1' });
    } else if (OPCODES[instr.op]?.aluOp) {
      ctrlPulses.push(
        { traceId: 'ctrl_reg_rd', type: 'ctrl', label: 'RD R0/R1', bits: '1' },
        { traceId: 'ctrl_alu_op', type: 'ctrl', label: `ALU:${instr.op}`, bits: instr.encoded.opcodeBits }
      );
    } else if (instr.op === 'STORE') {
      ctrlPulses.push(
        { traceId: 'ctrl_reg_rd', type: 'ctrl', label: 'RD R2', bits: '1' },
        { traceId: 'ctrl_mem_wr', type: 'ctrl', label: 'MEM_WR', bits: '1' }
      );
    }

    pushStep({
      phase: 'DECODE',
      instrIndex: idx,
      activeBlocks: ['IR', 'DEC', 'SEQ'],
      pulses: ctrlPulses,
      narration: `Decode: Control Unit decodes opcode ${instr.encoded.opcodeBits} (${instr.op}) and energizes its control enable lines.`,
    });

    // 4. EXECUTE / MEMORY / WRITEBACK depending on instruction
    if (instr.op === 'LOADI') {
      regs[instr.rd] = instr.displayValue;
      const targetBlock = `R${instr.rd}`;
      const targetTrace = instr.rd === 0 ? 'bus_to_r0' : 'bus_to_r1';
      pushStep({
        phase: 'WRITEBACK',
        instrIndex: idx,
        activeBlocks: ['IR', 'SEQ', 'REGS', targetBlock],
        pulses: [
          { traceId: 'ir_to_bus', type: 'data', label: fmtVal(instr.displayValue), bits: toBin(instr.imm, bitWidth) },
          { traceId: targetTrace, type: 'wb', label: `${fmtVal(instr.displayValue)} → ${targetBlock}`, bits: toBin(instr.imm, bitWidth) },
          { traceId: 'ctrl_reg_we', type: 'ctrl', label: 'LATCH', bits: '1' },
        ],
        narration: `Writeback: Immediate operand ${fmtVal(instr.displayValue)} (${toBin(instr.imm, bitWidth)}) latches into ${targetBlock}.`,
      });
    } else if (OPCODES[instr.op]?.aluOp) {
      const aluOp = OPCODES[instr.op].aluOp;

      // Feed operands from R0 & R1 into ALU inputs
      aluState = { activeOp: aluOp, a, b, out: 0, subText: 'Loading inputs…' };
      pushStep({
        phase: 'EXECUTE',
        instrIndex: idx,
        activeBlocks: ['R0', 'R1', 'REGS', 'ALU'],
        pulses: [
          { traceId: 'r0_to_alu_a', type: 'data', label: `A=${fmtVal(a)}`, bits: toBin(Math.round(a), bitWidth) },
          { traceId: 'r1_to_alu_b', type: 'data', label: `B=${fmtVal(b)}`, bits: toBin(Math.round(b), bitWidth) },
          { traceId: 'ctrl_alu_op', type: 'ctrl', label: instr.op, bits: instr.encoded.opcodeBits },
        ],
        narration: `Execute: Registers drive operands A = ${fmtVal(a)} and B = ${fmtVal(b)} onto the dual ALU operand buses.`,
      });

      // Multi-cycle visual burst for MUL and DIV to show real hardware effort!
      if (instr.op === 'MUL' && !evalOut.isError) {
        const stepsToShow = 2;
        const absB = Math.abs(Math.round(b));
        let partial = 0;
        for (let s = 1; s <= stepsToShow; s++) {
          partial = s === 1 ? Math.round(a * (absB & 1 ? 1 : Math.max(1, Math.floor(absB / 2)))) : evalOut.result;
          aluState = {
            activeOp: aluOp,
            a,
            b,
            out: partial,
            subText: s === 1 ? 'Shift & partial product' : 'Accumulate final product',
          };
          pushStep({
            phase: 'EXECUTE',
            instrIndex: idx,
            activeBlocks: ['CLK', 'ALU', 'SEQ'],
            pulses: [
              { traceId: 'clk_alu', type: 'clk', label: `T${s}`, bits: '↑' },
              { traceId: 'alu_internal_loop', type: 'data', label: s === 1 ? 'SHIFT+ADD' : fmtVal(evalOut.result), bits: toBin(Math.round(partial), bitWidth) },
              { traceId: 'ctrl_alu_op', type: 'ctrl', label: 'ACCUM', bits: '1' },
            ],
            narration:
              s === 1
                ? `Execute (MUL cycle 1): Multiplier shifts operand bits and accumulates partial products inside the ALU.`
                : `Execute (MUL cycle 2): Final partial sums collapse into ${fmtVal(evalOut.result)} inside the ALU accumulator.`,
          });
        }
      } else if ((instr.op === 'DIV' || instr.op === 'MOD') && !evalOut.isError) {
        aluState = { activeOp: aluOp, a, b, out: evalOut.result, subText: 'Shift & subtract loop' };
        pushStep({
          phase: 'EXECUTE',
          instrIndex: idx,
          activeBlocks: ['CLK', 'ALU', 'SEQ'],
          pulses: [
            { traceId: 'clk_alu', type: 'clk', label: 'DIV', bits: '↑' },
            { traceId: 'alu_internal_loop', type: 'data', label: 'SUB/SHIFT', bits: toBin(Math.round(evalOut.result), bitWidth) },
            { traceId: 'ctrl_alu_op', type: 'ctrl', label: 'TEST', bits: '1' },
          ],
          narration: `Execute (DIV cycle): Restoring divider shifts and subtracts divisor ${fmtVal(b)} from dividend ${fmtVal(a)}.`,
        });
      }

      // ALU settle & flags update
      flags = { ...evalOut.flags };
      aluState = {
        activeOp: aluOp,
        a,
        b,
        out: evalOut.result,
        subText: evalOut.isError ? 'TRAP: DIV/0' : `${fmtVal(a)} ${op} ${fmtVal(b)} = ${fmtVal(evalOut.result)}`,
      };
      pushStep({
        phase: 'EXECUTE',
        instrIndex: idx,
        activeBlocks: ['ALU', 'FLAGS'],
        pulses: [
          { traceId: 'alu_to_flags', type: evalOut.isError ? 'err' : 'wb', label: `Z${flags.Z} C${flags.C} N${flags.N} V${flags.V}`, bits: `${flags.Z}${flags.C}${flags.N}${flags.V}` },
          { traceId: 'alu_internal_loop', type: evalOut.isError ? 'err' : 'data', label: evalOut.isError ? 'ERR' : fmtVal(evalOut.result), bits: toBin(evalOut.maskedLow, bitWidth) },
        ],
        narration: evalOut.isError
          ? evalOut.errorMsg
          : `Execute: ALU ${aluOp} computes ${fmtVal(evalOut.result)} (${toBin(evalOut.maskedLow, bitWidth)}) and latches status flags [Z=${flags.Z}, C=${flags.C}, N=${flags.N}, V=${flags.V}].`,
      });

      // Write ALU output into R2
      if (!evalOut.isError) {
        regs[2] = evalOut.result;
        pushStep({
          phase: 'WRITEBACK',
          instrIndex: idx,
          activeBlocks: ['ALU', 'REGS', 'R2'],
          pulses: [
            { traceId: 'alu_to_bus', type: 'wb', label: fmtVal(evalOut.result), bits: toBin(evalOut.maskedLow, bitWidth) },
            { traceId: 'bus_to_r2', type: 'wb', label: `R2=${fmtVal(evalOut.result)}`, bits: toBin(evalOut.maskedLow, bitWidth) },
            { traceId: 'ctrl_reg_we', type: 'ctrl', label: 'WE R2', bits: '1' },
          ],
          narration: `Writeback: ALU result ${fmtVal(evalOut.result)} returns along the Data Bus and latches into temporary register R2.`,
        });
      }
    } else if (instr.op === 'STORE') {
      if (!evalOut.isError) {
        regs[3] = evalOut.result;
        memory[0x0E] = {
          addr: 0x0E,
          kind: 'out',
          label: 'OUT',
          value: evalOut.intResult,
          hex: toHex(evalOut.maskedLow, bitWidth === 8 ? 2 : 4),
          asm: `Result = ${fmtVal(evalOut.result)}`,
        };
        memory[0x0F] = {
          addr: 0x0F,
          kind: 'io',
          label: 'FLAG',
          value: (flags.Z << 3) | (flags.C << 2) | (flags.N << 1) | flags.V,
          hex: `Z${flags.Z}C${flags.C}`,
          asm: `Flags`,
        };
        pushStep({
          phase: 'MEMORY',
          instrIndex: idx,
          activeBlocks: ['R2', 'R3', 'REGS', 'MDR', 'MAR', 'RAM'],
          activeMemAddr: 0x0E,
          pulses: [
            { traceId: 'r2_to_bus', type: 'wb', label: fmtVal(evalOut.result), bits: toBin(evalOut.maskedLow, bitWidth) },
            { traceId: 'bus_to_r3', type: 'wb', label: `OUT=${fmtVal(evalOut.result)}`, bits: toBin(evalOut.maskedLow, bitWidth) },
            { traceId: 'bus_to_mdr', type: 'data', label: fmtVal(evalOut.result), bits: toBin(evalOut.maskedLow, bitWidth) },
            { traceId: 'mdr_to_ram', type: 'wb', label: `WR [0x0E]`, bits: toBin(evalOut.maskedLow, bitWidth) },
            { traceId: 'mar_to_ram', type: 'addr', label: '0x0E', bits: '1110' },
            { traceId: 'ctrl_mem_wr', type: 'ctrl', label: 'MEM_WR', bits: '1' },
          ],
          narration: `Memory: Result ${fmtVal(evalOut.result)} is latched into output register R3 and committed to RAM cell 0x0E.`,
        });
      }
    } else if (instr.op === 'HALT') {
      pushStep({
        phase: 'WRITEBACK',
        instrIndex: idx,
        activeBlocks: evalOut.isError ? ['SEQ', 'FLAGS', 'R3'] : ['SEQ', 'R3', 'FLAGS'],
        pulses: [
          { traceId: 'ctrl_halt', type: evalOut.isError ? 'err' : 'wb', label: evalOut.isError ? 'FAULT' : 'DONE', bits: evalOut.isError ? 'ERR' : 'OK' },
          { traceId: 'r3_to_output', type: evalOut.isError ? 'err' : 'wb', label: evalOut.isError ? 'DIV/0' : fmtVal(evalOut.result), bits: toBin(evalOut.maskedLow, bitWidth) },
        ],
        narration: evalOut.isError
          ? `Halt (Fault): Execution aborted safely due to divide-by-zero exception.`
          : `Halt: Execution complete in ${cycle + 1} micro-cycles. Output port displays ${fmtVal(evalOut.result)}${flags.C ? ' (Carry flag asserted!)' : ''}.`,
        isDone: true,
      });
    }
  });

  const totalSteps = steps.length;
  for (const s of steps) {
    s.totalSteps = totalSteps;
  }

  return {
    compiled,
    evalOut,
    steps,
  };
}
