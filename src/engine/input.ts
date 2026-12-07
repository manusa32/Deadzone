/** Keyboard/mouse, gamepad and touch input normalized to game actions. */
export type Action =
  | 'sprint'
  | 'crouch'
  | 'jump'
  | 'pause'
  | 'confirm'
  | 'back'
  | 'interact'
  | 'reload'
  | 'heal'
  | 'flashlight'
  | 'inventory'
  | 'fire'
  | 'aim'
export type InputMethod = 'keyboard' | 'gamepad' | 'touch'

const KEY_BINDINGS: Record<Action, string[]> = {
  sprint: ['ShiftLeft', 'ShiftRight'],
  crouch: ['ControlLeft', 'ControlRight'],
  jump: ['Space'],
  pause: ['Escape', 'KeyP'],
  confirm: ['Enter', 'NumpadEnter'],
  back: [],
  interact: ['KeyE'],
  reload: ['KeyR'],
  heal: ['KeyQ'],
  flashlight: ['KeyF'],
  inventory: ['Tab'],
  fire: [],
  aim: [],
}
const MOVE_KEYS = { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'] }
const PAD_BINDINGS: Record<Action, number[]> = { sprint: [4, 10], crouch: [1], jump: [0], pause: [9], confirm: [0], back: [1], interact: [3], reload: [2], heal: [11], flashlight: [5], inventory: [8], fire: [7], aim: [6] }

/** Standard-mapping D-pad buttons: 12 up, 13 down, 14 left, 15 right. */
const PAD_DPAD = { up: 12, down: 13, left: 14, right: 15 }

/** Radians per second of camera turn at full stick deflection. */
const PAD_LOOK_SPEED = 2.7

export class Input {
  readonly move = { x: 0, y: 0 }
  readonly look = { x: 0, y: 0 }
  method: InputMethod = 'keyboard'
  sensitivity = 1
  invertY = false
  private keys = new Set<string>()
  private held_ = new Set<Action>()
  private pressed_ = new Set<Action>()
  private touchMove = { x: 0, y: 0 }
  private touchButtons = new Set<Action>()
  private padPrev: boolean[] = []
  private padIndex = -1
  private padId = ''
  private listeners: Array<() => void> = []

  constructor(private readonly canvas: HTMLCanvasElement) {
    const on = <K extends keyof WindowEventMap>(target: Window | HTMLElement, type: K, fn: (e: WindowEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      target.addEventListener(type, fn as EventListener, opts)
      this.listeners.push(() => target.removeEventListener(type, fn as EventListener, opts))
    }
    on(window, 'keydown', e => {
      if (e.repeat) return
      this.keys.add(e.code)
      this.method = 'keyboard'
      for (const [action, codes] of Object.entries(KEY_BINDINGS) as [Action, string[]][]) if (codes.includes(e.code)) this.pressed_.add(action)
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
    })
    on(window, 'keyup', e => this.keys.delete(e.code))
    on(window, 'blur', () => { this.keys.clear(); this.held_.clear() })
    on(window, 'gamepaddisconnected', e => { if (e.gamepad.index === this.padIndex) this.resetPad() })
    on(window, 'mousedown', e => {
      if (e.button === 0) { this.pressed_.add('fire'); this.held_.add('fire') }
      if (e.button === 2) { this.pressed_.add('aim'); this.held_.add('aim') }
    })
    on(window, 'mouseup', e => {
      if (e.button === 0) this.held_.delete('fire')
      if (e.button === 2) this.held_.delete('aim')
    })
    on(canvas, 'contextmenu', e => e.preventDefault())
    on(window, 'mousemove', e => {
      if (document.pointerLockElement !== canvas) return
      this.look.x += e.movementX * 0.0021
      this.look.y += e.movementY * 0.0021
    })
  }

  lockPointer(): void {
    if (this.method !== 'touch' && document.pointerLockElement !== this.canvas) this.canvas.requestPointerLock?.()?.catch?.(() => undefined)
  }
  unlockPointer(): void { if (document.pointerLockElement) document.exitPointerLock() }
  setTouchMove(x: number, y: number): void { this.method = 'touch'; this.touchMove.x = x; this.touchMove.y = y }
  addTouchLook(dx: number, dy: number): void { this.method = 'touch'; this.look.x += dx * 0.006; this.look.y += dy * 0.006 }
  setTouchButton(action: Action, down: boolean): void {
    this.method = 'touch'
    if (down && !this.touchButtons.has(action)) this.pressed_.add(action)
    if (down) this.touchButtons.add(action); else this.touchButtons.delete(action)
  }
  private resetPad(): void { this.padPrev = []; this.padIndex = -1; this.padId = '' }

  update(frameSeconds = 1 / 60): void {
    const k = (codes: string[]) => codes.some(code => this.keys.has(code))
    let x = (k(MOVE_KEYS.right) ? 1 : 0) - (k(MOVE_KEYS.left) ? 1 : 0)
    let y = (k(MOVE_KEYS.up) ? 1 : 0) - (k(MOVE_KEYS.down) ? 1 : 0)
    this.held_ = new Set([...this.held_].filter(a => a === 'fire' || a === 'aim'))
    for (const [action, codes] of Object.entries(KEY_BINDINGS) as [Action, string[]][]) if (k(codes)) this.held_.add(action)
    for (const action of this.touchButtons) this.held_.add(action)
    if (this.touchMove.x !== 0 || this.touchMove.y !== 0) { x = this.touchMove.x; y = this.touchMove.y }
    const pad = navigator.getGamepads?.().find(p => p && p.connected)
    if (pad) {
      if (pad.index !== this.padIndex || pad.id !== this.padId) this.padPrev = []
      this.padIndex = pad.index; this.padId = pad.id
      const dead = (v: number) => Math.abs(v) < 0.18 ? 0 : v
      const lx = dead(pad.axes[0] ?? 0); const ly = dead(pad.axes[1] ?? 0)
      const rx = dead(pad.axes[2] ?? 0); const ry = dead(pad.axes[3] ?? 0)
      const pressed = (i: number) => pad.buttons[i]?.pressed === true
      const dpadX = (pressed(PAD_DPAD.right) ? 1 : 0) - (pressed(PAD_DPAD.left) ? 1 : 0)
      const dpadY = (pressed(PAD_DPAD.up) ? 1 : 0) - (pressed(PAD_DPAD.down) ? 1 : 0)
      if (lx || ly || rx || ry || pad.buttons.some(b => b.pressed)) this.method = 'gamepad'
      if (lx || ly) { x = lx; y = -ly }
      else if (dpadX || dpadY) { x = dpadX; y = dpadY }
      this.look.x += rx * PAD_LOOK_SPEED * frameSeconds; this.look.y += ry * PAD_LOOK_SPEED * frameSeconds
      for (const [action, buttons] of Object.entries(PAD_BINDINGS) as [Action, number[]][]) {
        if (buttons.some(i => pad.buttons[i]?.pressed)) this.held_.add(action)
        if (buttons.some(i => pad.buttons[i]?.pressed && !this.padPrev[i])) this.pressed_.add(action)
      }
      this.padPrev = pad.buttons.map(b => b.pressed)
    } else this.resetPad()
    const len = Math.hypot(x, y)
    this.move.x = len > 1 ? x / len : x
    this.move.y = len > 1 ? y / len : y
  }

  held(action: Action): boolean { return this.held_.has(action) }
  pressed(action: Action): boolean { return this.pressed_.has(action) }
  consume(action: Action): boolean { return this.pressed_.delete(action) }
  takeLook(): { x: number; y: number } {
    const out = { x: this.look.x * this.sensitivity, y: this.look.y * this.sensitivity * (this.invertY ? -1 : 1) }
    this.look.x = 0; this.look.y = 0
    return out
  }
  endFrame(): void { this.pressed_.clear() }
  dispose(): void { for (const off of this.listeners) off(); this.listeners = [] }
}
