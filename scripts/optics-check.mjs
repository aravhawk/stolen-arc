// Opt in separately from GPU timing. Browser glyph metrics include the
// real fonts, shaping, text alignment and optical parallax of this frame.
export function traceLabels() {
  const report = (window.optics = {
    frames: 0, labels: 0, pilotLabels: 0, pilotSpeeds: 0, sights: 0, faults: 0, examples: [],
  })
  const seen = new Set()
  const boxes = []
  const proto = CanvasRenderingContext2D.prototype
  const { fillText, clearRect, arc } = proto
  // DOM hit testing alone cannot see a caption printed across a speed
  // scale. Measure the ink of the active controls in canvas pixels too.
  function overlay(width) {
    const hud = document.getElementById('hud')
    if (!hud || hud.hidden || document.querySelector('#pause[open]')) return
    const scale = width / innerWidth
    const extent = document.createRange()
    const host = hud.querySelectorAll(
      '#race-target:not([hidden]) :is(strong,span,time,button), #touch-flight:not([hidden]) button, #aria:not(.in-score)',
    )
    for (const el of host) {
      extent.selectNodeContents(el)
      for (const r of extent.getClientRects()) {
        if (r.width <= 0 || r.height <= 0) continue
        const rect = {
          text: el.innerText.trim() || el.ariaLabel,
          l: r.left * scale,
          r: r.right * scale,
          u: r.top * scale,
          d: r.bottom * scale,
        }
        for (const prev of boxes) {
          if (prev.text === rect.text) continue
          if (
            Math.min(prev.r, rect.r) - Math.max(prev.l, rect.l) > 1 &&
            Math.min(prev.d, rect.d) - Math.max(prev.u, rect.u) > 1
          )
            fault('control collision', rect.text, prev.text)
        }
        boxes.push(rect)
      }
    }
  }
  proto.clearRect = function (...args) {
    if (this.canvas.id === 'tactical') {
      report.frames++
      boxes.length = 0
      overlay(this.canvas.width)
    }
    return clearRect.apply(this, args)
  }
  function fault(reason, a, b = '') {
    report.faults++
    const key = (reason + ' ' + a + ' ' + b).replace(/[0-9.]+/g, '#')
    if (seen.has(key) || seen.size >= 20) return
    seen.add(key)
    report.examples.push({ frame: report.frames, reason, a, b })
  }
  // The sight is a vector path, so text-to-text checks cannot see it.
  // Its 2.45-unit centre dot anchors both side ticks and the outer ring.
  proto.arc = function (x, y, radius, ...rest) {
    if (this.canvas.id === 'tactical' && radius === 2.45 && this.globalAlpha >= 0.05) {
      const t = this.getTransform()
      const l = (x - 26) * t.a + t.e
      const r = (x + 26) * t.a + t.e
      const u = (y - 12) * t.d + t.f
      const d = (y + 12) * t.d + t.f
      report.sights++
      for (const b of boxes)
        if (l < b.r && r > b.l && u < b.d && d > b.u) fault('sight collision', b.text)
      boxes.push({ l, r, u, d, text: 'gunsight' })
    }
    return arc.call(this, x, y, radius, ...rest)
  }
  proto.fillText = function (...args) {
    const { id, width, height } = this.canvas
    if (id === 'tactical' || id === 'card' || id === 'guide-display') {
      const [text, x, y] = args
      if (/\b\d+\s*\/\s*\d+\b/.test(text)) fault('counter tag', text)
      if (/[\u00b7\u2022\u2219\u22c5]/u.test(text)) fault('center dot', text)
      if (id === 'tactical' && text.trim() && this.globalAlpha >= 0.05) {
        report.labels++
        const t = this.getTransform()
        const m = this.measureText(text)
        const l = (x - m.actualBoundingBoxLeft) * t.a + t.e
        const r = (x + m.actualBoundingBoxRight) * t.a + t.e
        const u = (y - m.actualBoundingBoxAscent) * t.d + t.f
        const d = (y + m.actualBoundingBoxDescent) * t.d + t.f
        if (/^(PILOT\s+\d|Δv )/.test(text)) {
          // Reproject at CSS resolution after the current HUD draw has
          // finished using its own parallax-adjusted mask.
          const scale = width / innerWidth
          queueMicrotask(() => {
            if (text.startsWith('PILOT')) report.pilotLabels++
            if (text.includes('Δv')) report.pilotSpeeds++
            for (const disc of window.__hardDeckDebug.armor()) {
              const dx = Math.max(l / scale - disc.x, disc.x - r / scale, 0)
              const dy = Math.max(u / scale - disc.y, disc.y - d / scale, 0)
              if (Math.hypot(dx, dy) < disc.radius) {
                fault('armor collision', text)
                break
              }
            }
          })
        }
        if (l < 0 || r > width || u < 0 || d > height) fault('clipped', text)
        for (const prev of boxes) {
          const dx = Math.min(prev.r, r) - Math.max(prev.l, l)
          const dy = Math.min(prev.d, d) - Math.max(prev.u, u)
          if (dx > 0.5 && dy > 0.5) fault('collision', text, prev.text)
        }
        boxes.push({ l, r, u, d, text })
      }
    }
    return fillText.apply(this, args)
  }
}
