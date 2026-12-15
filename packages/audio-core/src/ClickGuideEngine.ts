export type ClickSoundType = 'DIGITAL' | 'WOODBLOCK' | 'COWBELL' | 'SOFT_TICK';
export type SubdivisionType = 'QUARTER' | 'EIGHTH' | 'SIXTEENTH' | 'TRIPLET';

export class ClickGuideEngine {
  private ctx: AudioContext;
  private outputNode: AudioNode;
  private isRunning = false;
  private bpm = 120;
  private numerator = 4;
  private denominator = 4;
  private subdivision: SubdivisionType = 'QUARTER';
  private soundType: ClickSoundType = 'DIGITAL';
  private enabled = true;
  private nextNoteTime = 0;
  private currentStep = 0;
  private timerId: number | null = null;

  private readonly lookaheadMs = 25.0;
  private readonly scheduleAheadTimeSec = 0.12;

  constructor(ctx: AudioContext, outputNode: AudioNode) {
    this.ctx = ctx;
    this.outputNode = outputNode;
  }

  configure(params: {
    bpm?: number;
    timeSignature?: string;
    subdivision?: SubdivisionType;
    soundType?: ClickSoundType;
    enabled?: boolean;
  }) {
    if (params.bpm) this.bpm = Math.max(30, Math.min(300, params.bpm));
    if (params.timeSignature) {
      const [num, den] = params.timeSignature.split('/').map(Number);
      if (num && den) {
        this.numerator = num;
        this.denominator = den;
      }
    }
    if (params.subdivision) this.subdivision = params.subdivision;
    if (params.soundType) this.soundType = params.soundType;
    if (typeof params.enabled === 'boolean') this.enabled = params.enabled;
  }

  start(startTime?: number, countInBars = 0) {
    if (this.isRunning) this.stop();
    this.isRunning = true;
    this.currentStep = 0;
    this.nextNoteTime = startTime ?? this.ctx.currentTime + 0.02;

    if (countInBars > 0) {
      this.playCountIn(this.nextNoteTime, countInBars);
    }

    this.timerId = window.setInterval(() => this.scheduler(), this.lookaheadMs);
  }

  stop() {
    this.isRunning = false;
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private getSubdivisionFactor(): number {
    switch (this.subdivision) {
      case 'EIGHTH': return 2;
      case 'TRIPLET': return 3;
      case 'SIXTEENTH': return 4;
      default: return 1;
    }
  }

  private scheduler() {
    while (this.nextNoteTime < this.ctx.currentTime + this.scheduleAheadTimeSec) {
      this.scheduleStep(this.currentStep, this.nextNoteTime);
      this.advanceStep();
    }
  }

  private advanceStep() {
    const subFactor = this.getSubdivisionFactor();
    const beatDuration = (60.0 / this.bpm) * (4 / this.denominator);
    const stepDuration = beatDuration / subFactor;

    this.nextNoteTime += stepDuration;
    this.currentStep = (this.currentStep + 1) % (this.numerator * subFactor);
  }

  private scheduleStep(stepIndex: number, time: number) {
    if (!this.enabled) return;

    const subFactor = this.getSubdivisionFactor();
    const isMainBeat = stepIndex % subFactor === 0;
    const beatNumber = Math.floor(stepIndex / subFactor);
    const isDownbeat = stepIndex === 0;
    // Acento secundario en compases compuestos (6/8, 9/8, 12/8)
    const isCompoundAccent =
      (this.denominator === 8 && this.numerator % 3 === 0 && beatNumber % 3 === 0 && isMainBeat);

    this.triggerClickOscillator(time, isDownbeat, isCompoundAccent, isMainBeat);
  }

  private triggerClickOscillator(
    time: number,
    isDownbeat: boolean,
    isCompoundAccent: boolean,
    isMainBeat: boolean
  ) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    let freq = 800;
    let peakGain = 0.25;
    let decay = 0.035;

    if (this.soundType === 'DIGITAL') {
      freq = isDownbeat ? 1760 : isCompoundAccent ? 1320 : isMainBeat ? 1046.5 : 784;
      peakGain = isDownbeat ? 0.65 : isMainBeat ? 0.42 : 0.18;
      osc.type = 'sine';
    } else if (this.soundType === 'WOODBLOCK') {
      freq = isDownbeat ? 1150 : isMainBeat ? 860 : 640;
      peakGain = isDownbeat ? 0.75 : isMainBeat ? 0.48 : 0.2;
      osc.type = 'triangle';
      decay = 0.045;
    } else if (this.soundType === 'COWBELL') {
      freq = isDownbeat ? 845 : 560;
      peakGain = isDownbeat ? 0.6 : 0.35;
      osc.type = 'square';
      decay = 0.06;
    } else {
      freq = isDownbeat ? 900 : 600;
      peakGain = isDownbeat ? 0.45 : 0.25;
      osc.type = 'sine';
      decay = 0.02;
    }

    osc.frequency.setValueAtTime(freq, time);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peakGain, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

    osc.connect(gain);
    gain.connect(this.outputNode);

    osc.start(time);
    osc.stop(time + decay + 0.01);
  }

  // Síntesis vocal/tonal de conteo de entrada (1, 2, 3, 4) cuando no hay pista de guía grabada
  playCountIn(startTime: number, bars = 1) {
    const beatDuration = (60.0 / this.bpm) * (4 / this.denominator);
    const totalBeats = this.numerator * bars;
    for (let i = 0; i < totalBeats; i++) {
      const t = startTime + i * beatDuration;
      this.triggerClickOscillator(t, i % this.numerator === 0, false, true);
    }
  }

  // Anuncio de sección por síntesis de voz WebSpeech (fallback inteligente cuando no hay stem de guía)
  speakCue(text: string) {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.25;
      utterance.pitch = 1.05;
      window.speechSynthesis.speak(utterance);
    }
  }
}
