import type { Audio } from '../engine/audio'
import type { I18n } from '../engine/i18n'
import { insertScore, LEADERBOARD_SIZE, type Locale, type Quality, type SaveData, type SaveStore } from '../engine/save'
import type { Hud } from '../game/game'
import { CONFIG } from '../game/config'
import { formatClock, scoreOf, stars, type RunState } from '../game/rules'

export type Screen = 'boot' | 'title' | 'help' | 'hud' | 'pause' | 'settings' | 'results'

export type UiActions = {
  play(): void
  resume(): void
  restart(): void
  quit(): void
  pause(): void
  settings(patch: Partial<SaveData>): void
}

const QUALITIES: Quality[] = ['low', 'medium', 'high']

/** All DOM lives here; the game only hands over `Hud` snapshots and run results. */
export class Ui {
  screen: Screen = 'boot'
  private readonly root: HTMLElement
  private readonly hud: Record<string, HTMLElement> = {}
  private readonly stack: Screen[] = []
  private hurtTimer = 0
  private resultsRun: RunState | null = null

  constructor(
    private readonly i18n: I18n,
    private readonly save: SaveStore,
    private readonly audio: Audio,
    private readonly actions: UiActions,
  ) {
    this.root = document.getElementById('ui')!
    this.root.innerHTML = TEMPLATE
    this.hud = {
      objective: this.el('hud-objective'),
      clock: this.el('hud-clock'),
      infected: this.el('hud-infected'),
      scrap: this.el('hud-scrap'),
      health: this.el('hud-health'),
      healthNum: this.el('hud-health-num'),
      stamina: this.el('hud-stamina'),
      medkits: this.el('hud-medkits'),
      ammo: this.el('hud-ammo'),
      reserve: this.el('hud-reserve'),
      hint: this.el('hud-hint'),
      compass: this.el('hud-compass-arrow'),
      signal: this.el('hud-signal'),
      flash: this.el('hud-flash'),
    }

    this.root.addEventListener('click', event => this.onClick(event))
    this.root.addEventListener('input', event => this.onInput(event))
    this.root.addEventListener('change', event => this.onInput(event))
    this.retranslate()
  }

  show(screen: Screen): void {
    if (screen !== this.screen && screen !== 'hud') this.stack.push(this.screen)
    this.screen = screen
    this.root.dataset.screen = screen
    this.retranslate()
    if (screen === 'results') this.renderBoard('results-board')
    if (screen === 'title') this.renderBoard('title-board')
  }

  back(): void {
    const target = this.stack.pop() ?? 'title'
    this.screen = target
    this.root.dataset.screen = target
    this.retranslate()
  }

  setBootProgress(progress: number): void {
    const bar = this.root.querySelector<HTMLElement>('.boot-bar > i')
    if (bar) bar.style.width = `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%`
  }

  updateHud(hud: Hud): void {
    this.hud.objective.textContent = this.i18n.t(hud.objective)
    this.hud.clock.textContent = formatClock(hud.timeLeft)
    this.hud.clock.classList.toggle('is-low', hud.timeLeft < 45)
    this.hud.infected.textContent = String(hud.infected)
    this.hud.scrap.textContent = `${hud.scrap}/${hud.scrapNeeded}${hud.evidence ? ' ◆' : ''}`
    this.hud.health.style.width = `${Math.max(0, Math.min(100, hud.health))}%`
    this.hud.health.classList.toggle('is-low', hud.health < 35)
    this.hud.healthNum.textContent = String(Math.max(0, Math.round(hud.health)))
    this.hud.stamina.style.width = `${Math.max(0, Math.min(100, hud.stamina))}%`
    this.hud.medkits.textContent = `✚ ${hud.medkits}`
    this.hud.ammo.textContent = String(hud.magazine)
    this.hud.reserve.textContent = `/ ${hud.reserveAmmo}`
    this.hud.ammo.classList.toggle('is-low', hud.magazine === 0)
    this.hud.hint.textContent = hud.hint
    this.hud.hint.classList.toggle('is-on', hud.hint.length > 0)
    this.hud.compass.style.transform = `rotate(${hud.compass}deg)`
    this.hud.signal.textContent = this.i18n.t('hud.signal', { m: Math.round(hud.signalDistance) })
    this.hud.flash.classList.toggle('is-off', !hud.flashlight)
    this.root.classList.toggle('is-aiming', hud.aiming)
  }

  hurt(): void {
    this.hurtTimer = 0.55
  }

  frame(dt: number): void {
    if (this.hurtTimer > 0) {
      this.hurtTimer = Math.max(0, this.hurtTimer - dt)
      this.root.style.setProperty('--hurt', this.hurtTimer.toFixed(3))
    }
  }

