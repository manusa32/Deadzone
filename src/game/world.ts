import * as THREE from 'three'
import type { Physics } from '../engine/physics'

export type PickupSpot = { kind: 'ammo' | 'medkit' | 'scrap' | 'evidence'; position: THREE.Vector3 }

/** A compact, readable abandoned-city block built from authored original geometry. */
export class World {
  readonly scene = new THREE.Scene()
  readonly sun: THREE.DirectionalLight
  readonly spawn = new THREE.Vector3(0, 0.92, 31)
  readonly enemySpots = [new THREE.Vector3(-1.8, 0.92, 8), new THREE.Vector3(2.8, 0.92, -12)]
  readonly pickupSpots: PickupSpot[] = [
    { kind: 'ammo', position: new THREE.Vector3(-3.3, 0.45, 20) },
    { kind: 'scrap', position: new THREE.Vector3(3.2, 0.4, 8) },
    { kind: 'medkit', position: new THREE.Vector3(4.4, 0.45, -2) },
    { kind: 'evidence', position: new THREE.Vector3(-0.6, 0.45, -17) },
    { kind: 'ammo', position: new THREE.Vector3(-4.2, 0.45, -24) },
  ]
  readonly signalPosition = new THREE.Vector3(0, 0.92, -34)
  readonly signal: THREE.Group
  private lights: THREE.PointLight[] = []
  private time = 0

  constructor(private readonly physics: Physics, shadowMapSize: number) {
    this.scene.background = new THREE.Color('#66706a')
    this.scene.fog = new THREE.Fog('#66706a', 30, 92)
    this.scene.add(new THREE.HemisphereLight('#c6cec3', '#222a28', 1.05))
    const ambient = new THREE.AmbientLight('#d2c9ae', 0.28)
    this.scene.add(ambient)
    this.sun = new THREE.DirectionalLight('#d0c3a3', 1.75)
    this.sun.position.set(-20, 30, 12)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(shadowMapSize, shadowMapSize)
    this.sun.shadow.camera.left = -42
    this.sun.shadow.camera.right = 42
    this.sun.shadow.camera.top = 62
    this.sun.shadow.camera.bottom = -62
    this.sun.shadow.camera.near = 1
    this.sun.shadow.camera.far = 100
    this.sun.shadow.bias = -0.00035
    this.sun.shadow.normalBias = 0.035
    this.scene.add(this.sun, this.sun.target)
    this.buildStreet()
    this.buildBuildings()
    this.buildWrecks()
    this.buildOvergrowth()
    this.signal = this.buildSignal()
  }

  update(dt: number, focus: THREE.Vector3): void {
    this.time += dt
    this.sun.position.set(focus.x - 20, focus.y + 28, focus.z + 18)
    this.sun.target.position.copy(focus)
    for (let i = 0; i < this.lights.length; i++) {
      const pulse = 0.92 + Math.sin(this.time * (1.2 + i * 0.09) + i) * 0.06
      this.lights[i].intensity = 0.55 * pulse
    }
    this.signal.rotation.y = Math.sin(this.time * 0.12) * 0.05
  }

  setSignalActive(active: boolean): void {
    const lamp = this.signal.userData.lamp as THREE.Mesh
    ;(lamp.material as THREE.MeshStandardMaterial).emissiveIntensity = active ? 2.2 : 0.32
    this.signal.userData.active = active
  }

