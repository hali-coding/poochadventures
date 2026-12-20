type Wave = OscillatorType;

/** Tiny synthesised sound effects, so no audio files are needed yet. */
export class Sfx {
  enabled = true;
  private ctx: AudioContext | null = null;

  /** Browsers only allow sound after the player has clicked or pressed something. */
  unlock(): void {
    this.ctx ??= new AudioContext();
    void this.ctx.resume();
  }

  private tone(from: number, to: number, length: number, volume: number, wave: Wave = "sine", delay = 0): void {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + length);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  private breath(length: number, volume: number, pitch: number, delay = 0): void {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const buffer = this.ctx.createBuffer(1, Math.ceil(this.ctx.sampleRate * length), this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / data.length);
    }
    const src = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    src.buffer = buffer;
    filter.type = "bandpass";
    filter.frequency.value = pitch;
    gain.gain.value = volume;
    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start(t);
  }

  jump = (): void => this.tone(300, 620, 0.16, 0.09, "triangle");
  land = (): void => this.tone(170, 80, 0.1, 0.12);
  roll = (): void => this.breath(0.28, 0.25, 700);
  dash = (): void => {
    this.breath(0.45, 0.4, 1300);
    this.tone(260, 780, 0.28, 0.06, "triangle");
  };
  tired = (): void => {
    this.tone(480, 210, 0.4, 0.07, "triangle");
    for (let i = 0; i < 3; i++) this.breath(0.17, 0.3, 1000, 0.3 + i * 0.32);
  };
  lockOn = (): void => {
    this.tone(660, 660, 0.07, 0.06);
    this.tone(990, 990, 0.1, 0.06, "sine", 0.07);
  };
  lockOff = (): void => this.tone(660, 440, 0.1, 0.05);
  oops = (): void => this.tone(560, 130, 0.5, 0.09, "triangle");
}
