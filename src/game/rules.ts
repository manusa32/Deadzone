import { CONFIG } from './config'

export type RunPhase = 'playing' | 'won' | 'lost'
export type LoseReason = 'time' | 'health'
export type PickupKind = 'ammo' | 'medkit' | 'scrap' | 'evidence'

export type RunState = {
  unranked: boolean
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

export function createRun(rules = CONFIG): RunState {
  return {
    unranked: false,
    phase: 'playing',
    timeLeft: rules.run.seconds,
    elapsed: 0,
    health: rules.run.maxHealth,
    stamina: 100,
    magazine: rules.run.startAmmo,
    reserveAmmo: rules.run.reserveAmmo,
    medkits: rules.run.startMedkits,
    scrap: 0,
    evidence: false,
    kills: 0,
    invulnerable: 0,
  }
}

export function tick(state: RunState, dt: number): RunState {
  if (state.phase !== 'playing') return state
  const timeLeft = Math.max(0, state.timeLeft - dt)
  const next = { ...state, timeLeft, elapsed: state.elapsed + dt, invulnerable: Math.max(0, state.invulnerable - dt) }
  return timeLeft <= 0 ? { ...next, phase: 'lost', loseReason: 'time' } : next
}

export function stamina(state: RunState, dt: number, sprinting: boolean): RunState {
  if (state.phase !== 'playing') return state
  const amount = sprinting ? -CONFIG.player.staminaDrain * dt : CONFIG.player.staminaRegen * dt
  return { ...state, stamina: Math.max(0, Math.min(100, state.stamina + amount)) }
}

export function damage(state: RunState, amount = CONFIG.infected.damage, rules = CONFIG): { state: RunState; hurt: boolean } {
  if (state.phase !== 'playing' || state.invulnerable > 0) return { state, hurt: false }
  const health = Math.max(0, state.health - amount)
  const next = { ...state, health, invulnerable: rules.run.invulnerable }
  return { state: health === 0 ? { ...next, phase: 'lost', loseReason: 'health' } : next, hurt: true }
}

export function collect(state: RunState, kind: PickupKind): RunState {
  if (state.phase !== 'playing') return state
  switch (kind) {
    case 'ammo': return { ...state, reserveAmmo: Math.min(48, state.reserveAmmo + 8) }
    case 'medkit': return { ...state, medkits: Math.min(5, state.medkits + 1) }
    case 'scrap': return { ...state, scrap: state.scrap + 1 }
    case 'evidence': return { ...state, evidence: true }
  }
}

export function fire(state: RunState): { state: RunState; fired: boolean } {
  if (state.phase !== 'playing' || state.magazine <= 0) return { state, fired: false }
  return { state: { ...state, magazine: state.magazine - 1 }, fired: true }
}

export function reload(state: RunState): { state: RunState; rounds: number } {
  if (state.phase !== 'playing' || state.magazine >= 8 || state.reserveAmmo <= 0) return { state, rounds: 0 }
  const rounds = Math.min(8 - state.magazine, state.reserveAmmo)
  return { state: { ...state, magazine: state.magazine + rounds, reserveAmmo: state.reserveAmmo - rounds }, rounds }
}

export function heal(state: RunState): { state: RunState; amount: number } {
  if (state.phase !== 'playing' || state.medkits <= 0 || state.health >= CONFIG.run.maxHealth) return { state, amount: 0 }
  const amount = Math.min(40, CONFIG.run.maxHealth - state.health)
  return { state: { ...state, health: state.health + amount, medkits: state.medkits - 1 }, amount }
}

export function addKill(state: RunState): RunState {
  return { ...state, kills: state.kills + 1 }
}

export function complete(state: RunState): RunState {
  return state.phase === 'playing' && state.evidence ? { ...state, phase: 'won' } : state
}

export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}