  showResults(run: RunState): void {
    this.resultsRun = run
    const won = run.phase === 'won'
    const title = this.el('results-title')
    title.textContent = this.i18n.t(won ? 'results.won' : 'results.lost')
    title.classList.toggle('is-lost', !won)

    this.el('results-reason').textContent = won
      ? this.i18n.t('results.wonText')
      : this.i18n.t(run.loseReason === 'time' ? 'results.lostTime' : 'results.lostHealth')

    const score = scoreOf(run)
    this.el('results-score').textContent = String(score)
    this.el('results-stars').textContent = '★'.repeat(stars(run)).padEnd(3, '☆')
    this.el('results-kills').textContent = String(run.kills)
    this.el('results-scrap').textContent = `${run.scrap}/${CONFIG.run.scrapNeeded}`
    this.el('results-time').textContent = formatClock(run.elapsed)
    this.el('results-evidence').textContent = this.i18n.t(run.evidence ? 'results.yes' : 'results.no')

    const nameInput = this.root.querySelector<HTMLInputElement>('#callsign')
    if (nameInput) nameInput.value = this.save.data.playerName
    const saveBtn = this.root.querySelector<HTMLButtonElement>('[data-act="save-score"]')
    if (saveBtn) {
      saveBtn.disabled = false
      saveBtn.textContent = this.i18n.t('results.save')
    }
    this.show('results')
  }

  refreshSettings(): void {
    const d = this.save.data
    const set = (name: string, value: string) => {
      const el = this.root.querySelector<HTMLInputElement>(`[data-set="${name}"]`)
      if (el) el.value = value
    }
    set('musicVolume', String(Math.round(d.musicVolume * 100)))
    set('sfxVolume', String(Math.round(d.sfxVolume * 100)))
    set('sensitivity', String(Math.round((d.sensitivity - 0.4) * 100)))
    this.retranslate()
  }

