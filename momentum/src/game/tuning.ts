/**
 * All gameplay numbers in one place. Units: metres, seconds.
 * The runner is ~1.8 m tall; the camera shows roughly 11–13 m of height.
 */
export const TUNING = {
  step: 1 / 120, // fixed simulation step (120 Hz keeps input latency low)

  gravity: 34,
  runSpeed: 8.6,
  flowSpeedBonus: 0.7, // extra m/s per flow level (0..3)
  accel: 11, // m/s² while recovering speed
  decel: 3, // m/s² when above target speed

  jumpVy: 12.0, // apex ≈ 2.1 m, ~0.7 s of air on flat ground
  minJumpVx: 7.4, // a jump always carries the runner forward, even right after a stumble
  coyoteTime: 0.1, // you can still jump this long after running off an edge
  jumpBuffer: 0.16, // a swipe this early before landing still counts
  fastFall: 26, // extra downward acceleration after "down" in the air
  edgeBonusDist: 0.95, // jump within this distance of the edge = "edge" bonus

  slideTime: 0.56,
  rollTime: 0.44,
  rollWindowBefore: 0.42, // "down" this long before touchdown preps a roll
  rollWindowAfter: 0.1, // ...or this long after it (late forgiveness)
  hardLandHeight: 4.3, // falls (from the apex) higher than this need a roll

  vaultRange: 2.6, // obstacle must be within this distance for a vault
  vaultPerfect: [0.55, 1.6] as const,
  stepHeight: 1.25, // walls up to this height are mantled
  climbRange: 1.9, // wall-run trigger distance
  climbMaxHeight: 3.4,
  ledgeGrab: 2.55, // in the air, a wall top within this distance above the feet can be caught

  trickTime: 0.46,
  trickSketchy: 0.82, // landing with ≥82% rotation is "sketchy" but survivable

  stumbleTime: 0.55,
  stumbleSpeed: 2.6,
  hardLandTime: 0.32,

  body: {
    halfWidth: 0.24,
    height: 1.72,
    lowHeight: 0.82,
  },

  guard: {
    startDelay: 1.5, // seconds of route behind the runner (~13 m at base speed)
    maxDelay: 2.0, // he never falls further back than this
    baseSpeed: 7.8, // m/s on the ground
    rampPerKm: 1.4, // and gets faster with distance
    maxSpeed: 11.1, // above the top flow speed: nobody outruns him forever
    catchDelay: 0.1, // within arm's reach
  },

  flow: {
    max: 3.999,
    decayDelay: 1.6,
    decay: 0.1,
    breakPenalty: 1.0,
  },
} as const;

export const TARGET_RUN_SPEED = (flowLevel: number): number =>
  TUNING.runSpeed + TUNING.flowSpeedBonus * flowLevel;
