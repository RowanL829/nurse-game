# v6.7.1 — scene texture language hotfix

- Replace partial pixel-patching of the generated sign atlas with complete canvas English surfaces for nurse station, wards 1–12, no smoking, exit, treatment and doctors' office.
- Replace the entire health-education board in English, including body copy; preserve original Chinese images when switching back.
- Explicitly apply language after scene/material construction and invalidate material programs when changing maps. No dependence on image-load polling or partial atlas cleanup.
- Audit all 31 direct scene texture planes (28 text-bearing surfaces plus 2 non-text screens and 1 sky). English → Chinese → English passed; both boards switch correctly. Each surface screenshot saved in _work/v671/surface_00.png through surface_30.png; contact.png reviewed in full. In-scene station, ward and both boards captured, station/ward/corridor board reviewed close-up.
- node --check game.js and tools/verify_v671.mjs passed; focused browser audit errors []. Only scene texture generation/language application and version/cache key changed. No gameplay, models, camera, combat, audio or ending changes.
- Backup: _work/v671_backup/. Test: node tools/verify_v671.mjs.
