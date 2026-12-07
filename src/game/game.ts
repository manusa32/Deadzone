import * as THREE from 'three'
import type { Audio } from '../engine/audio'
import type { I18n } from '../engine/i18n'
import type { Input } from '../engine/input'
import type { Physics } from '../engine/physics'
import type { Renderer } from '../engine/renderer'
import { FollowCamera } from './camera'
import { Pickups } from './collectibles'
import { CONFIG } from './config'
import { Effects } from './fx'
import { InfectedPack } from './infected'
import { Player } from './player'
import {
  canSprint,
  collect,
  complete,
  createRun,
  damage,
  drainStamina,
  fire,
  heal,
  objectiveMet,
  reload,
  tick,
  type PickupKind,
  type RunPhase,
  type RunState,
} from './rules'
import { World } from './world'

export type Hud = {
  phase: RunPhase
  health: number
  stamina: number
  magazine: number
  reserveAmmo: number
  medkits: number
  scrap: number
  scrapNeeded: number
  evidence: boolean
  kills: number
  timeLeft: number
  infected: number
  objective: string
  hint: string
  compass: number
  signalDistance: number
  aiming: boolean
  flashlight: boolean
}

export type GameEvent =
  | { type: 'start' }
  | { type: 'pickup'; kind: PickupKind }
  | { type: 'shot' }
  | { type: 'empty' }
  | { type: 'hit'; killed: boolean }
  | { type: 'hurt' }
  | { type: 'objective' }
  | { type: 'won' }
  | { type: 'lost'; reason: 'time' | 'health' }

export type Models = { player: THREE.Object3D; sporebound: THREE.Object3D; 'vine-ripper': THREE.Object3D }

/** Owns the world, the actors and the run state; the UI only reads `hud()` and listens to events. */
export class Game {
  readonly world = new World()
  readonly player: Player
  readonly camera: FollowCamera
  readonly infected: InfectedPack
  readonly pickups: Pickups
  run: RunState = createRun()
  reducedMotion = false
  onEvent?: (event: GameEvent) => void

  private readonly fx = new Effects()
  private readonly flashlight: THREE.SpotLight
  private readonly flashlightTarget = new THREE.Object3D()
  private aiming = false
  private flashlightOn = true
  private fireCooldown = 0
  private reloadTimer = 0
  private footstepTimer = 0
  private toastText = ''
  private toastTimer = 0
  private announcedObjective = false
  private ended = false

  constructor(
    private readonly physics: Physics,
    private readonly renderer: Renderer,
    private readonly input: Input,
    private readonly audio: Audio,
    private readonly i18n: I18n,
  ) {
    this.world.build(physics)
    this.player = new Player(physics, this.world.scene, this.world.spawn)
    this.camera = new FollowCamera(physics, this.player.collider)
    this.infected = new InfectedPack(this.world.scene, this.world)
    this.pickups = new Pickups(this.world.scene, this.world.pickupSpots)
    this.world.scene.add(this.fx.mesh)

    this.flashlight = new THREE.SpotLight('#ffeccc', 55, 38, 0.62, 0.5, 1.5)
    this.flashlight.castShadow = false
    this.world.scene.add(this.flashlight, this.flashlightTarget)
    this.flashlight.target = this.flashlightTarget

    this.player.reset(this.world.spawn)
    this.camera.reset(this.player.position, 0)
  }

  /** Hand the loaded GLB models to the player and the infected. */
  setModels(models: Models): void {
    this.player.setModel(models.player)
    this.infected.setModel('sporebound', models.sporebound)
    this.infected.setModel('vine-ripper', models['vine-ripper'])
  }

  start(): void {
    this.run = createRun()
    this.player.reset(this.world.spawn)
    this.infected.reset()
    this.pickups.reset()
    this.fx.clear()
    this.camera.reset(this.player.position, 0)
    this.aiming = false
    this.flashlightOn = true
    this.fireCooldown = 0
    this.reloadTimer = 0
    this.footstepTimer = 0
    this.toastTimer = 0
    this.announcedObjective = false
    this.ended = false
    this.emit({ type: 'start' })
  }

  setQuality(quality: 'low' | 'medium' | 'high'): void {
    this.renderer.applyQuality(quality)
  }

