/**
 * ============================================================================
 * CARRERA HACIA 2027 — MOTOR DE AUDIO CHIPTUNE 8-BIT (WEB AUDIO API)
 * ============================================================================
 * Efectos de sonido retro sintetizados sin archivos MP3 externos.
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

  playTone({ freq = 440, endFreq = null, duration = 0.1, type = 'square', gain = 0.085, delay = 0 }) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const vol = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);
    }
    vol.gain.setValueAtTime(0.0001, now);
    vol.gain.linearRampToValueAtTime(gain, now + 0.008);
    vol.gain.setValueAtTime(gain * 0.85, Math.max(now + 0.01, now + duration * 0.72));
    vol.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(vol);
    vol.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playJoin() {
    // Blip alegre de moneda / conexión 8-bit
    this.playTone({ freq: 523.25, duration: 0.065, type: 'square', gain: 0.065, delay: 0 });
    this.playTone({ freq: 659.25, duration: 0.075, type: 'square', gain: 0.065, delay: 0.06 });
    this.playTone({ freq: 1046.5, duration: 0.14, type: 'triangle', gain: 0.12, delay: 0.12 });
  }

  playTick() {
    // Clic sutil estilo 8-bit al seleccionar personaje u opciones de menú
    this.playTone({ freq: 660, endFreq: 880, duration: 0.04, type: 'square', gain: 0.045 });
  }

  playDiceTick() {
    const f = 320 + Math.random() * 260;
    this.playTone({ freq: f, endFreq: f * 0.65, duration: 0.045, type: 'square', gain: 0.05 });
  }

  playDiceLand() {
    this.playTone({ freq: 392, duration: 0.065, type: 'square', gain: 0.075, delay: 0 });
    this.playTone({ freq: 587.33, duration: 0.14, type: 'triangle', gain: 0.13, delay: 0.06 });
  }

  playStep(stepIndex = 0) {
    const scale = [392, 440, 493.88, 523.25, 587.33, 659.25, 783.99];
    const freq = scale[stepIndex % scale.length];
    this.playTone({ freq, endFreq: freq * 1.12, duration: 0.06, type: 'square', gain: 0.06 });
  }

  playCountdownTick(isGo = false) {
    if (isGo) {
      this.playTone({ freq: 880, duration: 0.14, type: 'square', gain: 0.08, delay: 0 });
      this.playTone({ freq: 1174.66, duration: 0.24, type: 'triangle', gain: 0.14, delay: 0.05 });
    } else {
      this.playTone({ freq: 440, duration: 0.07, type: 'square', gain: 0.065 });
    }
  }

  playChestOpen() {
    // Fanfarria retro de cofre / estrella Mario Party
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((n, idx) => {
      this.playTone({ freq: n, duration: 0.13 + (idx === 4 ? 0.18 : 0), type: idx % 2 === 0 ? 'square' : 'triangle', gain: 0.09, delay: idx * 0.065 });
    });
  }

  playGiftTeleport() {
    // Arpegio ascendente mágico 8-bit cuando salta el Cofre Móvil
    const notes = [587.33, 783.99, 987.77, 1174.66, 1567.98];
    notes.forEach((n, idx) => {
      this.playTone({ freq: n, duration: 0.075, type: 'square', gain: 0.06, delay: idx * 0.05 });
    });
  }

  playStealAlarm() {
    // Sirena pirata 8-bit
    for (let i = 0; i < 3; i++) {
      const base = i * 0.16;
      this.playTone({ freq: 740, endFreq: 370, duration: 0.13, type: 'sawtooth', gain: 0.075, delay: base });
    }
  }

  playFinalRoundAlarm() {
    // Alarma retro dramática de ÚLTIMA RONDA DE ROBOS
    const seq = [
      { f: 440, d: 0.11, t: 0.00 },
      { f: 440, d: 0.11, t: 0.13 },
      { f: 523.25, d: 0.11, t: 0.26 },
      { f: 659.25, d: 0.14, t: 0.39 },
      { f: 587.33, d: 0.14, t: 0.56 },
      { f: 880, d: 0.38, t: 0.72 }
    ];
    seq.forEach((n) => {
      this.playTone({ freq: n.f, duration: n.d, type: 'square', gain: 0.085, delay: n.t });
      this.playTone({ freq: n.f / 2, duration: n.d, type: 'triangle', gain: 0.09, delay: n.t });
    });
  }

  playLockClick() {
    this.playTone({ freq: 240, endFreq: 140, duration: 0.07, type: 'square', gain: 0.09, delay: 0 });
    this.playTone({ freq: 987.77, duration: 0.12, type: 'triangle', gain: 0.12, delay: 0.08 });
  }

  playEventCard() {
    this.playTone({ freq: 440, duration: 0.07, type: 'square', gain: 0.065, delay: 0 });
    this.playTone({ freq: 554.37, duration: 0.07, type: 'square', gain: 0.065, delay: 0.065 });
    this.playTone({ freq: 659.25, duration: 0.08, type: 'square', gain: 0.07, delay: 0.13 });
    this.playTone({ freq: 880, duration: 0.2, type: 'triangle', gain: 0.12, delay: 0.2 });
  }

  playBellFlash() {
    // Campanada arcade brillante
    this.playTone({ freq: 659.25, duration: 0.65, type: 'triangle', gain: 0.18, delay: 0 });
    this.playTone({ freq: 1318.51, duration: 0.45, type: 'square', gain: 0.065, delay: 0 });
    this.playTone({ freq: 1975.53, duration: 0.35, type: 'sine', gain: 0.07, delay: 0.01 });
  }

  playBuzzer() {
    this.playTone({ freq: 165, endFreq: 98, duration: 0.24, type: 'sawtooth', gain: 0.095 });
  }

  playVictoryFanfare() {
    const melody = [
      { f: 523.25, d: 0.11, t: 0.00 },
      { f: 659.25, d: 0.11, t: 0.11 },
      { f: 783.99, d: 0.11, t: 0.22 },
      { f: 1046.50, d: 0.24, t: 0.33 },
      { f: 783.99, d: 0.12, t: 0.59 },
      { f: 1046.50, d: 0.55, t: 0.72 },
      { f: 1318.51, d: 0.55, t: 0.72 }
    ];
    melody.forEach((n) => {
      this.playTone({ freq: n.f, duration: n.d, type: 'square', gain: 0.07, delay: n.t });
      this.playTone({ freq: n.f / 2, duration: n.d, type: 'triangle', gain: 0.09, delay: n.t });
    });
  }
}

export const soundEngine = new SoundEngine();
