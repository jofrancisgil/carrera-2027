/**
 * ============================================================================
 * CARRERA HACIA 2027 — MOTOR DE AUDIO SINTETIZADO (WEB AUDIO API)
 * ============================================================================
 * Genera efectos de sonido sin archivos MP3 externos.
 * Incluye botón discreto en pantalla para activar/silenciar y persistencia.
 */

const MUTE_STORAGE_KEY = 'carrera2027_muted';

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    try {
      this.muted = localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  isMuted() {
    return this.muted;
  }

  toggleMute() {
    this.muted = !this.muted;
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? '1' : '0');
    } catch {
      // Ignorar errores de almacenamiento
    }
    if (!this.muted) {
      this.unlock();
      this.playJoin();
    }
    return this.muted;
  }

  playTone({ freq = 440, endFreq = null, duration = 0.12, type = 'sine', gain = 0.14, delay = 0 }) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const vol = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    vol.gain.setValueAtTime(0.0001, now);
    vol.gain.linearRampToValueAtTime(gain, now + 0.012);
    vol.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(vol);
    vol.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playJoin() {
    this.playTone({ freq: 523.25, duration: 0.09, type: 'triangle', gain: 0.12, delay: 0 });
    this.playTone({ freq: 659.25, duration: 0.12, type: 'triangle', gain: 0.12, delay: 0.07 });
    this.playTone({ freq: 783.99, duration: 0.16, type: 'triangle', gain: 0.12, delay: 0.14 });
  }

  playDiceTick() {
    const f = 260 + Math.random() * 240;
    this.playTone({ freq: f, endFreq: f * 0.7, duration: 0.055, type: 'square', gain: 0.055 });
  }

  playDiceLand() {
    this.playTone({ freq: 392, duration: 0.08, type: 'triangle', gain: 0.15, delay: 0 });
    this.playTone({ freq: 587.33, duration: 0.18, type: 'triangle', gain: 0.17, delay: 0.07 });
  }

  playStep(stepIndex = 0) {
    const scale = [392, 440, 493.88, 523.25, 587.33, 659.25];
    const freq = scale[stepIndex % scale.length];
    this.playTone({ freq, endFreq: freq * 1.06, duration: 0.085, type: 'sine', gain: 0.13 });
  }

  playCountdownTick(isGo = false) {
    if (isGo) {
      this.playTone({ freq: 880, duration: 0.25, type: 'triangle', gain: 0.18 });
      this.playTone({ freq: 1174.66, duration: 0.28, type: 'sine', gain: 0.12, delay: 0.04 });
    } else {
      this.playTone({ freq: 440, duration: 0.09, type: 'sine', gain: 0.12 });
    }
  }

  playChestOpen() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone({ freq: n, duration: 0.22, type: 'triangle', gain: 0.15, delay: idx * 0.07 });
    });
  }

  playStealAlarm() {
    // Alarma festiva de robo (dos pulsos tipo sirena rápida)
    for (let i = 0; i < 3; i++) {
      const base = i * 0.19;
      this.playTone({ freq: 720, endFreq: 420, duration: 0.16, type: 'sawtooth', gain: 0.11, delay: base });
    }
  }

  playLockClick() {
    this.playTone({ freq: 240, endFreq: 160, duration: 0.08, type: 'square', gain: 0.12, delay: 0 });
    this.playTone({ freq: 987.77, duration: 0.14, type: 'triangle', gain: 0.14, delay: 0.09 });
  }

  playEventCard() {
    this.playTone({ freq: 440, duration: 0.1, type: 'sine', gain: 0.12, delay: 0 });
    this.playTone({ freq: 554.37, duration: 0.1, type: 'sine', gain: 0.12, delay: 0.08 });
    this.playTone({ freq: 659.25, duration: 0.12, type: 'sine', gain: 0.12, delay: 0.16 });
    this.playTone({ freq: 880, duration: 0.22, type: 'triangle', gain: 0.14, delay: 0.24 });
  }

  playBellFlash() {
    // Campanada de Nochevieja brillante
    this.playTone({ freq: 659.25, duration: 0.7, type: 'sine', gain: 0.2, delay: 0 });
    this.playTone({ freq: 1318.51, duration: 0.55, type: 'triangle', gain: 0.11, delay: 0 });
    this.playTone({ freq: 1975.53, duration: 0.4, type: 'sine', gain: 0.07, delay: 0.01 });
  }

  playBuzzer() {
    this.playTone({ freq: 155, endFreq: 110, duration: 0.24, type: 'sawtooth', gain: 0.14 });
  }

  playVictoryFanfare() {
    const melody = [
      { f: 523.25, d: 0.14, t: 0.00 },
      { f: 659.25, d: 0.14, t: 0.12 },
      { f: 783.99, d: 0.14, t: 0.24 },
      { f: 1046.50, d: 0.26, t: 0.36 },
      { f: 783.99, d: 0.14, t: 0.62 },
      { f: 1046.50, d: 0.55, t: 0.76 },
      { f: 1318.51, d: 0.55, t: 0.76 }
    ];
    melody.forEach((n) => {
      this.playTone({ freq: n.f, duration: n.d, type: 'triangle', gain: 0.16, delay: n.t });
    });
  }
}

export const soundEngine = new SoundEngine();
