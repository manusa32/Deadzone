import * as THREE from 'three'
import { RAPIER, type Physics } from '../engine/physics'
import { CONFIG } from './config'

const C = CONFIG.camera
export class FollowCamera {
  readonly camera = new THREE.PerspectiveCamera(C.fov, 1, 0.1, 180)
  yaw = 0
  pitch = 0.22
  private distance: number = C.distance
  private readonly focus = new THREE.Vector3()
  private shake = 0
  constructor(private readonly physics: Physics, private readonly exclude: RAPIER.Collider) {}
  addShake(amount: number): void { this.shake = Math.min(1, this.shake + amount) }
  reset(target: THREE.Vector3, yaw = this.yaw): void { this.yaw = yaw; this.focus.copy(target); this.distance = C.distance; this.update(target, { x: 0, y: 0 }, 1, true) }
  update(target: THREE.Vector3, look: { x: number; y: number }, frameSeconds: number, snap = false, reducedMotion = false, aiming = false): void {
    const fov = aiming ? C.aimFov : C.fov
    if (this.camera.fov !== fov) { this.camera.fov = fov; this.camera.updateProjectionMatrix() }
    this.yaw -= look.x
    this.pitch = THREE.MathUtils.clamp(this.pitch + look.y, C.minPitch, C.maxPitch)
    const aim = target.clone().add(new THREE.Vector3(0, C.height * 0.42, 0))
    if (snap) this.focus.copy(aim)
    else {
      const k = 1 - Math.exp(-C.follow * frameSeconds)
      this.focus.x += (aim.x - this.focus.x) * k
      this.focus.z += (aim.z - this.focus.z) * k
      this.focus.y += (aim.y - this.focus.y) * (1 - Math.exp(-C.follow * 0.55 * frameSeconds))
    }
    const dir = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch))
    const side = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw))
    const shoulder = aiming ? 0.58 : 0.32
    const focus = this.focus.clone().addScaledVector(side, shoulder)
    const baseDistance = aiming ? C.aimDistance : C.distance
    let wanted = baseDistance
    const hit = this.physics.world.castRay(new RAPIER.Ray(focus, dir), baseDistance, true, undefined, undefined, this.exclude)
    if (hit) wanted = Math.max(1.2, hit.timeOfImpact - 0.35)
    this.distance = wanted < this.distance || snap ? wanted : THREE.MathUtils.damp(this.distance, wanted, 5, frameSeconds)
    this.camera.position.copy(focus).addScaledVector(dir, this.distance)
    this.camera.lookAt(focus)
    if (this.shake > 0 && !reducedMotion) {
      const s = this.shake * this.shake * 0.22
      this.camera.position.add(new THREE.Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s))
    }
    this.shake = Math.max(0, this.shake - frameSeconds * 2.5)
  }
}
