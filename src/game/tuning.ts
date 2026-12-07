import { CONFIG, DEFAULT_CONFIG } from './config'

type Mode = 'LIVE' | 'NEXT_RUN'
type Control = { id: string; type: 'number'; category: string; label: string; description: string; unit: string; default: number; min: number; max: number; step: number; applyMode: Mode; integrity: 'COSMETIC' | 'GAMEPLAY' }
type Binding = { control: Control; read(): number; write(value: number): void }
const bindings: Binding[] = []
function number<S extends keyof typeof CONFIG>(section: S, key: keyof typeof CONFIG[S] & string, label: string, min: number, max: number, step: number, unit: string, runOnly = false): void {
  const values = CONFIG[section] as Record<string, number>
  const defaults = DEFAULT_CONFIG[section] as Record<string, number>
  bindings.push({ control: Object.freeze({ id: `${section}.${key}`, type: 'number', category: section === 'player' ? 'Movement' : section === 'camera' ? 'Camera' : 'Run', label, description: runOnly ? 'Applies when the next run starts.' : 'Updates this preview immediately.', unit, default: defaults[key], min, max, step, applyMode: runOnly ? 'NEXT_RUN' : 'LIVE', integrity: section === 'camera' ? 'COSMETIC' : 'GAMEPLAY' }), read: () => values[key], write: value => { values[key] = value } })
}
number('player', 'walkSpeed', 'Walking speed', 1, 5, 0.1, 'm/s')
number('player', 'sprintSpeed', 'Sprint speed', 2, 7, 0.1, 'm/s')
number('player', 'staminaDrain', 'Sprint stamina drain', 8, 40, 1, '%/s')
number('camera', 'fov', 'Field of view', 40, 80, 1, '°')
number('camera', 'distance', 'Camera distance', 3, 8, 0.1, 'm')
number('run', 'seconds', 'Mission timer', 180, 600, 30, 's', true)
const byId = new Map(bindings.map(binding => [binding.control.id, binding]))
let requested = Object.fromEntries(bindings.map(({ control }) => [control.id, control.default]))
const valid = (values: Record<string, number>) => values['player.walkSpeed'] <= values['player.sprintSpeed']
let unranked = false
const gameplayModified = () => bindings.some(binding => binding.control.integrity === 'GAMEPLAY' && binding.read() !== binding.control.default)
export const tuning = {
  get unranked(): boolean { return unranked },
  controls: Object.freeze(bindings.map(binding => binding.control)),
  read() { return { requested: { ...requested }, active: Object.fromEntries(bindings.map(binding => [binding.control.id, binding.read()])) } },
  apply(patch: unknown): void {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Invalid patch')
    const entries = Object.entries(patch)
    if (entries.length > bindings.length) throw new Error('Invalid patch')
    for (const [id, value] of entries) {
      const control = byId.get(id)?.control
      if (!control || typeof value !== 'number' || !Number.isFinite(value) || value < control.min || value > control.max) throw new Error('Invalid value')
      const steps = (value - control.min) / control.step
      if (value !== control.default && Math.abs(steps - Math.round(steps)) > 1e-7) throw new Error('Invalid increment')
    }
    const candidate = { ...requested, ...patch } as Record<string, number>
    const active = this.read().active
    for (const [id, value] of entries) if (byId.get(id)!.control.applyMode === 'LIVE') active[id] = value as number
    if (!valid(candidate) || !valid(active)) throw new Error('Walking speed must not exceed sprint speed')
    requested = candidate
    for (const [id, value] of entries) { const binding = byId.get(id)!; if (binding.control.applyMode === 'LIVE') binding.write(value as number) }
    unranked ||= gameplayModified()
  },
  activate(boundary: 'run'): void {
    for (const binding of bindings) if (binding.control.applyMode === 'NEXT_RUN') binding.write(requested[binding.control.id])
    unranked = boundary === 'run' ? gameplayModified() : unranked || gameplayModified()
  },
}
