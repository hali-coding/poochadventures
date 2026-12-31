import type { Device } from "../input/input";
import type { Difficulty } from "../rules/difficulty";
import type { Graphics, Settings } from "../rules/settings";
import type { StaminaState } from "../rules/stamina";

export interface ScreenPoint {
  x: number;
  y: number;
}

const HINTS: Record<Device, [string, string][]> = {
  keyboard: [
    ["W A S D", "Move"],
    ["Mouse / arrows", "Look"],
    ["Space", "Jump"],
    ["Hold Shift", "Dash"],
    ["Click / F", "Bop"],
    ["Right click / V", "Block"],
    ["E", "Talk or use"],
    ["E (hold to aim)", "Throw ball"],
    ["T", "Echo Whistle"],
    ["C", "Roll"],
    ["Q", "Lock on"],
    ["Z / X", "Change target"],
    ["R", "Camera behind"],
    ["1 / P", "Pause menu"],
    ["H", "Hide this list"],
  ],
  gamepad: [
    ["Left stick", "Move"],
    ["Right stick", "Look"],
    ["Bottom button", "Jump"],
    ["Right trigger", "Dash"],
    ["Left button", "Bop"],
    ["Right bumper", "Block"],
    ["Left button", "Talk or use"],
    ["Left bumper (hold)", "Throw ball"],
    ["Top button", "Echo Whistle"],
    ["Right button", "Roll"],
    ["Left trigger", "Lock on"],
    ["Flick right stick", "Change target"],
    ["Press right stick", "Camera behind"],
    ["Start", "Pause"],
  ],
};

/** Dog-tag shape: full ones are solid, empty ones are only an outline. */
const PIP = `<svg viewBox="0 0 34 40" aria-hidden="true"><path d="M17 3c8 0 13 4 13 11v13c0 6-5 10-13 10S4 33 4 27V14C4 7 9 3 17 3z"/><circle cx="17" cy="11" r="3"/></svg>`;
const BALL = `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16" fill="#d6e64c"/><path d="M9 8c7 7 7 17 0 24M31 8c-7 7-7 17 0 24" fill="none" stroke="#fffbe8" stroke-width="3"/><circle cx="20" cy="20" r="16" fill="none" stroke="#3a2438" stroke-width="3"/></svg>`;
const TREAT = `<svg viewBox="0 0 48 40" aria-hidden="true"><path d="M12 15a6 6 0 1 0-4 5 6 6 0 1 0 4 5h24a6 6 0 1 0 4-5 6 6 0 1 0-4-5z" fill="#e2a35a" stroke="#3a2438" stroke-width="3" stroke-linejoin="round"/></svg>`;

export interface Bubble {
  text: string;
  /** Short marks such as "!" are drawn bigger. */
  mark: boolean;
  at: ScreenPoint;
}

const RING_LENGTH = 2 * Math.PI * 23;

type ToggleKey = "dashToggle" | "invertY" | "reduceMotion" | "sound";
const TOGGLES: [ToggleKey, string][] = [
  ["dashToggle", "Tap to dash instead of holding"],
  ["reduceMotion", "Calmer camera, waves and wind"],
  ["invertY", "Flip up and down when looking"],
  ["sound", "Sound"],
];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
}

/** Everything drawn over the 3D view, as plain HTML. */
export class Hud {
  onPlay: () => void = () => {};
  onSettings: () => void = () => {};
  onStartOver: () => void = () => {};

  private readonly hints = el("dl", "hints");
  /** Takes the place of the hints while they are hidden. */
  private readonly help = el("div", "help", "Press H for help");
  private readonly ring = el("div", "ring");
  private readonly level: SVGCircleElement;
  private readonly ringText: SVGTextElement;
  private readonly marker = el("div", "marker");
  private readonly fps = el("div", "fps");
  private readonly fade = el("div", "fade");
  private readonly stats = el("div", "stats");
  private readonly health = el("div", "health");
  private readonly ballCount = el("span");
  private readonly treatCount = el("span");
  private readonly found = el("div", "count");
  private readonly goal = el("div", "goal");
  private readonly prompt = el("div", "prompt");
  private readonly dialogue = el("div", "dialogue");
  private readonly speaker = el("strong");
  private readonly speech = el("p");
  private readonly next = el("span", "next");
  private readonly startOver = el("button", "quiet", "Start a new game");
  private readonly toastBox = el("div", "toast");
  private toastTimer = 0;
  private readonly bubbles: HTMLDivElement[] = [];
  private readonly bubbleLayer = el("div");
  private readonly more = el("div");
  private lastStats = "";
  private readonly panelWrap = el("div", "panel-wrap");
  private readonly title = el("h1");
  private readonly message = el("p");
  private readonly form = el("div", "settings");
  /** Opens the current menu again, after "No" to starting over. */
  private reopen: () => void = () => {};
  /** Set only while asking whether to start over. */
  private goBack: (() => void) | null = null;
  private readonly graphics = el("select");
  private readonly play = el("button");
  private hintDevice: Device | null = null;

