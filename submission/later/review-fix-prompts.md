# Review fix pass: prompts

Note: Private and unrelated content in this file has been replaced with `[redacted]`. See the redaction list for each affected message.

These are the prompts from this thread, in order, copied from the Codex session record. The wording is original except for the redactions. Redactions are marked `[redacted]`.

## Prompt 1

Sent Dec 28, 2026, 11:19 PM CT.

> HARD DECK v2 fix pass. This is contest work for YC x OpenAI 12 Days of Astra. [redacted] Keep GPU rendering on the RTX 5070 Ti. Never use SwiftShader or another software renderer. [redacted]
>
> Start from main at 62b4de1d70156e641e3e768f53916f916de0d023 on a new branch, fix/hard-deck-v2-review-pass. Confirm origin/main is still that commit before you start. Use pnpm only. Commits must be authored as [redacted], SSH-signed, and pushed over SSH. Do not force-push, change repository visibility, bypass branch protections, merge, or deploy to production. Open a DRAFT pull request against main and use its Vercel preview deployment. The repository stays private. Do not post or submit anything.
>
> Preserve this Codex session for the contest submission kit. Do not delete or rewrite session history. Do not edit the historical Codex transcript under submission/transcript/.
>
> Do not change the hero design or the flight feel. Keep the chest core exactly as it is, and do not weaken the likeness. Keep "Mark I" and the Mark I to V upgrade names.
>
> ## Fixes
> Give a before and after for each item, with measurements or screenshots.
>
> 1. Rooftop pad artifacts. On approach at about 164 m, blue striped squares appear across the rooftop pad. They are gone by 58.8 m. The ocean-rig pad shows similar amber patches on approach. Find the real cause, such as z-fighting, shadow or culling tiles, or decal depth, and fix that cause instead of hiding it. Check every landing site (carrier, rooftop, ocean rig) through the full descent, on desktop and emulated mobile, on the RTX 5070 Ti. The Apple M5 Pro check will be done separately on the [redacted], so record it as a gap unless you can do it without opening windows on a Mac.
>
> 2. Hitch. A 267 ms hitch occurred at 42.0 s in a desktop full run, just after landing-burn ignition. Profile it: shader compile, texture upload, garbage collection, or something else. Remove it. Check first-time ignition on a cold load, on desktop and emulated mobile.
>
> 3. Callouts. The "Eighty meters" callout appears while the deck reading is about 165–168 m. Make every callout match the altitude the player sees, and check every other callout the same way.
>
> 4. Mobile results. On the emulated mobile results screen, the heading and the big score overlap the hero's legs. Recompose so the text and the hero are both clear, at small and large phone sizes.
>
> 5. Trailer. From 3.0–4.5 s the HUD is crowded, a pilot label covers the helmet at 4.0 s, and the trailer shows the wrong "Eighty meters" callout. Fix the HUD and labels in the game, then recut the trailer from real gameplay captured on the RTX. It must be 15–30 s, with a hook in the first 3 s, and a serious tone. No AI-generated footage.
>
> 6. Rename "Repulsor Output" and "Unibeam Reactor" to original terms everywhere players or judges can see them: the game, audio, docs, README, trailer, and prompts shown to players or judges. Leave the historical Codex transcript unedited. If those terms appear in the transcript, list the file and line of each hit.
>
> 7. Ocean rig on emulated mobile. An automated emulated-mobile ocean-rig landing drill crashed at 10.79 m/s. Establish with evidence whether the game or the test timing is at fault before calling it fixed. Fix it only if the game is at fault. Do not change flight feel to paper over a test-timing issue.
>
> 8. Ghost sharing. Play one full ghost race to the finish on desktop and one on emulated mobile. Create a new share link and open it cold in a clean browser profile.
>
> ## Names and logos
> No Marvel, Iron Man, Stark, or JARVIS names or logos in anything players or judges will see. Search the game text, audio lines, page metadata, share cards, README, submission kit, and trailer, and report every hit with file and line or timestamp. Also report hits in the historical transcript, without editing it.
>
> ## Evidence
> Save before and after captures on this machine under a directory you name in the final report: full-size PNGs of each landing site through the descent, the mobile results at small and large phone sizes, the hitch profile, and the new trailer. Also record one full uncut desktop run and one full uncut emulated-mobile run of the fixed build, with measured fps.
>
> ## Review of the fixed build
> After the fixes, have a fresh gpt-6.3-astra reviewer on native Codex review both new full runs frame by frame, covering hitches, flicker, glitches, overlap, and wrong callouts, with timestamps. Use Codex native video understanding if it is available. [redacted] Include that review in the report.
>
> [redacted]
>
> [redacted]
>
> [redacted]
>
> [redacted]
>
> ## Final report
> Report the branch, draft PR URL, head SHA, CI state, preview deployment URL, before/after evidence paths, the ocean-rig finding, the ghost-race and share-link results, the name and logo search hits, transcript locations of the renamed terms, the frame review, "Untested gaps", and "Decisions I made that were not in the brief".

## Prompt 2

Sent Dec 29, 2026, 2:15 AM CT.

> Scope update before you wrap up: skip any further trailer recut or polish of first-run guidance or HUD (a follow-up rework branch will replace first-run onboarding, guidance, camera, and HUD). Keep whatever trailer/captures you already completed, finish the fresh reviewer pass, commit and push your signed branch, and open the draft PR cleanly.
