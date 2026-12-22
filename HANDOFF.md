# Handoff (2026-12-22)
State: v1 complete and deployed by CI. All three old apps are replaced; formats stay compatible (byte-exact AX2/type5 round trip tested).

Verified: 11 real exams parse and shuffle with answers still pointing to the same content; 70 synthetic phone photos (tilt, shadow, curl, rotation) → 2968 fields, 4 wrong, all 4 flagged, 0 silent; full browser flow, live fake camera, QR transfer, offline, update prompt; axe contrast in light and dark.
NOT verified: real paper + real phone camera, APK on a device, printing on a real printer, Safari/iPhone.

## Next, by value
1. Real-device pass: print one sheet, grade ~10 papers. If corners are missed, look at `quads`/`fit` in omr.ts; if marks are misread, at `T`/`low` in readSheet.
2. VNEDU/SMAS: fill marks into an exported Excel template (match by student code/name, write one column, keep the file's formatting: edit sheet XML inside the zip, don't rebuild it).
3. Per-student feedback image for Zalo (sheet + marks + score).
4. Difficulty-balanced shuffling (NB/TH/VD), question bank.
5. Windows installer only if the PWA is not enough.

Decisions: no OpenCV (8 MB; own ~250-line engine is enough), no SheetJS (own xlsx), no server, no sheet QR (exam is already open when scanning), WebRTC sync skipped (animated QR + file cover it).
Blueprint error found: `<g1>` = shuffle questions only, `<g2>` = options only (the blueprint says the reverse).