  constructor(root: HTMLElement, settings: Settings) {
    this.ring.innerHTML = `<svg viewBox="0 0 58 58" aria-hidden="true">
      <circle class="back" cx="29" cy="29" r="23"/>
      <circle class="level" cx="29" cy="29" r="23" stroke-dasharray="${RING_LENGTH}"/>
      <text x="29" y="35"></text></svg>`;
    this.level = this.ring.querySelector<SVGCircleElement>(".level")!;
    this.ringText = this.ring.querySelector("text")!;
    this.marker.innerHTML = `<svg viewBox="0 0 64 64" aria-hidden="true">
      <path d="M22 6h20L32 20z"/><path d="M22 58h20L32 44z"/><path d="M6 22v20l14-10z"/><path d="M58 22v20L44 32z"/></svg>`;
    this.marker.hidden = true;
    this.fps.hidden = true;

    this.health.setAttribute("role", "img");
    const counts = el("div", "counts");
    for (const [icon, count] of [[BALL, this.ballCount], [TREAT, this.treatCount]] as const) {
      const item = el("div", "count");
      item.innerHTML = icon;
      item.append(count);
      counts.append(item);
    }
    this.found.hidden = true;
    counts.append(this.found);
    this.stats.append(this.health, counts, this.goal);
    this.prompt.hidden = true;
    this.dialogue.hidden = true;
    this.dialogue.setAttribute("role", "status");
    this.dialogue.append(this.speaker, this.speech, this.next);
    this.help.hidden = true;
    this.startOver.hidden = true;
    this.startOver.addEventListener("click", (e) => this.chooseStartOver(e.detail > 1));
    this.toastBox.setAttribute("role", "status");

    this.buildDifficulty(settings);
    this.buildSettings(settings);
    this.form.append(this.more);
    const panel = el("div", "panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    // Read out in full whenever the menu changes, because the focus moves to the main button.
    this.title.id = "panel-title";
    this.message.id = "panel-message";
    panel.setAttribute("aria-labelledby", this.title.id);
    this.play.setAttribute("aria-describedby", `${this.title.id} ${this.message.id}`);
    panel.append(this.title, this.message, this.form, this.play, this.startOver);
    this.panelWrap.append(panel);
    this.play.addEventListener("click", () => (this.goBack ? this.goBack() : this.onPlay()));
    root.append(
      this.hints, this.help, this.stats, this.ring, this.marker, this.bubbleLayer, this.prompt, this.dialogue, this.toastBox, this.fps, this.fade, this.panelWrap,
    );
  }

  private buildDifficulty(settings: Settings): void {
    const group = el("fieldset", "difficulty");
    group.append(el("legend", "", "How would you like to play?"));
    const choices: [Difficulty, string, string][] = [
      ["relaxed", "Relaxed", "More health, slower Grabbits"],
      ["adventurous", "Adventurous", "Less health, quicker Grabbits"],
    ];
    for (const [value, name, note] of choices) {
      const label = el("label", "choice");
      const radio = el("input");
      radio.type = "radio";
      radio.name = "difficulty";
      radio.value = value;
      radio.checked = settings.difficulty === value;
      radio.addEventListener("change", () => {
        settings.difficulty = value;
        this.onSettings();
      });
      const text = el("span");
      text.append(el("strong", "", name), el("small", "", note));
      label.append(radio, text);
      group.append(label);
    }
    this.form.append(group);
  }

  private buildSettings(settings: Settings): void {
    for (const [key, label] of TOGGLES) {
      const row = el("label", "row", label);
      const box = el("input");
      box.type = "checkbox";
      box.name = key;
      box.checked = settings[key];
      box.addEventListener("change", () => {
        settings[key] = box.checked;
        this.onSettings();
      });
      row.append(box);
      this.more.append(row);
    }
    const graphics = el("label", "row", "Graphics");
    const select = this.graphics;
    select.name = "graphics";
    const choices: [Graphics, string][] = [["high", "High"], ["low", "Low (faster)"]];
    select.append(...choices.map(([value, name]) => new Option(name, value)));
    select.value = settings.graphics;
    select.addEventListener("change", () => {
      settings.graphics = select.value as Graphics;
      settings.graphicsChosen = true;
      this.onSettings();
    });
    graphics.append(select);
    this.more.append(graphics);
    const row = el("label", "row", "Camera speed");
    const slider = el("input");
    slider.type = "range";
    slider.min = "0.4";
    slider.max = "2";
    slider.step = "0.1";
    slider.value = String(settings.cameraSpeed);
    slider.addEventListener("input", () => {
      settings.cameraSpeed = Number(slider.value);
      this.onSettings();
    });
    row.append(slider);
    this.more.append(row);
  }

  /** Shows a change that the game made by itself. */
  showGraphics(graphics: Graphics): void {
    this.graphics.value = graphics;
  }

  showLoading(): void {
    this.panel("Pooch Adventures", "Getting everything ready…", "Loading…", false);
    this.play.disabled = true;
    this.form.hidden = true;
  }

  showStart(saved: boolean): void {
    if (saved) {
      this.panel("Pooch Adventures", "Welcome back! Tumble is ready when you are.", "Continue", false);
      this.offerStartOver(() => this.showStart(saved));
      return;
    }
    this.panel(
      "Pooch Adventures",
      "Meet Tumble, the fastest greyhound in the hills. The bell of Saltwick has gone quiet, and everyone's bad habits have got out of hand. Can you cheer them up and ring it again?",
      "Play",
      false,
    );
  }

  /** `canRestart` is false in the practice paddock, which has no adventure to restart. */
  showPause(canRestart: boolean): void {
    this.panel("Paused", "Take your time. Tumble will wait right here.", "Keep playing", true);
    if (canRestart) this.offerStartOver(() => this.showPause(canRestart));
  }

  showEnding(treats: number): void {
    this.panel("You did it!", `The bell rings again, and Tumble found ${treats} treats along the way. Thank you for playing!`, "Keep exploring", false);
    this.form.hidden = true;
    this.offerStartOver(() => this.showEnding(treats));
  }

  private offerStartOver(reopen: () => void): void {
    this.startOver.hidden = false;
    this.reopen = reopen;
  }

  /**
   * Starting over replaces the saved game, so ask first. The safe answer gets the
   * focus, and the second half of a double click doesn't count as a yes.
   */
  private chooseStartOver(doubleClick: boolean): void {
    if (this.goBack) {
      if (!doubleClick) this.onStartOver();
      return;
    }
    this.panel("Start a new game?", "Tumble will go back to the very beginning. Your treats, your friends and your saved game will be replaced.", "No, keep my game", false);
    this.form.hidden = true;
    this.startOver.hidden = false;
    this.startOver.textContent = "Yes, start again";
    this.goBack = this.reopen;
  }

  /** Answers "No" if the menu is asking whether to start over. */
  cancel(): boolean {
    if (!this.goBack) return false;
    this.goBack();
    return true;
  }

  /** For gamepads: moves between the two big buttons of a menu. */
  switchButton(): void {
    if (this.startOver.hidden) return;
    (document.activeElement === this.startOver ? this.play : this.startOver).focus();
  }

  /** For gamepads: presses the chosen button, or the main one if neither is chosen. */
  pressButton(): void {
    (document.activeElement === this.startOver ? this.startOver : this.play).click();
  }

  /** Clears whatever the last game left on the screen. */
  reset(): void {
    this.hideDialogue();
    this.setFade(false);
    window.clearTimeout(this.toastTimer);
    this.toastBox.classList.remove("on");
  }

  showProblem(text: string): void {
    this.panel("Oh no!", text, "Try again", false);
    this.form.hidden = true;
    this.play.onclick = () => location.reload();
  }

  private panel(title: string, message: string, button: string, settings: boolean): void {
    this.title.textContent = title;
    this.message.textContent = message;
    this.play.textContent = button;
    this.play.disabled = false;
    this.startOver.hidden = true;
    this.startOver.textContent = "Start a new game";
    this.goBack = null;
    this.form.hidden = false;
    this.more.hidden = !settings;
    this.panelWrap.hidden = false;
    this.play.focus();
  }

  hidePanel(): void {
    this.panelWrap.hidden = true;
    this.play.blur();
  }

  toggleHints(): void {
    this.hints.hidden = !this.hints.hidden;
    this.help.hidden = !this.hints.hidden;
  }

  setDevice(device: Device): void {
    if (device === this.hintDevice) return;
    this.hintDevice = device;
    this.hints.replaceChildren(...HINTS[device].flatMap(([key, what]) => [el("dt", "", key), el("dd", "", what)]));
  }

  setStamina(state: StaminaState, energy: number, at: ScreenPoint | null): void {
    const on = state !== "ready" && at !== null;
    this.ring.classList.toggle("on", on);
    if (!on) return;
    this.ring.classList.toggle("tired", state === "tired");
    this.ringText.textContent = state === "tired" ? "zz" : "»";
    this.level.style.strokeDashoffset = String(RING_LENGTH * (1 - energy));
    this.ring.style.transform = `translate(${at.x - 29}px, ${at.y - 29}px)`;
  }

  setMarker(at: ScreenPoint | null): void {
    this.marker.hidden = at === null;
    if (at) this.marker.style.transform = `translate(${at.x - 32}px, ${at.y - 32}px)`;
  }

  setStats(health: number, max: number, balls: number, carry: number, treats: number, keys: number, whistle: boolean): void {
    const key = [health, max, balls, carry, treats, keys, whistle].join();
    if (key === this.lastStats) return;
    this.lastStats = key;
    if (this.health.childElementCount !== max) this.health.innerHTML = PIP.repeat(max);
    [...this.health.children].forEach((pip, i) => pip.classList.toggle("full", i < health));
    this.health.setAttribute("aria-label", `Health: ${health} of ${max}`);
    this.ballCount.textContent = `${balls} / ${carry}`;
    this.treatCount.textContent = String(treats);
    const extras = [keys > 0 ? `Key × ${keys}` : "", whistle ? "Whistle" : ""].filter(Boolean);
    this.found.hidden = extras.length === 0;
    this.found.textContent = extras.join("  ·  ");
  }

  setGoal(text: string): void {
    if (this.goal.textContent !== text) this.goal.textContent = text;
  }

  setPrompt(text: string | null): void {
    this.prompt.hidden = text === null;
    if (text !== null && this.prompt.textContent !== text) this.prompt.textContent = text;
  }

  showDialogue(name: string, text: string, next: string): void {
    this.dialogue.hidden = false;
    this.speaker.textContent = name;
    this.speech.textContent = text;
    this.next.textContent = next;
  }

  hideDialogue(): void {
    this.dialogue.hidden = true;
  }

  /** A short message at the top of the screen. */
  toast(text: string, seconds = 4.5): void {
    this.toastBox.textContent = text;
    this.toastBox.classList.add("on");
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastBox.classList.remove("on"), seconds * 1000);
  }

  setBubbles(list: Bubble[]): void {
    while (this.bubbles.length < list.length) {
      const bubble = el("div", "bubble");
      this.bubbles.push(bubble);
      this.bubbleLayer.append(bubble);
    }
    this.bubbles.forEach((bubble, i) => {
      const b = list[i];
      bubble.hidden = !b;
      if (!b) return;
      if (bubble.textContent !== b.text) bubble.textContent = b.text;
      bubble.classList.toggle("mark", b.mark);
      bubble.style.transform = `translate(${b.at.x}px, ${b.at.y}px) translate(-50%, -100%)`;
    });
  }

  setFade(on: boolean): void {
    this.fade.classList.toggle("on", on);
  }

  setFps(text: string | null): void {
    this.fps.hidden = text === null;
    if (text) this.fps.textContent = text;
  }
}
