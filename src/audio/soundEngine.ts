export interface AudioSettings {
  bgmEnabled: boolean;
  sfxEnabled: boolean;
  speechEnabled: boolean;
  masterMuted: boolean;
}

export type CommentaryPriority = 'low' | 'medium' | 'high' | 'critical';
export type CrowdCheerLevel = 'medium' | 'high' | 'victory';

export const BGM_AUDIO_URL =
  (typeof window !== 'undefined' &&
    (window as unknown as { __BGM_DATA_URL__?: string }).__BGM_DATA_URL__) ||
  '/assets/aistudio/The_Final_Spin_5d743f6f.mp3';

function pickKoreanMaleVoice(voices: SpeechSynthesisVoice[]): {
  voice: SpeechSynthesisVoice | null;
  isExplicitFemale: boolean;
} {
  const koVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('ko'));
  if (koVoices.length === 0) {
    return { voice: null, isExplicitFemale: false };
  }

  const explicitMale = koVoices.find((v) =>
    /(injoon|hyunsu|minsu|minho|jinho|joon|bong|dong|male|남성|guy)/i.test(v.name),
  );
  if (explicitMale) {
    return { voice: explicitMale, isExplicitFemale: false };
  }

  const nonFemale = koVoices.find(
    (v) => !/(sunhi|heami|yuna|sora|jiyoung|jihye|female|여성)/i.test(v.name),
  );
  if (nonFemale) {
    return { voice: nonFemale, isExplicitFemale: false };
  }

  return { voice: koVoices[0], isExplicitFemale: true };
}

class MarathonSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private crowdBedGain: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private crowdBuffer: AudioBuffer | null = null;
  private crowdBedSource: AudioBufferSourceNode | null = null;
  private crowdBedFilter: BiquadFilterNode | null = null;

  private bgmAudio: HTMLAudioElement | null = null;
  private bgmSourceConnected = false;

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
  private lastFootstepTime = 0;

  // Free Web Speech API Korean male announcer state
  private availableVoices: SpeechSynthesisVoice[] = [];
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private speechSafetyTimer: number | null = null;
  private speechUnlocked = false;
  private ovationTimers: number[] = [];

  constructor() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.refreshVoices();
      window.speechSynthesis.addEventListener?.('voiceschanged', () => {
        this.refreshVoices();
      });
    }
  }

  private refreshVoices(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const list = window.speechSynthesis.getVoices();
      if (list && list.length > 0) {
        this.availableVoices = list;
      }
    } catch {
      // Ignore voice query errors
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

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.bgmGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.crowdBedGain = this.ctx.createGain();

      // Master dynamics limiter prevents distortion when gunshot, crowd roar, and footsteps peak together
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.setValueAtTime(-10, this.ctx.currentTime);
      limiter.knee.setValueAtTime(12, this.ctx.currentTime);
      limiter.ratio.setValueAtTime(8, this.ctx.currentTime);
      limiter.attack.setValueAtTime(0.003, this.ctx.currentTime);
      limiter.release.setValueAtTime(0.18, this.ctx.currentTime);

      this.bgmGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.crowdBedGain.connect(this.sfxGain);
      this.masterGain.connect(limiter);
      limiter.connect(this.ctx.destination);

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

  public unlockAudioAndSpeech(): void {
    this.ensureContext();
    this.refreshVoices();

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.resume();
        if (!this.speechUnlocked) {
          this.speechUnlocked = true;
          const warmup = new SpeechSynthesisUtterance('');
          warmup.lang = 'ko-KR';
          warmup.volume = 0;
          window.speechSynthesis.speak(warmup);
        }
      } catch {
        // Ignore speech unlock errors on restricted browsers
      }
    }
  }

  public updateSettings(next: AudioSettings): void {
    this.settings = { ...next };
    this.applyGains();
    if (!this.settings.speechEnabled || this.settings.masterMuted) {
      this.stopCommentarySpeech();
    }
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  private applyGains(): void {
    if (!this.ctx || !this.masterGain || !this.bgmGain || !this.sfxGain || !this.crowdBedGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const isDucking = this.isSpeaking;

    this.masterGain.gain.setTargetAtTime(this.settings.masterMuted ? 0 : 0.94, now, 0.04);
    const bgmTarget = this.settings.bgmEnabled && this.bgmRunning ? (isDucking ? 0.13 : 0.34) : 0;
    this.bgmGain.gain.setTargetAtTime(bgmTarget, now, 0.08);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxEnabled ? 1.15 : 0, now, 0.04);

    const bedTarget = this.finalSpurtActive ? (isDucking ? 0.18 : 0.36) : isDucking ? 0.12 : 0.24;
    this.crowdBedGain.gain.setTargetAtTime(bedTarget, now, 0.15);

    if (this.bgmAudio && !this.bgmSourceConnected) {
      this.bgmAudio.volume =
        this.settings.masterMuted || !this.settings.bgmEnabled || !this.bgmRunning
          ? 0
          : isDucking
            ? 0.13
            : 0.34;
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
    this.applyGains();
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
    this.applyGains();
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
    const dur = level === 'victory' ? 3.8 : level === 'high' ? 2.8 : 1.7;
    const peak = level === 'victory' ? 0.72 : level === 'high' ? 0.56 : 0.36;

    const src = ctx.createBufferSource();
    src.buffer = this.crowdBuffer;
    src.loop = true;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(540, now);
    bandpass.frequency.exponentialRampToValueAtTime(level === 'victory' ? 1160 : 940, now + dur * 0.35);
    bandpass.frequency.exponentialRampToValueAtTime(640, now + dur);
    bandpass.Q.setValueAtTime(0.66, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.18);
    gain.gain.setValueAtTime(peak * 0.9, now + dur * 0.5);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(bandpass);
    bandpass.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now, Math.random() * 1.2);
    src.stop(now + dur + 0.05);

    if ((level === 'high' || level === 'victory') && this.noiseBuffer) {
      const clapCount = level === 'victory' ? 38 : 20;
      for (let i = 0; i < clapCount; i++) {
        const t = now + 0.05 + (i / clapCount) * (dur * 0.85) + Math.random() * 0.05;
        const clapSrc = ctx.createBufferSource();
        clapSrc.buffer = this.noiseBuffer;

        const clapFilter = ctx.createBiquadFilter();
        clapFilter.type = 'bandpass';
        clapFilter.frequency.setValueAtTime(1400 + Math.random() * 1200, t);
        clapFilter.Q.setValueAtTime(1.6, t);

        const clapGain = ctx.createGain();
        clapGain.gain.setValueAtTime((level === 'victory' ? 0.16 : 0.13) + Math.random() * 0.07, t);
        clapGain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);

        clapSrc.connect(clapFilter);
        clapFilter.connect(clapGain);
        clapGain.connect(this.sfxGain);
        clapSrc.start(t);
        clapSrc.stop(t + 0.055);
      }
    }
  }

  public playCountdownBeep(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.settings.sfxEnabled || this.settings.masterMuted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    gain.gain.setValueAtTime(0.36, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.18);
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
    filter.frequency.setValueAtTime(1550, now);
    filter.Q.setValueAtTime(0.75, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(1.25, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.5);

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);
    oscGain.gain.setValueAtTime(1.15, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(oscGain);
    oscGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.25);

    this.triggerCrowdCheer('high');
  }

  public tickFootsteps(nowMs: number, avgSpeed: number): void {
    if (!this.settings.sfxEnabled || this.settings.masterMuted) return;
    const interval = Math.max(92, 260 - avgSpeed * 10);
    if (nowMs - this.lastFootstepTime < interval) return;
    this.lastFootstepTime = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    // Crisp track surface crunch (pack stride)
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(580 + Math.random() * 280, now);
    filter.Q.setValueAtTime(1.3, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22 + Math.random() * 0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.06);

    // Subtle low-end running footfall thud so steps cut cleanly through BGM
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(135 + Math.random() * 25, now);
    thud.frequency.exponentialRampToValueAtTime(54, now + 0.045);
    thudGain.gain.setValueAtTime(0.16, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    thud.connect(thudGain);
    thudGain.connect(this.sfxGain);
    thud.start(now);
    thud.stop(now + 0.055);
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

  public clearOvationTimers(): void {
    for (const id of this.ovationTimers) {
      window.clearTimeout(id);
    }
    this.ovationTimers = [];
  }

  public playPodiumOvation(): void {
    this.clearOvationTimers();
    this.triggerCrowdCheer('victory');
    const t1 = window.setTimeout(() => this.triggerCrowdCheer('victory'), 1500);
    const t2 = window.setTimeout(() => this.triggerCrowdCheer('high'), 3400);
    this.ovationTimers.push(t1, t2);
  }

  private clearSpeechSafetyTimer(): void {
    if (this.speechSafetyTimer !== null) {
      window.clearTimeout(this.speechSafetyTimer);
      this.speechSafetyTimer = null;
    }
  }

  public stopCommentarySpeech(): void {
    this.clearSpeechSafetyTimer();
    this.activeUtterance = null;
    this.isSpeaking = false;
    this.applyDucking();

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speechSynthesis cancel errors
      }
    }
  }

  public speakCommentary(
    text: string,
    priority: CommentaryPriority = 'medium',
    excitement: 'neutral' | 'exciting' | 'spurt' | 'victory' = 'neutral',
  ): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (!this.settings.speechEnabled || this.settings.masterMuted) return;

    const now = performance.now();
    const cooldownMs =
      priority === 'critical' ? 0 : priority === 'high' ? 1800 : priority === 'medium' ? 2800 : 4000;
    if (now - this.lastSpeechTime < cooldownMs) {
      return;
    }

    const interruptCurrent = priority === 'critical' || priority === 'high';
    if (this.isSpeaking && !interruptCurrent) {
      return;
    }

    this.lastSpeechTime = now;
    this.refreshVoices();

    try {
      const synth = window.speechSynthesis;
      if (interruptCurrent && (synth.speaking || synth.pending)) {
        synth.cancel();
      }
      synth.resume();

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'ko-KR';
      utterance.volume = 1.0;

      const { voice, isExplicitFemale } = pickKoreanMaleVoice(this.availableVoices);
      if (voice) {
        utterance.voice = voice;
      }

      // Rich Korean male sports announcer pitch & cadence
      const baseMalePitch = isExplicitFemale ? 0.72 : 0.88;
      utterance.pitch =
        excitement === 'victory'
          ? Math.min(1.0, baseMalePitch + 0.06)
          : excitement === 'spurt'
            ? Math.min(1.0, baseMalePitch + 0.04)
            : baseMalePitch;
      utterance.rate =
        excitement === 'spurt'
          ? 1.15
          : excitement === 'exciting' || excitement === 'victory'
            ? 1.11
            : 1.05;

      this.activeUtterance = utterance;
      this.clearSpeechSafetyTimer();
      this.speechSafetyTimer = window.setTimeout(() => {
        if (this.activeUtterance === utterance) {
          this.activeUtterance = null;
          this.isSpeaking = false;
          this.applyDucking();
        }
      }, 6500);

      utterance.onstart = () => {
        if (this.activeUtterance === utterance) {
          this.isSpeaking = true;
          this.applyDucking();
        }
      };

      const finish = () => {
        if (this.activeUtterance === utterance) {
          this.clearSpeechSafetyTimer();
          this.activeUtterance = null;
          this.isSpeaking = false;
          this.applyDucking();
        }
      };

      utterance.onend = finish;
      utterance.onerror = finish;

      synth.speak(utterance);
    } catch {
      this.isSpeaking = false;
      this.applyDucking();
    }
  }

  public stopAll(): void {
    this.clearOvationTimers();
    this.stopBgm();
    this.stopCommentarySpeech();
  }
}

export const soundEngine = new MarathonSoundEngine();
