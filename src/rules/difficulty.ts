export type Difficulty = "relaxed" | "adventurous";

export interface DifficultyRules {
  maxHealth: number;
  /** Multiplies how long the hero stays tired. */
  tiredScale: number;
  chaseSpeed: number;
  /** Seconds of warning before an enemy lunges. */
  windupTime: number;
  /** Bops needed to knock the bad mood out of a Grabbit. */
  composure: number;
  /** Seconds a tennis ball keeps an enemy busy. */
  distractTime: number;
}

export const DIFFICULTY: Readonly<Record<Difficulty, DifficultyRules>> = {
  relaxed: { maxHealth: 6, tiredScale: 0.7, chaseSpeed: 3.2, windupTime: 0.65, composure: 3, distractTime: 7 },
  adventurous: { maxHealth: 4, tiredScale: 1, chaseSpeed: 4.4, windupTime: 0.42, composure: 4, distractTime: 5 },
};
