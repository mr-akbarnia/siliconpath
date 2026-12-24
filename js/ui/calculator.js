/**
 * Tactile Left-Side Calculator Module.
 * Supports mouse clicks, full keyboard shortcuts, live binary/hex preview,
 * quick preset expressions, and commits calculations to the simulated CPU.
 */

import { toBin, toHex, formatBinGrouped } from '../core/isa.js';

export class CalculatorPanel {
  constructor(rootEl, { onExecute, onClear, bitWidthGetter } = {}) {
    this.rootEl = rootEl;
    this.onExecute = onExecute || (() => {});
    this.onClear = onClear || (() => {});
    this.bitWidthGetter = bitWidthGetter || (() => 8);

    this.operandA = null;
    this.operator = null;
    this.currentInput = '0';
    this.shouldResetInput = false;
    this.expressionText = '';
    this.status = 'idle'; // 'idle' | 'running' | 'done' | 'error'
    this.lastResult = null;
    this.history = [];

    this.render();
    this.bindEvents();
    this.updateDisplay();
  }

  render() {
    this.rootEl.innerHTML = `
      <div class="calc-shell" aria-label="Calculator input panel">
        <div class="calc-display" role="region" aria-label="Calculator display" aria-live="polite">
          <div class="calc-display-top">
            <span class="calc-expr" data-el="expr"></span>
            <span class="calc-state" data-el="state">READY</span>
          </div>
          <div class="calc-value" data-el="value">0</div>
          <div class="calc-radix" data-el="radix">
            <span>BIN <code data-el="bin">0000 0000</code></span>
            <span>HEX <code data-el="hex">0x00</code></span>
          </div>
        </div>

        <div class="calc-presets" aria-label="Example calculations">
          <span class="presets-label">Try</span>
          <button type="button" class="preset-btn" data-preset="12,+,7">12 + 7</button>
          <button type="button" class="preset-btn" data-preset="9,×,6">9 × 6</button>
          <button type="button" class="preset-btn" data-preset="42,÷,6">42 ÷ 6</button>
          <button type="button" class="preset-btn" data-preset="25,−,18">25 − 18</button>
          <button type="button" class="preset-btn" data-preset="255,+,1">255 + 1</button>
          <button type="button" class="preset-btn preset-fault" data-preset="8,÷,0">8 ÷ 0</button>
        </div>

        <div class="calc-keypad" role="group" aria-label="Calculator keypad">
          <button type="button" class="key key-util" data-action="clear" aria-label="Clear all">C</button>
          <button type="button" class="key key-util" data-action="negate" aria-label="Toggle sign">±</button>
          <button type="button" class="key key-util" data-op="%">%</button>
          <button type="button" class="key key-op" data-op="÷" aria-label="Divide">÷</button>

          <button type="button" class="key" data-digit="7">7</button>
          <button type="button" class="key" data-digit="8">8</button>
          <button type="button" class="key" data-digit="9">9</button>
          <button type="button" class="key key-op" data-op="×" aria-label="Multiply">×</button>

          <button type="button" class="key" data-digit="4">4</button>
          <button type="button" class="key" data-digit="5">5</button>
          <button type="button" class="key" data-digit="6">6</button>
          <button type="button" class="key key-op" data-op="−" aria-label="Subtract">−</button>

          <button type="button" class="key" data-digit="1">1</button>
          <button type="button" class="key" data-digit="2">2</button>
          <button type="button" class="key" data-digit="3">3</button>
          <button type="button" class="key key-op" data-op="+" aria-label="Add">+</button>

          <button type="button" class="key key-wide" data-digit="0">0</button>
          <button type="button" class="key" data-action="decimal" aria-label="Decimal point">.</button>
          <button type="button" class="key key-eq" data-action="equals" aria-label="Run calculation on CPU">=</button>
        </div>
      </div>
    `;

    this.els = {
      expr: this.rootEl.querySelector('[data-el="expr"]'),
      state: this.rootEl.querySelector('[data-el="state"]'),
      value: this.rootEl.querySelector('[data-el="value"]'),
      bin: this.rootEl.querySelector('[data-el="bin"]'),
      hex: this.rootEl.querySelector('[data-el="hex"]'),
    };
  }

