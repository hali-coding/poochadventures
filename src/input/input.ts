export type Action =
  | "jump" | "dash" | "roll" | "lockOn" | "targetLeft" | "targetRight" | "recenter" | "pause"
  | "bop" | "block" | "throw" | "whistle";

export type Device = "keyboard" | "gamepad";

/** Plain data, so key rebinding can be added later without touching the rest. */
const KEYS: Record<string, Action> = {
  Space: "jump",
  ShiftLeft: "dash",
  ShiftRight: "dash",
  KeyC: "roll",
  KeyQ: "lockOn",
  KeyZ: "targetLeft",
  KeyX: "targetRight",
  KeyR: "recenter",
  // Escape works too, but the browser also uses it to let go of the mouse.
  Digit1: "pause",
  Numpad1: "pause",
  KeyP: "pause",
  KeyF: "bop",
  KeyV: "block",
  KeyE: "throw",
  KeyT: "whistle",
};

const MOUSE: Record<number, Action> = { 0: "bop", 1: "lockOn", 2: "block" };

/** Button numbers from the browser's standard gamepad layout. */
const PAD_BUTTONS: Record<number, Action> = {
  0: "jump",
  1: "roll",
  2: "bop",
  3: "whistle",
  7: "dash",
  6: "lockOn",
  4: "throw",
  5: "block",
  14: "targetLeft",
  15: "targetRight",
  11: "recenter",
  9: "pause",
};

const MOVE_KEYS = ["KeyW", "KeyA", "KeyS", "KeyD"];
const LOOK_KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
const DEAD_ZONE = 0.18;

export interface Stick {
  x: number;
  y: number;
}

/** Round dead zone, rescaled so movement starts gently at its edge. */
export function applyDeadZone(x: number, y: number): Stick {
  const len = Math.hypot(x, y);
  if (len < DEAD_ZONE) return { x: 0, y: 0 };
  const scaled = Math.min(1, (len - DEAD_ZONE) / (0.95 - DEAD_ZONE));
  return { x: (x / len) * scaled, y: (y / len) * scaled };
}

export class Input {
  device: Device = "keyboard";
  onAnyPress: () => void = () => {};
  onPointerReleased: () => void = () => {};

