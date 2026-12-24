/**
 * Educational 16-bit Instruction Set Architecture (SP-8/16)
 * Encodes calculator arithmetic into real machine-style instructions
 * with opcode bits, operands, hex representation, and disassembly.
 */

export const OPCODES = {
  NOP:   { code: 0x0, bits: '0000', mnemonic: 'NOP',   aluOp: null,         desc: 'No operation' },
  LOADI: { code: 0x1, bits: '0001', mnemonic: 'LOADI', aluOp: null,         desc: 'Load immediate value into register' },
  MOV:   { code: 0x2, bits: '0010', mnemonic: 'MOV',   aluOp: null,         desc: 'Copy value between registers' },
  ADD:   { code: 0x3, bits: '0011', mnemonic: 'ADD',   aluOp: 'adder',      desc: 'Binary ripple-carry addition' },
  SUB:   { code: 0x4, bits: '0100', mnemonic: 'SUB',   aluOp: 'subtractor', desc: 'Two’s-complement subtraction' },
  MUL:   { code: 0x5, bits: '0101', mnemonic: 'MUL',   aluOp: 'multiplier', desc: 'Shift-and-add multiplication' },
  DIV:   { code: 0x6, bits: '0110', mnemonic: 'DIV',   aluOp: 'divider',    desc: 'Restoring division loop' },
  MOD:   { code: 0x7, bits: '0111', mnemonic: 'MOD',   aluOp: 'modulo',     desc: 'Remainder after integer division' },
  NEG:   { code: 0x8, bits: '1000', mnemonic: 'NEG',   aluOp: 'subtractor', desc: 'Two’s-complement sign inversion' },
  STORE: { code: 0x9, bits: '1001', mnemonic: 'STORE', aluOp: null,         desc: 'Store register to output memory' },
  HALT:  { code: 0xF, bits: '1111', mnemonic: 'HALT',  aluOp: null,         desc: 'End execution cycle' },
};

export const REG_NAMES = ['R0', 'R1', 'R2', 'R3'];
export const REG_ROLES = {
  R0: 'ACC',
  R1: 'OPB',
  R2: 'TMP',
  R3: 'OUT',
};

export function toBin(value, width = 8) {
  const mask = width >= 32 ? 0xffffffff : (1 << width) - 1;
  const masked = (Math.trunc(value) & mask) >>> 0;
  return masked.toString(2).padStart(width, '0');
}

export function toHex(value, digits = 2) {
  const mask = digits * 4 >= 32 ? 0xffffffff : (1 << (digits * 4)) - 1;
  const masked = (Math.trunc(value) & mask) >>> 0;
  return '0x' + masked.toString(16).toUpperCase().padStart(digits, '0');
}

export function formatBinGrouped(bits) {
  if (bits.length <= 4) return bits;
  return bits.match(/.{1,4}/g).join(' ');
}

export function operatorToOpcode(op) {
  switch (op) {
    case '+': return 'ADD';
    case '-':
    case '−': return 'SUB';
    case '*':
    case '×': return 'MUL';
    case '/':
    case '÷': return 'DIV';
    case '%': return 'MOD';
    default:  return 'ADD';
  }
}

export function encodeInstruction(instr) {
  const opMeta = OPCODES[instr.op] || OPCODES.NOP;
  const rd = (instr.rd ?? 0) & 0x3;
  const imm = (Math.trunc(instr.imm ?? 0) & 0xFF);
  // 16-bit instruction word: [4-bit opcode][2-bit rd][2-bit rs][8-bit imm]
  const rs = (instr.rs ?? 0) & 0x3;
  const word = ((opMeta.code & 0xF) << 12) | (rd << 10) | (rs << 8) | imm;
  return {
    word,
    hex: toHex(word, 4),
    bin: toBin(word, 16),
    opcodeBits: opMeta.bits,
  };
}

/**
 * Compiles a calculator expression `{ a, op, b }` into a sequence of
 * authentic educational CPU instructions stored starting at RAM 0x00.
 */
export function compileExpression({ a, op, b }) {
  const opKey = operatorToOpcode(op);
  const intA = Math.round(a);
  const intB = Math.round(b);
  const hasFractions = !Number.isInteger(a) || !Number.isInteger(b);

  const instructions = [
    {
      addr: 0x00,
      op: 'LOADI',
      rd: 0,
      imm: intA,
      asm: `LOADI R0, #${formatNumShort(a)}`,
      comment: `Load operand A (${formatNumShort(a)}) into R0 accumulator`,
      displayValue: a,
    },
    {
      addr: 0x01,
      op: 'LOADI',
      rd: 1,
      imm: intB,
      asm: `LOADI R1, #${formatNumShort(b)}`,
      comment: `Load operand B (${formatNumShort(b)}) into R1`,
      displayValue: b,
    },
    {
      addr: 0x02,
      op: opKey,
      rd: 2,
      rs: 0,
      rt: 1,
      asm: `${opKey} R2, R0, R1`,
      comment: `${OPCODES[opKey].desc} using R0 and R1`,
    },
    {
      addr: 0x03,
      op: 'STORE',
      rd: 3,
      rs: 2,
      memAddr: 0x0E,
      asm: `STORE [0x0E], R2`,
      comment: `Commit result to output latch R3 & RAM[0x0E]`,
    },
    {
      addr: 0x04,
      op: 'HALT',
      asm: `HALT`,
      comment: `Stop instruction cycle until next input`,
    },
  ].map((instr) => ({
    ...instr,
    encoded: encodeInstruction(instr),
  }));

  // Build 16-cell memory map (0x00 .. 0x0F)
  const memory = Array.from({ length: 16 }, (_, addr) => {
    const instr = instructions.find((i) => i.addr === addr);
    if (instr) {
      return {
        addr,
        kind: 'code',
        label: instr.op,
        value: instr.encoded.word,
        hex: instr.encoded.hex,
        asm: instr.asm,
      };
    }
    if (addr === 0x0C) {
      return { addr, kind: 'data', label: 'OP_A', value: intA, hex: toHex(intA, 4), asm: 'Operand A' };
    }
    if (addr === 0x0D) {
      return { addr, kind: 'data', label: 'OP_B', value: intB, hex: toHex(intB, 4), asm: 'Operand B' };
    }
    if (addr === 0x0E) {
      return { addr, kind: 'out', label: 'OUT', value: 0, hex: '0x0000', asm: 'Output Port' };
    }
    if (addr === 0x0F) {
      return { addr, kind: 'io', label: 'FLAG', value: 0, hex: '0x0000', asm: 'Status Reg' };
    }
    return { addr, kind: 'empty', label: '--', value: 0, hex: '0x0000', asm: 'Free' };
  });

  return {
    expression: { a, op, b, intA, intB, opKey, hasFractions },
    instructions,
    memory,
  };
}

function formatNumShort(n) {
  if (!Number.isFinite(n)) return 'ERR';
  if (Number.isInteger(n)) return String(n);
  return String(Number(n.toFixed(4)));
}
