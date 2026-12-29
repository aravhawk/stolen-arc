// The flight camera is drawn into the default WebGL2 framebuffer. Copy
// that frame before presentation, without waiting on the GPU to retire it.
export async function readback(gl: WebGL2RenderingContext) {
  const { drawingBufferWidth: w, drawingBufferHeight: h, PIXEL_PACK_BUFFER: target } = gl
  const buffer = gl.createBuffer()
  const pixels = new ImageData(w, h)
  let sync
  try {
    gl.bindBuffer(target, buffer)
    gl.bufferData(target, pixels.data.byteLength, gl.STREAM_READ)
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0)
    gl.bindBuffer(target, null)
    sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    if (!sync) return
    gl.flush()
    for (;;) {
      await new Promise(requestAnimationFrame)
      if (gl.isContextLost() || !gl.isSync(sync)) return
      const status = gl.clientWaitSync(sync, 0, 0)
      if (status === gl.WAIT_FAILED) return
      if (status !== gl.TIMEOUT_EXPIRED) break
    }
    gl.bindBuffer(target, buffer)
    gl.getBufferSubData(target, 0, pixels.data)
    gl.bindBuffer(target, null)
    return pixels
  } finally {
    if (sync && gl.isSync(sync)) gl.deleteSync(sync)
    if (gl.isBuffer(buffer)) gl.deleteBuffer(buffer)
  }
}