  private buildStreet(): void {
    const concrete = new THREE.MeshStandardMaterial({ color: '#565d58', roughness: 0.97 })
    const asphalt = new THREE.MeshStandardMaterial({ color: '#303735', roughness: 1 })
    const curb = new THREE.MeshStandardMaterial({ color: '#777c72', roughness: 1 })
    const ground = new THREE.Mesh(new THREE.BoxGeometry(54, 0.6, 94), concrete)
    ground.position.set(0, -0.32, -2)
    ground.receiveShadow = true
    this.scene.add(ground)
    this.physics.addStaticBox(ground.position, new THREE.Vector3(54, 0.6, 94))
    const road = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.035, 92), asphalt)
    road.position.set(0, 0.002, -2)
    road.receiveShadow = true
    this.scene.add(road)
    for (const x of [-8.3, 8.3]) {
      const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.16, 92), curb)
      sidewalk.position.set(x, 0.04, -2)
      sidewalk.receiveShadow = true
      this.scene.add(sidewalk)
      this.physics.addStaticBox(sidewalk.position, new THREE.Vector3(1.1, 0.16, 92))
    }
    const lineMat = new THREE.MeshBasicMaterial({ color: '#a79265', transparent: true, opacity: 0.25 })
    for (let z = -43; z < 42; z += 7) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.012, 2.6), lineMat)
      dash.position.set(0, 0.027, z)
      this.scene.add(dash)
    }
    const crackMat = new THREE.MeshBasicMaterial({ color: '#151a19', transparent: true, opacity: 0.58 })
    for (const [x, z, w, length, rotation] of [[-2, 22, 0.08, 3.6, 0.32], [3.5, 9, 0.06, 2.7, -0.56], [-1.2, -2, 0.07, 4.1, 0.2], [2, -21, 0.06, 3.4, -0.26], [-2.7, -37, 0.08, 2.2, 0.42]]) {
      const crack = new THREE.Mesh(new THREE.BoxGeometry(w, 0.015, length), crackMat)
      crack.position.set(x, 0.028, z)
      crack.rotation.y = rotation
      this.scene.add(crack)
    }
    this.addLamp(-7.5, 0, 21)
    this.addLamp(7.5, 0, 2)
    this.addLamp(-7.5, 0, -17)
    this.addLamp(7.5, 0, -35)
    this.addDebris(-6.9, 0.3, -4, 1.2)
    this.addDebris(6.8, 0.25, -27, 0.9)
  }

  private buildBuildings(): void {
    const shells = ['#454a46', '#51554f', '#404745', '#59574f']
    const roofMat = new THREE.MeshStandardMaterial({ color: '#282e2c', roughness: 0.94 })
    const windowMat = new THREE.MeshStandardMaterial({ color: '#58625c', emissive: '#806d4d', emissiveIntensity: 0.14, roughness: 0.7 })
    const trim = new THREE.MeshStandardMaterial({ color: '#252b29', roughness: 0.88 })
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const z = -34 + i * 17
        const width = 10.3 + (i % 2) * 1.4
        const depth = 13.6 + (i % 3) * 1.2
        const height = 10 + ((i * 7 + side * 3 + 20) % 9)
        const x = side * (13.6 + width / 2)
        const shell = new THREE.MeshStandardMaterial({ color: shells[(i + (side > 0 ? 1 : 0)) % shells.length], roughness: 0.96 })
        const building = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), shell)
        building.position.set(x, height / 2 - 0.05, z)
        building.castShadow = true
        building.receiveShadow = true
        this.scene.add(building)
        this.physics.addStaticBox(building.position, new THREE.Vector3(width, height, depth))
        const roof = new THREE.Mesh(new THREE.BoxGeometry(width + 0.4, 0.34, depth + 0.4), roofMat)
        roof.position.set(x, height + 0.08, z)
        roof.castShadow = true
        this.scene.add(roof)
        const faceX = x - side * (width / 2 + 0.025)
        for (let row = 1; row < Math.floor(height / 2.8); row++) {
          for (let col = 0; col < 3; col++) {
            const wx = x - side * (width * 0.32) + side * col * (width * 0.32)
            const window = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.15, 1.35), windowMat)
            window.position.set(wx, row * 2.7 + 1.6, z - depth / 2 - 0.035)
            window.material = windowMat
            this.scene.add(window)
          }
        }
        const awning = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.85, width * 0.56), trim)
        awning.position.set(faceX, 3.1, z)
        this.scene.add(awning)
        if (i === 1 || i === 3) this.addVines(side * 9.1, z - 3, 0.65 + (i % 2) * 0.2)
      }
    }
  }

  private buildWrecks(): void {
    const rust = new THREE.MeshStandardMaterial({ color: '#554940', roughness: 0.9, metalness: 0.08 })
    const glass = new THREE.MeshStandardMaterial({ color: '#384541', roughness: 0.24, metalness: 0.18 })
    const tire = new THREE.MeshStandardMaterial({ color: '#171c1b', roughness: 1 })
    const addCar = (x: number, z: number, yaw: number, bus = false) => {
      const group = new THREE.Group()
      const length = bus ? 7.1 : 4.6
      const width = bus ? 2.5 : 2.1
      const shell = new THREE.Mesh(new THREE.BoxGeometry(width, bus ? 2.3 : 1.1, length), rust)
      shell.position.y = bus ? 1.08 : 0.65
      shell.rotation.z = bus ? 0.035 : -0.04
      shell.castShadow = true
      shell.receiveShadow = true
      group.add(shell)
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(width * 0.82, bus ? 0.8 : 0.8, length * 0.52), glass)
      cabin.position.set(0, bus ? 2.12 : 1.34, -length * 0.03)
      group.add(cabin)
      const wheel = new THREE.CylinderGeometry(bus ? 0.46 : 0.38, bus ? 0.46 : 0.38, 0.22, 12)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const w = new THREE.Mesh(wheel, tire)
        w.rotation.z = Math.PI / 2
        w.position.set(sx * width * 0.49, 0.4, sz * length * 0.31)
        group.add(w)
      }
      group.position.set(x, 0, z)
      group.rotation.y = yaw
      this.scene.add(group)
      this.physics.addStaticBox(group.position.clone().add(new THREE.Vector3(0, 0.9, 0)), new THREE.Vector3(width, 1.65, length), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw))
    }
    addCar(-4.9, 8.3, -0.08, true)
    addCar(5.1, -5.1, 0.13)
    addCar(-5.2, -29, -0.1)
    this.addDebris(4.8, 0.22, 23, 1.1)
    this.addDebris(-4.7, 0.2, -11, 0.78)
  }

  private buildOvergrowth(): void {
    const bark = new THREE.MeshStandardMaterial({ color: '#393c30', roughness: 1 })
    const leaves = ['#415141', '#59644a', '#737254'].map(color => new THREE.MeshStandardMaterial({ color, roughness: 0.98 }))
    for (const side of [-1, 1]) for (let i = 0; i < 8; i++) {
      const x = side * (9.7 + (i % 3) * 0.8)
      const z = -39 + i * 10.7
      if ((side < 0 && i === 6) || (side > 0 && i === 3)) continue
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, 1.6, 6), bark)
      trunk.position.set(x, 0.8, z)
      trunk.castShadow = true
      this.scene.add(trunk)
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.78, 0), leaves[i % leaves.length])
      crown.position.set(x + side * 0.1, 1.75, z)
      crown.scale.set(1, 1.1, 0.9)
      crown.castShadow = true
      this.scene.add(crown)
      this.physics.addStaticCylinder(new THREE.Vector3(x, 0.8, z), 0.18, 1.6)
      if (i % 2 === 0) this.addVines(x, z + 2.1, 0.45)
    }
    for (let i = 0; i < 7; i++) {
      const patch = new THREE.Mesh(new THREE.SphereGeometry(0.38 + (i % 3) * 0.1, 8, 6), leaves[(i + 1) % leaves.length])
      patch.scale.y = 0.45
      patch.position.set(i % 2 ? 9.1 : -9.2, 0.24, 28 - i * 9.5)
      this.scene.add(patch)
    }
  }

  private buildSignal(): THREE.Group {
    const group = new THREE.Group()
    const dark = new THREE.MeshStandardMaterial({ color: '#2b302e', roughness: 0.84, metalness: 0.2 })
    const lampMat = new THREE.MeshStandardMaterial({ color: '#9e6f43', emissive: '#d68a39', emissiveIntensity: 0.32, roughness: 0.38 })
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 1.1), dark)
    plinth.position.y = 0.45
    plinth.castShadow = true
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.08, 2.9, 8), dark)
    mast.position.set(0.48, 2, -0.12)
    const cross = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.045, 0.08), dark)
    cross.position.set(0.48, 3.2, -0.12)
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.24, 0.34), lampMat)
    lamp.position.set(0.48, 3.02, -0.12)
    lamp.castShadow = true
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.6, 8), dark)
    antenna.position.set(-0.52, 1.6, 0.08)
    group.add(plinth, mast, cross, lamp, antenna)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.035, 8, 48), new THREE.MeshBasicMaterial({ color: '#a76c3d', transparent: true, opacity: 0.72 }))
    ring.rotation.x = Math.PI / 2
    ring.position.y = 0.06
    group.add(ring)
    group.position.set(this.signalPosition.x, 0, this.signalPosition.z)
    group.userData.lamp = lamp
    this.scene.add(group)
    this.physics.addStaticBox(new THREE.Vector3(group.position.x, 0.45, group.position.z), new THREE.Vector3(1.4, 0.9, 1.1))
    return group
  }

  private addLamp(x: number, y: number, z: number): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: '#343936', roughness: 0.84, metalness: 0.28 })
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 5.3, 8), poleMat)
    pole.position.set(x, y + 2.65, z)
    pole.castShadow = true
    this.scene.add(pole)
    this.physics.addStaticCylinder(new THREE.Vector3(x, 2.65, z), 0.12, 5.3)
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.18, 0.32), new THREE.MeshStandardMaterial({ color: '#887351', emissive: '#b18851', emissiveIntensity: 0.48, roughness: 0.4 }))
    head.position.set(x, 5.26, z)
    this.scene.add(head)
    const light = new THREE.PointLight('#c29b69', 0.55, 10, 2)
    light.position.set(x, 4.95, z)
    this.scene.add(light)
    this.lights.push(light)
  }

  private addDebris(x: number, y: number, z: number, scale: number): void {
    const palette = ['#504b41', '#5a5147', '#65655b']
    const mat = new THREE.MeshStandardMaterial({ color: palette[Math.floor(Math.abs(x + z)) % palette.length], roughness: 0.98 })
    for (let i = 0; i < 5; i++) {
      const piece = new THREE.Mesh(new THREE.BoxGeometry(0.28 + (i % 2) * 0.24, 0.16 + (i % 3) * 0.08, 0.35 + (i % 2) * 0.18), mat)
      piece.position.set(x + (i - 2) * scale * 0.36, y + 0.08, z + Math.sin(i * 5) * scale * 0.45)
      piece.rotation.y = i * 0.74
      piece.rotation.z = i % 2 ? 0.08 : -0.12
      piece.castShadow = true
      this.scene.add(piece)
    }
  }

  private addVines(x: number, z: number, scale: number): void {
    const vineMat = new THREE.MeshStandardMaterial({ color: '#33483a', roughness: 1 })
    for (let i = 0; i < 4; i++) {
      const vine = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.06, 1.7 + (i % 2) * 0.9, 5), vineMat)
      vine.position.set(x + (i - 1.5) * 0.18 * scale, 2.1 + (i % 2) * 0.4, z + (i % 2) * 0.16)
      vine.rotation.z = (i - 1.5) * 0.1
      this.scene.add(vine)
    }
  }
}
