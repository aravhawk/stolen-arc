// Render the title at native size from the same title camera, pose,
// lighting and vector lettering as the welcome screen.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { qualify } from './qualification.mjs'

await qualify(process.argv[2], ['card', 'trailer'], async ({ page, start, snap, label, output, report }) => {
  await start('?debug&jump&menuTick=0')
  const name = await page.title()
  const source = await page.locator('h1').getAttribute('aria-label')
  assert.equal(name, source)
  assert.equal(name, await page.locator('meta[property="og:title"]').getAttribute('content'))
  assert.equal(name, await page.locator('meta[name="twitter:title"]').getAttribute('content'))
  report.title = name
  await page.addStyleTag({
    content: `
    body > :is(header, #hud, #result), #menu .brief > :not(h1), #menu > :not(.brief) { display:none !important }
    body #menu, body #menu .brief { display:contents !important }
    body #menu h1 { display:block !important; position:fixed; margin:0; z-index:20; left:5.2%; top:41%;
      width:40.5vw; max-width:none; transform:translateY(-50%); filter:drop-shadow(0 3px 17px #00101f55) }
    body #menu h1 svg {width:100%}
    body::after {content:"";pointer-events:none;position:fixed;inset:0;z-index:10;
      background:linear-gradient(90deg,rgba(4,14,21,.55),rgba(7,11,19,.32) 30%,transparent 61%)}
    * {transition:none !important}
  `,
  })
  await page.waitForTimeout(220)
  await snap('title')
  if (label === 'card') {
    await page.screenshot({ path: join(output, 'cover.jpg'), type: 'jpeg', quality: 94 })
    await page.goto(new URL('/credits.html', page.url()).href)
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.title(), name + ' · Credits')
    const info = await page.locator('main').innerText()
    assert.match(info, /Beacon/)
    assert.match(info, /Ben Talford/)
    assert.doesNotMatch(info, /\[AI\]|\[COFOUNDER\]/)
    await snap('credits')
  }
})
