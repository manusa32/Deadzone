import { CONFIG } from './config'

export type RunPhase = 'playing' | 'won' | 'lost'
export type LoseReason = 'time' | 'health'
export type PickupKind = 'ammo' | 'medkit' | 'scrap' | 'evidence'

export type RunState = {
  phase: RunPhase
  loseReason?: LoseReason
  timeLeft: number
  elapsed: number
  health: number
  stamina: number
  magazine: number
  reserveAmmo: number
  medkits: number
  scrap: number
  evidence: boolean
  kills: number
  invulnerable: number
}

export const MAGAZINE_SIZE = CONFIG.weapon.magazine

/** Pure mission state: every transition is a small function so the rules stay testable. */
export function createRun(): RunState {
  return {
    phase: 'playing',
    timeLeft: CONFIG.run.seconds,
    elapsed: 0,
    health: CONFIG.run.maxHealth,
    stamina: CONFIG.player.staminaMax,
    magazine: MAGAZINE_SIZE,
    reserveAmmo: CONFIG.run.reserveAmmo,
    medkits: CONFIG.run.startMedkits,
    scrap: 0,
    evidence: false,
    kills: 0,
    invulnerable: 0,
  }
}

/** Advance the clock and passive regeneration. Returns true when the run just ended. */
export function tick(state: RunState, dt: number): boolean {
  if (state.phase !== 'playing') return false
  state.elapsed += dt
  state.timeLeft = Math.max(0, state.timeLeft - dt)
  state.invulnerable = Math.max(0, state.invulnerable - dt)
  state.stamina = Math.min(CONFIG.player.staminaMax, state.stamina + CONFIG.player.staminaRegen * dt)
  if (state.timeLeft <= 0) return fail(state, 'time')
  return false
}

export function drainStamina(state: RunState, dt: number): void {
  state.stamina = Math.max(0, state.stamina - CONFIG.player.staminaDrain * dt)
}

export function canSprint(state: RunState): boolean {
  return state.phase === 'playing' && state.stamina > 1
}

export function canFire(state: RunState): boolean {
  return state.phase === 'playing' && state.magazine > 0
}

/** Consume one round. Returns false (no state change) when the magazine is empty. */
export function fire(state: RunState): boolean {
  if (!canFire(state)) return false
  state.magazine -= 1
  return true
}

export function reload(state: RunState): boolean {
  if (state.phase !== 'playing') return false
  if (state.magazine >= MAGAZINE_SIZE || state.reserveAmmo <= 0) return false
  const take = Math.min(MAGAZINE_SIZE - state.magazine, state.reserveAmmo)
  state.magazine += take
  state.reserveAmmo -= take
  return true
}

/** Apply damage honouring the invulnerability window. Returns true when it landed. */
export function damage(state: RunState, amount: number): boolean {
  if (state.phase !== 'playing' || state.invulnerable > 0 || amount <= 0) return false
  state.health = Math.max(0, state.health - amount)
  state.invulnerable = CONFIG.run.invulnerable
  if (state.health <= 0) fail(state, 'health')
  return true
}

export function heal(state: RunState): boolean {
  if (state.phase !== 'playing' || state.medkits <= 0 || state.health >= CONFIG.run.maxHealth) return false
  state.medkits -= 1
  state.health = Math.min(CONFIG.run.maxHealth, state.health + CONFIG.weapon.medkitHeal)
  return true
}

/** Apply a world pickup to the run. Returns false when the pickup would do nothing. */
export function collect(state: RunState, kind: PickupKind): boolean {
  if (state.phase !== 'playing') return false
  switch (kind) {
    case 'ammo':
      state.reserveAmmo += CONFIG.weapon.ammoPickup
      return true
    case 'medkit':
      state.medkits += 1
      return true
    case 'scrap':
      if (state.scrap >= CONFIG.run.scrapNeeded) return false
      state.scrap += 1
      return true
    case 'evidence':
      if (state.evidence) return false
      state.evidence = true
      return true
  }
}

export function objectiveMet(state: RunState): boolean {
  return state.evidence && state.scrap >= CONFIG.run.scrapNeeded
}

/** Reach the extraction signal with every objective done. */
export function complete(state: RunState): boolean {
  if (state.phase !== 'playing' || !objectiveMet(state)) return false
  state.phase = 'won'
  return true
}

export function fail(state: RunState, reason: LoseReason): boolean {
  if (state.phase !== 'playing') return false
  state.phase = 'lost'
  state.loseReason = reason
  return true
}

export function scoreOf(state: RunState): number {
  const base = state.kills * 120 + state.scrap * 80 + (state.evidence ? 250 : 0)
  if (state.phase !== 'won') return base
  return base + 500 + Math.round(state.timeLeft) * 4 + Math.round(state.health) * 2
}

export function stars(state: RunState): number {
  if (state.phase !== 'won') return 0
  if (state.health >= 70 && state.timeLeft >= 120) return 3
  if (state.health >= 35 || state.timeLeft >= 90) return 2
  return 1
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
