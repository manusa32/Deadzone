/** Tunable values for the first DEAD ZONE vertical slice. */
export const DEFAULT_CONFIG = {
  run: {
    seconds: 360,
    maxHealth: 100,
    startAmmo: 8,
    reserveAmmo: 24,
    startMedkits: 1,
    invulnerable: 0.72,
  },
  player: {
    radius: 0.34,
    halfHeight: 0.56,
    walkSpeed: 2.5,
    sprintSpeed: 4.5,
    crouchSpeed: 1.35,
    acceleration: 28,
    gravity: -24,
    maxFall: -34,
    turnSpeed: 12,
    staminaDrain: 24,
    staminaRegen: 17,
  },
  camera: {
    distance: 5.4,
    aimDistance: 3.35,
    height: 1.65,
    minPitch: -0.22,
    maxPitch: 0.74,
    follow: 12,
    fov: 62,
    aimFov: 48,
  },
  infected: {
    radius: 0.39,
    halfHeight: 0.52,
    patrolSpeed: 0.55,
    chaseSpeed: 2.15,
    hearingRadius: 9,
    sprintHearingRadius: 21,
    crouchHearingRadius: 5.5,
    sightRadius: 12,
    attackRadius: 1.45,
    attackCooldown: 1.55,
    damage: 24,
    hitPoints: 100,
  },
} as const

type MutableConfig<T> = { -readonly [K in keyof T]: T[K] extends number ? number : T[K] extends object ? MutableConfig<T[K]> : T[K] }
export const CONFIG: MutableConfig<typeof DEFAULT_CONFIG> = structuredClone(DEFAULT_CONFIG)
