import * as THREE from 'three'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RAPIER, type Physics } from '../engine/physics'
import { CONFIG } from './config'

type Infected = {
  root: THREE.Group
  body: RAPIER.RigidBody
  home: THREE.Vector3
  health: number
  phase: number
  alert: boolean
  lastSeen: THREE.Vector3
  lostTime: number
  attackTimer: number
  mixer?: THREE.AnimationMixer
  actions: Map<string, THREE.AnimationAction>
  current?: THREE.AnimationAction
  alive: boolean
  speed: number
}
export type EnemyStep = { attacks: THREE.Vector3[]; alerted: boolean }
export type EnemyHit = { position: THREE.Vector3; killed: boolean }

/** A small, deterministic infected group: patrol, hearing/sight alert, chase, then close attack. */
export class Drones {
  readonly group = new THREE.Group()
  private enemies: Infected[] = []
  private clock = 0
  private model?: GLTF

  constructor(private readonly physics: Physics, spots: THREE.Vector3[]) {
    for (let i = 0; i < spots.length; i++) {
      const root = new THREE.Group()
      root.position.copy(spots[i])
      const rb = physics.addKinematic(root, RAPIER.ColliderDesc.capsule(CONFIG.infected.halfHeight, CONFIG.infected.radius).setFriction(0.15))
      const enemy: Infected = { root, body: rb, home: spots[i].clone(), health: CONFIG.infected.hitPoints, phase: i * 2.3, alert: false, lastSeen: spots[i].clone(), lostTime: 0, attackTimer: 0, actions: new Map(), alive: true, speed: 0 }
      root.add(this.placeholder())
      this.group.add(root)
      this.enemies.push(enemy)
    }
  }

  setVisual(gltf: GLTF): void {
    this.model = gltf
    for (const enemy of this.enemies) this.installModel(enemy)
  }

  reset(): void {
    for (const e of this.enemies) {
      e.health = CONFIG.infected.hitPoints; e.alert = false; e.lostTime = 0; e.attackTimer = 0; e.alive = true; e.root.visible = true; e.root.position.copy(e.home)
      e.body.setTranslation(e.home, true); e.body.setNextKinematicTranslation(e.home); this.physics.snap(e.body)
    }
  }

  step(dt: number, player: THREE.Vector3, options: { crouching: boolean; sprinting: boolean }): EnemyStep {
    this.clock += dt
    const attacks: THREE.Vector3[] = []
    let alerted = false
    for (const e of this.enemies) {
      if (!e.alive) continue
      e.attackTimer = Math.max(0, e.attackTimer - dt)
      const pos = e.root.position
      const dist = pos.distanceTo(player)
      const sense = options.sprinting ? CONFIG.infected.sprintHearingRadius : options.crouching ? CONFIG.infected.crouchHearingRadius : CONFIG.infected.hearingRadius
      const canSee = dist < CONFIG.infected.sightRadius && Math.abs(player.y - pos.y) < 2.2
      if (canSee || dist < sense) {
        if (!e.alert) alerted = true
        e.alert = true; e.lostTime = 0; e.lastSeen.copy(player)
      } else if (e.alert) {
        e.lostTime += dt
        if (e.lostTime > 5 || pos.distanceTo(e.lastSeen) > 19) e.alert = false
      }
      let target: THREE.Vector3
      let speed: number
      if (e.alert) {
        target = e.lastSeen
        speed = CONFIG.infected.chaseSpeed
      } else {
        const phase = this.clock * 0.48 + e.phase
        target = e.home.clone().add(new THREE.Vector3(Math.sin(phase) * 1.6, 0, Math.cos(phase * 0.7) * 1.25))
        speed = CONFIG.infected.patrolSpeed
      }
      const delta = target.clone().sub(pos).setY(0)
      const d = delta.length()
      if (e.alert && dist <= CONFIG.infected.attackRadius && e.attackTimer <= 0) {
        attacks.push(pos.clone())
        e.attackTimer = CONFIG.infected.attackCooldown
      }
      if (d > 0.12) {
        delta.normalize()
        const move = delta.multiplyScalar(Math.min(speed * dt, d))
        const next = pos.clone().add(move)
        e.body.setNextKinematicTranslation({ x: next.x, y: e.home.y, z: next.z })
        e.root.rotation.y = Math.atan2(-move.x, -move.z)
        e.speed = speed
      } else {
        e.body.setNextKinematicTranslation({ x: pos.x, y: e.home.y, z: pos.z })
        e.speed = 0
      }
    }
    return { attacks, alerted }
  }