  retranslate(): void {
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-i18n]')) {
      el.textContent = this.i18n.t(el.dataset.i18n!)
    }
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-i18n-ph]')) {
      el.setAttribute('placeholder', this.i18n.t(el.dataset.i18nPh!))
    }
    const d = this.save.data
    this.root.querySelectorAll<HTMLElement>('[data-quality]').forEach(btn => {
      btn.classList.toggle('is-on', btn.dataset.quality === d.quality)
    })
    const motion = this.root.querySelector<HTMLElement>('[data-toggle="reducedMotion"]')
    if (motion) {
      motion.textContent = this.i18n.t(d.reducedMotion ? 'common.on' : 'common.off')
      motion.classList.toggle('is-on', d.reducedMotion)
    }
    const invert = this.root.querySelector<HTMLElement>('[data-toggle="invertY"]')
    if (invert) {
      invert.textContent = this.i18n.t(d.invertY ? 'common.on' : 'common.off')
      invert.classList.toggle('is-on', d.invertY)
    }
    this.root.querySelectorAll<HTMLElement>('[data-locale]').forEach(btn => {
      btn.classList.toggle('is-on', btn.dataset.locale === this.i18n.locale)
    })
  }

  private onClick(event: Event): void {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-act], [data-quality], [data-locale], [data-toggle]')
    if (!target) return
    this.audio.unlock()
    this.audio.play('ui')

    if (target.dataset.quality) {
      this.actions.settings({ quality: target.dataset.quality as Quality })
      this.retranslate()
      return
    }
    if (target.dataset.locale) {
      this.actions.settings({ locale: target.dataset.locale as Locale })
      return
    }
    if (target.dataset.toggle === 'reducedMotion') {
      this.actions.settings({ reducedMotion: !this.save.data.reducedMotion })
      this.retranslate()
      return
    }
    if (target.dataset.toggle === 'invertY') {
      this.actions.settings({ invertY: !this.save.data.invertY })
      this.retranslate()
      return
    }

    switch (target.dataset.act) {
      case 'play':
      case 'retry':
        this.actions.play()
        break
      case 'resume':
        this.actions.resume()
        break
      case 'restart':
        this.actions.restart()
        break
      case 'quit':
      case 'to-title':
        this.actions.quit()
        break
      case 'pause':
        this.actions.pause()
        break
      case 'settings':
        this.show('settings')
        this.refreshSettings()
        break
      case 'help':
        this.show('help')
        break
      case 'back':
        this.back()
        break
      case 'save-score':
        this.saveScore()
        break
      default:
        break
    }
  }

  private onInput(event: Event): void {
    const target = event.target as HTMLInputElement
    const key = target.dataset.set
    if (!key) return
    const value = Number(target.value)
    if (key === 'musicVolume') this.actions.settings({ musicVolume: value / 100 })
    else if (key === 'sfxVolume') this.actions.settings({ sfxVolume: value / 100 })
    else if (key === 'sensitivity') this.actions.settings({ sensitivity: 0.4 + value / 100 })
  }

  private saveScore(): void {
    if (!this.resultsRun) return
    const input = this.root.querySelector<HTMLInputElement>('#callsign')
    const name = (input?.value || this.save.data.playerName || 'SURVIVOR').slice(0, 12).toUpperCase()
    const run = this.resultsRun
    const { board, rank } = insertScore(this.save.data.leaderboard, {
      name,
      score: scoreOf(run),
      seconds: Math.round(run.elapsed),
      at: Date.now(),
    })
    this.save.update({ leaderboard: board, playerName: name })
    const btn = this.root.querySelector<HTMLButtonElement>('[data-act="save-score"]')
    if (btn) {
      btn.disabled = true
      btn.textContent = `${this.i18n.t('results.saved')} · #${rank}`
    }
    this.renderBoard('results-board')
    this.renderBoard('title-board')
  }

  private renderBoard(id: string): void {
    const list = this.root.querySelector<HTMLElement>(`#${id}`)
    if (!list) return
    const entries = this.save.data.leaderboard.slice(0, LEADERBOARD_SIZE)
    list.innerHTML = entries.length
      ? entries
          .map(
            (entry, index) =>
              `<li><span class="rank">${index + 1}</span><span class="who">${escapeHtml(entry.name)}</span><span class="pts">${entry.score}</span><span class="tm">${formatClock(entry.seconds)}</span></li>`,
          )
          .join('')
      : `<li class="empty">${escapeHtml(this.i18n.t('title.bestNone'))}</li>`
  }

  private el(id: string): HTMLElement {
    return this.root.querySelector<HTMLElement>(`#${id}`)!
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`)
}

const TEMPLATE = `
<div class="screen screen-boot" data-screen="boot">
  <div class="boot">
    <div class="logo">DEAD<span>ZONE</span></div>
    <p class="tagline" data-i18n="app.tagline"></p>
    <div class="boot-bar"><i></i></div>
    <p class="boot-note" data-i18n="boot.loading"></p>
  </div>
</div>

<div class="screen screen-title" data-screen="title">
  <div class="title-wrap">
    <div class="title-main">
      <div class="logo logo--xl">DEAD<span>ZONE</span></div>
      <p class="tagline" data-i18n="app.tagline"></p>
      <div class="menu">
        <button class="btn btn--primary" data-act="play" data-i18n="title.start"></button>
        <button class="btn" data-act="help" data-i18n="title.how"></button>
        <button class="btn" data-act="settings" data-i18n="title.settings"></button>
      </div>
      <p class="controls-line" data-i18n="help.move"></p>
    </div>
    <aside class="panel panel--board">
      <h2 data-i18n="title.records"></h2>
      <ol class="board" id="title-board"></ol>
    </aside>
  </div>
</div>

<div class="screen screen-help" data-screen="help">
  <section class="panel panel--wide">
    <h1 data-i18n="help.title"></h1>
    <p class="lede" data-i18n="help.goal"></p>
    <ul class="keys">
      <li><b>WASD</b><span data-i18n="help.move"></span></li>
      <li><b>MOUSE</b><span data-i18n="help.look"></span></li>
      <li><b>R / E / Q / F</b><span data-i18n="help.actions"></span></li>
      <li><b>TOUCH</b><span data-i18n="help.touch"></span></li>
    </ul>
    <button class="btn btn--primary" data-act="back" data-i18n="settings.back"></button>
  </section>
</div>

<div class="screen screen-hud" data-screen="hud">
  <div class="hud">
    <div class="hud-top">
      <div class="hud-card hud-obj">
        <span class="k" data-i18n="hud.objective"></span>
        <p id="hud-objective"></p>
      </div>
      <div class="hud-timer">
        <span class="k" data-i18n="hud.time"></span>
        <strong id="hud-clock">6:00</strong>
      </div>
      <div class="hud-card hud-meta">
        <div><span class="k" data-i18n="hud.infected"></span><strong id="hud-infected">0</strong></div>
        <div><span class="k" data-i18n="hud.scrap"></span><strong id="hud-scrap">0/3</strong></div>
        <button class="icon-btn" data-act="pause" aria-label="pause">❚❚</button>
      </div>
    </div>

    <div class="compass">
      <i id="hud-compass-arrow">▲</i>
      <span id="hud-signal"></span>
    </div>

    <div class="hud-bottom">
      <div class="hud-vitals">
        <div class="bar bar--health"><i id="hud-health"></i><b id="hud-health-num">100</b></div>
        <div class="bar bar--stamina"><i id="hud-stamina"></i></div>
        <div class="chips">
          <span id="hud-medkits">✚ 1</span>
          <span class="chip" id="hud-flash">F</span>
        </div>
      </div>
      <div class="hud-weapon">
        <strong id="hud-ammo">7</strong><span id="hud-reserve">/ 32</span>
      </div>
    </div>

    <p class="hud-hint" id="hud-hint"></p>
    <div class="crosshair"><i></i></div>
  </div>
</div>

<div class="screen screen-pause" data-screen="pause">
  <section class="panel panel--menu">
    <h1 data-i18n="pause.title"></h1>
    <div class="menu">
      <button class="btn btn--primary" data-act="resume" data-i18n="pause.resume"></button>
      <button class="btn" data-act="restart" data-i18n="pause.restart"></button>
      <button class="btn" data-act="settings" data-i18n="pause.settings"></button>
      <button class="btn btn--ghost" data-act="quit" data-i18n="pause.quit"></button>
    </div>
  </section>
</div>

<div class="screen screen-settings" data-screen="settings">
  <section class="panel panel--wide">
    <h1 data-i18n="settings.title"></h1>
    <div class="field">
      <label data-i18n="settings.music"></label>
      <input type="range" min="0" max="100" step="5" data-set="musicVolume" />
    </div>
    <div class="field">
      <label data-i18n="settings.sfx"></label>
      <input type="range" min="0" max="100" step="5" data-set="sfxVolume" />
    </div>
    <div class="field">
      <label data-i18n="settings.sensitivity"></label>
      <input type="range" min="0" max="100" step="5" data-set="sensitivity" />
    </div>
    <div class="field field--row">
      <label data-i18n="settings.invert"></label>
      <button class="btn btn--small" data-toggle="invertY"></button>
    </div>
    <div class="field field--row">
      <label data-i18n="settings.quality"></label>
      <div class="seg">
        <button data-quality="low" data-i18n="quality.low"></button>
        <button data-quality="medium" data-i18n="quality.medium"></button>
        <button data-quality="high" data-i18n="quality.high"></button>
      </div>
    </div>
    <div class="field field--row">
      <label data-i18n="settings.motion"></label>
      <button class="btn btn--small" data-toggle="reducedMotion"></button>
    </div>
    <div class="field field--row">
      <label data-i18n="settings.language"></label>
      <div class="seg">
        <button data-locale="en">EN</button>
        <button data-locale="zh-CN">中文</button>
      </div>
    </div>
    <button class="btn btn--primary" data-act="back" data-i18n="settings.back"></button>
  </section>
</div>

<div class="screen screen-results" data-screen="results">
  <section class="panel panel--wide">
    <h1 id="results-title"></h1>
    <p class="lede" id="results-reason"></p>
    <div class="results-stars" id="results-stars">☆☆☆</div>
    <div class="score-line"><span data-i18n="results.score"></span><strong id="results-score">0</strong></div>
    <dl class="stats">
      <div><dt data-i18n="results.kills"></dt><dd id="results-kills">0</dd></div>
      <div><dt data-i18n="results.scrap"></dt><dd id="results-scrap">0/3</dd></div>
      <div><dt data-i18n="results.evidence"></dt><dd id="results-evidence"></dd></div>
      <div><dt data-i18n="results.time"></dt><dd id="results-time">0:00</dd></div>
    </dl>
    <div class="save-row">
      <input id="callsign" maxlength="12" data-i18n-ph="results.name" />
      <button class="btn btn--small" data-act="save-score" data-i18n="results.save"></button>
    </div>
    <ol class="board" id="results-board"></ol>
    <div class="menu menu--row">
      <button class="btn btn--primary" data-act="retry" data-i18n="results.retry"></button>
      <button class="btn" data-act="to-title" data-i18n="results.title"></button>
    </div>
  </section>
</div>

<div class="touch">
  <div class="touch-stick"><i></i></div>
  <button class="touch-btn touch-fire" data-touch="fire">FIRE</button>
  <button class="touch-btn touch-aim" data-touch="aim">AIM</button>
  <button class="touch-btn touch-jump" data-touch="jump">JUMP</button>
  <button class="touch-btn touch-reload" data-touch="reload">R</button>
  <button class="touch-btn touch-use" data-touch="interact">E</button>
  <button class="touch-btn touch-heal" data-touch="heal">✚</button>
</div>
<div class="vignette"></div>
`
