import * as THREE from 'three'
import type { Physics } from '../engine/physics'
import type { PickupKind } from './rules'

export type PickupSpot = { kind: PickupKind; position: THREE.Vector3 }
export type EnemyRoute = { kind: 'sporebound' | 'vine-ripper'; route: THREE.Vector3[] }
export type Obstacle = { x: number; z: number; hx: number; hz: number }

type Building = { x: number; z: number; w: number; d: number; h: number; tint: number }

/** Two rows of abandoned blocks around one main street — the playable quarantine zone. */
const BUILDINGS: Building[] = [
  { x: -17, z: 24, w: 11, d: 12, h: 19, tint: 0x2b2f36 },
  { x: -16, z: 6, w: 10, d: 14, h: 27, tint: 0x262b31 },
  { x: -18, z: -10, w: 12, d: 16, h: 15, tint: 0x30343a },
  { x: -15, z: -27, w: 10, d: 12, h: 23, tint: 0x24282e },
  { x: 17, z: 27, w: 11, d: 12, h: 21, tint: 0x2a2e35 },
  { x: 16, z: 8, w: 11, d: 14, h: 31, tint: 0x272b32 },
  { x: 18, z: -9, w: 10, d: 16, h: 17, tint: 0x2f333a },
  { x: 15, z: -27, w: 10, d: 13, h: 25, tint: 0x242930 },
]

export class World {
  readonly scene = new THREE.Scene()
  /** Feet position of the player spawn. */
  readonly spawn = new THREE.Vector3(0, 0.02, 26)
  readonly signalPosition = new THREE.Vector3(-2, 0.02, -31)
  readonly bounds = { minX: -28, maxX: 28, minZ: -35, maxZ: 35 }
  /** Coarse circles/boxes used by infected steering and for keeping the player in bounds. */
  readonly obstacles: Obstacle[] = []
  readonly pickupSpots: PickupSpot[] = [
    { kind: 'ammo', position: new THREE.Vector3(5.5, 0.45, 19) },
    { kind: 'ammo', position: new THREE.Vector3(-9, 0.45, 2) },
    { kind: 'ammo', position: new THREE.Vector3(8.5, 0.45, -18) },
    { kind: 'medkit', position: new THREE.Vector3(3.5, 0.45, -2) },
    { kind: 'medkit', position: new THREE.Vector3(-5, 0.45, -18) },
    { kind: 'scrap', position: new THREE.Vector3(-6, 0.45, 12) },
    { kind: 'scrap', position: new THREE.Vector3(7.5, 0.45, -6) },
    { kind: 'scrap', position: new THREE.Vector3(-7, 0.45, -25) },
    { kind: 'evidence', position: new THREE.Vector3(6.5, 0.45, 22) },
  ]
  readonly enemyRoutes: EnemyRoute[] = [
    { kind: 'sporebound', route: [new THREE.Vector3(-3, 0.02, 17), new THREE.Vector3(-3, 0.02, 3), new THREE.Vector3(3, 0.02, -5)] },
    { kind: 'vine-ripper', route: [new THREE.Vector3(7, 0.02, 10), new THREE.Vector3(7, 0.02, -12), new THREE.Vector3(2, 0.02, -21)] },
    { kind: 'sporebound', route: [new THREE.Vector3(-6, 0.02, -9), new THREE.Vector3(-6, 0.02, -26), new THREE.Vector3(-1, 0.02, -29)] },
    { kind: 'vine-ripper', route: [new THREE.Vector3(4, 0.02, 30), new THREE.Vector3(-4, 0.02, 30)] },
  ]

