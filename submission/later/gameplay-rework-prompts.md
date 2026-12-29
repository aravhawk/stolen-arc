# Gameplay rework: prompts

Note: Private and unrelated content in this file has been replaced with `[redacted]`. See the redaction list for each affected message.

These are the prompts from this thread, in order, copied from the Codex session record. The wording is original except for the redactions. Redactions are marked `[redacted]`.

## Prompt 1

Sent Dec 29, 2026, 2:52 AM CT.

> HARD DECK GAMEPLAY REWORK (CONTROL, CAMERA, ONBOARDING, CLUTTER, WIN SCREEN, DATA ARCHITECTURE).
> This is contest work for YC x OpenAI 12 Days of Astra. [redacted] Keep GPU rendering on the RTX 5070 Ti (Vulkan). Never use SwiftShader or any software renderer. Preserve ALL Codex session transcripts for the contest kit. Do NOT edit `submission/transcript/`.
>
> ## Environment, Git & Guardrails
> - Base branch: start from `origin/fix/hard-deck-v2-review-pass` at `462b30c1603fd7af2d2f3248f277778bc3491543` on new branch `feat/hard-deck-gameplay-rework`. Confirm base commit before editing.
> - [redacted]
> - Save all evidence, recordings, and PNGs under `[redacted]`.
> - Use `pnpm` only. Commits must be authored as `[redacted]`, SSH-signed, and pushed over SSH.
> - Open a **DRAFT PR** against `fix/hard-deck-v2-review-pass` (with Vercel preview deployment). Do NOT merge, do NOT deploy to production, do NOT change repo visibility, do NOT rename the repo or URL, and do NOT post or submit anything.
> - [redacted]
>
> ## Hard Constraints on Story, Title, IP & Hero
> - **Keep the chest core exactly as it is** and do not weaken the likeness. **Keep "Mark I" through "Mark V"**.
> - **No Marvel, Iron Man, Stark, or JARVIS names or logos** anywhere players or judges can see.
> - **Name and story are NOT approved yet.** A new story (with the player as the inventor who builds the suit) is coming later. Until then:
>   - Use **neutral text** and keep the **current title** ("HARD DECK").
>   - Do **NOT** write story dialogue, characters, or story scenes.
>   - **Hold Chapter 1's story and missions** until the new story arrives. Build the **data schema, validator, and reusable mechanics** now so title, story, dialogue, missions, objectives, and unlocks are clean swappable data.
> - Serious tone throughout. No jokes.
>
> ## Full Rework Scope (Every Point Required)
>
> ### 1. CONTROL (Remove Autopilot & Magnetism — Make Skill Real)
> Overrides and exact rules:
> - **Remove** First Jump guide steering (`s.guide`, "GUIDED TRIM") and EVERY uncommanded force that moves or turns the player toward a target (including the 15 m module lateral attraction toward the player, unconditional powered-flight neutral station-keeping hover, combat tracking servo, pulse auto-lead, beam auto-tracking, touch auto-tracking, rescue autopilot, compulsory return autopilot, and landing pad-centering / automatic 3 m/s creep in manual mode).
> - **Steadying (KEEP, visible + off-switch):** may ONLY slow drift and spin. It must NEVER turn or move the player toward a target. If the player is holding ANY direction, their input wins 100% fully.
> - **Final catch snap:** allowed ONLY when the player is already on line (define exact numeric alignment/velocity corridor in code and tests). It must NEVER catch someone who is steering away, even at close range.
> - **Make the first run fair without flying for the player:** slower pieces, more time, bigger catch zones, and a second chance at a missed piece. Use a headless seeded simulation harness ([redacted]) to tune miss/success rates with numbers before and after.
> - **Aiming without auto-aim:** slower early enemies, clear lead markers, and forgiving hit sizes — especially on touch.
> - **Missile homing after a player lock:** KEEP, visible with an off-switch. **Dodge and shield:** KEEP as explicit suit abilities.
> - **Rescue, trip home, and landing:** now FULLY MANUAL. Each gets its own onboarding step AND a **quick retry from that point** (checkpoint retry), NOT back to the mission start.
> - **Every assist that stays** must be visible in UI/settings and have an independent off-switch in persisted settings.
> - **Old scores & ghosts:** ghosts and leaderboard times recorded with the old assists are NOT comparable to manual runs. Version the physics/ruleset, keep old ghosts and times separate from new runs, delete NONE, and ensure old ghost share links still open and play cleanly.
>
> ### 2. CAMERA
> - Steady behind the player with a stable horizon.
> - NO automatic swings, rolls, orbits, or cuts while the player has control.
> - Short camera moments are allowed ONLY when control is clearly paused, and MUST be skippable.
> - Add a camera motion setting in settings AND respect `prefers-reduced-motion`.
> - Measure camera angular velocity and horizon roll through a full run and enforce hard limits in automated tests.
> - Verify at **390 px (emulated mobile)**, **1440×900 (laptop)**, and **3840×2160 (4K)**.
>
> ### 3. ONBOARDING (Replaces "Drop Straight Into Action" — Fast Loading Stays; Ghost Links Still Open Straight Into a Race)
> - Teach **one skill at a time**: steer → dive and slow → catch → boost → shoot → save a pilot → trip home → land.
> - For each step: show it clearly, let the player do it, confirm completion, then advance.
> - If the player struggles, give a clearer hint — NEVER take over control.
> - Device-accurate control prompts for **keyboard, mouse, touch, and controller**.
> - Returning players can skip onboarding; controls/onboarding can be replayed from the pause menu.
>
> ### 4. SCREEN CLUTTER & `better-microcopy`
> - Show ONLY what the player needs for the current step. Strip upfront first-screen clutter (remove upfront Δv, SINK, AUX, T+, "0 SEATED", and closing speed until the step where each actually matters). Use plain words.
> - Read and follow `[redacted]` on ALL game text (menus, prompts, HUD, onboarding, settings, pause, results, errors). Keep the serious tone.
> - Record and include:
>   - Complete **removed/moved clutter list**.
>   - Complete **before/after microcopy string list**.
>
> ### 5. AFTER A WIN (Results Screen)
> - Make **Next Mission** the primary, biggest button (not Retry).
> - State in plain words what went well and what was earned.
> - Keep **Retry** secondary.
>
> ### 6. DATA-DRIVEN ARCHITECTURE (No Story Prose Yet)
> - Refactor missions, dialogue slots, objectives, unlocks, and game title into a clean, schema-validated data layer so the upcoming inventor story and 6–8 mission campaign drop in cleanly without code rewrites.
> - Do NOT build missions after Chapter 1, and hold Chapter 1 story/dialogue/missions until the new story arrives.
>
> ## Required Automated Tests (All Must Pass, Zero Skips)
> 1. Zero player input produces **zero lateral pull** toward any target.
> 2. Steering away **always misses**, including at close range (proving final snap never overrides steer-away).
> 3. Holding any direction **fully beats steadying**.
> 4. Camera angular velocity and horizon roll stay within enforced limits during player control across a full run.
> 5. Quick-retry checkpoints work for **rescue**, **trip home**, and **landing** (retrying from that stage, not mission start).
> 6. Old ghosts and leaderboard times are kept separate from new manual runs, none are deleted, and old ghost share links still open.
> 7. Full `pnpm test` + typecheck + build run in full after the final edit with exit code captured.
>
> ## Required Evidence & Blind Reviewer Loop
> Save under `[redacted]`:
> 1. **Uncut steer-away recording:** tester deliberately steers away from every piece (including a close-range steer-away test) proving nothing pulls them back or snaps them into a catch.
> 2. **Full uncut first-run recordings** on desktop and emulated mobile (with measured fps and frame pacing).
> 3. **1:1 PNGs** at **390 px (emulated mobile)**, **1440×900 (laptop)**, and **3840×2160 (4K)**.
> 4. **At least TWO fresh native Codex `gpt-6.3-astra` reviewers** with zero knowledge of the game, given ONLY the recordings and controls:
>    - Report every moment they did not know what to do.
>    - Specifically check **emulated phone combat**.
>    - Fix every clarity/gameplay issue they find and **repeat with new fresh reviewers** until clean.
> 5. Lists in final report: **removed/moved clutter**, **before/after microcopy strings**, **what no real person has tested**, **Untested gaps**, and **Decisions I made that were not in the brief**.
>
> [redacted]
>
> [redacted]
>
> [redacted]
>
> [redacted]

