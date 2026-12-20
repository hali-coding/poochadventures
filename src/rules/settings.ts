export interface Settings {
  dashToggle: boolean;
  invertY: boolean;
  reduceMotion: boolean;
  sound: boolean;
  /** Camera speed multiplier, 0.4 to 2. */
  cameraSpeed: number;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  dashToggle: false,
  invertY: false,
  reduceMotion: false,
  sound: true,
  cameraSpeed: 1,
};

/** Reads saved settings, ignoring anything missing or damaged. */
export function parseSettings(json: string | null): Settings {
  const result: Settings = { ...DEFAULT_SETTINGS };
  if (!json) return result;
  try {
    const raw = JSON.parse(json) as Partial<Record<keyof Settings, unknown>> | null;
    if (!raw || typeof raw !== "object") return result;
    for (const key of ["dashToggle", "invertY", "reduceMotion", "sound"] as const) {
      const v = raw[key];
      if (typeof v === "boolean") result[key] = v;
    }
    const speed = raw.cameraSpeed;
    if (typeof speed === "number" && speed >= 0.4 && speed <= 2) result.cameraSpeed = speed;
  } catch {
    // Damaged data: keep the defaults.
  }
  return result;
}
