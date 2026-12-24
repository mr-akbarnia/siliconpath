/**
 * Optional ultra-subtle Web Audio API micro-tick synthesizer.
 * Gives tactile hardware feedback on clock ticks, ALU bursts, and writeback.
 * Disabled by default until toggled by the user.
 */

export class HardwareAudio {
  constructor() {
    this.enabled = false;
    this.ctx = null;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    if (this.enabled && !this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.enabled && this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  playStep(phase, isError = false, isDone = false) {
    if (!this.enabled || !this.ctx) return;
    if (this.ctx.state === 'suspended') return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    if (isError) {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(88, now + 0.16);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    } else if (isDone) {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.08);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    } else {
      const freqMap = {
        FETCH: 290,
        DECODE: 360,
        EXECUTE: 440,
        MEMORY: 392,
        WRITEBACK: 520,
      };
      osc.type = 'triangle';
      const f = freqMap[phase] || 320;
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.92, now + 0.035);
      gain.gain.setValueAtTime(0.025, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    }

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  }
}