  private readonly keys = new Set<string>();
  private readonly mouseHeld = new Set<Action>();
  private readonly pressed = new Set<Action>();
  private padHeld = new Set<Action>();
  private padMove: Stick = { x: 0, y: 0 };
  private padLook: Stick = { x: 0, y: 0 };
  private mouse: Stick = { x: 0, y: 0 };
  private stickFlicked = false;
  private menuPushed = false;
  private dashLatched = false;
  private wantsPointer = false;
  /** The game itself let go of the mouse, and the browser has not confirmed it yet. */
  private lettingGo = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    window.addEventListener("keydown", (e) => {
      const action = KEYS[e.code];
      if (action || LOOK_KEYS.includes(e.code)) {
        // Leave Space and the arrows alone while a menu control has focus.
        if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement)) e.preventDefault();
      }
      if (e.repeat) return;
      this.device = "keyboard";
      this.keys.add(e.code);
      if (action) this.pressed.add(action);
      if (e.code === "Escape") this.pressed.add("pause");
      else if (this.wantsPointer && action !== "pause") this.capturePointer(0);
      this.onAnyPress();
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => this.clear());
    canvas.addEventListener("pointerdown", (e) => {
      this.device = "keyboard";
      if (this.wantsPointer) this.capturePointer(0);
      const action = MOUSE[e.button];
      if (action) {
        e.preventDefault();
        this.pressed.add(action);
        this.mouseHeld.add(action);
      }
      this.onAnyPress();
    });
    window.addEventListener("pointerup", (e) => {
      const action = MOUSE[e.button];
      if (action) this.mouseHeld.delete(action);
    });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("pointermove", (e) => {
      if (document.pointerLockElement !== canvas) return;
      this.mouse.x += e.movementX;
      this.mouse.y += e.movementY;
    });
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        this.pressed.add(e.deltaY > 0 ? "targetRight" : "targetLeft");
      },
      { passive: false },
    );
    document.addEventListener("pointerlockchange", () => {
      if (document.pointerLockElement === canvas) {
        this.lettingGo = false;
        // The menu opened while the browser was still busy capturing the mouse.
        if (!this.wantsPointer) this.releasePointer();
      } else if (this.lettingGo) {
        // We asked for this. The news can come late, when play has already started again.
        this.lettingGo = false;
      } else {
        this.onPointerReleased();
      }
    });
  }

  /**
   * Asks the browser to capture the mouse. Chrome can refuse, most often just
   * after Escape, so keep asking for a while. `wantsPointer` also makes the next
   * click or key press try again, so play never carries on with a loose mouse.
   */
  capturePointer(tries = 5): void {
    this.wantsPointer = true;
    if (document.pointerLockElement === this.canvas) return;
    const retry = (): void => {
      if (tries > 0) window.setTimeout(() => this.wantsPointer && this.capturePointer(tries - 1), 400);
    };
    try {
      const request = this.canvas.requestPointerLock() as Promise<void> | undefined;
      request?.catch(retry);
    } catch {
      retry();
    }
  }

  releasePointer(): void {
    this.wantsPointer = false;
    if (!document.pointerLockElement) return;
    this.lettingGo = true;
    document.exitPointerLock();
  }

  /** Forget presses, but keep what is held. */
  clearPresses(): void {
    this.pressed.clear();
  }

  clear(): void {
    this.keys.clear();
    this.mouseHeld.clear();
    this.pressed.clear();
    this.dashLatched = false;
    this.mouse = { x: 0, y: 0 };
  }

  /** Call once per rendered frame. */
  poll(): void {
    const pad = navigator.getGamepads().find((p) => p?.connected && p.mapping === "standard");
    const held = new Set<Action>();
    if (!pad) {
      this.padHeld = held;
      this.padMove = this.padLook = { x: 0, y: 0 };
      return;
    }
    let newPress = false;
    for (const [index, action] of Object.entries(PAD_BUTTONS)) {
      const button = pad.buttons[Number(index)];
      if (button && (button.pressed || button.value > 0.4)) held.add(action);
    }
    for (const action of held) {
      if (this.padHeld.has(action)) continue;
      this.pressed.add(action);
      newPress = true;
    }
    this.padHeld = held;
    this.padMove = applyDeadZone(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
    this.padLook = applyDeadZone(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
    if (newPress || this.padMove.x || this.padMove.y || this.padLook.x || this.padLook.y) this.device = "gamepad";
    if (newPress) this.onAnyPress();

    // While locked on, flicking the right stick changes target.
    const flick = Math.abs(this.padLook.x) > 0.7;
    if (flick && !this.stickFlicked) this.flick = this.padLook.x > 0 ? 1 : -1;
    this.stickFlicked = flick;
  }

  /** Forgets play, so that a stick still held over does not move around the menu. */
  openMenu(): void {
    this.clear();
    this.menuPushed = true;
  }

  /** True once for each push of the D-pad or left stick to either side, for menus. */
  takeMenuMove(): boolean {
    const pushed = Math.abs(this.padMove.x) > 0.6;
    const moved = pushed && !this.menuPushed;
    this.menuPushed = pushed;
    const left = this.take("targetLeft");
    return this.take("targetRight") || left || moved;
  }

  private flick: -1 | 0 | 1 = 0;

  takeFlick(): -1 | 0 | 1 {
    const f = this.flick;
    this.flick = 0;
    return f;
  }

  /** True once for each press. */
  take(action: Action): boolean {
    return this.pressed.delete(action);
  }

  held(action: Action): boolean {
    if (this.padHeld.has(action) || this.mouseHeld.has(action)) return true;
    for (const code of this.keys) if (KEYS[code] === action) return true;
    return false;
  }

  /** Dash as hold or, if the player prefers, tap to start and tap to stop. */
  dashHeld(toggle: boolean, canDash: boolean): boolean {
    const tapped = this.take("dash");
    if (!toggle) return this.held("dash");
    if (tapped) this.dashLatched = canDash && !this.dashLatched;
    else if (!canDash) this.dashLatched = false;
    return this.dashLatched;
  }

  /** x is right, y is forward; length is at most 1. */
  move(): Stick {
    const [up, left, down, right] = MOVE_KEYS.map((k) => (this.keys.has(k) ? 1 : 0)) as [number, number, number, number];
    const x = right - left + this.padMove.x;
    const y = up - down - this.padMove.y;
    const len = Math.max(1, Math.hypot(x, y));
    return { x: x / len, y: y / len };
  }

  /** Camera turn in radians since the last call. */
  takeLook(dt: number): Stick {
    const [up, down, left, right] = LOOK_KEYS.map((k) => (this.keys.has(k) ? 1 : 0)) as [number, number, number, number];
    const look = {
      x: this.mouse.x * 0.0026 + (this.padLook.x * 2.9 + (right - left) * 2.2) * dt,
      y: this.mouse.y * 0.0022 + (this.padLook.y * 2 + (down - up) * 1.5) * dt,
    };
    this.mouse = { x: 0, y: 0 };
    return look;
  }
}
