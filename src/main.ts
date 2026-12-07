import './styles/main.css'
import { Audio } from './engine/audio'
import { I18n, resolveLocale } from './engine/i18n'
import { Input } from './engine/input'
import { GameLoop } from './engine/loop'
import { SAVE_KEY, SaveStore } from './engine/save'
import type { Game, Models } from './game/game'
import { TouchControls } from './ui/touch'
import { Ui } from './ui/ui'

const SAMPLES: Array<[string, string]> = [
  ['pistol-shot', 'assets/audio/pistol-shot.mp3'],
  ['reload', 'assets/audio/reload.mp3'],
  ['footsteps', 'assets/audio/footsteps.mp3'],
  ['pickup', 'assets/audio/pickup.mp3'],
  ['player-hit', 'assets/audio/player-hit.mp3'],
  ['infected-growl', 'assets/audio/infected-growl.mp3'],
  ['radio-signal', 'assets/audio/radio-signal.mp3'],
]

async function loadModels(): Promise<Models> {
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
  const loader = new GLTFLoader()
  const [player, sporebound, ripper] = await Promise.all([
    loader.loadAsync('assets/models/mara-venn.glb'),
    loader.loadAsync('assets/models/sporebound.glb'),
    loader.loadAsync('assets/models/vine-ripper.glb'),
  ])
  return { player: player.scene, sporebound: sporebound.scene, 'vine-ripper': ripper.scene }
}

async function boot(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!
  const firstRun = safeGet(SAVE_KEY) === null
  const save = new SaveStore()

  const i18n = new I18n(resolveLocale(save.data.locale, navigator.languages))
  const input = new Input(canvas)
  const audio = new Audio()
  let game: Game | undefined
  let lockLostAt = 0
  let samplesLoaded = false

  const loadSamples = () => {
    if (samplesLoaded) return
    samplesLoaded = true
    for (const [name, url] of SAMPLES) void audio.loadSample(name, url)
  }

  const applySettings = (data: typeof save.data) => {
    input.sensitivity = data.sensitivity
    input.invertY = data.invertY
    audio.setVolumes(data.musicVolume, data.sfxVolume, data.muted)
    if (game) {
      game.reducedMotion = data.reducedMotion
      game.setQuality(data.quality)
    }
    document.body.classList.toggle('reduce-motion', data.reducedMotion)
  }

  let pendingStart = false
  const startRun = () => {
    if (!game) {
      // Assets are still loading: keep the click and show progress instead of dropping it.
      pendingStart = true
      ui.show('boot')
      return
    }
    audio.unlock()
    loadSamples()
    audio.startMusic()
    game.start()
    ui.show('hud')
    loop.resetAccumulator()
    input.lockPointer()
  }

  const pause = () => {
    if (ui.screen !== 'hud') return
    ui.show('pause')
    input.unlockPointer()
  }

  const resume = () => {
    if (ui.screen !== 'pause' || !game) return
    ui.show('hud')
    loop.resetAccumulator()
    input.lockPointer()
  }

  const ui = new Ui(i18n, save, audio, {
    play: startRun,
    resume,
    restart: startRun,
    quit: () => {
      ui.show('title')
      input.unlockPointer()
    },
    pause,
    settings: patch => {
      const qualityChanged = patch.quality !== undefined && patch.quality !== save.data.quality
      save.update(patch)
      if (patch.locale) i18n.set(patch.locale)
      applySettings(save.data)
      if (qualityChanged && game) game.setQuality(save.data.quality)
      ui.refreshSettings()
    },
  })
  ui.show('boot')
  applySettings(save.data)
  // The menu stays usable while the physics and model bundles load, so a cold
  // start on a small host cannot leave the player staring at a dead button.
  ui.show('title')

  let loaded = 0
  const track = <T>(promise: Promise<T>): Promise<T> =>
    promise.then(value => {
      loaded += 1
      ui.setBootProgress(0.08 + (loaded / 4) * 0.92)
      return value
    })
  ui.setBootProgress(0.08)

  const [{ Game }, { Renderer, suggestQuality }, physicsModule, models] = await Promise.all([
    track(import('./game/game')),
    track(import('./engine/renderer')),
    track(import('./engine/physics')),
    track(loadModels()),
  ])
  await physicsModule.initPhysics()
  const physics = new physicsModule.Physics()

  if (firstRun) {
    save.update({ quality: suggestQuality() })
    ui.refreshSettings()
  }

  const renderer = new Renderer(canvas, save.data.quality)
  game = new Game(physics, renderer, input, audio, i18n)
  game.setModels(models)
  game.reducedMotion = save.data.reducedMotion
  const g = game

  game.onEvent = event => {
    if (event.type === 'hurt') ui.hurt()
    if (event.type === 'lost' || event.type === 'won') {
      const won = event.type === 'won'
      window.setTimeout(() => {
        input.unlockPointer()
        ui.showResults(g.run)
      }, won ? 1500 : 950)
    }
  }

  const loop = new GameLoop({
    beforeFrame: frameSeconds => input.update(frameSeconds),
    step: dt => g.step(dt),
    render: (alpha, frameSeconds) => {
      if (input.consume('pause')) {
        if (ui.screen === 'hud') pause()
        else if (ui.screen === 'pause') resume()
      }
      ui.frame(frameSeconds)
      loop.paused = ui.screen !== 'hud' || g.run.phase !== 'playing'
      g.render(alpha)
      if (ui.screen === 'hud') ui.updateHud(g.hud())
    },
  })
  loop.start()

  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && ui.screen === 'hud' && input.method === 'keyboard') {
      lockLostAt = performance.now()
      pause()
    }
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  })
  window.addEventListener('game:pause', pause)
  canvas.addEventListener('click', () => {
    if (ui.screen === 'hud') input.lockPointer()
  })
  new TouchControls(document.getElementById('ui')!, input, () => ui.screen === 'hud')

  ui.setBootProgress(1)
  if (pendingStart) { pendingStart = false; startRun() }

  // Read-only hook for automated checks.
  ;(window as unknown as { __game: unknown }).__game = {
    game: g,
    ui,
    input,
    save,
    state: () => ({
      screen: ui.screen,
      phase: g.run.phase,
      models: g.infected.modelNames,
      health: g.run.health,
      scrap: g.run.scrap,
      evidence: g.run.evidence,
      lockLostAt,
    }),
  }
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

boot().catch(error => {
  console.error(error)
  const el = document.getElementById('ui')
  if (el) {
    el.dataset.screen = 'fatal'
    el.innerHTML = `<div class="fatal">Failed to start: ${String((error as Error)?.message ?? error).replace(/[<>&]/g, '')}</div>`
  }
})
