/** Tunable values for the DEAD ZONE vertical slice. */
export const DEFAULT_CONFIG = {
  run: {
    seconds: 360,
    maxHealth: 100,
    reserveAmmo: 32,
    startMedkits: 1,
    invulnerable: 0.75,
    scrapNeeded: 3,
  },
  player: {
    radius: 0.34,
    halfHeight: 0.56,
    walkSpeed: 2.7,
    sprintSpeed: 4.9,
    crouchSpeed: 1.4,
    acceleration: 26,
    gravity: -24,
    maxFall: -40,
    jumpSpeed: 6.2,
    staminaMax: 100,
    staminaDrain: 26,
    staminaRegen: 18,
  },
  camera: {
    distance: 5.2,
    aimDistance: 3.2,
    height: 1.65,
    minPitch: -0.18,
    maxPitch: 0.72,
    follow: 12,
    fov: 62,
    aimFov: 46,
  },
  weapon: {
    magazine: 8,
    damage: 34,
    range: 42,
    cooldown: 0.3,
    reloadTime: 1.15,
    ammoPickup: 16,
    medkitHeal: 45,
  },
  infected: {
    patrolSpeed: 0.75,
    chaseSpeed: 2.3,
    sightRadius: 15,
    hearingRadius: 9,
    sprintHearingRadius: 22,
    crouchHearingRadius: 5,
    attackRadius: 1.5,
    attackCooldown: 1.5,
    damage: 22,
    hitPoints: 100,
  },
} as const

type MutableConfig<T> = { -readonly [K in keyof T]: T[K] extends number ? number : T[K] extends object ? MutableConfig<T[K]> : T[K] }
export const CONFIG: MutableConfig<typeof DEFAULT_CONFIG> = structuredClone(DEFAULT_CONFIG)
