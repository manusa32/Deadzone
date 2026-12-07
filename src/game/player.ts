import * as THREE from 'three'
import { RAPIER, type Physics } from '../engine/physics'
import { CONFIG } from './config'

const P = CONFIG.player

export type PlayerStep = {
  jumped: boolean
  landed: boolean
  speed: number
  /** 0..1 how far the player's footsteps carry, used by infected hearing. */
  noise: number
}

/**
 * Kinematic capsule driven by Rapier's character controller: stable stairs/slopes, explicit
 * gravity and jump, and no tunnelling through the level at sprint speed.
 */
export class Player {
  readonly body: RAPIER.RigidBody
  readonly collider: RAPIER.Collider
  readonly position = new THREE.Vector3()
  readonly velocity = new THREE.Vector3()
  grounded = false
  private readonly controller: RAPIER.KinematicCharacterController
  private readonly modelRoot = new THREE.Group()
  private model?: THREE.Object3D
  private facing = Math.PI
  private bob = 0
  private speed = 0

  constructor(private readonly physics: Physics, scene: THREE.Scene, spawn: THREE.Vector3) {
    const bodyY = spawn.y + P.radius + P.halfHeight
    this.body = physics.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spawn.x, bodyY, spawn.z),
    )
    this.collider = physics.world.createCollider(
      RAPIER.ColliderDesc.capsule(P.halfHeight, P.radius).setFriction(0.2),
      this.body,
    )
    this.controller = physics.world.createCharacterController(0.02)
    this.controller.enableAutostep(0.45, 0.3, true)
    this.controller.enableSnapToGround(0.4)
    this.controller.setMaxSlopeClimbAngle((50 * Math.PI) / 180)
    this.controller.setMinSlopeSlideAngle((40 * Math.PI) / 180)
    this.controller.setApplyImpulsesToDynamicBodies(true)
    this.controller.setCharacterMass(72)
    this.position.set(spawn.x, bodyY, spawn.z)
    this.modelRoot.position.set(spawn.x, spawn.y, spawn.z)
    scene.add(this.modelRoot)
  }

  /** Fit a loaded GLB to the capsule height and centre it on the collider. */
  setModel(root: THREE.Object3D): void {
    this.model?.removeFromParent()
    const bounds = new THREE.Box3().setFromObject(root)
    const height = Math.max(bounds.getSize(new THREE.Vector3()).y, 0.001)
    root.scale.setScalar(1.78 / height)
    root.traverse(child => {
      const mesh = child as THREE.Mesh
      if (mesh.isMesh) {
        mesh.castShadow = true
        mesh.receiveShadow = true
        mesh.frustumCulled = false
      }
    })
    const fitted = new THREE.Box3().setFromObject(root)
    const center = fitted.getCenter(new THREE.Vector3())
    root.position.x -= center.x
    root.position.z -= center.z
    root.position.y -= fitted.min.y
    this.model = root
    this.modelRoot.add(root)
  }

  reset(spawn: THREE.Vector3): void {
    const bodyY = spawn.y + P.radius + P.halfHeight
    this.body.setTranslation({ x: spawn.x, y: bodyY, z: spawn.z }, true)
    this.body.setNextKinematicTranslation({ x: spawn.x, y: bodyY, z: spawn.z })
    this.physics.snap(this.body)
    this.position.set(spawn.x, bodyY, spawn.z)
    this.velocity.set(0, 0, 0)
    this.facing = Math.PI
    this.grounded = true
    this.speed = 0
    this.modelRoot.position.set(spawn.x, spawn.y, spawn.z)
    this.modelRoot.rotation.set(0, this.facing, 0)
  }

  /** One fixed step. `wish` is a normalised world-space direction. */
  step(dt: number, wish: THREE.Vector3, opts: { sprint: boolean; crouch: boolean; jump: boolean }): PlayerStep {
    const maxSpeed = opts.crouch ? P.crouchSpeed : opts.sprint ? P.sprintSpeed : P.walkSpeed
    const k = 1 - Math.exp(-P.acceleration * dt)
    this.velocity.x += (wish.x * maxSpeed - this.velocity.x) * k
    this.velocity.z += (wish.z * maxSpeed - this.velocity.z) * k

    const wasGrounded = this.grounded
    let jumped = false
    if (opts.jump && this.grounded) {
      this.velocity.y = P.jumpSpeed
      this.grounded = false
      jumped = true
    }
    this.velocity.y = Math.max(P.maxFall, this.velocity.y + P.gravity * dt)

    this.controller.computeColliderMovement(this.collider, {
      x: this.velocity.x * dt,
      y: this.velocity.y * dt,
      z: this.velocity.z * dt,
    })
    const moved = this.controller.computedMovement()
    const current = this.body.translation()
    const next = { x: current.x + moved.x, y: current.y + moved.y, z: current.z + moved.z }
    this.body.setNextKinematicTranslation(next)
    this.position.set(next.x, next.y, next.z)

    this.grounded = this.controller.computedGrounded()
    if (this.grounded && this.velocity.y < 0) this.velocity.y = -1.6
    this.speed = dt > 0 ? Math.hypot(moved.x, moved.z) / dt : 0
    const landed = !wasGrounded && this.grounded && !jumped
    const moving = Math.hypot(this.velocity.x, this.velocity.z)
    const noise = opts.crouch ? 0.12 : opts.sprint && moving > 0.5 ? 1 : moving > 0.4 ? 0.45 : 0
    return { jumped, landed, speed: this.speed, noise }
  }

  /** Sync the model, face the travel direction and add a small run bob. */
  updateVisual(dt: number, aiming: boolean): void {
    const groundY = this.position.y - (P.halfHeight + P.radius)
    this.modelRoot.position.set(this.position.x, groundY, this.position.z)
    const horizontal = Math.hypot(this.velocity.x, this.velocity.z)
    if (horizontal > 0.25) {
      const wanted = Math.atan2(this.velocity.x, this.velocity.z)
      let delta = wanted - this.facing
      while (delta > Math.PI) delta -= Math.PI * 2
      while (delta < -Math.PI) delta += Math.PI * 2
      this.facing += delta * Math.min(1, dt * 12)
    }
    this.bob += dt * horizontal * 2.4
    const bobAmount = this.grounded ? Math.abs(Math.sin(this.bob)) * 0.045 : 0
    this.modelRoot.rotation.set(0, this.facing, aiming ? 0 : 0)
    this.modelRoot.position.y = groundY + bobAmount
    if (this.model) this.model.rotation.z = aiming ? 0 : Math.sin(this.bob) * 0.02
  }

  get horizontalSpeed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z)
  }

  get isMoving(): boolean {
    return this.horizontalSpeed > 0.3
  }
}
