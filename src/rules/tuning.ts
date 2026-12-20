/** Every number that affects how the game feels. Units: metres, seconds. */
export const TUNING = {
  body: { height: 1.7, radius: 0.35, stepHeight: 0.4, maxSlopeDegrees: 50 },

  move: {
    runSpeed: 6,
    dashSpeed: 12,
    tiredSpeed: 3.6,
    /** Tired heroes still jump this fast, so required gaps are always clearable. */
    tiredAirSpeed: 5,
    groundAccel: 45,
    groundBrake: 55,
    airAccel: 18,
    /** How quickly the hero turns, radians per second. */
    turnSpeed: 13,
  },

  jump: {
    height: 1.8,
    gravityUp: 24,
    gravityDown: 34,
    /** Extra gravity while rising after the button is let go, for short hops. */
    cutMultiplier: 2.2,
    maxFallSpeed: 22,
    coyoteTime: 0.13,
    bufferTime: 0.15,
    /** Highest ledge, above the feet, that a near miss is helped onto. */
    ledgeAssist: 0.75,
  },

  roll: { speed: 9.5, duration: 0.45, cooldown: 0.25 },

  dash: {
    maxDuration: 3,
    tiredMin: 1.5,
    tiredMax: 3,
  },

  fall: { killY: -4.2, fadeTime: 0.35 },

  camera: {
    distance: 6.5,
    dashDistance: 7.6,
    pivotHeight: 1.45,
    fov: 0.95,
    dashFov: 1.1,
    minPitch: -0.35,
    maxPitch: 1.2,
    defaultPitch: 0.3,
    probeRadius: 0.3,
    /** Seconds without manual input before the camera follows by itself. */
    autoFollowDelay: 1,
    autoFollowSpeed: 1.5,
  },

  lockOn: { acquireRange: 15, releaseRange: 19, hiddenTimeout: 1.5 },
} as const;