  step(dt: number): void {
    const look = this.input.takeLook()
    const aiming = this.input.held('aim')
    this.aiming = aiming
    this.camera.update(this.player.position, look, dt, false, this.reducedMotion, aiming)

    if (this.run.phase !== 'playing') {
      this.world.update(dt)
      this.infected.animate(dt)
      this.fx.update(dt)
      return
    }

    const forward = new THREE.Vector3(-Math.sin(this.camera.yaw), 0, -Math.cos(this.camera.yaw))
    const right = new THREE.Vector3(Math.cos(this.camera.yaw), 0, -Math.sin(this.camera.yaw))
    const wish = new THREE.Vector3().addScaledVector(forward, this.input.move.y).addScaledVector(right, this.input.move.x)
    if (wish.lengthSq() > 1) wish.normalize()

    const wantsSprint = this.input.held('sprint') && !aiming && wish.lengthSq() > 0.01 && canSprint(this.run)
    if (wantsSprint) drainStamina(this.run, dt)
    const moved = this.player.step(dt, wish, {
      sprint: wantsSprint,
      crouch: this.input.held('crouch'),
      jump: this.input.consume('jump'),
    })
    if (moved.jumped) this.playSample('footsteps', 'jump', 0.5)
    if (moved.landed) {
      this.audio.play('land')
      this.fx.puff(this.player.position.clone().setY(this.player.position.y - 0.9), 0.6)
    }
    this.player.updateVisual(dt, aiming)

    if (moved.speed > 0.6) {
      this.footstepTimer -= dt * (wantsSprint ? 1.7 : 1)
      if (this.footstepTimer <= 0) {
        this.footstepTimer = 0.42
        this.playSample('footsteps', 'ui', wantsSprint ? 0.5 : 0.32)
      }
    } else {
      this.footstepTimer = 0
    }

    this.physics.step(dt)

    // Interaction: extraction beacon only accepts a complete objective set.
    const signalDistance = this.player.position.distanceTo(this.world.signalPosition)
    if (this.input.consume('interact') && signalDistance < 3.4) {
      if (objectiveMet(this.run)) {
        if (complete(this.run)) {
          this.playSample('radio-signal', 'win', 0.9)
          this.audio.play('win')
          this.emit({ type: 'won' })
        }
      } else {
        this.showToast(this.i18n.t('hint.locked'))
      }
    }
    if (this.input.consume('flashlight')) {
      this.flashlightOn = !this.flashlightOn
      this.audio.play('ui')
    }
    if (this.input.consume('heal') && heal(this.run)) {
      this.playSample('pickup', 'pickup', 0.7)
      this.showToast(this.i18n.t('hint.healed'))
    }

    this.updateWeapon(dt)
    this.updatePickups()

    this.infected.step(dt, { position: this.player.position, noise: moved.noise }, amount => {
      if (damage(this.run, amount)) {
        this.playSample('player-hit', 'hurt', 0.9)
        this.camera.addShake(0.6)
        this.fx.burst(this.player.position, '#ff5a4d', 16, 5)
        this.emit({ type: 'hurt' })
      }
    })

    this.world.update(dt)
    this.infected.animate(dt)
    this.pickups.update(dt)
    this.fx.update(dt)
    tick(this.run, dt)
    this.updateFlashlight()

    if (!this.announcedObjective && objectiveMet(this.run)) {
      this.announcedObjective = true
      this.showToast(this.i18n.t('hint.extract'))
      this.emit({ type: 'objective' })
    }
    if (this.toastTimer > 0) this.toastTimer -= dt

    // `tick` above can end the run, so read the phase through a widening cast.
    const phase = this.run.phase as RunPhase
    if (phase === 'lost' && !this.ended) {
      this.ended = true
      this.playSample('infected-growl', 'lose', 1)
      this.audio.play('lose')
      this.emit({ type: 'lost', reason: this.run.loseReason ?? 'health' })
    }
  }

  render(alpha: number): void {
    this.physics.sync(alpha)
    this.renderer.render(this.world.scene, this.camera.camera)
  }

  hud(): Hud {
    const signalDistance = this.player.position.distanceTo(this.world.signalPosition)
    const toSignal = new THREE.Vector3().subVectors(this.world.signalPosition, this.player.position)
    const bearing = Math.atan2(toSignal.x, toSignal.z)
    const forwardBearing = Math.atan2(-Math.sin(this.camera.yaw), -Math.cos(this.camera.yaw))
    let relative = bearing - forwardBearing
    while (relative > Math.PI) relative -= Math.PI * 2
    while (relative < -Math.PI) relative += Math.PI * 2

    const objective = !this.run.evidence
      ? 'hud.objective.evidence'
      : this.run.scrap < CONFIG.run.scrapNeeded
        ? 'hud.objective.scrap'
        : 'hud.objective.extract'

    let hint = ''
    if (this.toastTimer > 0) hint = this.toastText
    else if (objectiveMet(this.run) && signalDistance < 6) hint = this.i18n.t('hint.extract')
    else if (signalDistance < 3.4) hint = this.i18n.t('hint.locked')

    return {
      phase: this.run.phase,
      health: this.run.health,
      stamina: this.run.stamina,
      magazine: this.run.magazine,
      reserveAmmo: this.run.reserveAmmo,
      medkits: this.run.medkits,
      scrap: this.run.scrap,
      scrapNeeded: CONFIG.run.scrapNeeded,
      evidence: this.run.evidence,
      kills: this.run.kills,
      timeLeft: this.run.timeLeft,
      infected: this.infected.aliveCount,
      objective,
      hint,
      compass: (relative * 180) / Math.PI,
      signalDistance,
      aiming: this.aiming,
      flashlight: this.flashlightOn,
    }
  }

