# v6.8

## Rowan feedback
1. 720° fly kick: constant 15 rad/s for both turns; anticipation reduced from 1.8 s to ~0.578 s. Seven contacts are ~39 ms apart in simulation, with only 25 ms hit-stop per contact (about 0.4 s from first to last in the frame audit). No prolonged kick/flight slow motion. The support foot remains centred and the jump remains modest.
2. Five victims remain pinned; actual skinned wall silhouettes are placed 25 mm inside the room side of the wall plane; two designated east-wall victims (clear of the nurse counter) slide down their own wall over 3.2 s and settle into two different floor poses. Wall tableau holds 5 s after everyone reaches a wall, then the eye insert and fade follow.
3. Final shot pushes into the existing nurse mesh's eyes with a narrow manga panel, speed lines, halftone and white flash, then fades out. No face texture/model replacement.
4. Five deterministic ground poses: supine, left side, prone, right side, curled side. Shoulders/arms, wrists, hips/knees and ankles are relaxed separately. Correct world-space floor lift after rolling the rig; all actual skinned vertices checked at settled poses (~8 mm minimum floor clearance in the dedicated audit). Intermediate poses use sampled clearance; this is not a claim of exact per-frame triangle collision checking.
5. Remove senior's overhead IK stretch and keep her relaxed idle. No skeleton weights or character asset files changed.

## Scope and verification
- Preserve v6.7.1 bilingual scene surfaces. Only game.js and index.html runtime files change; no assets/chars or tools/npc* edits/publishing.
- Backups: _work/v68_backup/.
- Syntax: node --check game.js, tools/playtest_v68.mjs, tools/poses_v68.mjs.
- Test: tools/playtest_v68.mjs all; final story and story_en runs, followed by final bilingual ending re-audit after wall placement; tools/poses_v68.mjs for five floor poses.
- Evidence: _work/v68/all.log (initial regression), release_zh.log, release_en.log, release_final.log, poses.log; {zh,en}_spin_*.png, {zh,en}_wall_{start,slid}.png, {zh,en}_eyes.png, pose_0.png ... pose_4.png.
- Initial all-run observed a few transient HP/text overlaps in English input/UI tests; no HUD/layout code changed in this release. Keep this visible rather than claim all metrics are zero.
- Automated browser/mobile viewport tests are not physical phone performance verification.

Final ground-campaign audit: floor victims minY 0.008–0.010 m; mattress victim ~0.608 m on 0.6 m support; chair landing preserves its elevated support. Screenshot review confirmed centred eye insert and relaxed five pose variants.

The two slide victims use clear east-wall landing slots. Their changing floor-pose silhouettes are clamped inside the wall plane; slide-to-floor handover occurs before hanging shoes reach the floor. Final clearance audit checks full skinned geometry against both wall and floor.

Restore wrists and ankles with the other saved animation bones before procedural corrections; otherwise pose corrections feed into later frames. Bake settled KO poses once (after full-vertex floor fitting) to remove drift and avoid repeated skinning work on mobile. Final release ending audit: release_final.log. Earlier *_ending logs include recovered intermediate failures; use release_final.log and release_zh/release_en for acceptance.
