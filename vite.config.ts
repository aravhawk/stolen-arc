import { defineConfig, loadEnv } from 'vite'
import { title } from './src/content/game.ts'
import { resolveNames } from './src/content/chapter.ts'
import { crest, wordmark } from './src/content/identity.ts'
import { formations, theatres } from './src/sim/campaign.ts'

// Both flight and rendering use the airframe meshes. Claim Three first
// so changes to the contact solver leave the renderer cache intact.
export default defineConfig(({ mode }) => {
  // Share previews need the stable address. VERCEL_URL names one deployment.
  const key = 'VERCEL_PROJECT_PRODUCTION_URL'
  const site = loadEnv(mode, '.', key)[key]
  const origin = site ? 'https://' + site : ''
  return {
    plugins: [
      {
        name: 'initial-briefing',
        // Keep the first mission in place before the flight module arrives.
        transformIndexHtml(html) {
          return resolveNames(html)
            .replaceAll('{{title}}', title)
            .replaceAll('{{cover}}', origin + '/cover.jpg')
            .replace('<!--wordmark-->', wordmark(title))
            .replace('<!--crest-->', '<path d="' + crest[0] + '" fill="currentColor"/><path d="' + crest[1] + '" fill="var(--signal)"/>')
            .replace('<!--mission-->', theatres[0].name)
            .replace('<!--brief-->', theatres[0].brief)
            .replace('<!--order-->', formations[0].name)
        },
      },
      {
        name: 'trailer',
        // Host the trailer beside the game so it plays in the browser.
        apply: 'build',
        async generateBundle() {
          this.emitFile({ type: 'asset', fileName: 'trailer.mp4', source: await this.fs.readFile('submission/trailer.mp4') })
        },
      },
    ],
    build: {
      rolldownOptions: {
        input: { index: 'index.html', credits: 'credits.html' },
        output: {
          codeSplitting: {
            groups: [
              { name: 'three-core', test: /three\.core\.js$/ },
              { name: 'three-renderer', test: /three\.module\.js$/ },
              {
                name: 'locations',
                test: /[/\\]src[/\\](?:view|geometry)[/\\](?:skyline|rooftop|oceanRig|derrick|sites)\.ts$/,
              },
              { name: 'aircraft', test: /[/\\]src[/\\]geometry[/\\]/ },
              { name: 'flight', test: /[/\\]src[/\\]sim[/\\]/ },
              { name: 'suit', test: /[/\\]src[/\\]view[/\\](suit[/\\]|stencil\.ts$)/ },
            ],
          },
        },
      },
    },
  }
})
