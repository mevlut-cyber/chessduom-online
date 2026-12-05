/**
 * ChessDuoM Arena — Web Audio API Sentezlenmiş Satranç Ses Motoru
 * Harici ses dosyası (mp3/wav) kullanmadan gerçekçi ahşap taş, alma, rok,
 * terfi, şah, mat ve düşük süre sesleri üretir.
 */

class ChessSoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    if (!this.noiseBuffer && this.ctx) {
      const length = Math.floor(this.ctx.sampleRate * 0.15);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.25));
      }
      this.noiseBuffer = buffer;
    }

    return this.ctx;
  }

  public setMuted(value: boolean): void {
    this.muted = value;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /** Gerçekçi ahşap satranç taşı tıklama sesi */
  private triggerWoodTap(
    ctx: AudioContext,
    startTime: number,
    options: {
      pitchStart: number;
      pitchEnd: number;
      bodyGain: number;
      clickFreq: number;
      clickGain: number;
      duration: number;
    }
  ): void {
    // 1. Ahşap gövde rezonansı (kısa frekans düşüşlü üçgen/sinüs)
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(options.pitchStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(40, options.pitchEnd),
      startTime + options.duration
    );

    oscGain.gain.setValueAtTime(0.0001, startTime);
    oscGain.gain.linearRampToValueAtTime(options.bodyGain, startTime + 0.004);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, startTime + options.duration);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + options.duration + 0.01);

    // 2. Yüzey teması (bant-geçişli kısa gürültü darbesi)
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(options.clickFreq, startTime);
      filter.Q.setValueAtTime(1.8, startTime);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.0001, startTime);
      noiseGain.gain.linearRampToValueAtTime(options.clickGain, startTime + 0.002);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.038);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noise.start(startTime);
      noise.stop(startTime + 0.05);
    }
  }

  /** Normal taş hamlesi */
  public playMove(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.triggerWoodTap(ctx, t, {
      pitchStart: 195,
      pitchEnd: 82,
      bodyGain: 0.28,
      clickFreq: 1350,
      clickGain: 0.24,
      duration: 0.065,
    });
  }

  /** Taş alma (daha tok ve vurgulu çift çarpışma) */
  public playCapture(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    // İlk taş devirme teması
    this.triggerWoodTap(ctx, t, {
      pitchStart: 280,
      pitchEnd: 105,
      bodyGain: 0.22,
      clickFreq: 2100,
      clickGain: 0.34,
      duration: 0.05,
    });

    // Hemen ardından taşın kareye oturması
    this.triggerWoodTap(ctx, t + 0.032, {
      pitchStart: 170,
      pitchEnd: 68,
      bodyGain: 0.34,
      clickFreq: 1150,
      clickGain: 0.28,
      duration: 0.08,
    });
  }

  /** Rok (şah + kale çift ahşap tıkırtısı) */
  public playCastle(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    this.triggerWoodTap(ctx, t, {
      pitchStart: 190,
      pitchEnd: 82,
      bodyGain: 0.26,
      clickFreq: 1300,
      clickGain: 0.22,
      duration: 0.06,
    });

    this.triggerWoodTap(ctx, t + 0.095, {
      pitchStart: 225,
      pitchEnd: 92,
      bodyGain: 0.28,
      clickFreq: 1550,
      clickGain: 0.25,
      duration: 0.07,
    });
  }

  /** Piyon terfisi (taş oturması + parlak altın çınlama) */
  public playPromote(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    this.triggerWoodTap(ctx, t, {
      pitchStart: 210,
      pitchEnd: 88,
      bodyGain: 0.26,
      clickFreq: 1500,
      clickGain: 0.22,
      duration: 0.07,
    });

    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 - E5 - G5 - C6
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const start = t + 0.02 + idx * 0.045;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  /** Şah çekme uyarısı */
  public playCheck(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    this.triggerWoodTap(ctx, t, {
      pitchStart: 205,
      pitchEnd: 84,
      bodyGain: 0.28,
      clickFreq: 1650,
      clickGain: 0.26,
      duration: 0.065,
    });

    // Dikkat çekici metalik ikili uyarı tonu
    const freqs = [660, 880];
    freqs.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const start = t + 0.025 + i * 0.055;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  }

  /** Şah mat veya maç sonu sesi */
  public playGameEnd(outcome: 'win' | 'loss' | 'draw'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const chord =
      outcome === 'win'
        ? [392.0, 493.88, 587.33, 783.99] // G majör yükselen zafer
        : outcome === 'loss'
          ? [392.0, 349.23, 311.13, 261.63] // İnen dramatik kapanış
          : [440.0, 493.88, 440.0]; // Dengeli beraberlik

    chord.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === chord.length - 1 ? 'triangle' : 'sine';
      const start = t + idx * 0.085;
      const dur = idx === chord.length - 1 ? 0.55 : 0.26;
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.13, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    });
  }

  /** Maç başlangıç sesi */
  public playGameStart(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    [330, 440].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const start = t + idx * 0.07;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.09, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.22);
    });
  }

  /** Düşük süre uyarısı (son 10 saniye) */
  public playLowTime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, t);
    osc.frequency.exponentialRampToValueAtTime(680, t + 0.07);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.09, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.1);
  }
}

export const soundEngine = new ChessSoundEngine();