  bindEvents() {
    this.rootEl.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;

      if (btn.dataset.digit !== undefined) {
        this.inputDigit(btn.dataset.digit);
      } else if (btn.dataset.op) {
        this.inputOperator(btn.dataset.op);
      } else if (btn.dataset.action === 'decimal') {
        this.inputDecimal();
      } else if (btn.dataset.action === 'clear') {
        this.clear();
      } else if (btn.dataset.action === 'negate') {
        this.negate();
      } else if (btn.dataset.action === 'equals') {
        this.equals();
      } else if (btn.dataset.preset) {
        const [a, op, b] = btn.dataset.preset.split(',');
        this.runPreset(Number(a), op, Number(b));
      }
    });

    window.addEventListener('keydown', (e) => {
      // Ignore keyboard shortcuts if typing in an input
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      if (e.key >= '0' && e.key <= '9') {
        this.inputDigit(e.key);
      } else if (e.key === '.') {
        this.inputDecimal();
      } else if (e.key === '+') {
        this.inputOperator('+');
      } else if (e.key === '-') {
        this.inputOperator('−');
      } else if (e.key === '*') {
        this.inputOperator('×');
      } else if (e.key === '/') {
        e.preventDefault();
        this.inputOperator('÷');
      } else if (e.key === '%') {
        this.inputOperator('%');
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        this.equals();
      } else if (e.key === 'Backspace') {
        this.backspace();
      } else if (e.key === 'Escape') {
        this.clear();
      }
    });
  }

  runPreset(a, op, b) {
    this.operandA = a;
    this.operator = op;
    this.currentInput = String(b);
    this.shouldResetInput = true;
    this.expressionText = `${a} ${op} ${b} =`;
    this.status = 'running';
    this.updateDisplay();
    this.onExecute({ a, op, b });
  }

  inputDigit(d) {
    if (this.shouldResetInput || this.status === 'done' || this.status === 'error') {
      this.currentInput = d;
      this.shouldResetInput = false;
      if (this.status === 'done' || this.status === 'error') {
        this.operandA = null;
        this.operator = null;
        this.expressionText = '';
      }
      this.status = 'idle';
    } else if (this.currentInput === '0') {
      this.currentInput = d;
    } else if (this.currentInput.length < 10) {
      this.currentInput += d;
    }
    this.updateDisplay();
  }

  inputDecimal() {
    if (this.shouldResetInput || this.status === 'done' || this.status === 'error') {
      this.currentInput = '0.';
      this.shouldResetInput = false;
      this.status = 'idle';
    } else if (!this.currentInput.includes('.')) {
      this.currentInput += '.';
    }
    this.updateDisplay();
  }

  inputOperator(op) {
    const val = parseFloat(this.currentInput);
    if (!Number.isFinite(val)) return;

    if (this.operandA !== null && this.operator && !this.shouldResetInput && this.status !== 'done') {
      // Trigger pending operation immediately on CPU
      const prevA = this.operandA;
      const prevOp = this.operator;
      this.expressionText = `${prevA} ${prevOp} ${val} =`;
      this.operandA = val;
      this.operator = op;
      this.shouldResetInput = true;
      this.status = 'running';
      this.updateDisplay();
      this.onExecute({ a: prevA, op: prevOp, b: val });
      return;
    }

    this.operandA = val;
    this.operator = op;
    this.shouldResetInput = true;
    this.expressionText = `${val} ${op}`;
    this.status = 'idle';
    this.highlightOperator(op);
    this.updateDisplay();
  }

  negate() {
    const val = parseFloat(this.currentInput);
    if (!Number.isFinite(val) || val === 0) return;
    this.currentInput = String(-val);
    this.updateDisplay();
  }

  backspace() {
    if (this.shouldResetInput || this.status === 'running') return;
    if (this.currentInput.length <= 1 || (this.currentInput.length === 2 && this.currentInput.startsWith('-'))) {
      this.currentInput = '0';
    } else {
      this.currentInput = this.currentInput.slice(0, -1);
    }
    this.updateDisplay();
  }

  clear() {
    this.operandA = null;
    this.operator = null;
    this.currentInput = '0';
    this.shouldResetInput = false;
    this.expressionText = '';
    this.status = 'idle';
    this.highlightOperator(null);
    this.updateDisplay();
    this.onClear();
  }

  equals() {
    if (this.operandA === null || !this.operator) {
      // Run identity op (+ 0) so pressing = on a single number still visualizes register load!
      const val = parseFloat(this.currentInput);
      if (Number.isFinite(val)) {
        this.runPreset(val, '+', 0);
      }
      return;
    }
    const a = this.operandA;
    const op = this.operator;
    const b = parseFloat(this.currentInput);
    if (!Number.isFinite(b)) return;

    this.expressionText = `${a} ${op} ${b} =`;
    this.shouldResetInput = true;
    this.status = 'running';
    this.highlightOperator(null);
    this.updateDisplay();
    this.onExecute({ a, op, b });
  }

  setRunning() {
    this.status = 'running';
    this.updateDisplay();
  }

  commitResult(result, isError = false) {
    if (isError) {
      this.currentInput = 'ERR';
      this.status = 'error';
      this.operandA = null;
      this.operator = null;
    } else {
      const formatted = Number.isInteger(result) ? String(result) : String(Number(result.toPrecision(10)));
      this.currentInput = formatted;
      this.operandA = result;
      this.operator = null;
      this.status = 'done';
      this.lastResult = result;
    }
    this.shouldResetInput = true;
    this.updateDisplay();
  }

  highlightOperator(activeOp) {
    this.rootEl.querySelectorAll('.key-op').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.op === activeOp);
    });
  }

  updateDisplay() {
    const bitWidth = this.bitWidthGetter();
    this.els.expr.textContent = this.expressionText || 'Ready';
    this.els.value.textContent = this.currentInput;
    this.els.value.classList.toggle('is-running', this.status === 'running');
    this.els.value.classList.toggle('is-error', this.status === 'error');
    this.els.value.classList.toggle('is-done', this.status === 'done');

    const stateLabels = {
      idle: 'READY',
      running: 'RUNNING',
      done: 'COMMITTED',
      error: 'FAULT',
    };
    this.els.state.textContent = stateLabels[this.status] || 'READY';
    this.els.state.dataset.state = this.status;

    const num = parseFloat(this.currentInput);
    if (Number.isFinite(num)) {
      const intVal = Math.trunc(num);
      const showBits = Math.abs(intVal) > 255 || bitWidth === 16 ? 16 : 8;
      this.els.bin.textContent = formatBinGrouped(toBin(intVal, showBits));
      this.els.hex.textContent = toHex(intVal, showBits === 16 ? 4 : 2);
    } else {
      this.els.bin.textContent = '---- ----';
      this.els.hex.textContent = 'ERR';
    }
  }
}
