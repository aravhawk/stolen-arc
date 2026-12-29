import { sites, radius, missionName } from './sim/sites'
import {
  daily,
  dailyFormation,
  formations,
  loadout,
  stock,
  marks,
  upgrades,
  price,
  systems,
  theatres,
  type Mode,
  type Theatre,
  type LandingSite,
} from './sim/campaign'
import { drops, launch, releaseStation } from './sim/flight'
import { grades } from './sim/encounter'
import { loadProfile, resetProfile, saveProfile, unlocked, upgrade } from './progress'
import { finishes, type Turntable } from './view/armor'

const el = (id: string) => document.getElementById(id)!
const format = (n: number) => n.toLocaleString('en-US')
export type Entry = 'drop' | 'combat' | 'drill'
function spec(i: number, level: number) {
  const levels = stock()
  levels[i] = level
  const a = loadout(levels)
  return [
    a.boost + ' m/s',
    a.damage + ' hp',
    a.capacity + ' locks',
    a.beam.toFixed(1) + ' s',
    a.parry.toFixed(2) + ' s',
  ][i]
}
const features = ['Boost speed', 'Damage per shot', 'Simultaneous targets', 'Beam duration', 'Parry window']
export function hangar(
  refresh: () => void,
  clear: () => void,
  service: (unit: 'helmet' | 'rails', open: boolean) => void,
) {
  let profile = loadProfile(),
    page: Mode | 'lab' = 'campaign',
    id: Theatre = 0,
    site: LandingSite = 0,
    altitude = 0,
    formation = 0,
    today = daily(new Date())
  const utcDay = () => Math.floor(Date.now() / 86400000)
  let selectedDate = utcDay()
  let subsystem = 0
  const preview: Turntable = { angle: -0.74, mark: 1, zoom: 0, scan: 0, deploy: false, unsealed: false }
  const brief = document.querySelector<HTMLElement>('.brief')!
  const route = el('route')
  const order = el('formation') as HTMLButtonElement
  function changeFormation(delta: number) {
    if (page !== 'campaign' || !route.hidden) return
    formation = (formation + delta + formations.length) % formations.length
    select()
  }
  order.onclick = () => changeFormation(1)
  const location = el('site') as HTMLButtonElement
  function changeSite(delta: number) {
    if (page !== 'campaign' || !route.hidden) return
    site = ((site + delta + sites.length) % sites.length) as LandingSite
    select()
  }
  location.onclick = () => changeSite(1)
  const confirmation = el('confirm-erase')
  const footer = el('back').parentElement!
  function confirmErase(active: boolean) {
    footer.hidden = active
    confirmation.hidden = !active
    if (active) el('cancel-erase').focus()
  }
  function zoom(amount: number) {
    const last = preview.zoom
    preview.zoom = Math.min(1, Math.max(0, amount))
    if (!preview.zoom) preview.scan = 0
    if (last > 0 === preview.zoom > 0) return
    el('inspect').setAttribute('aria-pressed', String(preview.zoom > 0))
    el('inspect').textContent = preview.zoom > 0 ? 'Full suit −' : 'Inspect +'
  }
  function scan(delta: number) {
    if (preview.zoom) preview.scan = Math.min(1, Math.max(0, preview.scan + delta))
  }
  const tabs = document.querySelectorAll<HTMLButtonElement>('[data-mode]')
  const choices = document.querySelectorAll<HTMLButtonElement>('#drops button')
  function markSystem() {
    el('systems')
      .querySelectorAll('.module')
      .forEach((m, i) => m.toggleAttribute('data-current', i === subsystem))
  }
  function showLab() {
    const { mark } = loadout(profile.levels)
    el('credits').textContent = format(profile.credits) + ' credits'
    el('equipped').textContent = 'Mark ' + marks[mark - 1]
    const remaining = (mark + 1) * systems.length - profile.levels.reduce((a, b) => a + b, 0)
    el('upgrade-target').textContent =
      mark === marks.length
        ? 'Fully upgraded'
        : remaining + (remaining === 1 ? ' upgrade' : ' upgrades') + ' to Mark ' + marks[mark]
    el('mark-ability').textContent = upgrades[preview.mark - 1].benefit
    const state = mark === preview.mark ? 'Equipped' : 'Preview'
    el('finish').textContent = `Mark ${marks[preview.mark - 1]}\u2003${state}\n${finishes[preview.mark - 1]}`
    el('marks').innerHTML = marks
      .map(
        (m, i) =>
          '<button aria-label="Preview Mark ' +
          m +
          (i < mark ? ', earned' : ', locked') +
          '" data-earned="' + (i < mark) + '" aria-pressed="' +
          (i + 1 === preview.mark) +
          '"><span class="mark-prefix">Mark </span>' +
          m +
          '</button>',
      )
      .join('')
    el('systems').innerHTML = systems
      .map((name, i) => {
        const level = profile.levels[i],
          cost = price(level)
        const effect = spec(i, level) + (level < 5 ? ' → ' + spec(i, level + 1) : '')
        const bars = marks.map((_, j) => `<i class="${j < level ? 'lit' : ''}"></i>`).join('')
        return `<div class="module">
        <div><strong>${name}</strong><div class="segments" aria-label="Level ${level}">${bars}</div></div>
        <div><small>${features[i]}</small><b>${effect}</b></div>
        <button aria-label="Upgrade ${name}, ${effect}, ${cost ? format(cost) + ' credits' : 'maximum level'}" ${!cost || cost > profile.credits ? 'disabled' : ''}>${cost ? '↑ ' + format(cost) : 'Max'}</button></div>`
      })
      .join('')
    markSystem()
    el('marks')
      .querySelectorAll('button')
      .forEach(
        (b, i) =>
          (b.onclick = () => {
            preview.mark = i + 1
            showLab()
          }),
      )
    el('systems')
      .querySelectorAll('button')
      .forEach(
        (b, i) =>
          (b.onclick = () => {
            subsystem = i
            if (!upgrade(profile, i)) return
            if (!saveProfile(profile)) warn()
            preview.mark = loadout(profile.levels).mark
            showLab()
            refresh()
          }),
      )
  }
  function choose(direction: number) {
    const missions = [...route.querySelectorAll<HTMLButtonElement>('#missions button:enabled')]
    const selected = missions.findIndex((b) => b === document.activeElement)
    const next = (direction + missions.length + (selected < 0 ? id : selected)) % missions.length
    missions[next]?.focus()
  }
  function pad(pressed: Set<number>) {
    const side = +pressed.has(15) - +pressed.has(14)
    const row = +pressed.has(13) - +pressed.has(12)
    const mode = +pressed.has(5) - +pressed.has(4)
    const back = pressed.has(1) || pressed.has(8)
    if (!confirmation.hidden) {
      if (back) confirmErase(false)
      return
    }
    if (mode) {
      const pages = [...tabs]
      const next = (pages.findIndex((b) => b.dataset.mode === page) + pages.length + mode) % pages.length
      pages[next].click()
      return
    }
    if (back) {
      if (pressed.has(1) && route.hidden && page === 'campaign') el('practice').click()
      else select('campaign')
      return
    }
    if (!route.hidden) {
      if (side || row) choose(row || side)
      else if (pressed.has(0) || pressed.has(3)) {
        const choice = route.querySelector<HTMLButtonElement>('#missions button:focus')
        if (choice) choice.click()
        else select()
      }
      return
    }
    if (page === 'lab') {
      if (side)
        el('marks')
          .querySelectorAll('button')
          [(preview.mark - 1 + marks.length + side) % marks.length].click()
      if (row) {
        subsystem = (subsystem + row + systems.length) % systems.length
        markSystem()
      }
      if (pressed.has(0)) el('systems').querySelectorAll('button')[subsystem].click()
      if (pressed.has(2)) el('inspect').click()
      if (pressed.has(3)) el('deploy').click()
      if (pressed.has(11)) el('unseal').click()
      return
    }
    if (pressed.has(0)) el('launch').click()
    else if (pressed.has(2) && page === 'campaign') el('quick').click()
    else if (pressed.has(3) && page === 'campaign') el('choose').click()
    else if (pressed.has(11)) changeSite(1)
    else if (row) changeFormation(row)
    else if (side && !id && page === 'campaign') choices[(altitude + 3 + side) % 3].click()
  }
  function warn() {
    el('storage-note').textContent = 'Local storage unavailable. Session only.'
  }
  function select(next: Mode | 'lab' = page) {
    confirmErase(false)
    page = next
    el('pad-help').textContent =
      page === 'lab'
        ? '↑ ↓ System   A Upgrade   ← → Finish   RS Orbit / zoom   LS Pan   X Inspect'
        : 'LB / RB   Mode     Start   Controls' +
          (page === 'campaign'
            ? '     Y   Missions     R3   Site     ↑ ↓   Order' + (!id ? '     ← →   Altitude' : '')
            : '')
    selectedDate = utcDay()
    today = daily(new Date())
    const campaign = page === 'campaign',
      lab = page === 'lab'
    tabs.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === page)))
    brief.hidden = lab
    route.hidden = true
    el('choose').setAttribute('aria-expanded', 'false')
    el('lab').hidden = el('turntable').hidden = !lab
    el('menu').classList.toggle('workshop', lab)
    if (lab) {
      preview.mark = loadout(profile.levels).mark
      zoom(0)
      helmet(false)
      showLab()
    } else {
      const endless = page === 'endless'
      const config = theatres[page === 'daily' ? today.theatre : endless ? 0 : id]
      el('choose').hidden = !campaign
      el('mission-name').textContent = missionName({ theatre: id, site })
      const field = sites[site]
      location.hidden = !campaign
      location.title = field.brief + '. ' + radius({ theatre: id, site }) + ' m radius. Change site (L)'
      location.setAttribute('aria-label', 'Landing site, ' + field.name + '. Change site')
      el('site-name').textContent = field.name
      el('mode-info').hidden = campaign
      const choice = campaign && id === 0
      el('drops').hidden = !choice
      el('fixed-plan').hidden = choice
      const plan = formations[page === 'daily' ? dailyFormation(today.seed) : formation]
      order.hidden = endless
      order.disabled = !campaign
      order.title = plan.benefit + (campaign ? '. Change order (F)' : '. Fixed for today')
      el('formation-name').textContent = plan.name
      el('release-label').textContent = endless ? 'Entry' : 'Release'
      el('height').textContent = format(endless ? config.entry : config.altitude) + ' m'
      el('loadout').textContent = 'Mark ' + (page === 'daily' ? 'I' : marks[loadout(profile.levels).mark - 1])
      el('quick').hidden = !campaign
      el('practice').hidden = !campaign
      choices.forEach((b, i) => b.setAttribute('aria-pressed', String(i === altitude)))
      el('caption').hidden = endless
      el('caption').textContent = campaign ? '0' + (id + 1) : today.badge.slice(-10)
      el('missions').innerHTML = theatres
        .map((t, i) => {
          const m = profile.medals[i],
            open = unlocked(profile, i)
          const details = m.score
            ? ['Best ' + format(m.score) + ' pts', m.flare !== undefined && m.flare.toFixed(2) + ' m flare']
            : [format(t.altitude) + ' m', t.pods + ' pilots', !open && 'Complete ' + t.prerequisites.map(j => '0' + (j + 1)).join(' + ')]
          const status = !open
            ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 10H19V21H5ZM8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg>'
            : m.score
              ? grades[m.rank] +
                '<small aria-label="' +
                m.stars +
                ' medals">' +
                '<i></i>'.repeat(m.stars) +
                '</small>'
              : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l7 7-7 7"/></svg>'
          return `<button aria-pressed="${id === i}" ${open ? '' : 'disabled'}>
          <b>0${i + 1}</b><div>${missionName({ theatre: i as Theatre, site })}<small>${details.filter(Boolean).join('\u2003')}</small></div>
          <div class="medal">${status}</div></button>`
        })
        .join('')
      el('missions')
        .querySelectorAll('button')
        .forEach(
          (b, i) =>
            (b.onclick = () => {
              id = i as Theatre
              select()
            }),
        )
      el('mode-info').textContent = page === 'daily' ? config.name : 'Endless patrol'
      el('briefing').textContent = endless
        ? 'A gunship and a repair drop arrive every third wave.'
        : page === 'daily'
          ? 'Fly the same route as everyone else until midnight UTC.'
          : (campaign && site && config.sites?.[site]?.brief) || config.brief
      el('launch-title').textContent = endless ? 'Launch' : 'Deploy'
    }
    refresh()
  }
  el('choose').onclick = () => {
    brief.hidden = true
    route.hidden = false
    el('pad-help').textContent = '↑ ↓   Mission     A   Select     B   Back'
    el('choose').setAttribute('aria-expanded', 'true')
    route.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true })
  }
  el('return').onclick = () => select('campaign')
  el('deploy').onclick = () => {
    preview.deploy = !preview.deploy
    el('deploy').setAttribute('aria-pressed', String(preview.deploy))
    el('deploy').querySelector('span')!.textContent = preview.deploy ? 'Stow pods' : 'Raise pods'
    service('rails', preview.deploy)
  }
  function helmet(open: boolean) {
    preview.unsealed = open
    if (open) {
      zoom(1)
      preview.scan = 0
    }
    el('unseal').setAttribute('aria-pressed', String(open))
    el('unseal').querySelector('span')!.textContent = open ? 'Lock helmet' : 'Open helmet'
  }
  el('unseal').onclick = () => {
    helmet(!preview.unsealed)
    service('helmet', preview.unsealed)
  }
  el('inspect').onclick = () => zoom(preview.zoom > 0 ? 0 : 1)
  el('back').onclick = () => select('campaign')
  el('erase').onclick = () => confirmErase(true)
  el('cancel-erase').onclick = () => confirmErase(false)
  el('erase-all').onclick = () => {
    if (!resetProfile()) warn()
    clear()
    profile = loadProfile()
    id = 0
    site = 0
    formation = 0
    select()
  }
  tabs.forEach((b) => (b.onclick = () => select(b.dataset.mode as Mode | 'lab')))
  choices.forEach(
    (b, i) =>
      (b.onclick = () => {
        altitude = i
        select()
      }),
  )
  const rotate = el('rotate')
  rotate.onwheel = (e) => {
    e.preventDefault()
    zoom(preview.zoom - e.deltaY * 0.002)
  }
  rotate.ondblclick = () => zoom(preview.zoom > 0 ? 0 : 1)
  rotate.onpointerdown = (e) => {
    if (e.isPrimary) rotate.setPointerCapture(e.pointerId)
  }
  rotate.onpointermove = (e) => {
    if (!rotate.hasPointerCapture(e.pointerId)) return
    preview.angle += e.movementX * 0.012
    scan(-e.movementY / innerHeight)
  }
  return {
    select,
    changeFormation,
    changeSite,
    cancelErase() {
      if (confirmation.hidden) return false
      confirmErase(false)
      el('erase').focus()
      return true
    },
    refreshDate() {
      if (page === 'daily' && utcDay() !== selectedDate) select('daily')
    },
    warn,
    pad,
    scan,
    inspect(dx: number, dy: number, pan: number) {
      scan(pan)
      preview.angle += dx * 2.9
      if (dy) zoom(preview.zoom - dy * 0.95)
    },
    get route() {
      return !route.hidden
    },
    choose,
    get profile() {
      return profile
    },
    get inMenu() {
      return !route.hidden || page === 'lab'
    },
    get lab() {
      return page === 'lab' ? preview : undefined
    },
    cycle(direction: number, choice?: number) {
      if (page === 'lab') preview.angle += direction * 0.28
      else if (page === 'campaign' && !id) {
        altitude = choice ?? (altitude + direction + 3) % 3
        select()
      }
    },
    prepare(entry: Entry) {
      const mode = page === 'lab' ? 'campaign' : page
      const day = mode === 'daily' ? daily(new Date()) : undefined
      const theatre = day?.theatre ?? (mode === 'endless' ? 0 : id)
      const drop = mode === 'campaign' && !id ? drops[altitude] : theatres[theatre].altitude
      const suit = day ? loadout() : loadout(profile.levels)
      const drill = mode === 'campaign' && entry === 'drill'
      const armed = mode === 'endless' || (mode === 'campaign' && entry !== 'drop')
      const pad = mode === 'campaign' ? site : 0
      const key =
        day?.key ??
        (mode === 'endless'
          ? 'endless'
          : drill
            ? 'drill-' + theatre
            : armed
              ? 'quick-' + theatre
              : theatre >= 4 ? 'mission-' + theatres[theatre].id : String(drop))
      return {
        flight: launch(
          drop,
          { mode, theatre, site: pad, seed: day?.seed ?? 0, suit, formation: armed ? 0 : formation },
          armed ? 0 : releaseStation(pad),
        ),
        key: pad ? key + '-site-' + pad : key,
        armed,
        drill,
        badge: day?.badge,
      }
    },
  }
}
