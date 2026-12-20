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
  swing = (): void => this.breath(0.14, 0.3, 900);
  bop = (): void => {
    this.breath(0.09, 0.7, 320);
    this.tone(520, 260, 0.13, 0.1, "triangle");
  };
  block = (): void => {
    this.breath(0.1, 0.6, 220);
    this.tone(180, 240, 0.16, 0.12, "triangle");
  };
  hurt = (): void => this.tone(720, 420, 0.2, 0.09, "triangle");
  treat = (): void => {
    this.tone(784, 784, 0.08, 0.06);
    this.tone(1175, 1175, 0.12, 0.06, "sine", 0.06);
  };
  ball = (): void => this.tone(420, 700, 0.1, 0.07);
  throwBall = (): void => this.breath(0.16, 0.3, 1600);
  bounce = (strength: number): void => this.tone(260, 150, 0.08, 0.03 + 0.09 * strength);
  empty = (): void => this.tone(240, 200, 0.12, 0.06);
  notice = (): void => this.tone(500, 900, 0.14, 0.07, "square");
  love = (): void => {
    [660, 880, 1100].forEach((f, i) => this.tone(f, f * 1.05, 0.12, 0.05, "sine", i * 0.08));
  };
  snatch = (): void => {
    [620, 780, 620, 780].forEach((f, i) => this.tone(f, f * 0.9, 0.07, 0.05, "square", i * 0.07));
  };
  dizzy = (): void => {
    for (let i = 0; i < 5; i++) this.tone(700 - i * 70, 820 - i * 70, 0.14, 0.05, "sine", i * 0.13);
  };
  cheer = (): void => {
    [523, 587, 784, 698, 1047].forEach((f, i) => this.tone(f, f, 0.2, 0.07, "triangle", i * 0.11));
  };
  rest = (): void => {
    [440, 554, 659].forEach((f, i) => this.tone(f, f, 0.35, 0.06, "sine", i * 0.14));
  };
  nap = (): void => {
    [587, 494, 392, 330].forEach((f, i) => this.tone(f, f * 0.98, 0.4, 0.07, "sine", i * 0.26));
  };
  whistle = (): void => {
    [988, 1319, 1175, 1568].forEach((f, i) => this.tone(f, f * 1.02, 0.22, 0.07, "sine", i * 0.1));
  };
  chime = (): void => {
    [1047, 1319, 1568, 2093].forEach((f, i) => this.tone(f, f, 0.9, 0.05, "sine", 0.35 + i * 0.09));
  };
  shatter = (): void => {
    for (let i = 0; i < 7; i++) this.tone(1800 + Math.random() * 1800, 900, 0.14, 0.04, "triangle", i * 0.035);
  };
  click = (): void => this.tone(240, 180, 0.09, 0.14, "triangle");
  rumble = (): void => this.tone(95, 60, 0.7, 0.16, "triangle");
  scrape = (): void => this.breath(0.2, 0.25, 240);
  talk = (): void => this.tone(380 + Math.random() * 160, 420, 0.06, 0.05, "triangle");
  locked = (): void => {
    this.tone(200, 190, 0.08, 0.1, "square");
    this.tone(200, 190, 0.08, 0.1, "square", 0.12);
  };
  found = (): void => {
    [392, 494, 587, 740, 988].forEach((f, i) => this.tone(f, f, 0.26, 0.07, "triangle", i * 0.1));
  };
  bell = (): void => {
    for (const [f, v] of [[131, 0.2], [262, 0.12], [314, 0.08], [392, 0.06], [524, 0.05]] as const) this.tone(f, f * 0.995, 4, v);
  };
  sad = (): void => {
    [494, 440, 330].forEach((f, i) => this.tone(f, f * 0.94, 0.3, 0.06, "sine", i * 0.2));
  };
  inhale = (): void => this.breath(0.5, 0.25, 1500);
  huff = (): void => this.breath(0.6, 0.6, 500);
  yawn = (): void => {
    this.tone(300, 520, 0.4, 0.06, "triangle");
    this.tone(520, 190, 0.7, 0.06, "triangle", 0.38);
  };
  snore = (): void => this.tone(110, 90, 0.5, 0.06, "triangle");
  boing = (): void => {
    this.tone(160, 420, 0.12, 0.1, "triangle");
    this.tone(420, 220, 0.2, 0.07, "triangle", 0.1);
  };
  boom = (): void => {
    this.tone(150, 60, 0.45, 0.18, "triangle");
    this.breath(0.3, 0.4, 260);
  };
  sing = (): void => {
    [196, 247, 294, 392, 330, 294, 392].forEach((f, i) => this.tone(f, f * 1.01, 0.42, 0.08, "triangle", i * 0.45));
  };
  offkey = (): void => {
    [392, 277, 233].forEach((f, i) => this.tone(f, f * 0.8, 0.22, 0.08, "square", i * 0.16));
  };
  oops = (): void => this.tone(560, 130, 0.5, 0.09, "triangle");
}