  shoot(origin: THREE.Vector3, direction: THREE.Vector3, range: number, damage = 55): EnemyHit | null {
    let hit: Infected | undefined
    let nearest = range
    for (const e of this.enemies) {
      if (!e.alive) continue
      const center = e.root.position.clone().add(new THREE.Vector3(0, 0.95, 0))
      const to = center.sub(origin)
      const along = to.dot(direction)
      if (along < 0 || along > nearest) continue
      const perpendicular = to.addScaledVector(direction, -along).length()
      if (perpendicular > 0.58) continue
      nearest = along
      hit = e
    }
    if (!hit) return null
    hit.health -= damage
    const killed = hit.health <= 0
    if (killed) {
      hit.alive = false
      hit.root.visible = false
      hit.body.setNextKinematicTranslation({ x: hit.home.x, y: hit.home.y - 20, z: hit.home.z })
    }
    return { position: hit.root.position.clone().add(new THREE.Vector3(0, 0.95, 0)), killed }
  }

  animate(dt: number): void {
    for (const e of this.enemies) {
      if (!e.alive) continue
      const mode = e.alert ? 'run' : e.speed > 0.2 ? 'walk' : 'idle'
      const action = e.actions.get(mode) ?? (mode === 'run' ? e.actions.get('walk') : e.actions.get('idle'))
      if (action && action !== e.current) { action.reset().fadeIn(0.18).play(); e.current?.fadeOut(0.18); e.current = action }
      e.mixer?.update(dt)
      if (!e.mixer) e.root.children[0] && (e.root.children[0].position.y = Math.sin(this.clock * (e.alert ? 8 : 2) + e.phase) * (e.speed > 0.1 ? 0.025 : 0.01))
    }
  }

  aliveCount(): number { return this.enemies.filter(e => e.alive).length }

  private installModel(enemy: Infected): void {
    if (!this.model) return
    const source = SkeletonUtils.clone(this.model.scene)
    const box = new THREE.Box3().setFromObject(source)
    const height = Math.max(0.01, box.max.y - box.min.y)
    const scale = 1.8 / height
    source.scale.setScalar(scale)
    source.position.y = -box.min.y * scale - 0.92
    const aligned = new THREE.Group()
    aligned.rotation.y = Math.PI
    aligned.add(source)
    const old = [...enemy.root.children]
    for (const child of old) enemy.root.remove(child)
    enemy.root.add(aligned)
    enemy.mixer = new THREE.AnimationMixer(source)
    enemy.actions.clear()
    for (const clip of this.model.animations) {
      const key = /idle|stand/i.test(clip.name) ? 'idle' : /run|jog/i.test(clip.name) ? 'run' : /walk|move|locomotion/i.test(clip.name) ? 'walk' : clip.name.toLowerCase()
      if (!enemy.actions.has(key)) enemy.actions.set(key, enemy.mixer.clipAction(clip))
    }
    const idle = enemy.actions.get('idle') ?? enemy.actions.get('walk')
    idle?.play(); enemy.current = idle
  }

  private placeholder(): THREE.Group {
    const g = new THREE.Group()
    const flesh = new THREE.MeshStandardMaterial({ color: '#605b4e', roughness: 0.95 })
    const dark = new THREE.MeshStandardMaterial({ color: '#30342f', roughness: 1 })
    const amber = new THREE.MeshStandardMaterial({ color: '#967346', emissive: '#84572e', emissiveIntensity: 0.45, roughness: 0.7 })
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.42, 4, 10), dark)
    torso.position.y = 0.03
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 9), flesh)
    head.position.y = 0.67
    const growth = new THREE.Mesh(new THREE.IcosahedronGeometry(0.23, 1), amber)
    growth.position.set(-0.2, 0.44, 0.08)
    growth.scale.set(0.7, 0.88, 0.54)
    const limbs = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.72, 0.34), dark)
    limbs.position.y = -0.53
    for (const m of [torso, head, growth, limbs]) { m.castShadow = true; g.add(m) }
    return g
  }
}
