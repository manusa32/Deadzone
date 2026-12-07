import * as THREE from 'three'
import { CONFIG } from './config'
import type { World } from './world'

export type EnemyKind = 'sporebound' | 'vine-ripper'
export type ShotResult = { hit: boolean; killed: boolean; point?: THREE.Vector3 }

type Enemy = {
  kind: EnemyKind
  group: THREE.Group
  visual: THREE.Object3D
  route: THREE.Vector3[]
  waypoint: number
  position: THREE.Vector3
  health: number
  alive: boolean
  state: 'patrol' | 'chase' | 'attack' | 'dead'
  facing: number
  attackCooldown: number
  deathTimer: number
  hitFlash: number
  phase: number
}

const HEIGHT: Record<EnemyKind, number> = { sporebound: 1.95, 'vine-ripper': 2.15 }
const SPEED: Record<EnemyKind, number> = { sporebound: 2.05, 'vine-ripper': 2.6 }

/** Patrol/chase/attack behaviour for the infected, rendered from the supplied GLB models. */
export class InfectedPack {
  readonly enemies: Enemy[] = []
  private readonly templates = new Map<EnemyKind, THREE.Object3D>()

  constructor(private readonly scene: THREE.Scene, private readonly world: World) {
    for (const spawn of world.enemyRoutes) {
      const start = spawn.route[0]
      const group = new THREE.Group()
      group.position.set(start.x, start.y, start.z)
      const visual = this.createVisual(spawn.kind)
      group.add(visual)
      this.scene.add(group)
      this.enemies.push({
        kind: spawn.kind,
        group,
        visual,
        route: spawn.route.map(p => p.clone()),
        waypoint: 1 % spawn.route.length,
        position: new THREE.Vector3(start.x, start.y, start.z),
        health: CONFIG.infected.hitPoints,
        alive: true,
        state: 'patrol',
        facing: Math.PI,
        attackCooldown: 0,
        deathTimer: 0,
        hitFlash: 0,
        phase: Math.random() * Math.PI * 2,
      })
    }
  }

  /** Swap in a loaded model for every enemy of that kind (keeps placeholders until then). */
  setModel(kind: EnemyKind, root: THREE.Object3D): void {
    this.templates.set(kind, root)
    for (const enemy of this.enemies) {
      if (enemy.kind !== kind) continue
      enemy.visual.removeFromParent()
      const visual = this.createVisual(kind)
      enemy.group.add(visual)
      enemy.visual = visual
    }
  }

  /** Which infected kinds currently render a real GLB model instead of a placeholder. */
  get modelNames(): string[] {
    return [...this.templates.keys()]
  }

  get aliveCount(): number {
    return this.enemies.filter(e => e.alive).length
  }

  reset(): void {
    for (const enemy of this.enemies) {
      const start = enemy.route[0]
      enemy.position.copy(start)
      enemy.group.position.copy(start)
      enemy.group.rotation.set(0, Math.PI, 0)
      enemy.health = CONFIG.infected.hitPoints
      enemy.alive = true
      enemy.state = 'patrol'
      enemy.waypoint = 1 % enemy.route.length
      enemy.attackCooldown = 0
      enemy.deathTimer = 0
      enemy.hitFlash = 0
      enemy.visual.visible = true
    }
  }

  step(dt: number, target: { position: THREE.Vector3; noise: number }, onAttack: (damage: number) => void): void {
    const I = CONFIG.infected
    for (const enemy of this.enemies) {
      if (!enemy.alive) {
        enemy.deathTimer += dt
        enemy.group.rotation.z = THREE.MathUtils.damp(enemy.group.rotation.z, Math.PI / 2, 6, dt)
        enemy.group.position.y = Math.max(-0.7, enemy.group.position.y - dt * 0.9)
        continue
      }
      enemy.attackCooldown = Math.max(0, enemy.attackCooldown - dt)
      enemy.phase += dt

      const dx = target.position.x - enemy.position.x
      const dz = target.position.z - enemy.position.z
      const dist = Math.hypot(dx, dz)
      const hearing =
        target.noise > 0.8
          ? I.sprintHearingRadius
          : target.noise > 0.3
            ? I.hearingRadius * 1.4
            : target.noise > 0.05
              ? I.hearingRadius
              : I.crouchHearingRadius
      const alerted = dist < I.sightRadius || dist < hearing

      if (alerted && dist <= I.attackRadius) {
        enemy.state = 'attack'
        if (enemy.attackCooldown <= 0) {
          enemy.attackCooldown = I.attackCooldown
          onAttack(I.damage)
        }
      } else {
        enemy.state = alerted ? 'chase' : 'patrol'
      }

      if (enemy.state === 'patrol') {
        const goal = enemy.route[enemy.waypoint]
        if (enemy.position.distanceTo(goal) < 1.1) enemy.waypoint = (enemy.waypoint + 1) % enemy.route.length
      }

      const goal = enemy.state === 'patrol' ? enemy.route[enemy.waypoint] : target.position
      const gx = goal.x - enemy.position.x
      const gz = goal.z - enemy.position.z
      const goalDist = Math.hypot(gx, gz)
      const stop = enemy.state === 'patrol' ? 0 : I.attackRadius * 0.8
      if (goalDist > stop + 0.05) {
        const speed = enemy.state === 'patrol' ? I.patrolSpeed : SPEED[enemy.kind]
        const step = Math.min(goalDist - stop, speed * dt)
        enemy.position.x += (gx / goalDist) * step
        enemy.position.z += (gz / goalDist) * step
        enemy.facing = Math.atan2(gx, gz)
      }

      this.resolveObstacles(enemy)
      enemy.group.position.set(enemy.position.x, 0.02, enemy.position.z)
      let delta = enemy.facing - enemy.group.rotation.y
      while (delta > Math.PI) delta -= Math.PI * 2
      while (delta < -Math.PI) delta += Math.PI * 2
      enemy.group.rotation.y += delta * Math.min(1, dt * 8)
    }
  }

