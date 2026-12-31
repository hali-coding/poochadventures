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

  /** Bedroll bops: three swings in a row, the last one biggest. */
  bop: {
    swings: [
      { duration: 0.34, hitFrom: 0.08, hitTo: 0.2, lunge: 3.2, range: 2, arc: 1.3, knock: 5 },
      { duration: 0.34, hitFrom: 0.08, hitTo: 0.2, lunge: 3.2, range: 2, arc: 1.3, knock: 5 },
      { duration: 0.5, hitFrom: 0.16, hitTo: 0.3, lunge: 4.2, range: 2.3, arc: 1.7, knock: 9 },
    ],
    /** A press this long before a swing ends carries on the combo. */
    bufferTime: 0.3,
    /** Swings turn to face a target this close. */
    aimRange: 3.2,
  },

  block: { speed: 2.6, arc: 1.3 },
  hurt: { stagger: 0.4, knock: 6, safeTime: 1.6 },
  nap: { duration: 2.4 },

  ball: {
    radius: 0.17,
    carry: 3,
    gravity: 24,
    /** Holding the button longer than this shows the aiming arc. */
    aimDelay: 0.22,
    aimGrowTime: 1.1,
    minRange: 4,
    maxRange: 13,
    tossRange: 7,
    pickUpRange: 1,
    /** Seconds before a thrown ball can be picked up again. */
    pickUpDelay: 0.7,
    lifetime: 25,
    noticeRange: 10,
    basketRefill: 4,
  },

  whistle: { range: 13, time: 0.9 },

  grabbit: {
    radius: 0.42,
    sightRange: 8,
    loseRange: 13,
    leash: 13,
    alertTime: 0.55,
    lungeRange: 2.7,
    lungeSpeed: 8.5,
    lungeTime: 0.36,
    touchRange: 1,
    recoverTime: 0.8,
    blockedTime: 1.5,
    stunTime: 0.45,
    wanderSpeed: 1.3,
    returnSpeed: 2.6,
    fleeSpeed: 5,
    fleeTime: 6,
    seekSpeed: 5.5,
    minHugTime: 2,
    /** Ignores new balls for this long after a distraction. */
    ballCooldown: 4,
    dizzyTime: 1.8,
    sorryTime: 3.2,
    /** How long a friend stays sad after being bopped. */
    sadTime: 3,
    stealAmount: 3,
    gift: 4,
  },

  huffmoth: {
    radius: 0.4,
    /** Height of its middle above the floor, always within reach of a bop. */
    hover: 1.5,
    sightRange: 6.5,
    loseRange: 11,
    leash: 9,
    alertTime: 0.6,
    orbit: 3.6,
    flySpeed: 3.4,
    seekSpeed: 5,
    circleTime: 1.3,
    inhaleScale: 1.5,
    huffTime: 0.8,
    huffRange: 6.5,
    huffArc: 0.6,
    /** Push at the mouth, metres per second. Fades with distance; a dash beats it. */
    huffPower: 12,
    puffedTime: 1.9,
    stunTime: 0.6,
    blockedTime: 2.2,
    ballCooldown: 4,
    gift: 4,
    /** Once friendly, its updraft lifts the hero this far above the floor. */
    liftHeight: 5.2,
    liftRadius: 1.3,
    liftSpeed: 6,
  },

  snoozle: {
    radius: 0.75,
    loseRange: 12,
    leash: 4,
    awakeTime: 20,
    startledTime: 1.1,
    walkSpeed: 1.3,
    shuffleSpeed: 2.4,
    returnSpeed: 2,
    /** It only lies down again when the hero is at least this far from its spot. */
    roomNeeded: 2.6,
    inhaleScale: 1.7,
    yawnTime: 0.8,
    yawnRange: 5,
    yawnArc: 0.6,
    recoverTime: 1.8,
    stunTime: 0.5,
    ballCooldown: 3,
    gift: 5,
  },

  bongwell: {
    radius: 1,
    walkSpeed: 2.2,
    seekSpeed: 4.5,
    strutTime: 1.3,
    /** His warnings are this much longer than a Grabbit's. */
    warningScale: 1.6,
    ringPause: 0.9,
    ringSpeed: 6,
    ringReach: 11,
    slideSpeed: 9.5,
    slideTime: 1,
    touchRange: 1.45,
    recoverTime: 1.1,
    singTime: 3.6,
    openTime: 4.5,
    juggleTime: 4,
    flusteredTime: 2.2,
    ballCooldown: 9,
    gift: 8,
  },

  /** When the game itself changes from High to Low graphics. `gap` is a frame so long that it must be a break in play. */
  slowWatch: { fps: 52, seconds: 6, settleTime: 3, gap: 0.5 },

  lockOn: { acquireRange: 15, releaseRange: 19, hiddenTimeout: 1.5 },
} as const;