  private updateWeapon(dt: number): void {
    this.fireCooldown = Math.max(0, this.fireCooldown - dt)

    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt
      if (this.reloadTimer <= 0) {
        this.reloadTimer = 0
        if (reload(this.run)) this.playSample('reload', 'reload', 0.8)
      }
    } else if (this.input.consume('reload') && this.run.magazine < CONFIG.weapon.magazine) {
      if (this.run.reserveAmmo > 0) {
        this.reloadTimer = CONFIG.weapon.reloadTime
        this.playSample('reload', 'reload', 0.8)
      } else {
        this.audio.play('empty')
        this.showToast(this.i18n.t('hint.noAmmo'))
      }
    }

    if (!this.input.consume('fire') || this.reloadTimer > 0 || this.fireCooldown > 0) return

    if (!fire(this.run)) {
      this.audio.play('empty')
      if (this.run.reserveAmmo > 0) {
        this.reloadTimer = CONFIG.weapon.reloadTime
        this.playSample('reload', 'reload', 0.8)
      }
      return
    }

    this.fireCooldown = CONFIG.weapon.cooldown
    this.playSample('pistol-shot', 'shot', 0.85)
    this.camera.addShake(this.aiming ? 0.16 : 0.3)
    this.emit({ type: 'shot' })
    this.resolveShot()

    if (this.run.magazine === 0 && this.run.reserveAmmo > 0) {
      this.reloadTimer = CONFIG.weapon.reloadTime
      this.playSample('reload', 'reload', 0.8)
    }
  }

  private resolveShot(): void {
    const origin = this.camera.camera.position.clone()
    const direction = new THREE.Vector3()
    this.camera.camera.getWorldDirection(direction)
    const spread = this.aiming ? 0.004 : 0.018
    direction.x += (Math.random() - 0.5) * spread
    direction.y += (Math.random() - 0.5) * spread
    direction.normalize()

    const result = this.infected.shoot(origin, direction, CONFIG.weapon.range)
    const point = result.point ?? origin.clone().addScaledVector(direction, CONFIG.weapon.range * 0.6)
    this.fx.burst(point, result.hit ? '#ff8a5a' : '#cfd8e3', result.hit ? 14 : 5, result.hit ? 5 : 2.5)

    if (result.hit) {
      this.audio.play('hit')
      this.playSample('infected-growl', 'hit', 0.55)
      if (result.killed) {
        this.run.kills += 1
        this.audio.play('kill')
        this.fx.burst(point, '#7dff9a', 18, 4)
      }
      this.emit({ type: 'hit', killed: result.killed })
    }
  }

  private updatePickups(): void {
    const kind = this.pickups.take(this.player.position)
    if (!kind || !collect(this.run, kind)) return
    this.playSample('pickup', 'pickup', 0.8)
    this.fx.burst(this.player.position.clone().setY(this.player.position.y - 0.5), kind === 'medkit' ? '#ff6b7a' : '#ffc46b', 14, 3.5)
    this.emit({ type: 'pickup', kind })
    if (kind === 'evidence') this.showToast(this.i18n.t('hint.evidence'))
    if (kind === 'scrap') this.showToast(this.i18n.t('hint.scrap', { have: this.run.scrap, need: CONFIG.run.scrapNeeded }))
  }

  private updateFlashlight(): void {
    this.flashlight.visible = this.flashlightOn
    this.flashlight.position.copy(this.camera.camera.position)
    const dir = new THREE.Vector3()
    this.camera.camera.getWorldDirection(dir)
    this.flashlightTarget.position.copy(this.camera.camera.position).addScaledVector(dir, 14)
    this.flashlightTarget.updateMatrixWorld()
  }

  private showToast(text: string): void {
    this.toastText = text
    this.toastTimer = 2.4
  }

  private emit(event: GameEvent): void {
    this.onEvent?.(event)
  }

  /** Recorded asset when it decoded, synthesized fallback otherwise. */
  private playSample(sample: string, fallback: Parameters<Audio['play']>[0], volume = 1): void {
    if (!this.audio.sample(sample, volume)) this.audio.play(fallback)
  }
}