## Prompt 2

Sent Dec 29, 2026, 2:59 AM CT.

> Story update. This replaces the earlier hold on story data shape, but it does NOT change your current priority.
>
> Controls, camera and onboarding stay first. Do not stop or redo work in progress.
>
> What to do with the story below:
> 1. Keep the game title in ONE place in the data, and keep it HARD DECK. Do not rename the game, repo, URL, or anything public.
> 2. Shape the mission, dialogue and upgrade data so this story can drop in later:
>    - workshop between missions as home base
>    - Mark I to Mark V progression where upgrades change how the suit flies and fights, not just numbers
>    - saved player runs stored in a form the finale can use, with an authored fallback when there are few saved runs, and never labeled as the player's data when it is the fallback
>    - dialogue slots with placeholder tags [INVENTOR], [AI], [COMPANY], [COFOUNDER]
>    - use neutral placeholder text in those slots for now
> 3. Build NO story scenes, dialogue content, characters, or workshop scenes, and record NO voices, until an approved script is sent to you.
> 4. Keep the chest core and Mark I–V names. No Marvel, Iron Man, Stark, or JARVIS names or logos in anything players or judges see.
>
> Acknowledge this steer in one short message, then continue the control, camera and onboarding work.
>
> ## Story ([redacted], [redacted]: Arav approved it in chat at 2:57 AM CT Dec 29)
> Title still open, will probably contain "Arc". Keep it in ONE place; use HARD DECK until the final one arrives.
> - Player: a brilliant, cocky inventor who runs the most advanced aerospace company in the world.
> - Opening: flying home to show off his biggest invention, his own jet is shot down by weapons he designed. Falling through a storm, he calls in a suit he never finished. It arrives in pieces and he has to catch them.
> - Drive: someone inside the company has been selling his work. He rebuilds the suit in his workshop and takes his technology back, one mission at a time.
> - Between missions: the workshop is home base. What he wins goes into the next suit, rough Mark I to finished Mark V. Upgrades change how he flies and fights, not just numbers.
> - Helmet AI: he built it. It teaches the controls and speaks during missions.
> - Traitor: his co-founder, who has recorded every flight to train his own suit.
> - Finale: the traitor flies using moves from the player's real saved runs. The player wins by doing something he hasn't seen them do. With few saved runs, fall back to an authored flight style and never claim it's the player's data when it isn't.
> ### Feel
> - Recognizably Iron Man within seconds: genius, workshop, suit assembly, confident flying. Serious tone. Confidence shows in what he says and does, no jokes or quips.
> - All original. No Marvel names, logos, quotes, music, voices, exact armor designs or story scenes.
> - Chapter one: crash, first suit-up, landing, first workshop scene, first mission against stolen technology. Hint at an insider, don't reveal who.
> - Short lines; the player keeps playing while people talk. Scenes that pause play are skippable.
> ### Gate
> Script plus three original name options each (inventor, AI, company, co-founder) go to [redacted] BEFORE any voice recording or scene building. Controls, camera and onboarding keep moving meanwhile.

