import { expect, test } from 'vitest'
import { combatNotice, postureAdvice } from './readouts'

test('transient dive and release prompts settle independently of steering and braking', () => {
  const show = postureAdvice()
  expect(show(600, 'steer')).toBe('steer')
  for (const tick of [602, 604, 606, 608]) expect(show(tick, 'dive')).toBe('idle')
  expect(show(610, 'steer')).toBe('steer')
  expect(show(611, 'coast')).toBe('coast')
  expect(show(614, 'idle')).toBe('coast')
  expect(show(616, 'coast')).toBe('coast')
  expect(show(627, 'idle')).toBe('coast')
  expect(show(628, 'idle')).toBe('idle')
  expect(show(630, 'dive')).toBe('idle')
  expect(show(638, 'dive')).toBe('dive')
  expect(show(639, 'coast')).toBe('coast')
  expect(show(640, 'steer')).toBe('steer')
  expect(show(641, 'idle')).toBe('idle')
  expect(show(510, 'dive')).toBe('idle')
})

test('a volley keeps one score line while the live total advances through each hit', () => {
  const show = combatNotice()
  const hit = (tick: number, score: number, amount: number) =>
    show(tick, { score, noticeTime: 1.5, notice: 'Salvo / drone  +' + amount })
  const opening = { score: 3000, noticeTime: 0, notice: 'Perfect assembly  +3000' }
  expect(show(2999, opening)).toBe('')
  expect(hit(3000, 4200, 1200)).toBe('Salvo / drone  +1200')
  expect(hit(3004, 5640, 1440)).toBe('Salvo / drone  +1200')
  expect(hit(3010, 7320, 1680)).toBe('Salvo / drone  +1200')
  expect(hit(3030, 7320, 1680)).toBe('Multiple hits  +4320')
  expect(hit(3110, 8680, 1360)).toBe('Salvo / drone  +1360')
  expect(hit(3112, 9560, 880)).toBe('Salvo / drone  +1360')
  expect(show(3113, { score: 9560, noticeTime: 1, notice: 'Armor hit' })).toBe('Armor hit')
  expect(show(3114, { score: 14560, noticeTime: 1.5, notice: 'Pilot secured  +5000' })).toBe(
    'Pilot secured  +5000',
  )
  expect(hit(3004, 5640, 1440)).toBe('Salvo / drone  +1440')
  expect(hit(3010, 7320, 1680)).toBe('Salvo / drone  +1440')
  expect(hit(3034, 7320, 1680)).toBe('Multiple hits  +3120')
})
