import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { centerDrill } from './drill-check.mjs'
import { flightCheck } from './flight-check.mjs'
import { distribution } from './profile.mjs'

const run = promisify(execFile)

// Record the isolated tab, including the DOM, visor, HUD and its Web Audio
// mix. Chromium timestamps the two tracks together, without a screen grant
// or a microphone. Leave the live simulation and its animation clock alone.
export async function record(page, file, { width: maxWidth, height: maxHeight }, play) {
  const cdp = await page.context().newCDPSession(page)
  try {
    await cdp.send('Page.startScreenRecording', {
      captureArea: 'target',
      audio: true,
      maxWidth,
      maxHeight,
      frameRate: 60,
    })
    let handle
    async function stop() {
      handle ??= (await cdp.send('Page.stopScreenRecording')).stream
    }
    try {
      return await play(stop)
    } finally {
      await stop()
      async function* chunks() {
        for (;;) {
          const { data, base64Encoded, eof } = await cdp.send('IO.read', { handle, size: 1024 * 1024 })
          if (data) yield Buffer.from(data, base64Encoded ? 'base64' : 'utf8')
          if (eof) return
        }
      }
      try {
        await pipeline(chunks(), createWriteStream(file))
      } finally {
        await cdp.send('IO.close', { handle })
      }
    }
  } finally {
    await cdp.detach()
  }
}

// Measure the delivered frames, independent of the engine's render FPS.
export async function inspect(file, viewport) {
  const { stdout } = await run(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'stream=index,codec_type,codec_name,width,height,channels,sample_rate,initial_padding:packet=stream_index,pts_time,duration_time',
      '-of',
      'json',
      file,
    ],
    { maxBuffer: 32 * 1024 * 1024 },
  )
  const { streams, packets } = JSON.parse(stdout)
  function track(type) {
    const stream = streams.find((s) => s.codec_type === type)
    assert.ok(stream, 'Missing ' + type + ' track')
    const samples = packets
      .filter((p) => p.stream_index === stream.index)
      .sort((a, b) => a.pts_time - b.pts_time)
    assert.ok(samples.length > 1, 'Empty ' + type + ' track')
    const first = Number(samples[0].pts_time)
    const last = samples.at(-1)
    const end = Number(last.pts_time) + Number(last.duration_time || 0)
    return { stream, samples, first, end }
  }
  const video = track('video'),
    audio = track('audio')
  assert.equal(video.stream.width, viewport.width)
  assert.equal(video.stream.height, viewport.height)
  const cadence = distribution(
    video.samples.slice(1).map((p, i) => 1000 * (p.pts_time - video.samples[i].pts_time)),
  )
  const { stderr } = await run('ffmpeg', [
    '-hide_banner',
    '-nostdin',
    '-i',
    file,
    '-map',
    '0:a:0',
    '-af',
    'volumedetect',
    '-f',
    'null',
    '-',
  ])
  const peak = Number(stderr.match(/max_volume: ([-\d.]+) dB/)?.[1])
  assert.ok(peak > -50, 'Missing game mix or silent audio')
  const startMs = Math.round(1000 * (audio.first - video.first)),
    endMs = Math.round(1000 * (audio.end - video.end))
  assert.ok(Math.abs(startMs) < 150 && Math.abs(endMs) < 150, 'Audio and video are out of sync')
  return {
    cadence,
    video: video.stream,
    audio: audio.stream,
    seconds: +(video.end - video.first).toFixed(3),
    peak,
    startMs,
    endMs,
  }
}

// WIDTH=1920 HEIGHT=1080 QUALITY=Ultra pnpm capture OUT trailer
// Set TAKE=drill and SITE=0, 1 or 2 for separate landing takes.
export async function trailer(page, output) {
  const site = Number(process.env.SITE ?? 0)
  assert.ok([0, 1, 2].includes(site))
  const take = process.env.TAKE ?? 'flight'
  assert.ok(['flight', 'drill'].includes(take))
  for (let i = 0; i < site; i++) await page.keyboard.press('l')
  await page.waitForFunction((id) => (window.__hardDeckDebug.flight().run.site ?? 0) === id, site)
  const stats = await page.evaluate(() => window.__hardDeckDebug.stats())
  assert.equal(stats.backend, 'WebGPU + WebGL2')
  const file = join(output, take + '-' + site + '.mp4')
  const marks = {}
  // CDP caps the recording in physical pixels. Keep the emulated phone's
  // full backing resolution so small HUD text survives the recording.
  const size = await page.evaluate(() => ({
    width: Math.round(innerWidth * devicePixelRatio),
    height: Math.round(innerHeight * devicePixelRatio),
  }))
  await record(page, file, size, async (stopRecording) => {
    const begin = performance.now()
    const cue = (name) => (marks[name] = +((performance.now() - begin) / 1000).toFixed(3))
    await page.waitForTimeout(1100)
    cue('launch')
    if (take === 'flight') {
      const { checkpoints, final, duration } = await flightCheck(page, output, { stopRecording })
      // The fixed 120 Hz simulation tick gives approximate edit points.
      for (const { item, tick } of checkpoints) marks[item] = +(marks.launch + tick / 120).toFixed(3)
      marks.debrief = +(marks.launch + duration).toFixed(3)
      marks.result = final
    } else {
      await page.keyboard.press('b')
      await page.waitForFunction(() => window.__hardDeckDebug.flight().mission?.drill)
      await centerDrill(page, site)
      await page.waitForFunction(() => window.__hardDeckDebug.flight().ticks >= 237)
      cue('ignite')
      await page.keyboard.down('Space')
      await page.locator('#result').waitFor({ timeout: 9500 })
      await page.keyboard.up('Space')
      cue('debrief')
      const { status, mission } = await page.evaluate(() => window.__hardDeckDebug.flight())
      assert.equal(status, 'save')
      marks.result = { status, flare: mission.flare }
      await page.waitForTimeout(1700)
    }
  })
  const glError = await page.evaluate(() => document.querySelector('#world').getContext('webgl2').getError())
  assert.equal(glError, 0)
  const recording = await inspect(file, size)
  return { ...stats, glError, file, marks, recording }
}
