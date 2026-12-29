import { paintCard, type Card } from './share'
import display from '@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2?url'
import mono from '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2?url'

// A live download should never put font rasterization or PNG encoding
// between two animation frames. Reuse the game's local WOFF2 assets.
self.onmessage = async ({ data: { data, pixels } }: MessageEvent<{ data: Card; pixels: ImageData }>) => {
  try {
    const registry = (self as unknown as { fonts: FontFaceSet }).fonts
    const fonts = [
      new FontFace('Archivo Variable', 'url(' + display + ')', { weight: '100 900' }),
      new FontFace('IBM Plex Mono', 'url(' + mono + ')', { weight: '500' }),
    ]
    for (const font of await Promise.all(fonts.map((font) => font.load()))) registry.add(font)
    const poster = new OffscreenCanvas(1200, 630)
    const bitmap = await createImageBitmap(pixels, { imageOrientation: 'flipY' })
    paintCard(poster, data, bitmap)
    bitmap.close()
    self.postMessage(await poster.convertToBlob())
  } catch {
    self.postMessage(undefined)
  }
}