## Prompt 3

Sent Dec 29, 2026, 3:02 AM CT.

> Name update. This supersedes the earlier instruction to keep the title HARD DECK. Controls, camera and onboarding stay first. Do not stop work in progress.
>
> Final name: **Stolen Arc** (Arav picked it at 3:01 AM CT). The arc is the power core the inventor built and wears in his chest. The game is about taking back what was stolen.
>
> On this rework branch only:
> 1. Rename everything a player sees: title screen, page title, share cards, results, ghost links, credits, README and trailer. Design a proper title treatment. Do not just swap the text inside the old logo.
> 2. Keep the title in ONE place in the data, so it can be changed later without hunting through files.
> 3. Call the chest core "the arc" in story text and upgrades. Never call it an "arc reactor". That is Marvel's term.
> 4. Existing saves, ghosts and shared links must keep working, with tests. Leave storage keys and link formats alone unless you migrate them safely and prove old links still open.
> 5. Production keeps the old name for now. Do not deploy, merge, rename the repo, change visibility, add a Vercel domain, or post anything.
> 6. Do not claim the name is trademark-cleared.
> 7. Still build no story scenes and record no voices until an approved script is sent.
>
> Acknowledge in one short message, then continue controls, camera and onboarding.

## Prompt 4

Sent Dec 29, 2026, 3:47 AM CT.

