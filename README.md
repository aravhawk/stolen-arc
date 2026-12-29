# Stolen Arc

**[Play Stolen Arc](https://stolen-arc.vercel.app)** · [Watch the trailer](https://stolen-arc.vercel.app/trailer.mp4) · [Submission notes](submission/README.md)

Ivo Rennox is falling through a storm. Catch the seven pieces of his suit, land on the ship and repair the boots. Practice aiming before you fly to Pier 6, disable drone 31 and rescue the pilot. Chapter one ends with the Mark II side boost test.

The contest version is chapter one.

![Stolen Arc](public/cover.jpg)

## Controls

| Action | Keyboard and mouse | Touch |
| --- | --- | --- |
| Steer | A/D and up/down arrows or drag with left button | Drag |
| Dive | W or middle mouse button | Dive |
| Slow your fall | S or right mouse button | Flare |
| Boost | Hold Shift | Hold Boost |
| Burn | Space or right mouse button | Burn |
| Use a part or button | Enter or click | Tap |
| Aim or turn | Mouse or arrows | Drag on the right |
| Shoot | K or left mouse button | Hold Pulse and drag to aim |
| Forward / reverse | W / S | Thrust / Reverse |
| Slide sideways | A / D | Drag sideways on the left |
| Rise or descend | Space / Ctrl | Drag up or down on the left |
| Pause | Escape | Pause icon |
| Retry | R | Curved arrow |

On a controller, follow the button prompts. Pause to replay the chapter or retry a checkpoint. Checkpoint runs are unranked.

## Flying the chapter

- Coast into a catch. Steering away breaks the latch. Above the pad, counter drift and wait for **Burn now**.
- Slide outside the stripes before firing at the exposed guns. Push the drone over the net, then shoot the lower motor to keep the joint intact.
- Grab the hook, match the seat's speed, clip in and move clear. At the bridge, shoot the target you want to save. Fly back to the ship and land manually.
- Open the workshop after the final test to inspect the suit. Restart the chapter to try the other choice.

Settings let you change camera motion and switch off individual assists. Old ghost links still use their original flight rules. Their times stay separate from manual records.

## Known limits

- The contest version ends after chapter one.
- Old ghost links keep their original flight rules, so their times are not comparable with manual chapter records.
- Phone and laptop layouts were checked in headless Chromium. They have not been checked on a physical phone.
- Automated tests and scripted browser runs cover the chapter. A full playthrough by a person has not been confirmed.

## Run locally

You need Node.js 24 or later and pnpm.

```sh
git clone https://github.com/aravhawk/stolen-arc.git
cd stolen-arc
pnpm install --frozen-lockfile
pnpm dev
```

Run `pnpm test`, `pnpm typecheck` and `pnpm build` to check the game and build the static site. The title and chapter data live in [game.ts](src/content/game.ts) and [chapter.ts](src/content/chapter.ts).

### Set up with a coding agent

Paste this into your agent:

```text
Set up Stolen Arc from https://github.com/aravhawk/stolen-arc on this computer.
Read README.md and CONTRIBUTING.md first. Check that Node.js 24 or later and pnpm
are available. Clone the repository, then run pnpm install --frozen-lockfile,
pnpm typecheck, pnpm test and pnpm build. Report any failure with its output.
Do not change or skip tests. No environment variables or accounts are needed.
When the checks pass, run pnpm dev and give me the local address.
```

## How it was made

Stolen Arc was built with GPT-6.3 Astra in Codex, in T3 Code. The earlier working title was HARD DECK. The [prompts](submission/prompts/prompts.md) and [transcript](submission/transcript.md) are included, with private details [redacted](submission/redaction-list.md).

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities privately by following [SECURITY.md](SECURITY.md).

The project has no license. The source is public to read, but no permission to reuse it is given here.

## Credits

Three.js draws the flight at the display refresh rate. The simulation runs at 120 Hz. Web Audio combines synthesized wind and machinery with original turbine and hardware samples generated with OpenAI Sound. All dialogue is captioned.

- The display uses Archivo and IBM Plex Mono from Fontsource. The two locally packaged sky maps are derived from [Citrus Orchard Road](https://polyhaven.com/a/citrus_orchard_road_puresky) by Dimitrios Savva and Jarod Guest and [Kloppenheim 06](https://polyhaven.com/a/kloppenheim_06_puresky) by Greg Zaal and Jarod Guest, both [CC0](https://polyhaven.com/license).

[Third-party notices](public/third-party-notices.txt) are included in the static build alongside the game.
