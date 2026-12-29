// Run against the production bundle in a clean, isolated browser context.
// Use the published URLs verbatim except for the local preview origin.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { qualify } from './qualification.mjs'

const kit = await readFile(new URL('../submission/README.md', import.meta.url), 'utf8')
const links = kit.match(/#ghost=[\w-]+/g)
assert.equal(links.length, 4)
const prior = {
  'hard-deck:profile': JSON.stringify({
    credits: 1729, levels: [2, 2, 2, 2, 2], medals: [{score: 43000,rank:1,stars:3,flare:2.75}],
  }),
  'hard-deck:ghost:jump': JSON.stringify({score:5312,ticks:5566,samples:[[0,4000,0,0,0,0,0,0,0]]}),
  'hard-deck:v1:jump': JSON.stringify({score:3241,samples:[[1,4000,0,0,0,0,0,0,0]]}),
}
const [, , directory, ...labels]=process.argv
await qualify(directory, labels.length ? labels : ['laptop','phone'], async ({page, mobile, start, snap, report}) => {
  page.setDefaultTimeout(9000)
  const shown=selector=>page.locator(selector).waitFor({state:'visible'})
  const click=selector=>mobile?page.locator(selector).tap():page.locator(selector).click()
  const current=()=>page.evaluate(()=>window.__hardDeckDebug.flight())
  const settings=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('hard-deck.settings')))
  const saved=()=>page.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.startsWith('hard-deck:'))))
  await start('?debug&menu')
  await page.evaluate(data=>{for(const [k,v] of Object.entries(data))localStorage.setItem(k,v)},prior)
  report.challenges=[]
  for(const [index, hash] of links.entries()) {
    // Start each invitation as a new document rather than a history change.
    await start('?debug&invitation='+index+hash)
    await shown('#race-target')
    await page.waitForFunction(()=>window.__hardDeckDebug.flight().ticks>=15)
    const race=await current()
    assert.equal(race.status,'fall')
    assert.equal(!!race.run.firstJump,index===0)
    assert.equal(race.run.site||0,Math.max(index-1,0))
    assert.equal(await page.locator('#skip-opening').isVisible(),false)
    assert.match(await page.locator('#race-target').innerText(),/unranked/i)
    if (index === 0) {
      const overlaps = await page.evaluate(() => {
        const ids = ['race-target', 'coach', 'story-caption']
        const boxes = ids.map(id=>document.getElementById(id).getBoundingClientRect())
        return ids.flatMap((id,i)=>ids.slice(i+1).filter((_,j)=>{
          const a=boxes[i],b=boxes[i+j+1]
          return a.right>b.left&&a.left<b.right&&a.top<b.bottom&&a.bottom>b.top
        }).map(other=>id+' overlaps '+other))
      })
      assert.deepEqual(overlaps,[])
    }
    if (index<2)await snap('race-'+index)
    await click('#watch-ghost')
    await shown('#replay')
    const paused=await current()
    const end=Number(await page.locator('#seek').getAttribute('max'))
    assert.ok(end>0)
    await page.waitForFunction(()=>window.__hardDeckDebug.replay()?.flight.ticks>5)
    await page.keyboard.press('End')
    await page.waitForFunction(t=>window.__hardDeckDebug.replay()?.flight.ticks===t,end)
    const {ticks,status,mission}=await page.evaluate(()=>window.__hardDeckDebug.replay().flight)
    assert.equal(status,'save')
    assert.equal(mission.rescued,index===0?0:2)
    assert.deepEqual(await current(),paused)
    if(index<2)await snap('legacy-finish-'+index)
    await page.keyboard.press('Escape')
    await shown('#race-target')
    await page.waitForFunction(t=>window.__hardDeckDebug.flight().ticks>t,paused.ticks)
    assert.deepEqual(await saved(),prior)
    report.challenges.push({index,ticks,status,rescued:mission.rescued,score:mission.score,flare:mission.flare})
    console.log('Legacy reference',index,ticks,status)
  }
  await start('?debug&menu&preferences')
  await page.keyboard.press('h')
  await shown('#pause')
  const keys=['freeDrift','shortReach','straightMissiles','preciseHits']
  for(const [i,key] of keys.entries()){
    await click('[data-switch="'+key+'"]')
    const prefs=await settings()
    for (const [j,flag] of keys.entries()) assert.equal(!!prefs[flag],j<=i)
  }
  await click('#motion')
  assert.equal((await settings()).reducedMotion,true)
  await snap('options-off')
  await start('?debug&menu&reload')
  await page.keyboard.press('h')
  await shown('#pause')
  for(const key of keys){
    const selector='[data-switch="'+key+'"]'
    assert.equal(await page.locator(selector).getAttribute('aria-pressed'),'false')
    await click(selector)
  }
  assert.equal(await page.locator('#motion').getAttribute('aria-pressed'),'true')
  await click('#motion')
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.waitForSelector('#motion[disabled][aria-pressed=true]')
  await snap('device-motion')
  assert.equal(!!(await settings()).reducedMotion,false)
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.waitForSelector('#motion[aria-pressed=false]:not([disabled])')
  await click('#training')
  await shown('#skip-opening')
  await click('#skip-opening')
  await page.waitForFunction(()=>window.__hardDeckDebug.flight().lesson?.skill==='steer')
  await click(mobile?'#touch-pause':'#pause-flight')
  await shown('#pause')
  await click('#skip-training')
  await page.waitForFunction(()=>!document.querySelector('dialog[open]'))
  await page.waitForFunction(()=>window.__hardDeckDebug.flight().lesson?.skill==='catch')
  assert.equal((await current()).parts.some(p=>p.locked),false)
  await snap('skipped-coaching')
  assert.deepEqual(await saved(),prior)
  report.storage='Wrote no scores or profile changes during legacy races'
  report.restoredSettings=await settings()
})
