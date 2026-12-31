import type { Difficulty } from "./difficulty";

/** High adds soft shading and shadows on characters. Low is for slower computers. */
export type Graphics = "high" | "low";

export interface Settings {
  difficulty: Difficulty;
  dashToggle: boolean;
  invertY: boolean;
  reduceMotion: boolean;
  sound: boolean;
  /** Camera speed multiplier, 0.4 to 2. */
  cameraSpeed: number;
  graphics: Graphics;
  /** The player picked the graphics, so the game must not change them by itself. */
  graphicsChosen: boolean;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  difficulty: "relaxed",
  dashToggle: false,
  invertY: false,
  reduceMotion: false,
  sound: true,
  cameraSpeed: 1,
  graphics: "high",
  graphicsChosen: false,
};

/** Reads saved settings, ignoring anything missing or damaged. */
export function parseSettings(json: string | null): Settings {
  const result: Settings = { ...DEFAULT_SETTINGS };
  if (!json) return result;
  try {
    const raw = JSON.parse(json) as Partial<Record<keyof Settings, unknown>> | null;
    if (!raw || typeof raw !== "object") return result;
    for (const key of ["dashToggle", "invertY", "reduceMotion", "sound", "graphicsChosen"] as const) {
      const v = raw[key];
      if (typeof v === "boolean") result[key] = v;
    }
    if (raw.difficulty === "relaxed" || raw.difficulty === "adventurous") result.difficulty = raw.difficulty;
    if (raw.graphics === "high" || raw.graphics === "low") result.graphics = raw.graphics;
    const speed = raw.cameraSpeed;
    if (typeof speed === "number" && speed >= 0.4 && speed <= 2) result.cameraSpeed = speed;
  } catch {
    // Damaged data: keep the defaults.
  }
  return result;
}
