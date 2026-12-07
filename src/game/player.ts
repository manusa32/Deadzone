import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RAPIER, type Physics } from '../engine/physics'
import { CONFIG } from './config'

export type PlayerIntent = { moveX: number; moveY: number; sprint: boolean; crouch: boolean }
const P = CONFIG.player
const UP = new THREE.Vector3(0, 1, 0)

/** Kinematic third-person movement controller; logical root owns physics, camera and animation. */
export class Player {
  readonly root = new THREE.Group()
  readonly body: RAPIER.RigidBody
  readonly collider: RAPIER.Collider
  readonly velocity = new THREE.Vector3()
  facing = 0
  private readonly controller: RAPIER.KinematicCharacterController
  private readonly model = new THREE.Group()
  private mixer?: THREE.AnimationMixer
  private actions = new Map<string, THREE.AnimationAction>()
  private currentAction?: THREE.AnimationAction
  private lastCrouch = false
  private walkClock = 0
  readonly shadow: THREE.Mesh

  constructor(private readonly physics: Physics, spawn: THREE.Vector3) {
    const world = physics.world
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spawn.x, spawn.y, spawn.z))
    this.collider = world.createCollider(RAPIER.ColliderDesc.capsule(P.halfHeight, P.radius).setFriction(0), this.body)
    this.controller = world.createCharacterController(0.025)
    this.controller.enableAutostep(0.32, 0.22, false)
    this.controller.enableSnapToGround(0.32)
    this.controller.setMaxSlopeClimbAngle(THREE.MathUtils.degToRad(44))
    this.controller.setMinSlopeSlideAngle(THREE.MathUtils.degToRad(34))
    this.root.position.copy(spawn)
    this.model.add(this.buildPlaceholder())
    this.root.add(this.model)
    physics.bind(this.body, this.root)
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.46, 24), new THREE.MeshBasicMaterial({ color: '#070a0a', transparent: true, opacity: 0.38, depthWrite: false }))
    this.shadow.rotation.x = -Math.PI / 2
    this.shadow.position.set(spawn.x, 0.025, spawn.z)
    this.shadow.renderOrder = 1
  }

  get position(): THREE.Vector3 { const p = this.body.translation(); return new THREE.Vector3(p.x, p.y, p.z) }
  get crouching(): boolean { return this.lastCrouch }

  /** Install a completed generated GLB and its baked clips without changing the physics root. */
  setVisual(gltf: GLTF): void {
    for (const child of [...this.model.children]) {
      this.model.remove(child)
      child.traverse(node => {
        const mesh = node as THREE.Mesh
        if (mesh.geometry && !mesh.userData.shared) mesh.geometry.dispose()
        if (mesh.material) for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose()
      })
    }
    const object = gltf.scene
    const box = new THREE.Box3().setFromObject(object)
    const height = Math.max(0.01, box.max.y - box.min.y)
    const scale = 1.78 / height
    object.scale.setScalar(scale)
    object.position.set(0, -box.min.y * scale - 0.88, 0)
    // Generated glTF characters face +Z; the controller and camera use local -Z.
    const aligned = new THREE.Group()
    aligned.rotation.y = Math.PI
    aligned.add(object)
    this.model.add(aligned)
    this.mixer = new THREE.AnimationMixer(object)
    this.actions.clear()
    for (const clip of gltf.animations) {
      const key = /idle|stand/i.test(clip.name) ? 'idle' : /run|jog/i.test(clip.name) ? 'run' : /walk|move|locomotion/i.test(clip.name) ? 'walk' : clip.name.toLowerCase()
      if (!this.actions.has(key)) this.actions.set(key, this.mixer.clipAction(clip))
    }
    this.playAction('idle')
  }

  step(dt: number, intent: PlayerIntent, cameraYaw: number): void {
    const forward = new THREE.Vector3(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw))
    const right = new THREE.Vector3().crossVectors(forward, UP)
    const wish = new THREE.Vector3().addScaledVector(right, intent.moveX).addScaledVector(forward, intent.moveY)
    const wishLen = Math.min(1, wish.length())
    if (wishLen > 0.01) wish.normalize()
    const speed = (intent.crouch ? P.crouchSpeed : intent.sprint ? P.sprintSpeed : P.walkSpeed) * wishLen
    const target = wish.multiplyScalar(speed)
    const horizontal = new THREE.Vector3(this.velocity.x, 0, this.velocity.z)
    horizontal.lerp(target, 1 - Math.exp(-P.acceleration * dt))
    this.velocity.x = horizontal.x
    this.velocity.z = horizontal.z
    this.velocity.y = Math.max(P.maxFall, this.velocity.y + P.gravity * dt)
    if (wishLen > 0.08) this.facing = dampAngle(this.facing, Math.atan2(-target.x, -target.z), P.turnSpeed, dt)
    this.lastCrouch = intent.crouch
    const desired = this.velocity.clone().multiplyScalar(dt)
    this.controller.computeColliderMovement(this.collider, desired)
    const moved = this.controller.computedMovement()
    if (this.velocity.y > 0 && moved.y < desired.y - 1e-3) this.velocity.y = 0
    if (this.controller.computedGrounded() && this.velocity.y < 0) this.velocity.y = -1
    const cur = this.body.translation()
    this.body.setNextKinematicTranslation({ x: cur.x + moved.x, y: cur.y + moved.y, z: cur.z + moved.z })
  }

  teleport(to: THREE.Vector3): void {
    this.body.setTranslation(to, true)
    this.body.setNextKinematicTranslation(to)
    this.velocity.set(0, 0, 0)
    this.root.position.copy(to)
    this.physics.snap(this.body)
  }

  animate(dt: number, invulnerable: boolean, aiming: boolean): void {
    const speed = Math.hypot(this.velocity.x, this.velocity.z)
    this.model.rotation.y = this.facing
    this.walkClock += dt * Math.min(speed, 6)
    const locomotion = speed > 3.1 ? 'run' : speed > 0.25 ? 'walk' : 'idle'
    this.playAction(locomotion)
    if (this.currentAction) this.currentAction.timeScale = this.lastCrouch ? 0.62 : aiming ? 0.78 : 1
    this.mixer?.update(dt)
    this.model.position.y = Math.abs(Math.sin(this.walkClock * 2.8)) * Math.min(speed / 12, 0.055)
    this.model.scale.x = aiming ? 0.985 : 1
    this.model.visible = !invulnerable || Math.floor(performance.now() / 90) % 2 === 0
    this.shadow.position.x = this.root.position.x
    this.shadow.position.z = this.root.position.z
  }

  private playAction(name: string): void {
    const action = this.actions.get(name) ?? (name === 'run' ? this.actions.get('walk') : this.actions.get('idle'))
    if (!action || action === this.currentAction) return
    action.reset().fadeIn(0.2).play()
    this.currentAction?.fadeOut(0.2)
    this.currentAction = action
  }

  private buildPlaceholder(): THREE.Group {
    const g = new THREE.Group()
    const cloth = new THREE.MeshStandardMaterial({ color: '#343c39', roughness: 0.92 })
    const jacket = new THREE.MeshStandardMaterial({ color: '#665845', roughness: 0.88 })
    const skin = new THREE.MeshStandardMaterial({ color: '#8c7362', roughness: 0.9 })
    const orange = new THREE.MeshStandardMaterial({ color: '#9a6037', roughness: 0.8 })
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.33, 0.42, 5, 10), jacket)
    torso.position.y = 0.02
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), skin)
    head.position.y = 0.68
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.23, 10, 8), cloth)
    hair.position.set(0, 0.78, 0.025)
    hair.scale.set(1, 0.66, 0.9)
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.65, 0.32), cloth)
    legs.position.y = -0.52
    legs.position.z = 0.02
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.18), orange)
    pack.position.set(0, 0.14, 0.36)
    for (const mesh of [torso, head, hair, legs, pack]) { mesh.castShadow = true; g.add(mesh) }
    return g
  }
}

function dampAngle(from: number, to: number, lambda: number, dt: number): number {
  let delta = (to - from) % (Math.PI * 2)
  if (delta > Math.PI) delta -= Math.PI * 2
  if (delta < -Math.PI) delta += Math.PI * 2
  return from + delta * (1 - Math.exp(-lambda * dt))
}
