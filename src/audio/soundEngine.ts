export interface AudioSettings {
  bgmEnabled: boolean;
  sfxEnabled: boolean;
  speechEnabled: boolean;
  masterMuted: boolean;
}

export type CommentaryPriority = 'low' | 'medium' | 'high' | 'critical';
export type CrowdCheerLevel = 'medium' | 'high' | 'victory';

export const BGM_AUDIO_URL = '/assets/aistudio/___20b7fb0a.mp3';
export const VOICE_ACTOR_AUDIO_URL = '/assets/aistudio/___7a6d75c3.mp3';

class MarathonSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private crowdBedGain: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private crowdBuffer: AudioBuffer | null = null;
  private crowdBedSource: AudioBufferSourceNode | null = null;
  private crowdBedFilter: BiquadFilterNode | null = null;

  private bgmAudio: HTMLAudioElement | null = null;
  private bgmSourceConnected = false;
  private voiceSampleAudio: HTMLAudioElement | null = null;
  private voiceSampleConnected = false;
  private previewEndedCallback: (() => void) | null = null;

  private settings: AudioSettings = {
    bgmEnabled: true,
    sfxEnabled: true,
    speechEnabled: true,
    masterMuted: false,
  };

  private bgmRunning = false;
  private finalSpurtActive = false;
  private lastSpeechTime = 0;
  private isSpeaking = false;
  private isPreviewPlaying = false;
  private lastFootstepTime = 0;
  private cachedKoreanMaleVoice: SpeechSynthesisVoice | null = null;
  private voicesHooked = false;

  private ensureVoicesListener(): void {
    if (this.voicesHooked || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    this.voicesHooked = true;
    this.refreshKoreanVoice();
    window.speechSynthesis.addEventListener?.('voiceschanged', () => {
      this.refreshKoreanVoice();
    });
  }

  private refreshKoreanVoice(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const voices = window.speechSynthesis.getVoices();
      const koVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('ko'));
      if (koVoices.length === 0) return;

      // Prioritize warm male Korean voices to match the attached voice actor sample
      const malePreferred = koVoices.find((v) =>
        /injoon|hyunsu|minho|joon|bong|male|남성/i.test(v.name),
      );
      if (malePreferred) {
        this.cachedKoreanMaleVoice = malePreferred;
        return;
      }

      const nonFemale = koVoices.find(
        (v) => !/sunhi|heami|yuna|jimin|seohyeon|sora|female|여성/i.test(v.name),
      );
      this.cachedKoreanMaleVoice = nonFemale ?? koVoices[0];
    } catch {
      // Ignore getVoices failures
    }
  }

  private ensureBgmElement(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.bgmAudio) {
      const el = new Audio(BGM_AUDIO_URL);
      el.loop = true;
      el.preload = 'auto';
      el.volume = 1;
      el.preservesPitch = true;
      this.bgmAudio = el;
    }
    return this.bgmAudio;
  }

  private ensureVoiceSampleElement(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.voiceSampleAudio) {
      const el = new Audio(VOICE_ACTOR_AUDIO_URL);
      el.loop = false;
      el.preload = 'auto';
      el.volume = 1;
      el.addEventListener('ended', () => {
        this.isPreviewPlaying = false;
        this.applyDucking();
        this.previewEndedCallback?.();
        this.previewEndedCallback = null;
      });
      this.voiceSampleAudio = el;
    }
    return this.voiceSampleAudio;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    this.ensureVoicesListener();

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.bgmGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.voiceGain = this.ctx.createGain();
      this.crowdBedGain = this.ctx.createGain();

      this.bgmGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.voiceGain.connect(this.masterGain);
      this.crowdBedGain.connect(this.sfxGain);
      this.masterGain.connect(this.ctx.destination);

      // Connect uploaded BGM audio track into Web Audio bgmGain
      const bgmEl = this.ensureBgmElement();
      if (bgmEl && !this.bgmSourceConnected) {
        try {
          const src = this.ctx.createMediaElementSource(bgmEl);
          src.connect(this.bgmGain);
          this.bgmSourceConnected = true;
        } catch {
          // Fallback to native element playback if media element source fails
        }
      }

      // Connect uploaded voice actor audio into Web Audio voiceGain
      const voiceEl = this.ensureVoiceSampleElement();
      if (voiceEl && !this.voiceSampleConnected) {
        try {
          const vSrc = this.ctx.createMediaElementSource(voiceEl);
          vSrc.connect(this.voiceGain);
          this.voiceSampleConnected = true;
        } catch {
          // Fallback to native element playback
        }
      }

      // 1s white noise buffer for starting gun, claps, and footsteps
      const sampleRate = this.ctx.sampleRate;
      const white = this.ctx.createBuffer(1, sampleRate, sampleRate);
      const wData = white.getChannelData(0);
      for (let i = 0; i < sampleRate; i++) {
        wData[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = white;

      // 3.5s smooth pink noise buffer for realistic stadium crowd roar
      const crowdLen = Math.floor(sampleRate * 3.5);
      const crowd = this.ctx.createBuffer(1, crowdLen, sampleRate);
      const cData = crowd.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < crowdLen; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.016898;
        cData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.085;
        b6 = w * 0.115926;
      }
      // Crossfade ends gently so looping has no audible seam
      const fadeSamples = Math.floor(sampleRate * 0.08);
      for (let i = 0; i < fadeSamples; i++) {
        const t = i / fadeSamples;
        cData[i] *= t;
        cData[crowdLen - 1 - i] *= t;
      }
      this.crowdBuffer = crowd;

      this.applyGains();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public updateSettings(next: AudioSettings): void {
    this.settings = { ...next };
    this.applyGains();
    if ((!this.settings.speechEnabled || this.settings.masterMuted) && typeof window !== 'undefined') {
      try {
        window.speechSynthesis?.cancel();
      } catch {
        // Ignore speech cancellation errors
      }
      this.isSpeaking = false;
      this.stopVoicePreview();
      this.applyDucking();
    }
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  private applyGains(): void {
    if (!this.ctx || !this.masterGain || !this.bgmGain || !this.sfxGain || !this.voiceGain || !this.crowdBedGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const isDucking = this.isSpeaking || this.isPreviewPlaying;

    this.masterGain.gain.setTargetAtTime(this.settings.masterMuted ? 0 : 0.88, now, 0.04);
    const bgmTarget = this.settings.bgmEnabled ? (isDucking ? 0.16 : 0.42) : 0;
    this.bgmGain.gain.setTargetAtTime(bgmTarget, now, 0.08);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxEnabled ? 0.78 : 0, now, 0.04);
    this.voiceGain.gain.setTargetAtTime(this.settings.speechEnabled ? 0.95 : 0, now, 0.04);

    const bedTarget = this.finalSpurtActive ? (isDucking ? 0.11 : 0.22) : isDucking ? 0.05 : 0.11;
    this.crowdBedGain.gain.setTargetAtTime(bedTarget, now, 0.15);

    if (this.bgmAudio && !this.bgmSourceConnected) {
      this.bgmAudio.volume = this.settings.masterMuted || !this.settings.bgmEnabled ? 0 : isDucking ? 0.16 : 0.42;
    }
  }

  private applyDucking(): void {
    this.applyGains();
  }

  public setFinalSpurtTempo(active: boolean): void {
    this.finalSpurtActive = active;
    if (this.bgmAudio) {
      this.bgmAudio.playbackRate = active ? 1.07 : 1.0;
    }
    if (this.crowdBedFilter && this.ctx) {
      this.crowdBedFilter.frequency.setTargetAtTime(active ? 860 : 580, this.ctx.currentTime, 0.35);
    }
    this.applyGains();
  }

  public startBgm(): void {
    const ctx = this.ensureContext();
    const bgmEl = this.ensureBgmElement();
    if (!this.bgmRunning) {
      this.bgmRunning = true;
      if (bgmEl) {
        bgmEl.playbackRate = this.finalSpurtActive ? 1.07 : 1.0;
        void bgmEl.play().catch(() => {});
      }
    }
    if (ctx) {
      this.startCrowdAmbience();
    }
  }

  public stopBgm(): void {
    this.bgmRunning = false;
    if (this.bgmAudio) {
      try {
        this.bgmAudio.pause();
        this.bgmAudio.currentTime = 0;
        this.bgmAudio.playbackRate = 1.0;
      } catch {
        // Ignore media reset errors
      }
    }
    this.stopCrowdAmbience();
  }

  private startCrowdAmbience(): void {
    if (!this.ctx || !this.crowdBuffer || !this.crowdBedGain || this.crowdBedSource) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.crowdBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(this.finalSpurtActive ? 860 : 580, this.ctx.currentTime);
    filter.Q.setValueAtTime(0.65, this.ctx.currentTime);

    src.connect(filter);
    filter.connect(this.crowdBedGain);
    src.start(0);

    this.crowdBedSource = src;
    this.crowdBedFilter = filter;
  }

  private stopCrowdAmbience(): void {
    if (this.crowdBedSource) {
      try {
        this.crowdBedSource.stop();
        this.crowdBedSource.disconnect();
      } catch {
        // Ignore stop errors
      }
      this.crowdBedSource = null;
      this.crowdBedFilter = null;
    }
  }

  public triggerCrowdCheer(level: CrowdCheerLevel = 'medium'): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.crowdBuffer || !this.settings.sfxEnabled || this.settings.masterMuted) {
      return;
    }

    const now = ctx.currentTime;
    const dur = level === 'victory' ? 3.4 : level === 'high' ? 2.4 : 1.5;
    const peak = level === 'victory' ? 0.46 : level === 'high' ? 0.34 : 0.22;

    // Stadium crowd roar swell
    const src = ctx.createBufferSource();
    src.buffer = this.crowdBuffer;
    src.loop = true;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(520, now);
    bandpass.frequency.exponentialRampToValueAtTime(level === 'victory' ? 1050 : 880, now + dur * 0.35);
    bandpass.frequency.exponentialRampToValueAtTime(600, now + dur);
    bandpass.Q.setValueAtTime(0.7, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.22);
    gain.gain.setValueAtTime(peak * 0.85, now + dur * 0.45);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(bandpass);
    bandpass.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now, Math.random() * 1.2);
    src.stop(now + dur + 0.05);

    // Layered hand-clap bursts on high / victory ovation
    if ((level === 'high' || level === 'victory') && this.noiseBuffer) {
      const clapCount = level === 'victory' ? 26 : 14;
      for (let i = 0; i < clapCount; i++) {
        const t = now + 0.08 + (i / clapCount) * (dur * 0.8) + Math.random() * 0.05;
        const clapSrc = ctx.createBufferSource();
        clapSrc.buffer = this.noiseBuffer;

        const clapFilter = ctx.createBiquadFilter();
        clapFilter.type = 'bandpass';
        clapFilter.frequency.setValueAtTime(1400 + Math.random() * 1100, t);
        clapFilter.Q.setValueAtTime(1.8, t);

        const clapGain = ctx.createGain();
        clapGain.gain.setValueAtTime(0.07 + Math.random() * 0.06, t);
        clapGain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);

        clapSrc.connect(clapFilter);
        clapFilter.connect(clapGain);
        clapGain.connect(this.sfxGain);
        clapSrc.start(t);
        clapSrc.stop(t + 0.05);
      }
    }
  }

  public playVoicePreview(onEnded?: () => void): boolean {
    const ctx = this.ensureContext();
    const el = this.ensureVoiceSampleElement();
    if (!el) return false;

    if (this.isPreviewPlaying) {
      this.stopVoicePreview();
      return false;
    }

    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    try {
      window.speechSynthesis?.cancel();
    } catch {
      // Ignore speech cancellation errors
    }

    this.previewEndedCallback = onEnded ?? null;
    this.isPreviewPlaying = true;
    this.applyDucking();
    el.currentTime = 0;
    void el.play().catch(() => {
      this.isPreviewPlaying = false;
      this.applyDucking();
      this.previewEndedCallback?.();
      this.previewEndedCallback = null;
    });
    return true;
  }

  public stopVoicePreview(): void {
    if (this.voiceSampleAudio) {
      try {
        this.voiceSampleAudio.pause();
        this.voiceSampleAudio.currentTime = 0;
      } catch {
        // Ignore stop errors
      }
    }
    this.isPreviewPlaying = false;
    this.previewEndedCallback?.();
    this.previewEndedCallback = null;
    this.applyDucking();
  }

  public playGunshot(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return;
    if (!this.settings.sfxEnabled || this.settings.masterMuted) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.Q.setValueAtTime(0.8, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(1.0, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.45);

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.16);
    oscGain.gain.setValueAtTime(0.9, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(oscGain);
    oscGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.22);

    // Crowd erupts at the starting gun
    this.triggerCrowdCheer('high');
  }

  public tickFootsteps(nowMs: number, avgSpeed: number): void {
    if (!this.settings.sfxEnabled || this.settings.masterMuted) return;
    const interval = Math.max(105, 290 - avgSpeed * 10);
    if (nowMs - this.lastFootstepTime < interval) return;
    this.lastFootstepTime = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520 + Math.random() * 240, now);
    filter.Q.setValueAtTime(1.5, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.05);
  }

  public playLeadChangeChime(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.settings.sfxEnabled || this.settings.masterMuted) return;
    const now = ctx.currentTime;
    [587.33, 880.0].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.07);
      gain.gain.setValueAtTime(0.24, now + i * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.22);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(now + i * 0.07);
      osc.stop(now + i * 0.07 + 0.24);
    });
    this.triggerCrowdCheer('medium');
  }

  public playFinalSpurtAlert(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.settings.sfxEnabled || this.settings.masterMuted) return;
    const now = ctx.currentTime;
    [440, 554.37, 659.25, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + i * 0.08);
      gain.gain.setValueAtTime(0.16, now + i * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.25);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.27);
    });
    this.triggerCrowdCheer('high');
  }

  public playFirstFinishFanfare(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.settings.sfxEnabled || this.settings.masterMuted) return;
    const now = ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.09;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.3, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.68);
    });
    this.triggerCrowdCheer('victory');
  }

  public playPodiumOvation(): void {
    this.triggerCrowdCheer('victory');
  }

  public speakCommentary(text: string, priority: CommentaryPriority = 'medium'): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (!this.settings.speechEnabled || this.settings.masterMuted) return;
    if (this.isPreviewPlaying) return;

    this.ensureVoicesListener();

    const now = performance.now();
    const cooldownMs = priority === 'critical' ? 0 : priority === 'high' ? 2100 : 3500;
    if (now - this.lastSpeechTime < cooldownMs) {
      return;
    }

    if (this.isSpeaking && priority !== 'critical' && priority !== 'high') {
      return;
    }

    try {
      if (priority === 'critical' || priority === 'high') {
        window.speechSynthesis.cancel();
      }
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'ko-KR';
      if (this.cachedKoreanMaleVoice) {
        utter.voice = this.cachedKoreanMaleVoice;
      }
      // Warm, relaxed, articulate Korean male baritone delivery matching voice actor sample
      utter.pitch = 0.92;
      utter.rate = priority === 'critical' ? 1.12 : priority === 'high' ? 1.09 : 1.04;
      utter.volume = 0.96;

      utter.onstart = () => {
        this.isSpeaking = true;
        this.applyDucking();
      };
      utter.onend = () => {
        this.isSpeaking = false;
        this.applyDucking();
      };
      utter.onerror = () => {
        this.isSpeaking = false;
        this.applyDucking();
      };

      this.lastSpeechTime = now;
      window.speechSynthesis.speak(utter);
    } catch {
      this.isSpeaking = false;
      this.applyDucking();
    }
  }

  public stopAll(): void {
    this.stopBgm();
    this.stopVoicePreview();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    this.isSpeaking = false;
    this.applyDucking();
  }
}

export const soundEngine = new MarathonSoundEngine();