  /** Hitscan against every living infected. Returns the closest hit. */
  shoot(origin: THREE.Vector3, direction: THREE.Vector3, range: number): ShotResult {
    let best: { enemy: Enemy; t: number; point: THREE.Vector3 } | undefined
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue
      const center = new THREE.Vector3(enemy.position.x, enemy.position.y + HEIGHT[enemy.kind] * 0.55, enemy.position.z)
      const toCenter = new THREE.Vector3().subVectors(center, origin)
      const t = toCenter.dot(direction)
      if (t <= 0 || t > range) continue
      const closest = origin.clone().addScaledVector(direction, t)
      if (closest.distanceTo(center) > 0.62) continue
      if (!best || t < best.t) best = { enemy, t, point: closest }
    }
    if (!best) return { hit: false, killed: false }
    const enemy = best.enemy
    enemy.health -= CONFIG.weapon.damage
    enemy.hitFlash = 1
    if (enemy.health <= 0) {
      enemy.alive = false
      enemy.state = 'dead'
      enemy.deathTimer = 0
      enemy.attackCooldown = 0
      return { hit: true, killed: true, point: best.point }
    }
    return { hit: true, killed: false, point: best.point }
  }

  animate(dt: number): void {
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue
      const bob = Math.sin(enemy.phase * (enemy.state === 'chase' ? 7 : 3)) * (enemy.state === 'chase' ? 0.05 : 0.02)
      enemy.visual.position.y = bob
      enemy.visual.rotation.x = THREE.MathUtils.damp(enemy.visual.rotation.x, enemy.state === 'chase' ? 0.12 : 0, 5, dt)
      enemy.hitFlash = Math.max(0, enemy.hitFlash - dt * 5)
      const pulse = 1 + enemy.hitFlash * 0.08
      enemy.visual.scale.setScalar((HEIGHT[enemy.kind] / HEIGHT[enemy.kind]) * pulse)
    }
  }

  private resolveObstacles(enemy: Enemy): void {
    const radius = 0.42
    for (const o of this.world.obstacles) {
      const dx = enemy.position.x - o.x
      const dz = enemy.position.z - o.z
      const px = o.hx + radius - Math.abs(dx)
      const pz = o.hz + radius - Math.abs(dz)
      if (px <= 0 || pz <= 0) continue
      if (px < pz) enemy.position.x += (dx >= 0 ? 1 : -1) * px
      else enemy.position.z += (dz >= 0 ? 1 : -1) * pz
    }
    const { minX, maxX, minZ, maxZ } = this.world.bounds
    enemy.position.x = THREE.MathUtils.clamp(enemy.position.x, minX + 0.8, maxX - 0.8)
    enemy.position.z = THREE.MathUtils.clamp(enemy.position.z, minZ + 0.8, maxZ - 0.8)
  }

  private createVisual(kind: EnemyKind): THREE.Object3D {
    const template = this.templates.get(kind)
    if (!template) {
      const placeholder = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.4, 1.1, 6, 12),
        new THREE.MeshStandardMaterial({ color: '#5c7a52', roughness: 0.8, emissive: '#1b2a18', emissiveIntensity: 0.6 }),
      )
      placeholder.position.y = 0.95
      placeholder.castShadow = true
      return placeholder
    }
    const clone = template.clone(true)
    clone.traverse(child => {
      const mesh = child as THREE.Mesh
      if (mesh.isMesh) {
        mesh.castShadow = true
        mesh.receiveShadow = true
        mesh.frustumCulled = false
      }
    })
    const height = Math.max(new THREE.Box3().setFromObject(clone).getSize(new THREE.Vector3()).y, 0.001)
    clone.scale.multiplyScalar(HEIGHT[kind] / height)
    const fitted = new THREE.Box3().setFromObject(clone)
    const center = fitted.getCenter(new THREE.Vector3())
    clone.position.x -= center.x
    clone.position.z -= center.z
    clone.position.y -= fitted.min.y
    return clone
  }
}
