/**
 * Authentic WinGo Web Audio API synthesizer with mobile browser auto-unlock.
 * Zero external audio files — 100% deterministic, low-latency synthesis.
 */

class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private unlocked = false;
  private unlockListenersInstalled = false;

  // Strict per-event deduplication to prevent double beeps or overlapping glitches
  private lastCountdownKey: string | null = null;
  private lastCountdownAt = 0;
  private lastCloseChimeKey: string | null = null;
  private lastCloseChimeAt = 0;
  private lastResultSoundKey: string | null = null;
  private lastResultSoundAt = 0;

  private boundUnlockHandler: (() => void) | null = null;
  private boundVisibilityHandler: (() => void) | null = null;

  public setEnabled(enabled: boolean) {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    return this.ctx;
  }

  /**
   * Unlocks / resumes the Web AudioContext on a user gesture (required by Android Chrome,
   * iOS Safari, and installed PWAs). Plays a 1-sample silent buffer to fully prime playback.
   */
  public unlock = (): void => {
    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      if (!this.unlocked || ctx.state !== 'running') {
        // Play a 1-sample silent buffer so iOS / Android WebViews unlock audio output immediately
        const buffer = ctx.createBuffer(1, 1, 22050);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.start(0);
        this.unlocked = true;
      }
    } catch {
      // Ignore gesture restrictions; will retry on next user tap
    }
  };

  /**
   * Installs global first-tap / gesture unlock listeners once.
   * Also re-arms unlock when returning to a backgrounded mobile tab / PWA.
   */
  public installAutoUnlock(): () => void {
    if (typeof window === 'undefined') return () => {};
    if (this.unlockListenersInstalled) return () => {};

    this.unlockListenersInstalled = true;

    const gestureEvents: Array<keyof WindowEventMap> = [
      'pointerdown',
      'touchstart',
      'click',
      'keydown',
    ];

    const onUserGesture = () => {
      this.unlock();
      const ctx = this.ctx;
      if (!ctx) return;
      const detachIfRunning = () => {
        if (ctx.state === 'running' && this.unlocked) {
          gestureEvents.forEach((evt) =>
            window.removeEventListener(evt, onUserGesture, true)
          );
        }
      };
      if (ctx.state === 'running') {
        detachIfRunning();
      } else {
        ctx.resume().then(detachIfRunning).catch(() => {});
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (this.ctx && this.ctx.state !== 'running') {
          this.ctx.resume().catch(() => {});
          // Re-attach gesture listeners in case mobile OS requires a fresh tap after backgrounding
          gestureEvents.forEach((evt) =>
            window.addEventListener(evt, onUserGesture, {
              capture: true,
              passive: true,
            })
          );
        }
      }
    };

    this.boundUnlockHandler = onUserGesture;
    this.boundVisibilityHandler = onVisibilityChange;

    gestureEvents.forEach((evt) =>
      window.addEventListener(evt, onUserGesture, {
        capture: true,
        passive: true,
      })
    );
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      if (this.boundUnlockHandler) {
        gestureEvents.forEach((evt) =>
          window.removeEventListener(evt, this.boundUnlockHandler!, true)
        );
      }
      if (this.boundVisibilityHandler) {
        document.removeEventListener(
          'visibilitychange',
          this.boundVisibilityHandler
        );
      }
      this.unlockListenersInstalled = false;
    };
  }

  private getActiveContext(): AudioContext | null {
    if (!this.enabled) return null;
    const ctx = this.ensureContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  /**
   * Authentic WinGo 5-4-3-2-1 digital countdown tick/beep.
   * Crisp ~880 Hz sine + triangle pulse with fast attack and clean ~120ms decay.
   * Deduplicated by eventKey + timestamp so each second plays strictly ONCE.
   */
  public playCountdownBeep(eventKey?: string) {
    const nowMs = Date.now();
    if (eventKey && this.lastCountdownKey === eventKey) return;
    if (nowMs - this.lastCountdownAt < 250) return;

    const ctx = this.getActiveContext();
    if (!ctx) return;

    this.lastCountdownKey = eventKey ?? null;
    this.lastCountdownAt = nowMs;

    try {
      const now = ctx.currentTime;
      const duration = 0.12; // ~120ms crisp digital pulse

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.0001, now);
      masterGain.gain.linearRampToValueAtTime(0.22, now + 0.005); // 5ms click-free crisp attack
      masterGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      masterGain.connect(ctx.destination);

      // Primary 880 Hz clean digital sine body
      const sineOsc = ctx.createOscillator();
      const sineGain = ctx.createGain();
      sineOsc.type = 'sine';
      sineOsc.frequency.setValueAtTime(880, now);
      sineGain.gain.setValueAtTime(0.75, now);
      sineOsc.connect(sineGain);
      sineGain.connect(masterGain);

      // Layered 880 Hz triangle edge for authentic live-game digital clarity
      const triOsc = ctx.createOscillator();
      const triGain = ctx.createGain();
      triOsc.type = 'triangle';
      triOsc.frequency.setValueAtTime(880, now);
      triGain.gain.setValueAtTime(0.32, now);
      triOsc.connect(triGain);
      triGain.connect(masterGain);

      sineOsc.start(now);
      triOsc.start(now);
      sineOsc.stop(now + duration + 0.015);
      triOsc.stop(now + duration + 0.015);
    } catch {
      // Ignore autoplay errors before first tap
    }
  }

  /**
   * Distinct longer, higher-pitched confirmation bell/chime at 0 seconds (round close / reveal).
   * ~1320 Hz fundamental + ~1760 Hz harmonic chime with smooth 350ms decay.
   */
  public playRoundCloseChime(eventKey?: string) {
    const nowMs = Date.now();
    if (eventKey && this.lastCloseChimeKey === eventKey) return;
    if (nowMs - this.lastCloseChimeAt < 400) return;

    const ctx = this.getActiveContext();
    if (!ctx) return;

    this.lastCloseChimeKey = eventKey ?? null;
    this.lastCloseChimeAt = nowMs;

    try {
      const now = ctx.currentTime;
      const duration = 0.35; // Smooth 350ms bell decay

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.0001, now);
      masterGain.gain.linearRampToValueAtTime(0.26, now + 0.006); // Crisp bell strike
      masterGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      masterGain.connect(ctx.destination);

      // 1320 Hz (E6) bell fundamental
      const baseOsc = ctx.createOscillator();
      const baseGain = ctx.createGain();
      baseOsc.type = 'sine';
      baseOsc.frequency.setValueAtTime(1320, now);
      baseGain.gain.setValueAtTime(0.72, now);
      baseOsc.connect(baseGain);
      baseGain.connect(masterGain);

      // 1760 Hz (A6) bright harmonic chime
      const harmOsc = ctx.createOscillator();
      const harmGain = ctx.createGain();
      harmOsc.type = 'triangle';
      harmOsc.frequency.setValueAtTime(1760, now);
      harmGain.gain.setValueAtTime(0.36, now);
      harmGain.gain.exponentialRampToValueAtTime(0.05, now + duration);
      harmOsc.connect(harmGain);
      harmGain.connect(masterGain);

      // Subtle 2640 Hz bell shimmer for authentic digital chime polish
      const shimmerOsc = ctx.createOscillator();
      const shimmerGain = ctx.createGain();
      shimmerOsc.type = 'sine';
      shimmerOsc.frequency.setValueAtTime(2640, now);
      shimmerGain.gain.setValueAtTime(0.14, now);
      shimmerGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      shimmerOsc.connect(shimmerGain);
      shimmerGain.connect(masterGain);

      baseOsc.start(now);
      harmOsc.start(now);
      shimmerOsc.start(now);

      const stopAt = now + duration + 0.02;
      baseOsc.stop(stopAt);
      harmOsc.stop(stopAt);
      shimmerOsc.stop(now + 0.18);
    } catch {
      // Ignore autoplay errors before first tap
    }
  }

  /** Legacy alias kept for compatibility */
  public playTick(_urgent = false) {
    this.playCountdownBeep();
  }

  public playClick() {
    const ctx = this.getActiveContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(560, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.045);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.055);
    } catch {
      // Ignore
    }
  }

  public playBetConfirm() {
    const ctx = this.getActiveContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      [523.25, 659.25].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.07);
        gain.gain.setValueAtTime(0.07, now + i * 0.07);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.14);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.07);
        osc.stop(now + i * 0.07 + 0.15);
      });
    } catch {
      // Ignore
    }
  }

  /**
   * Celebratory ascending 4-note WinGo win chime / coin melody:
   * C5 -> E5 -> G5 -> C6 with bright triangle + sine harmonics and smooth sparkle decay.
   */
  public playWin(eventKey?: string) {
    const nowMs = Date.now();
    if (eventKey && this.lastResultSoundKey === eventKey) return;
    if (eventKey && nowMs - this.lastResultSoundAt < 200) return;

    const ctx = this.getActiveContext();
    if (!ctx) return;

    if (eventKey) {
      this.lastResultSoundKey = eventKey;
      this.lastResultSoundAt = nowMs;
    }

    try {
      const now = ctx.currentTime;
      const notes = [
        { freq: 523.25, offset: 0.0, dur: 0.19, peak: 0.14 }, // C5
        { freq: 659.25, offset: 0.085, dur: 0.19, peak: 0.15 }, // E5
        { freq: 783.99, offset: 0.17, dur: 0.22, peak: 0.16 }, // G5
        { freq: 1046.5, offset: 0.255, dur: 0.48, peak: 0.19 }, // C6 sparkle sustain
      ];

      notes.forEach(({ freq, offset, dur, peak }, idx) => {
        const start = now + offset;
        const noteGain = ctx.createGain();
        noteGain.gain.setValueAtTime(0.0001, start);
        noteGain.gain.linearRampToValueAtTime(peak, start + 0.006);
        noteGain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        noteGain.connect(ctx.destination);

        // Bright triangle main voice
        const triOsc = ctx.createOscillator();
        const triMix = ctx.createGain();
        triOsc.type = 'triangle';
        triOsc.frequency.setValueAtTime(freq, start);
        triMix.gain.setValueAtTime(0.72, start);
        triOsc.connect(triMix);
        triMix.connect(noteGain);

        // Clean octave sine harmonic for joyful coin/chime shimmer
        const harmOsc = ctx.createOscillator();
        const harmMix = ctx.createGain();
        harmOsc.type = 'sine';
        harmOsc.frequency.setValueAtTime(freq * 2, start);
        harmMix.gain.setValueAtTime(idx === 3 ? 0.34 : 0.24, start);
        harmMix.gain.exponentialRampToValueAtTime(0.02, start + dur);
        harmOsc.connect(harmMix);
        harmMix.connect(noteGain);

        triOsc.start(start);
        harmOsc.start(start);
        triOsc.stop(start + dur + 0.02);
        harmOsc.stop(start + dur + 0.02);
      });

      // Subtle high C7 sparkle tail on final coin chime
      const sparkleStart = now + 0.27;
      const sparkleOsc = ctx.createOscillator();
      const sparkleGain = ctx.createGain();
      sparkleOsc.type = 'sine';
      sparkleOsc.frequency.setValueAtTime(2093.0, sparkleStart);
      sparkleGain.gain.setValueAtTime(0.0001, sparkleStart);
      sparkleGain.gain.linearRampToValueAtTime(0.045, sparkleStart + 0.012);
      sparkleGain.gain.exponentialRampToValueAtTime(0.0001, sparkleStart + 0.38);
      sparkleOsc.connect(sparkleGain);
      sparkleGain.connect(ctx.destination);
      sparkleOsc.start(sparkleStart);
      sparkleOsc.stop(sparkleStart + 0.4);
    } catch {
      // Ignore autoplay errors
    }
  }

  /**
   * Soft, gentle descending 2-note loss tone:
   * E4 -> C4 at low volume with smooth quick fade-out (distinct, never harsh).
   */
  public playLoss(eventKey?: string) {
    const nowMs = Date.now();
    if (eventKey && this.lastResultSoundKey === eventKey) return;
    if (eventKey && nowMs - this.lastResultSoundAt < 200) return;

    const ctx = this.getActiveContext();
    if (!ctx) return;

    if (eventKey) {
      this.lastResultSoundKey = eventKey;
      this.lastResultSoundAt = nowMs;
    }

    try {
      const now = ctx.currentTime;
      const notes = [
        { freq: 329.63, offset: 0.0, dur: 0.17, peak: 0.075 }, // E4
        { freq: 261.63, offset: 0.135, dur: 0.26, peak: 0.068 }, // C4
      ];

      notes.forEach(({ freq, offset, dur, peak }) => {
        const start = now + offset;
        const noteGain = ctx.createGain();
        noteGain.gain.setValueAtTime(0.0001, start);
        noteGain.gain.linearRampToValueAtTime(peak, start + 0.014); // Soft gentle onset
        noteGain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        noteGain.connect(ctx.destination);

        // Warm pure sine primary tone
        const sineOsc = ctx.createOscillator();
        const sineMix = ctx.createGain();
        sineOsc.type = 'sine';
        sineOsc.frequency.setValueAtTime(freq, start);
        sineMix.gain.setValueAtTime(0.84, start);
        sineOsc.connect(sineMix);
        sineMix.connect(noteGain);

        // Very light triangle warmth
        const softTri = ctx.createOscillator();
        const triMix = ctx.createGain();
        softTri.type = 'triangle';
        softTri.frequency.setValueAtTime(freq, start);
        triMix.gain.setValueAtTime(0.16, start);
        softTri.connect(triMix);
        triMix.connect(noteGain);

        sineOsc.start(start);
        softTri.start(start);
        sineOsc.stop(start + dur + 0.02);
        softTri.stop(start + dur + 0.02);
      });
    } catch {
      // Ignore autoplay errors
    }
  }
}

export const soundEngine = new SoundEngine();
