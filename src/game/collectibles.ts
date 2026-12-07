import * as THREE from 'three'
import type { PickupSpot } from './world'
import type { PickupKind } from './rules'

type Pickup = { mesh: THREE.Group; home: THREE.Vector3; kind: PickupKind; taken: boolean; phase: number }
export type CollectedPickup = { kind: PickupKind; at: THREE.Vector3 }

/** Small, readable world pickups, collected by proximity and applied by the pure rule layer. */
export class Collectibles {
  readonly group = new THREE.Group()
  private items: Pickup[] = []
  private time = 0

  constructor(spots: PickupSpot[]) {
    const palette = {
      ammo: new THREE.MeshStandardMaterial({ color: '#6e6045', roughness: 0.85, metalness: 0.15 }),
      medkit: new THREE.MeshStandardMaterial({ color: '#c0b9a5', roughness: 0.88 }),
      scrap: new THREE.MeshStandardMaterial({ color: '#786f60', roughness: 0.94, metalness: 0.22 }),
      evidence: new THREE.MeshStandardMaterial({ color: '#554537', roughness: 0.7, metalness: 0.18 }),
    }
    for (const spot of spots) {
      const root = new THREE.Group()
      const material = palette[spot.kind]
      let body: THREE.Mesh
      if (spot.kind === 'ammo') {
        body = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.34, 0.36), material)
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.36, 0.37), new THREE.MeshStandardMaterial({ color: '#9d7a40', metalness: 0.42, roughness: 0.48 }))
        root.add(band)
      } else if (spot.kind === 'medkit') {
        body = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.32, 0.4), material)
        const red = new THREE.MeshStandardMaterial({ color: '#963d36', emissive: '#51211d', emissiveIntensity: 0.18 })
        const v = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.33, 0.04), red)
        const h = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.04), red)
        v.position.z = -0.22; h.position.z = -0.22
        root.add(v, h)
      } else if (spot.kind === 'evidence') {
        body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.17, 0.38), material)
        const indicator = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshStandardMaterial({ color: '#cb9657', emissive: '#cb7b34', emissiveIntensity: 0.8 }))
        indicator.position.set(0.15, 0.1, -0.08)
        root.add(indicator)
      } else {
        body = new THREE.Mesh(new THREE.DodecahedronGeometry(0.23, 0), material)
      }
      body.castShadow = true
      body.receiveShadow = true
      root.add(body)
      root.position.copy(spot.position)
      this.group.add(root)
      this.items.push({ mesh: root, home: spot.position.clone(), kind: spot.kind, taken: false, phase: spot.position.x * 0.7 + spot.position.z * 0.3 })
    }
  }

  collect(player: THREE.Vector3, radius: number): CollectedPickup[] {
    const picked: CollectedPickup[] = []
    for (const item of this.items) {
      if (item.taken || item.home.distanceToSquared(player) > radius * radius) continue
      item.taken = true
      item.mesh.visible = false
      picked.push({ kind: item.kind, at: item.home.clone() })
    }
    return picked
  }

  reset(): void {
    for (const item of this.items) { item.taken = false; item.mesh.visible = true }
  }

  animate(dt: number): void {
    this.time += dt
    for (const item of this.items) {
      if (item.taken) continue
      item.mesh.position.y = item.home.y + Math.sin(this.time * 1.3 + item.phase) * 0.035
      item.mesh.rotation.y = Math.sin(this.time * 0.35 + item.phase) * 0.12
    }
  }
}
