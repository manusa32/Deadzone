import { describe, expect, it } from 'vitest'
import { CONFIG } from '../src/game/config'
import {
  collect,
  complete,
  createRun,
  damage,
  fire,
  formatClock,
  heal,
  MAGAZINE_SIZE,
  objectiveMet,
  reload,
  scoreOf,
  stars,
  tick,
} from '../src/game/rules'

describe('run rules', () => {
  it('starts a full mission with a loaded pistol', () => {
    const run = createRun()
    expect(run.phase).toBe('playing')
    expect(run.health).toBe(CONFIG.run.maxHealth)
    expect(run.magazine).toBe(MAGAZINE_SIZE)
    expect(run.reserveAmmo).toBe(CONFIG.run.reserveAmmo)
    expect(run.evidence).toBe(false)
    expect(objectiveMet(run)).toBe(false)
  })

  it('spends rounds and refills only from reserve ammo', () => {
    const run = createRun()
    expect(fire(run)).toBe(true)
    expect(run.magazine).toBe(MAGAZINE_SIZE - 1)

    run.magazine = 2
    run.reserveAmmo = 5
    expect(reload(run)).toBe(true)
    expect(run.magazine).toBe(MAGAZINE_SIZE)
    expect(run.reserveAmmo).toBe(0)

    expect(reload(run)).toBe(false)
    run.magazine = 0
    expect(fire(run)).toBe(false)
  })

  it('needs the tape and three scrap before the beacon can transmit', () => {
    const run = createRun()
    expect(collect(run, 'evidence')).toBe(true)
    expect(objectiveMet(run)).toBe(false)
    for (let i = 0; i < CONFIG.run.scrapNeeded; i++) expect(collect(run, 'scrap')).toBe(true)
    expect(run.scrap).toBe(CONFIG.run.scrapNeeded)
    expect(collect(run, 'scrap')).toBe(false)
    expect(objectiveMet(run)).toBe(true)
    expect(complete(run)).toBe(true)
    expect(run.phase).toBe('won')
  })

  it('refuses extraction while the objective is incomplete', () => {
    const run = createRun()
    expect(complete(run)).toBe(false)
    expect(run.phase).toBe('playing')
  })

  it('applies damage once per invulnerability window', () => {
    const run = createRun()
    expect(damage(run, 20)).toBe(true)
    expect(run.health).toBe(CONFIG.run.maxHealth - 20)
    expect(damage(run, 20)).toBe(false)
    tick(run, CONFIG.run.invulnerable)
    expect(damage(run, 20)).toBe(true)
  })

  it('ends the run when health or the clock runs out', () => {
    const shot = createRun()
    damage(shot, CONFIG.run.maxHealth + 10)
    expect(shot.phase).toBe('lost')
    expect(shot.loseReason).toBe('health')

    const slow = createRun()
    tick(slow, CONFIG.run.seconds + 1)
    expect(slow.phase).toBe('lost')
    expect(slow.loseReason).toBe('time')
    expect(slow.timeLeft).toBe(0)
  })

  it('heals only when a medkit is available and health is missing', () => {
    const run = createRun()
    expect(heal(run)).toBe(false)
    damage(run, 40)
    expect(heal(run)).toBe(true)
    expect(run.medkits).toBe(CONFIG.run.startMedkits - 1)
    expect(run.health).toBe(CONFIG.run.maxHealth - 40 + CONFIG.weapon.medkitHeal)
    expect(heal(run)).toBe(false)
  })

  it('scores a successful extraction above a failed run and awards stars', () => {
    const lost = createRun()
    lost.kills = 2
    lost.scrap = 1
    const lostScore = scoreOf(lost)
    expect(stars(lost)).toBe(0)

    const won = createRun()
    won.kills = 2
    won.scrap = 3
    won.evidence = true
    won.phase = 'won'
    won.health = 100
    won.timeLeft = 200
    expect(scoreOf(won)).toBeGreaterThan(lostScore)
    expect(stars(won)).toBe(3)
  })

  it('formats the clock as minutes and seconds', () => {
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(65.2)).toBe('1:06')
    expect(formatClock(360)).toBe('6:00')
  })
})
