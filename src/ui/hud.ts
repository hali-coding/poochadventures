import type { Device } from "../input/input";
import type { Settings } from "../rules/settings";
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
    ["C", "Roll"],
    ["Q", "Lock on"],
    ["Z / X", "Change target"],
    ["R", "Camera behind"],
    ["P", "Pause"],
    ["H", "Hide this list"],
  ],
  gamepad: [
    ["Left stick", "Move"],
    ["Right stick", "Look"],
    ["Bottom button", "Jump"],
    ["Right trigger", "Dash"],
    ["Right button", "Roll"],
    ["Left trigger", "Lock on"],
    ["Bumpers", "Change target"],
    ["Press right stick", "Camera behind"],
    ["Start", "Pause"],
  ],
};

const RING_LENGTH = 2 * Math.PI * 23;

type ToggleKey = "dashToggle" | "invertY" | "reduceMotion" | "sound";
const TOGGLES: [ToggleKey, string][] = [
  ["dashToggle", "Tap to dash instead of holding"],
  ["reduceMotion", "Calmer camera"],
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

  private readonly hints = el("dl", "hints");
  private readonly ring = el("div", "ring");
  private readonly level: SVGCircleElement;
  private readonly ringText: SVGTextElement;
  private readonly marker = el("div", "marker");
  private readonly fps = el("div", "fps");
  private readonly fade = el("div", "fade");
  private readonly panelWrap = el("div", "panel-wrap");
  private readonly title = el("h1");
  private readonly message = el("p");
  private readonly form = el("div", "settings");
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

    this.buildSettings(settings);
    const panel = el("div", "panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.append(this.title, this.message, this.form, this.play);
    this.panelWrap.append(panel);
    this.play.addEventListener("click", () => this.onPlay());
    root.append(this.hints, this.ring, this.marker, this.fps, this.fade, this.panelWrap);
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
      this.form.append(row);
    }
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
    this.form.append(row);
  }

  showLoading(): void {
    this.panel("Pooch Adventures", "Getting the paddock ready…", "Loading…", false);
    this.play.disabled = true;
  }

  showStart(): void {
    this.panel(
      "Pooch Adventures",
      "Meet Tumble, the fastest greyhound in the hills. Explore the practice paddock and try out every move. Big dashes need a little rest!",
      "Play",
      false,
    );
  }

  showPause(): void {
    this.panel("Paused", "Take your time. Tumble will wait right here.", "Keep playing", true);
  }

  showProblem(text: string): void {
    this.panel("Oh no!", text, "Try again", false);
    this.play.onclick = () => location.reload();
  }

  private panel(title: string, message: string, button: string, settings: boolean): void {
    this.title.textContent = title;
    this.message.textContent = message;
    this.play.textContent = button;
    this.play.disabled = false;
    this.form.hidden = !settings;
    this.panelWrap.hidden = false;
    this.play.focus();
  }

  hidePanel(): void {
    this.panelWrap.hidden = true;
    this.play.blur();
  }

  toggleHints(): void {
    this.hints.hidden = !this.hints.hidden;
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

  setFade(on: boolean): void {
    this.fade.classList.toggle("on", on);
  }

  setFps(text: string | null): void {
    this.fps.hidden = text === null;
    if (text) this.fps.textContent = text;
  }
}