> New lesson order, replacing the earlier onboarding order:
> 1. First fall: steer, dive, slow, catch, boost.
> 2. First landing: align over the landing spot, counter drift, burn.
> 3. After the first landing, on a practice range: aim, fire at a stationary target, then lead a moving target.
> 4. Next mission: thrust and reverse to fly toward a target, then shoot.
> 5. Separate calm rescue: slide with the pilot, latch the rescue, move clear.
> 6. Manual trip home, then manual landing.
>
> This order is a draft pending review. Keep building no story scenes and recording no voices.

## Prompt 5

Sent Dec 29, 2026, 3:48 AM CT.

> Correction to lesson 5 only, the separate calm rescue: reach the rescue hook, slide toward the pilot's seat, clip the hook to the seat, slide away from the cable.

## Prompt 6

Sent Dec 29, 2026, 3:51 AM CT.

> Chapter one scenes are now cleared to be BUILT WITH CAPTIONS on feat/hard-deck-gameplay-rework. [redacted] approved the v2 script structure at 3:49 AM CT. NO voice recording until [redacted]'s changes below are in and Arav has settled the names. This is design direction, not approval to merge, deploy, go public, post or enter the contest.
>
> Order stays the same: finish controls, camera and onboarding first, then build the chapter one scenes.
>
> Script v3 is being written now. Until it arrives, read the v2 script at [redacted] together with the changes below; where they differ, these changes win. I'll send v3 when it's ready.
>
> Gameplay and scene changes:
> 1. Inventor lines: script v3 adds 5 or 6 lines where the player is watching, not busy (opening, seventh piece, fixing the boots, launch, return). Build captions from v2 for now and leave room for them.
> 2. Add 15 to 20 seconds of open, fast flight between leaving the ship and the pier. No lesson, no threat: speed, water, clouds and sound. It should be the moment people remember. Fully player-flown, no autopilot or steering assist.
> 3. Make drone 31 a real fight. It currently goes down to one motor shot. It should notice the player, dodge and fire back, so winning takes flying as well as aiming. Attacks readable, retries quick. Keep the goal of recovering the steering joint intact, fair manual aiming and generous phone hit sizes. Check that dodging and incoming fire don't need a control the player hasn't been taught yet; if one is needed, teach it one step at a time before the fight.
> 4. Bridge choice: Beacon explains it in one short captioned line BEFORE the timer starts, then show only two markers, "Recording" and "Radar". Explain the consequence afterward. Remove the four lines of screen text at the choice. It must be understandable with sound off, and the one line must make clear that only one can be saved.
> 5. Keep the hook rescue forgiving. Record rescue tries per tester. If testers average more than two tries, simplify it.
> 6. Cut screen text overall: one instruction at a time, and nothing the picture already makes clear. Use [redacted].
>
> Names: the AI is "Beacon" (no "Two"). The co-founder working pick is Ben Talford. The inventor and company are not chosen yet: use placeholders [INVENTOR] and [COMPANY] held in data in one place, so a later pick is one edit.
>
> Originality: make the suit's outline, the arc's shape and color, the helmet display and the sounds clearly ours. Once those visuals exist, a fresh Astra reviewer will compare them with Marvel's designs and list anything too close; you will fix those items. Keep the red and gold direction unless that list gives a specific reason, and report the reason instead of changing the palette.
>
> Rename: leave [redacted] alone until an approved release, and don't rename the repo.
>
> No merge, no production deploy, no posting. Draft PR only when the work is ready. Keep contest transcripts.
>
> [redacted]
>
> [redacted]
>
> [redacted]
>
> Please acknowledge briefly that you have this and continue your current run.

## Prompt 7

Sent Dec 29, 2026, 4:02 AM CT.

> Script v3 is ready. Read it now and use it instead of v2 for chapter one: [redacted] (SHA-256 d11c139447a9122dcffd6e0228e3d3514576b22543fc3b2ffb5778b913d4abd2). Names: [redacted] The v2 copies are chapter-one-script-v2.md and name-options-v2.md in the same folder.
>
> v3 already includes [redacted]'s changes: six new inventor lines, 15 to 20 seconds of manual open flight, the drone 31 fight, Beacon's single bridge line before the timer with only the "Recording" and "Radar" markers, the hook rescue try-count rule, and less screen text. The AI is Beacon and the co-founder is Ben Talford. Keep [INVENTOR] and [COMPANY] as placeholders in one cast record.
>
> Order is unchanged: finish controls, camera and onboarding first, then build the chapter one scenes with captions. No voice recording. No merge, deploy or release.