  private readonly beacon = new THREE.Group()
  private readonly beaconCore = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.42, 1),
    new THREE.MeshStandardMaterial({ color: '#7ff2ff', emissive: '#3fe6ff', emissiveIntensity: 2.4, toneMapped: false }),
  )
  private readonly beaconLight = new THREE.PointLight('#4fe3ff', 18, 26, 2)
  private readonly lampLights: THREE.PointLight[] = []
  private readonly windowMatrices: THREE.Matrix4[] = []
  private time = 0

  constructor() {
    this.scene.background = new THREE.Color('#070b10')
    this.scene.fog = new THREE.FogExp2('#0a1017', 0.021)

    const hemi = new THREE.HemisphereLight('#5b7f9e', '#0a0d11', 0.75)
    this.scene.add(hemi)

    const moon = new THREE.DirectionalLight('#a8c8ea', 1.15)
    moon.position.set(-24, 38, 18)
    moon.castShadow = true
    moon.shadow.mapSize.set(2048, 2048)
    moon.shadow.camera.left = -42
    moon.shadow.camera.right = 42
    moon.shadow.camera.top = 42
    moon.shadow.camera.bottom = -42
    moon.shadow.camera.far = 110
    moon.shadow.bias = -0.0008
    this.scene.add(moon)
    this.scene.add(moon.target)

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(96, 104),
      new THREE.MeshStandardMaterial({ color: '#15191d', roughness: 0.94, metalness: 0.05 }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    this.scene.add(ground)

    this.buildRoad()
    for (const b of BUILDINGS) this.addBuilding(b)
    this.addWindows()
    this.addProps()
    this.addSignal()
    this.addPerimeter()
  }

  /** Register static colliders. Called once, after the physics world exists. */
  build(physics: Physics): void {
    physics.addStaticBox(new THREE.Vector3(0, -0.5, 0), new THREE.Vector3(96, 1, 104))
    for (const b of BUILDINGS) {
      physics.addStaticBox(new THREE.Vector3(b.x, b.h / 2, b.z), new THREE.Vector3(b.w, b.h, b.d))
    }
    for (const o of this.obstacles) {
      physics.addStaticBox(new THREE.Vector3(o.x, 1.4, o.z), new THREE.Vector3(o.hx * 2, 2.8, o.hz * 2))
    }
    const { minX, maxX, minZ, maxZ } = this.bounds
    const wall = new THREE.Vector3(1, 4, 1)
    physics.addStaticBox(new THREE.Vector3(minX - 0.5, 2, 0), new THREE.Vector3(wall.x, wall.y, 74))
    physics.addStaticBox(new THREE.Vector3(maxX + 0.5, 2, 0), new THREE.Vector3(wall.x, wall.y, 74))
    physics.addStaticBox(new THREE.Vector3(0, 2, minZ - 0.5), new THREE.Vector3(60, wall.y, wall.z))
    physics.addStaticBox(new THREE.Vector3(0, 2, maxZ + 0.5), new THREE.Vector3(60, wall.y, wall.z))
    physics.addStaticBox(new THREE.Vector3(this.signalPosition.x, 3.5, this.signalPosition.z), new THREE.Vector3(0.5, 7, 0.5))
  }

  update(dt: number): void {
    this.time += dt
    const pulse = 0.6 + Math.abs(Math.sin(this.time * 1.6)) * 0.9
    const mat = this.beaconCore.material as THREE.MeshStandardMaterial
    mat.emissiveIntensity = 1.4 + pulse * 1.6
    this.beaconLight.intensity = 10 + pulse * 14
    this.beacon.rotation.y += dt * 0.5
    this.beaconCore.position.y = 7.4 + Math.sin(this.time * 1.4) * 0.12
    for (let i = 0; i < this.lampLights.length; i += 1) {
      const flicker = i === 1 ? (Math.sin(this.time * 23) > 0.82 ? 0.15 : 1) : 1
      this.lampLights[i].intensity = 9 * flicker
    }
  }

  private buildRoad(): void {
    const lineMat = new THREE.MeshStandardMaterial({ color: '#c8c2a4', roughness: 0.8, emissive: '#2a2718', emissiveIntensity: 0.4 })
    for (let z = -32; z <= 34; z += 6) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 2.6), lineMat)
      dash.position.set(0, 0.02, z)
      this.scene.add(dash)
    }
    const kerbMat = new THREE.MeshStandardMaterial({ color: '#23272c', roughness: 0.95 })
    for (const side of [-1, 1]) {
      const kerb = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.16, 76), kerbMat)
      kerb.position.set(side * 8.6, 0.08, -1)
      kerb.receiveShadow = true
      this.scene.add(kerb)
    }
  }

  private addBuilding(b: Building): void {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(b.w, b.h, b.d),
      new THREE.MeshStandardMaterial({ color: b.tint, roughness: 0.93, metalness: 0.08 }),
    )
    mesh.position.set(b.x, b.h / 2, b.z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    this.scene.add(mesh)

    // Lit windows on the street-facing facade, collected into one instanced mesh later.
    const side = b.x < 0 ? 1 : -1
    const face = b.x + side * (b.w / 2 + 0.03)
    const cols = Math.max(2, Math.floor(b.d / 2.6))
    const rows = Math.max(2, Math.floor((b.h - 3) / 3.1))
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0))
    const scale = new THREE.Vector3(1, 1, 1)
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        if ((r * cols + c) % 4 === 0) continue
        const pos = new THREE.Vector3(face, 2.6 + r * 3.1, b.z - b.d / 2 + 1.4 + c * 2.6)
        this.windowMatrices.push(new THREE.Matrix4().compose(pos, q, scale))
      }
    }
  }

  private addWindows(): void {
    if (!this.windowMatrices.length) return
    const mat = new THREE.MeshStandardMaterial({
      color: '#0b1620',
      emissive: '#8ad4ff',
      emissiveIntensity: 0.55,
      roughness: 0.35,
      metalness: 0.1,
    })
    const instanced = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.95, 1.35), mat, this.windowMatrices.length)
    this.windowMatrices.forEach((m, i) => instanced.setMatrixAt(i, m))
    instanced.instanceMatrix.needsUpdate = true
    this.scene.add(instanced)
  }

  private addProps(): void {
    this.addContainer(-9.5, -2, 0x3f4a34)
    this.addContainer(9.5, 4, 0x4a3a2c)
    this.addContainer(-10, 20, 0x37414a)
    this.addCar(3.4, 14, 0.08, 0x39424d)
    this.addCar(-3.6, -6, -0.06, 0x4a3b39)
    this.addCar(3.8, -24, 0.12, 0x2f3a41)
    for (const [x, z] of [[-7, 8], [7, 1], [-8, -14], [8, -26]] as const) this.addBarrel(x, z)
    for (const [x, z, rot] of [[-8.6, 18, 0], [8.6, -12, 0.2], [-8.6, -28, -0.1]] as const) this.addLamp(x, z, rot)
  }

  private addContainer(x: number, z: number, tint: number): void {
    const w = 2.6
    const h = 2.7
    const d = 6
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color: tint, roughness: 0.86, metalness: 0.35 }),
    )
    box.position.set(x, h / 2, z)
    box.castShadow = true
    box.receiveShadow = true
    this.scene.add(box)
    this.obstacles.push({ x, z, hx: w / 2, hz: d / 2 })
  }

  private addCar(x: number, z: number, rotY: number, tint: number): void {
    const group = new THREE.Group()
    const paint = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.55, metalness: 0.55 })
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.62, 4.1), paint)
    body.position.y = 0.62
    body.castShadow = true
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.55, 2), new THREE.MeshStandardMaterial({ color: '#0d1418', roughness: 0.25, metalness: 0.7 }))
    cabin.position.set(0, 1.16, -0.15)
    cabin.castShadow = true
    group.add(body, cabin)
    group.position.set(x, 0, z)
    group.rotation.y = rotY
    this.scene.add(group)
    this.obstacles.push({ x, z, hx: 1.05, hz: 2.15 })
  }

  private addBarrel(x: number, z: number): void {
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.36, 0.95, 14),
      new THREE.MeshStandardMaterial({ color: '#5b3a24', roughness: 0.75, metalness: 0.4 }),
    )
    barrel.position.set(x, 0.48, z)
    barrel.castShadow = true
    barrel.receiveShadow = true
    this.scene.add(barrel)
    this.obstacles.push({ x, z, hx: 0.4, hz: 0.4 })
  }

  private addLamp(x: number, z: number, rot: number): void {
    const group = new THREE.Group()
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 6.4, 8), new THREE.MeshStandardMaterial({ color: '#2c3138', roughness: 0.8, metalness: 0.5 }))
    pole.position.y = 3.2
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.12), new THREE.MeshStandardMaterial({ color: '#2c3138', metalness: 0.6, roughness: 0.6 }))
    arm.position.set(x < 0 ? 0.7 : -0.7, 6.3, 0)
    const bulb = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.12, 0.3),
      new THREE.MeshStandardMaterial({ color: '#ffe9b8', emissive: '#ffd27a', emissiveIntensity: 2.2, toneMapped: false }),
    )
    bulb.position.set(x < 0 ? 1.35 : -1.35, 6.22, 0)
    group.add(pole, arm, bulb)
    group.position.set(x, 0, z)
    group.rotation.y = rot
    this.scene.add(group)
    const light = new THREE.PointLight('#ffd9a0', 9, 22, 2)
    light.position.set(x + (x < 0 ? 1.2 : -1.2), 6.1, z)
    this.scene.add(light)
    this.lampLights.push(light)
  }

  private addSignal(): void {
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.24, 7.2, 10),
      new THREE.MeshStandardMaterial({ color: '#3b444c', roughness: 0.7, metalness: 0.6 }),
    )
    mast.position.set(this.signalPosition.x, 3.6, this.signalPosition.z)
    mast.castShadow = true
    this.scene.add(mast)

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 2.1, 40),
      new THREE.MeshStandardMaterial({ color: '#3fe6ff', emissive: '#3fe6ff', emissiveIntensity: 1.6, transparent: true, opacity: 0.55, side: THREE.DoubleSide, toneMapped: false }),
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.set(this.signalPosition.x, 0.05, this.signalPosition.z)
    this.scene.add(ring)

    this.beaconCore.position.set(0, 7.4, 0)
    this.beaconLight.position.set(0, 7.2, 0)
    this.beacon.add(this.beaconCore, this.beaconLight)
    this.beacon.position.copy(this.signalPosition)
    this.scene.add(this.beacon)
  }

  private addPerimeter(): void {
    const mat = new THREE.MeshStandardMaterial({ color: '#20252b', roughness: 0.9, metalness: 0.2 })
    const { minX, maxX, minZ, maxZ } = this.bounds
    const walls: Array<[number, number, number, number]> = [
      [minX, 0, 0.5, 70],
      [maxX, 0, 0.5, 70],
      [0, minZ, 58, 0.5],
      [0, maxZ, 58, 0.5],
    ]
    for (const [x, z, w, d] of walls) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w || 0.5, 3.2, d || 0.5), mat)
      wall.position.set(x, 1.6, z)
      wall.castShadow = true
      wall.receiveShadow = true
      this.scene.add(wall)
    }
  }
}
