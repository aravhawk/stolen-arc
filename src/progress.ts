import type { Choice } from './sim/chapter'
import { manualKey } from './sim/rules'
import { marks, price, stock, theatres, type Levels } from './sim/campaign'
import { assemblyTime, fitted, type Flight } from './sim/flight'
import { grades } from './sim/encounter'
import type { Sample } from './sim/ghost'

type Medal = { score: number; rank: number; stars: number; flare?: number }
export type ChapterSave = { choice: Choice; pilot: true; joint: true; mark: 2 }
export type Profile = { chapter?: ChapterSave; version: 2; levels: Levels; credits: number; medals: Medal[]; priorClears?: boolean[] }
const key = manualKey + 'profile'
const empty = (): Medal => ({ score: 0, rank: 0, stars: 0 })
const integer = (value: unknown, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= max ? Number(value) : 0
export function parseProfile(raw: string | null): Profile {
  const p: Profile = { version: 2, levels: stock(), credits: 0, medals: theatres.map(empty) }
  try {
    const data = JSON.parse(raw ?? 'null')
    if (data?.version !== 2 && data?.version !== 1) return p
    p.credits = integer(data.credits)
    const c = data.chapter
    if (c?.pilot === true && c.joint === true && c.mark === 2 &&
        (c.choice === 'recording' || c.choice === 'radar'))
      p.chapter = { choice: c.choice, pilot: true, joint: true, mark: 2 }
    if (Array.isArray(data.priorClears)) p.priorClears = theatres.map((_, i) => data.priorClears[i] === true)
    const levels = data.version === 1 ? data.upgrades : data.levels
    p.levels.forEach((_, i) => (p.levels[i] = integer(levels?.[i], 5) || 1))
    p.medals = p.medals.map((_, i) => {
      const m = data.medals?.[i]
      return {
        score: integer(m?.score),
        rank: integer(m?.rank, grades.length - 1),
        stars: integer(m?.stars, 3),
        flare: Number.isFinite(m?.flare) && m.flare >= 0 ? m.flare : undefined,
      }
    })
  } catch {
    /* Invalid JSON starts a new local profile. */
  }
  return p
}
export function loadProfile() {
  try {
    const raw = localStorage.getItem(key)
    if (raw) return parseProfile(raw)
    // Copy earned equipment, currency and access. Keep the old profile,
    // scores and times intact in their own namespace, even after reset.
    const previous = parseProfile(localStorage.getItem('hard-deck:profile'))
    const profile = parseProfile(null)
    profile.levels = previous.levels
    profile.credits = previous.credits
    if (previous.medals.some((m) => m.stars)) profile.priorClears = previous.medals.map((m) => !!m.stars)
    return profile
  } catch {
    return parseProfile(null)
  }
}
export function saveProfile(p: Profile) {
  try {
    localStorage.setItem(key, JSON.stringify(p))
    return true
  } catch {
    return false
  }
}
export function resetProfile() {
  try {
    if (!saveProfile(parseProfile(null))) return false
    for (const k of Object.keys(localStorage)) if (k.startsWith(manualKey) && k !== key) localStorage.removeItem(k)
    return true
  } catch {
    return false
  }
}
export function upgrade(p: Profile, i: number) {
  const cost = price(p.levels[i])
  if (!cost || p.credits < cost) return false
  p.credits -= cost
  p.levels[i]++
  return true
}
const completed = (p: Profile, id: number) => p.medals[id].stars > 0 || p.priorClears?.[id] === true
export const unlocked = (p: Profile, i: number) => !!theatres[i] && theatres[i].prerequisites.every(id => completed(p, id))

export function fitJoint(p: Profile, s: Flight) {
  const c = s.chapter
  if (!c?.choice || !c.upgraded || !c.recovered || !c.rescued || !c.landing) return false
  p.chapter = { choice: c.choice, pilot: true, joint: true, mark: 2 }
  // Testing the joint can be retried. Never take away an earned
  // upgrade or downgrade equipment bought before this chapter.
  for (let i = 0; i < p.levels.length; i++) p.levels[i] = Math.max(p.levels[i], 2)
  return true
}

export function settle(p: Profile, s: Flight, retry = false) {
  const m = s.mission,
    id = s.run.theatre
  const objective = theatres[id].objectives
  const cleared = objective.finish === 'land' && m?.phase === 'deck' && s.status === 'save'
  const flare = cleared ? m.flare : undefined
  if (cleared) fitJoint(p, s)
  if (m?.drill || s.run.firstJump) {
    return {
      score: m?.score ?? fitted(s) * 100,
      rank: grades[0],
      stars: 0,
      earned: 0,
      flare,
      mark: marks[s.run.suit.mark - 1],
      rescued: m?.rescued ?? 0,
    }
  }
  const stars = cleared
    ? 1 + Number(m.rescued >= objective.pilots) + Number(flare !== undefined && flare < objective.precisionBelow)
    : 0
  const score = m?.score ?? fitted(s) * 100
  const rank = m?.peak ?? 0
  // A first clear pays for a full level across the five subsystems.
  // Replays and seeded runs still earn combat and precision bonuses.
  const contract =
    cleared && s.run.mode === 'campaign' && !completed(p, id) ? theatres[id].firstClear : 0
  const earned = retry ? contract :
    contract +
    10 +
    Math.floor(score / 400) +
    rank * 10 +
    (m?.rescued ?? 0) * 25 +
    (m?.completed ?? 0) * 20 +
    stars * 40
  p.credits += earned
  if (s.run.mode === 'campaign') {
    const best = p.medals[id]
    if (!retry) {
      best.score = Math.max(best.score, score)
      best.rank = Math.max(best.rank, rank)
    }
    best.stars = Math.max(best.stars, stars)
    if (!retry && flare !== undefined) best.flare = Math.min(best.flare ?? Infinity, flare)
  }
  return {
    score,
    rank: grades[rank],
    stars,
    earned,
    flare,
    mark: marks[s.run.suit.mark - 1],
    rescued: m?.rescued ?? 0,
  }
}

// Records for a single entry altitude, quick sortie, survival or UTC seed.
type Attempt = [cleared: boolean, score: number]
export type RecordBook = {
  score: number
  samples: Sample[]
  hover?: number
  flare?: number
  assembly?: number
  clear?: boolean
  attempts?: Attempt[]
}
export type LocalRank = { place: number; total: number }
const historyLimit = 100
const metric = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : undefined)
function history(data: unknown): Attempt[] | undefined {
  if (!Array.isArray(data)) return
  return data
    .slice(-historyLimit)
    .filter((a) => Array.isArray(a) && a.length === 2 && typeof a[0] === 'boolean' && integer(a[1]) === a[1])
}

