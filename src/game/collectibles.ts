import * as THREE from 'three'
import type { PickupKind } from './rules'
import type { PickupSpot } from './world'

type Item = { kind: PickupKind; position: THREE.Vector3; mesh: THREE.Object3D; phase: number; taken: boolean }

const GLOW: Record<PickupKind, string> = {
  ammo: '#ffc46b',
  medkit: '#ff6b7a',
  scrap: '#ff9f43',
  evidence: '#5fe3ff',
}

/** Floating, spinning pickups with a proximity grab; each item is one small group of meshes. */
export class Pickups {
  private readonly group = new THREE.Group()
  private readonly items: Item[] = []

  constructor(scene: THREE.Scene, spots: PickupSpot[]) {
    for (const spot of spots) {
      const mesh = this.create(spot.kind)
      mesh.position.copy(spot.position)
      this.group.add(mesh)
      this.items.push({ kind: spot.kind, position: spot.position.clone(), mesh, phase: Math.random() * Math.PI * 2, taken: false })
    }
    scene.add(this.group)
  }

  update(dt: number): void {
    for (const item of this.items) {
      if (item.taken) continue
      item.phase += dt
      item.mesh.rotation.y += dt * 1.5
      item.mesh.position.y = item.position.y + Math.sin(item.phase * 1.8) * 0.07
    }
  }

  /** Collect the nearest item within reach. Returns its kind, or null. */
  take(position: THREE.Vector3): PickupKind | null {
    let found: Item | undefined
    let best = 1.6
    for (const item of this.items) {
      if (item.taken) continue
      const dist = Math.hypot(item.position.x - position.x, item.position.z - position.z)
      if (dist < best && Math.abs(item.position.y - position.y) < 2.2) {
        best = dist
        found = item
      }
    }
    if (!found) return null
    found.taken = true
    found.mesh.visible = false
    return found.kind
  }

  reset(): void {
    for (const item of this.items) {
      item.taken = false
      item.mesh.visible = true
    }
  }

  get remaining(): number {
    return this.items.filter(item => !item.taken).length
  }

  private create(kind: PickupKind): THREE.Object3D {
    const group = new THREE.Group()
    const glow = new THREE.MeshBasicMaterial({ color: GLOW[kind], transparent: true, opacity: 0.65, toneMapped: false })
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.46, 24), glow)
    ring.rotation.x = -Math.PI / 2
    ring.position.y = -0.28
    group.add(ring)

    const shell = new THREE.MeshStandardMaterial({
      color: GLOW[kind],
      emissive: new THREE.Color(GLOW[kind]),
      emissiveIntensity: 0.55,
      roughness: 0.5,
      metalness: 0.3,
    })

    switch (kind) {
      case 'ammo': {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.3, 0.36), new THREE.MeshStandardMaterial({ color: '#4a5033', roughness: 0.8, metalness: 0.25 }))
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.06, 0.1), shell)
        strip.position.y = 0.14
        group.add(box, strip)
        break
      }
      case 'medkit': {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.32, 0.34), new THREE.MeshStandardMaterial({ color: '#e8eef2', roughness: 0.7 }))
        const crossA = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.02), shell)
        const crossB = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.02), shell)
        crossA.position.z = 0.18
        crossB.position.z = 0.18
        group.add(box, crossA, crossB)
        break
      }
      case 'scrap': {
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), shell)
        group.add(core)
        break
      }
      case 'evidence': {
        const caseMesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.34), new THREE.MeshStandardMaterial({ color: '#1b2730', roughness: 0.5, metalness: 0.5 }))
        const tape = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, 0.2), shell)
        tape.position.y = 0.08
        group.add(caseMesh, tape)
        break
      }
    }

    group.traverse(child => {
      const mesh = child as THREE.Mesh
      if (mesh.isMesh) mesh.castShadow = true
    })
    return group
  }
}
