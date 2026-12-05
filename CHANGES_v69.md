# v6.9 — eight approved new NPC heads

## Integration
- IDs e1, m1, m2, e2, e3, patient, bgm and bgf map to approved <id>_hy5.glb. Senior and player keep nurse_hy_v2; senior keeps the blue-uniform conversion.
- Keep existing character IDs (rather than inventing hy5 kind aliases), so CHAR_FILES, VOICE and STYLE continue to match. Startup validates all eight registry entries.
- Normalize colon-prefixed Mixamo bone names for existing animation tracks. Use baked materials without adding procedural eyes/hair over the new art.
- Preload and initialize hurt/KO atlases; flipY=false, sRGB, no atlas-bleeding mipmaps; wrapping and magnification filter match the original GLB map. Native MeshToonMaterial.map swaps are per-character, with the original embedded map restored for normal state.
- Set down/rest/bed/wall actors to the KO atlas, including the ending crowd. Normal/hurt/KO switches and restoration verified for all eight.
- Keep original per-character target heights; actual idle posed mesh heights differ by 2–4 cm due to pose. Review sheets include the nurse beside each NPC and actual head labels (especially e1/e2/patient/bgf).

## Runtime issues found during in-game inspection
- Fall-pose measurement left the actor rig rotated and elevated when returning to idle. Restore the rig quaternion/height, foot offset and lying/cache state after measuring; add an initialized-enemies-standing assertion to the playtest.
- Preserve the explicit 0.62 m mattress support for the stationary grandpa instead of floor-fitting him beneath the bed.
- Correct the language persistence test: remove the explicit ?lang=zh test override before checking localStorage after reload. An explicit URL override intentionally wins over saved preference.

## Evidence
- Backup: _work/v69_backup/ (and earlier _work/head_integration_backup/).
- Approved 24-file sizes/SHA256: _work/v69/approved_assets.json; asset bytes are not edited by code integration.
- Eight NPCs × three in-game expression shots plus side views: _work/v69/face_<id>_{normal,hurt,ko,side}.png; faces_contact.png / sides_contact.png reviewed.
- Height/nameplate pairs: _work/v69/height_<id>.png; heights_contact.png reviewed.
- Syntax checks: game.js, toon.js, tools/playtest_v69.mjs. Unit: tools/test_baked_expressions.mjs (state swap, restoration, character independence).
- Full corrected regression: _work/v69/release_all.log (Chinese/English full campaigns, keyboard/touch, UI and wall scenarios, 720° ending, 5 wall-pinned/2 floor-resting, wall/floor vertex assertions).
- Final isolated performance: _work/v69/perf_final.log (844×390 mobile viewport, DPR capped at 1.5; browser emulation, not physical phone hardware).

## Approved art limitations / scope
- Preserve the art accepted by the parent: the extreme rear-neck view of e1 and minor original jaw/neck shading remain as described by the art report. Do not regenerate faces or alter body/clothing assets here.
- Small-screen stress tests can still catch brief legacy HP/speech-bubble overlaps; do not claim every stress metric is zero. Full-campaign results are recorded separately.
- No hy3/hy4 assets are selected or published. Only runtime files, this note and the 24 approved GLB/JPG files are released; no raw source heads, .blend files or work screenshots are pushed.

## Final acceptance
- release_all.log: both campaigns ENDING OK, errors none; initialization upright assertion passes for all five enemies, 720-degree/5 wall/2 rest and full skin wall/floor assertions pass.
- ui_final.log: explicit ?lang override removed for persistence test; English survives reload, button switches back to zh-CN.
- perf_final.log: mobile viewport p50 15.6–16.1 ms, p95 23.2–23.8 ms across lobby/corridor/ward/crowd rush+freeze; 1.5 DPR. These are Mac Chromium simulation data, not phone hardware measurements.
- bed.log / patient_mattress.png: stationary patient skin minY 0.628 m on 0.62 m support.
- The stationary bed patient is supine and centered using his actual skinned silhouette, not the fall clip’s displaced root. Confirmed visually on the mattress; final bilingual replays are release_zh.log and release_en.log.
- Additional verification: ui_final.log (saved language survives reload and toggles back), bed.log, patient_mattress.png. Live verification checks exact runtime + all 24 approved asset SHA256s.