// Only the winning score owns the ghost. A lower flare or a faster suit-up
// still survives a weaker score. A retry can bank the suit-up, never points.
export function compareRun(best: RecordBook | undefined, s: Flight, score: number, samples: Sample[]) {
  const complete = s.status !== 'fall'
  const clear = s.mission?.phase === 'deck' && s.status === 'save'
  const hover = !clear && s.status === 'save' ? s.h : undefined
  const flare = clear ? s.mission?.flare : undefined
  const assembly = assemblyTime(s)
  const faster = assembly !== undefined && assembly < (best?.assembly ?? Infinity)
  const lower = flare !== undefined && flare < (best?.flare ?? Infinity)
  const saved = hover !== undefined && hover < (best?.hover ?? Infinity)
  const pb = s.mission?.drill
    ? lower
    : complete &&
      (!best ||
        (clear && !best.clear) ||
        (clear === !!best.clear && (score > best.score || (score === best.score && (saved || lower)))))
  const record: RecordBook = {
    score: pb ? score : (best?.score ?? 0),
    samples: pb || !best ? samples : best.samples,
    clear: pb ? clear : best?.clear,
    hover: saved ? hover : best?.hover,
    flare: lower ? flare : best?.flare,
    assembly: faster ? assembly : best?.assembly,
    attempts: best?.attempts,
  }
  let local: LocalRank | undefined
  if (complete && s.run.mode === 'daily') {
    const attempts = best?.attempts?.slice(1 - historyLimit) ?? []
    const better = attempts.filter(([landed, points]) => (landed === clear ? points > score : landed))
    attempts.push([clear, score])
    record.attempts = attempts
    local = { place: 1 + better.length, total: attempts.length }
  }
  return {
    record,
    pb,
    faster,
    lower,
    saved,
    assembly,
    local,
    changed: pb || faster || lower || saved || !!local,
  }
}
export const readRecord = (id: string) => readBook(id, false)
export const readLegacyRecord = (id: string) => readBook(id, true)
function readBook(id: string, legacy: boolean): RecordBook | undefined {
  try {
    const raw = localStorage.getItem((legacy ? 'hard-deck:' : manualKey) + 'ghost:' + id)
    const data = JSON.parse(raw ?? (legacy && localStorage.getItem('hard-deck:v1:' + id) || 'null'))
    if (
      !Number.isFinite(data?.score) ||
      data.score < 0 ||
      !Array.isArray(data.samples) ||
      !data.samples.length ||
      data.samples.length > 3600
    )
      return
    let tick = -1
    for (const a of data.samples) {
      if (!Array.isArray(a) || ![9, 11, 17].includes(a.length) || !a.every(Number.isFinite)) return
      if (a.length > 9 && (a[9] <= tick || a[9] < 0)) return
      tick = a[9]
    }
    if (!raw) return { score: 0, hover: data.score, samples: data.samples }
    return {
      score: data.score,
      samples: data.samples,
      clear: data.clear === true,
      hover: metric(data.hover),
      flare: metric(data.flare),
      assembly: metric(data.assembly) || undefined,
      attempts: history(data.attempts),
    }
  } catch {
    return
  }
}
export function writeRecord(id: string, best: RecordBook) {
  try {
    localStorage.setItem(manualKey + 'ghost:' + id, JSON.stringify(best))
    return true
  } catch {
    // On quota failure keep the live result in session memory. No older
    // recording, even a past daily flight, is expendable.
    return false
  }
}