## Prompt 8

Sent Dec 29, 2026, 5:59 AM CT.

> Direct call from Arav, 5:58 AM CT Dec 29. This overrides the originality reviewer.
>
> 1. Stop redesigning the suit. Your brief already said to keep the chest core exactly as it is and not weaken the likeness. Undo only the suit look and thruster changes made in response to that review: the back fan housings, square hoist frame, load straps, rib power gauge, reshaped chest panels, changed visor, and moving the jets off the hands. Restore the round chest housing, sculpted torso, and hand and boot jets as they were before that review. Use git or your own diff to restore them, do not redesign again.
> 2. Keep every other fix made since then (key prompts, aiming speed, return marker, climb cue, legacy race layout). If any of them depended on the back pack, adapt it to the restored suit with the smallest change.
> 3. No more originality or likeness reviews. The existing rule stays: no Marvel, Iron Man, Stark or JARVIS names or logos.
> 4. Get to finished. Complete the scope you already have, add nothing new. Let the two first-play reviews already running finish, fix only what blocks or confuses a player, then recheck only what changed. No further open-ended review rounds, and don't redo full capture sets for small fixes.
> 5. Run the full test, typecheck and build once at the end, push signed commits, open the draft PR with its preview, and report. No merge, production deploy, or publishing.
>
> Reply in one short message with what you restored, then continue.

## Prompt 9

Sent Dec 29, 2026, 6:01 AM CT.

> New scope from Arav, 6:00 AM CT: the contest version ends after chapter one. Stop all review rounds now, including the remaining first-play reviews, and start no new ones or later missions. Do one short fix-and-verify pass, then open a draft PR with a preview. Also:
> - Nothing in the game may promise a next mission that can't be played (for example "Next flight" end cards).
> - No visible placeholder text.
> - Change Beacon's bridge line to "You can save only one: the recording or the radar."
> - Captions only, since no voices are recorded.
> No merge, production deploy or submission. Please acknowledge briefly and continue.

## Prompt 10

Sent Dec 29, 2026, 6:01 AM CT.

> From Arav, 6:01 AM CT Dec 29: [redacted]
>
> - Fix only what stops a player or leaves them lost, from what the first-play reviewers already reported. If a reviewer is still running, take what it has and stop it. [redacted]
> - Skip polish, extra captures, repeat recordings and long write-ups.
> - Names ([redacted]'s default, easy to change later): inventor Ivo Rennox, company Rennox Aerospace. Captions only, no recorded voices.
> - Then one test, typecheck and build run, signed push, draft PR with preview, a short report, and stop.

## Prompt 11

Sent Dec 29, 2026, 7:08 AM CT.

> One short fix pass on feat/hard-deck-gameplay-rework, draft PR #8. Current head is beceb5e02c0b510e7769b10d18feb53ea57edb2e. [redacted] no subagents, no reviews, no audits, no extra missions, no polish beyond these three items.
>
> Fix only:
> 1. Workshop suit selector: the "Mark I" to "Mark V" labels overlap and are unreadable on laptop and phone. Make them readable at 390, 1440 and 1920 CSS px wide without shrinking them to tiny text. Keep their accessible names.
> 2. At 390 px wide the top navigation runs off the right edge and clips the controls icon. Every item must be visible or clearly reachable.
> 3. Convoy Rescue (High-Altitude Convoy Rescue): losing every pilot must not clear the mission or unlock the next one. Keep existing saves loading, and do not take away progress people already have. Add one focused test. If this needs more than a small change, leave it out and say why.
>
> Do not touch the suit model, materials or any file under src/view/suit. Do not change the names Ivo Rennox, Rennox Aerospace or Stolen Arc. Change nothing else.
>
> Then run typecheck and the relevant tests once. Commit as [redacted], SSH-signed, and push over SSH to feat/hard-deck-gameplay-rework. Keep PR #8 a draft. Do not merge, deploy to production, change visibility, rename, post or submit. Take one screenshot each of the workshop and the menu at 390x844 and 1440x900 if that is cheap, and give their paths.
>
> Report the new head SHA, what changed per item, test and typecheck results, and whether src/view/suit is unchanged.
>
> [redacted]
>
> [redacted]
>
> [redacted]
